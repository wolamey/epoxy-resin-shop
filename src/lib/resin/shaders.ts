/**
 * GLSL-шейдеры для <ResinBackground />.
 *
 * Подход (ВАРИАНТ A, v2 — «живое размешивание»): полноэкранный квад +
 * фрагментный шейдер, в котором «смола» рисуется процедурно:
 *  - до 6 метаболлов (капель пигмента) — их позиции считаются на CPU и
 *    приходят как uniform'ы u_blobs[6] (xy = позиция, z = радиус, w = индекс цвета);
 *  - STRONG DOMAIN WARPING: координаты uv многократно искажаются каскадом
 *    simplex-noise смещений (fbm -> warp -> warp2), что даёт эффект текучей
 *    жидкости, а не статичных пятен;
 *  - CURL NOISE: бездивергентное поле (curl of noise) постоянно «течёт» —
 *    смола дышит и перетекает даже без движения мыши (idle animation);
 *  - ОГРОМНЫЙ радиус влияния мыши (0.4–0.6 экрана): воронка (swirl) +
 *    адvection — цвета «сносятся» по направлению движения курсора
 *    (u_mouseVel), старые позиции из u_trail продолжают тянуть за собой
 *    смолу, формируя длинный смазанный след (trail smearing);
 *  - SPARKLES: glitter-слой на основе высокочастотного шума; частицы
 *    вспыхивают только рядом с курсором — эффект «подняли блестки со дна»;
 *  - цвета смешиваются через взвешенный микс с гладким спадом (soft edges).
 */

/** Вершинный шейдер: полноэкранный квад, прокидываем uv. */
export const RESIN_VERTEX_SHADER = /* glsl */ `
attribute vec2 a_position; // -1..1

varying vec2 v_uv;

void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

/** Фрагментный шейдер смолы (v2 — fluid / domain warping / sparkles). */
export const RESIN_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

#define MAX_BLOBS 6

uniform vec2  u_resolution;   // размер canvas в CSS-пикселях
uniform float u_time;         // время анимации (секунды, масштабируется speed)
uniform float u_scroll;       // нормализованный скролл страницы (в экранах)
uniform vec2  u_mouse;        // сглаженная позиция курсора в uv
uniform vec2  u_mouseVel;     // СГЛАЖЕННАЯ скорость курсора (uv/сек) — ядро адvection
uniform float u_mouseActive;  // 1 когда курсор «в кадре», плавно гаснет при уходе
#define TRAIL_LEN 12
uniform vec3  u_trail[TRAIL_LEN]; // история курсора: xy — uv, z — вес (медленное затухание)
uniform vec3  u_colors[MAX_BLOBS]; // [0] — база смолы, [1..5] — пигменты
uniform vec4  u_blobs[MAX_BLOBS];  // xy — центр (uv), z — радиус, w — индекс цвета
uniform float u_intensity;    // ~0..2 — насыщенность/резкость разводов + сила warp
uniform float u_blur;         // 0..1 — мягкость границ пигментов
uniform float u_pigmentCount; // 1..5 — сколько пигментов реально участвует

varying vec2 v_uv;

// ---------------------------------------------------------------------------
// Simplex noise 2D (Ashima Arts / Stefan Gustavson, public domain).
// Нужен для органичной деформации поля метаболлов («течение смолы»).
// ---------------------------------------------------------------------------
vec3 permute(vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }

float snoise(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439,
                     -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v -   i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x  = a0.x  * x0.x  + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

// ---------------------------------------------------------------------------
// Fractal Brownian Motion — 3 октавы simplex noise. Даёт многослойную,
// «глубокую» структуру течения (мелкие завихрения поверх крупных).
// ---------------------------------------------------------------------------
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8); // поворот сетки против осей шума
  for (int i = 0; i < 3; i++) {
    v += a * snoise(p);
    p = rot * p * 2.02;
    a *= 0.5;
  }
  return v;
}

// ---------------------------------------------------------------------------
// Curl noise: ротор скалярного шумового поля -> бездивергентный вектор.
// Именно такие поля используют в fluid-эффектах: линии тока не имеют
// источников/стоков, жидкость «течёт», а не схлопывается в точки.
//   curl(n) = ( dN/dy, -dN/dx )
// ---------------------------------------------------------------------------
vec2 curlNoise(vec2 p) {
  const float e = 0.09;
  float n0 = snoise(p + vec2(0.0, e));
  float n1 = snoise(p - vec2(0.0, e));
  float n2 = snoise(p + vec2(e, 0.0));
  float n3 = snoise(p - vec2(e, 0.0));
  return vec2(n0 - n1, n3 - n2) / (2.0 * e);
}

// ---------------------------------------------------------------------------
// Завихрение вокруг точки (swirl): крутим окрестность центра по касательной.
// Профиль силы — экспоненциальный спад с «полкой» у центра: вращение почти
// равномерное в ядре и мягко тает на огромном радиусе R (0.4–0.6 экрана).
// Нормировка (1 - exp(-R^2)) гарантирует непрерывность на границе влияния.
// ---------------------------------------------------------------------------
vec2 swirl(vec2 p, vec2 center, float strength, float radius) {
  vec2 d = p - center;
  float falloff =
    (exp(-dot(d, d) / (radius * radius)) - exp(-1.0)) / (1.0 - exp(-1.0));
  float angle = strength * max(falloff, 0.0);
  float c = cos(angle), s = sin(angle);
  return center + vec2(d.x * c - d.y * s, d.x * s + d.y * c);
}

void main() {
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  // Координаты с компенсацией аспекта — капли остаются круглыми
  vec2 p = vec2(v_uv.x * aspect, v_uv.y);

  /* =====================================================================
     1. IDLE FLOW — постоянное «дыхание» смолы (без мыши).
        Двойной domain warping: поле координат искажается каскадом
        шумов, каждый следующий слой читает уже искажённые uv —
        классическая техника Iquenez/Biermann, дающая «жидкую» структуру.
        Амплитуды заметно увеличены + добавлен медленно дрейфующий
        curl-noise поток, так что смола перетекает непрерывно.
     ===================================================================== */
  float t = u_time;
  float inten = clamp(u_intensity, 0.0, 2.0);

  // Слой 1: крупное течение (медленный, большой амплитуды) + параллакс скролла
  vec2 flow =
    curlNoise(p * 0.75 + vec2(t * 0.05 + u_scroll * 0.03, -t * 0.037)) * 0.16;
  vec2 warpA = vec2(
    fbm(p * 1.15 + vec2(0.0, t * 0.17)),
    fbm(p * 1.15 + vec2(4.7, -t * 0.13))
  );
  // Слой 2: искажение само зависит от искажения (warp of warp) -> органика
  vec2 warpB = vec2(
    fbm(p * 1.6 + warpA * 1.9 + vec2(1.7, t * 0.11)),
    fbm(p * 1.6 + warpA * 1.9 + vec2(9.2, -t * 0.09))
  );

  vec2 q = p + (warpA * 0.30 + warpB * 0.24 + flow) * mix(0.55, 1.25, inten * 0.5);

  /* =====================================================================
     2. MOUSE DOMAIN WARPING — огромное (0.4–0.6 экрана) влияние курсора.
        a) swirl: широкая воронка — смола закручивается вокруг курсора;
        b) advection: цвета «сносятся» вдоль вектора движения мыши —
           именно это создаёт эффект растягивания/мазка за курсором;
        величина сноса пропорциональна скорости курсора и спадает с
        расстоянием (smoothstep на радиус 0.55 — почти весь экран).
     ===================================================================== */
  vec2 mp = vec2(u_mouse.x * aspect, u_mouse.y);
  vec2 mv = vec2(u_mouseVel.x * aspect, u_mouseVel.y); // скорость в aspect-space
  float speed = length(mv);

  q = swirl(q, mp, (2.6 + speed * 1.4) * u_mouseActive, 0.60);
  q = swirl(q, mp, -1.2 * u_mouseActive, 0.95); // встречный дальний завиток

  // Advection: сносим координаты ПРОТИВ движения (текстура как бы
  // «остаётся тянуться» за курсором) в зоне огромного радиуса влияния.
  {
    vec2 dm = q - mp;
    float dmd = length(dm);
    float infl = smoothstep(0.55, 0.0, dmd) * u_mouseActive;
    q -= mv * infl * 0.16;
    // плюс лёгкое «выдавливание» смолы перед курсором, как ложкой
    q += normalize(dm + vec2(1e-4)) * infl * min(speed, 1.2) * 0.035;
  }

  /* =====================================================================
     3. TRAIL SMEARING — старые позиции курсора продолжают «тянуть» смолу.
        Каждое звено истории даёт своё завихрение + адvection по направлению
        к следующему (более свежему) звену — след превращается в мазок.
     ===================================================================== */
  for (int i = 0; i < TRAIL_LEN; i++) {
    vec3 tr = u_trail[i];
    if (tr.z <= 0.003) continue;
    vec2 tp = vec2(tr.x * aspect, tr.y);
    // чередуем направление завитка — получается «змейка», а не прямая борозда
    float dirSign = mod(float(i), 2.0) < 0.5 ? 1.0 : -1.0;
    q = swirl(q, tp, dirSign * 1.5 * tr.z * u_mouseActive, 0.34);
    // адvection следа: тянем координаты вдоль самого следа (tp -> предыдущая точка)
    int j = i - 1;
    if (j >= 0) {
      vec3 prev = u_trail[j];
      if (prev.z > 0.003) {
        vec2 seg = vec2((prev.x - tr.x) * aspect, prev.y - tr.y);
        float segLen = length(seg);
        if (segLen > 1e-4) {
          vec2 dp = q - tp;
          float fall = smoothstep(0.30, 0.0, length(dp));
          q -= (seg / segLen) * fall * tr.z * min(segLen * 9.0, 1.0) * u_mouseActive * 0.10;
        }
      }
    }
  }

  /* =====================================================================
     4. МЕТАБЛЛЫ — капли пигмента. Позиции считаются на CPU (со своей
        инерцией и притяжением к курсору), здесь только поле + смешивание.
     ===================================================================== */
  float parallaxBlob = u_scroll * 0.14; // параллакс пигментов от скролла
  float field[MAX_BLOBS];
  field[0] = 0.0; // индекс 0 зарезервирован под базовый цвет смолы

  for (int i = 1; i < MAX_BLOBS; i++) {
    if (float(i) > u_pigmentCount) break;
    vec4 b = u_blobs[i];
    vec2 bc = vec2(b.x * aspect, b.y - parallaxBlob);
    vec2 d = q - bc;
    // Классическое поле метаболла: r^2 / dist^2
    field[i] = (b.z * b.z * aspect * aspect) / max(dot(d, d), 1e-4);
  }

  // Смешивание цветов: u_blur управляет плавностью границы.
  float softness = mix(0.55, 2.2, clamp(u_blur, 0.0, 1.0));
  vec3 col = u_colors[0];
  float totalWeight = 1.0;

  for (int i = 1; i < MAX_BLOBS; i++) {
    if (float(i) > u_pigmentCount) break;
    int ci = int(u_blobs[i].w);
    // Нелинейная нормализация поля -> «плотные ядра, лёгкие шлейфы»
    float wgt = pow(clamp(field[i], 0.0, 8.0) / 8.0, softness) * inten;
    wgt = min(wgt, 1.6); // один blob не должен «съедать» остальные
    col += u_colors[ci] * wgt;
    totalWeight += wgt;
  }
  col /= max(totalWeight, 1.0);

  // --- Прожилки: высокочастотный noise поверх — эффект «мраморности» ---
  float veins = fbm(q * 5.5 + t * 0.22) * 0.5 + 0.5;
  float veinMask = smoothstep(0.58, 0.98, veins) * 0.20 * inten;
  col += veinMask * (u_colors[1] - col);

  /* =====================================================================
     5. SPARKLES — glitter-слой («блестки со дна»).
        Клеточный шум fract(hash) порождает мелкие частицы; они видны
        только рядом с курсором: u_mouseActive * exp(-dist^2/R^2)
        работает как «прожектор», поднимающий блёстки из глубины.
        Вспышка пульсирует во времени — частицы мерцают.
     ===================================================================== */
  {
    vec2 sp = q * 42.0 + curlNoise(q * 6.0 + t * 0.3) * 2.5; // частицы слегка плывут
    vec2 cell = floor(sp);
    vec2 f = fract(sp) - 0.5;
    float rnd = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
    // редкие, но яркие частицы
    float present = step(0.86, rnd);
    // позиция блёстки внутри ячейки (детерминированный оффсет)
    vec2 off = vec2(
      fract(rnd * 137.31), fract(rnd * 311.7)
    ) - 0.5;
    float dot2 = length(f - off);
    float twinkle = 0.55 + 0.45 * sin(t * 6.0 + rnd * 40.0);
    float grain = present * smoothstep(0.16, 0.0, dot2) * twinkle;
    // «подсветка» только вблизи траектории курсора
    float mdAll = distance(q, mp);
    float lift = u_mouseActive * exp(-mdAll * mdAll / (0.30 * 0.30));
    vec3 sparkleCol = mix(u_colors[1], vec3(1.0, 0.84, 0.0), 0.65); // золото
    col += grain * lift * 1.15 * sparkleCol;
    // серебряная искристая пыль чуть шире золотого ядра
    float silver = present * smoothstep(0.10, 0.0, dot2) * (0.5 + 0.5 * twinkle);
    col += silver * u_mouseActive * exp(-mdAll * mdAll / (0.45 * 0.45)) * 0.35
         * vec3(0.78, 0.80, 0.85);
  }

  // --- Свечение смолы изнутри вокруг курсора (подогреваем движение) ---
  float md = distance(p, mp);
  float glow = exp(-md * md / (0.20 * 0.20)) * u_mouseActive;
  col += glow * (0.10 + min(speed, 1.0) * 0.12) * mix(u_colors[1], u_colors[3], 0.5);

  // --- Лёгкий dither против бандинга градиентов ---
  float grain2 = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  col += grain2;

  // --- Виньетка для глубины ---
  float vig = smoothstep(1.25, 0.35, length(v_uv - 0.5) * 1.6);
  col *= mix(0.82, 1.0, vig);

  gl_FragColor = vec4(col, 1.0);
}
`;
