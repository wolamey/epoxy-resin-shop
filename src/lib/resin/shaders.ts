/**
 * GLSL-шейдеры для <ResinBackground />.
 *
 * Подход (ВАРИАНТ A): полноэкранный квад + фрагментный шейдер, в котором
 * «смола» рисуется процедурно:
 *  - до 6 метаболлов (капель пигмента) — их позиции считаются на CPU и
 *    приходят как uniform'ы u_blobs[6] (xy = позиция, z = радиус, w = индекс цвета);
 *  - поле метаболлов размывается органичным simplex noise (domain warping),
 *    что даёт эффект растёкшихся разводов;
 *  - курсор создаёт завихрение (swirl) вокруг себя, а «след» с затуханием
 *    обеспечивается history-буфером позиций мыши (передается вторым swirl-источником
 *    через u_mouse при малой инерции — см. компонент);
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

/** Фрагментный шейдер смолы. */
export const RESIN_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

#define MAX_BLOBS 6

uniform vec2  u_resolution;   // размер canvas в CSS-пикселях
uniform float u_time;         // время анимации (секунды, масштабируется speed)
uniform float u_scroll;       // нормализованный скролл страницы (в экранах)
uniform vec2  u_mouse;        // сглаженная позиция курсора в uv
uniform float u_mouseActive;  // 1 когда курсор «в кадре», плавно гаснет при уходе
#define TRAIL_LEN 8
uniform vec3  u_trail[TRAIL_LEN]; // история курсора: xy — uv, z — вес (затухание)
uniform vec3  u_colors[MAX_BLOBS]; // [0] — база смолы, [1..5] — пигменты
uniform vec4  u_blobs[MAX_BLOBS];  // xy — центр (uv), z — радиус, w — индекс цвета
uniform float u_intensity;    // ~0..2 — насыщенность/резкость разводов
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
// Завихрение вокруг точки (swirl): крутим окрестность курсора по касательной.
// Сила затухает gaussian-ом с расстоянием -> выглядит как воронка в смоле.
// ---------------------------------------------------------------------------
vec2 swirl(vec2 p, vec2 center, float strength, float radius) {
  vec2 d = p - center;
  float falloff = exp(-dot(d, d) / (radius * radius));
  float angle = strength * falloff;
  float c = cos(angle), s = sin(angle);
  return center + vec2(d.x * c - d.y * s, d.x * s + d.y * c);
}

void main() {
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  // Координаты с компенсацией аспекта — капли остаются круглыми
  vec2 p = vec2(v_uv.x * aspect, v_uv.y);

  // --- Параллакс от скролла: базовый слой и пигменты едут с разной скоростью ---
  float parallaxBase = u_scroll * 0.06;
  float parallaxBlob = u_scroll * 0.14;

  // --- Domain warping: «жидкость» медленно дышит сама по себе ---
  float t = u_time;
  vec2 warp = vec2(
    snoise(p * 1.6 + vec2(0.0, t * 0.11)),
    snoise(p * 1.6 + vec2(5.2, t * 0.09 + parallaxBase))
  );
  vec2 q = p + warp * 0.28 * mix(0.4, 1.0, clamp(u_intensity, 0.0, 2.0) * 0.5);

  // --- Курсор: двойное завихрение (воронка + встречный завиток дальше) ---
  vec2 mp = vec2(u_mouse.x * aspect, u_mouse.y);
  q = swirl(q, mp, 2.2 * u_mouseActive, 0.22);
  q = swirl(q, mp, -1.1 * u_mouseActive, 0.45);

  // --- След курсора: слабые завихрения по истории позиций (затухают) ---
  for (int i = 0; i < TRAIL_LEN; i++) {
    vec3 tr = u_trail[i];
    if (tr.z <= 0.003) continue;
    vec2 tp = vec2(tr.x * aspect, tr.y);
    // чередуем направление завитка — получается «змейка», а не прямая борозда
    float dirSign = mod(float(i), 2.0) < 0.5 ? 1.0 : -1.0;
    q = swirl(q, tp, dirSign * 0.9 * tr.z * u_mouseActive, 0.12);
  }

  // --- Поле метаболлов (капли пигмента) ---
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

  // --- Смешивание цветов ---
  // u_blur управляет плавностью границы: мягкий спад веса вместо чёткой капли.
  float softness = mix(0.55, 2.2, clamp(u_blur, 0.0, 1.0));
  vec3 col = u_colors[0];
  float totalWeight = 1.0;

  for (int i = 1; i < MAX_BLOBS; i++) {
    if (float(i) > u_pigmentCount) break;
    int ci = int(u_blobs[i].w);
    // Нелинейная нормализация поля -> «плотные ядра, лёгкие шлейфы»
    float wgt = pow(clamp(field[i], 0.0, 8.0) / 8.0, softness) * u_intensity;
    wgt = min(wgt, 1.6); // один blob не должен «съедать» остальные
    col += u_colors[ci] * wgt;
    totalWeight += wgt;
  }
  col /= max(totalWeight, 1.0);

  // --- Прожилки: высокочастотный noise поверх — эффект «мраморности» ---
  float veins = snoise(q * 7.0 + t * 0.15) * 0.5 + 0.5;
  float veinMask = smoothstep(0.62, 0.98, veins) * 0.16 * u_intensity;
  col += veinMask * (u_colors[1] - col);

  // --- Свечение смолы изнутри вокруг курсора ---
  float md = distance(p, mp);
  float glow = exp(-md * md / (0.16 * 0.16)) * u_mouseActive;
  col += glow * 0.10 * mix(u_colors[1], u_colors[3], 0.5);

  // --- Лёгкий dither против бандинга градиентов ---
  float grain = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  col += grain;

  // --- Виньетка для глубины ---
  float vig = smoothstep(1.25, 0.35, length(v_uv - 0.5) * 1.6);
  col *= mix(0.82, 1.0, vig);

  gl_FragColor = vec4(col, 1.0);
}
`;
