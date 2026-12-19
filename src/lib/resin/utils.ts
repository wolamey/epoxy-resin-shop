/**
 * Утилиты для <ResinBackground />:
 *  - конвертация hex-палитр тем в vec3-массивы для шейдера,
 *  - lerp цветов (плавная смена палитры при переключении темы),
 *  - автоопределение «слабых» устройств.
 */

import { RESIN_MAX_PIGMENTS } from "@/lib/themes";

/** Разложить "#rrggbb" в [r, g, b] в диапазоне 0..1. */
export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const int = parseInt(full, 16);
  return [
    ((int >> 16) & 255) / 255,
    ((int >> 8) & 255) / 255,
    (int & 255) / 255,
  ];
}

/**
 * Палитра темы → плоский массив RGB (0..1) фиксированной длины MAX_BLOBS*3.
 * Недостающие цвета дублируют последний (шейдер всё равно читает только
 * u_pigmentCount пигментов).
 */
export function resinPaletteToFloats(colors: string[]): Float32Array {
  const out = new Float32Array(RESIN_MAX_PIGMENTS * 3);
  let last: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < RESIN_MAX_PIGMENTS; i++) {
    const rgb = colors[i] ? hexToRgb(colors[i]) : last;
    last = rgb;
    out[i * 3] = rgb[0];
    out[i * 3 + 1] = rgb[1];
    out[i * 3 + 2] = rgb[2];
  }
  return out;
}

/** Линейная интерполяция двух float-палитр (результат — новый массив). */
export function lerpPalette(
  a: Float32Array,
  b: Float32Array,
  t: number,
): Float32Array {
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) {
    out[i] = a[i] + (b[i] - a[i]) * t;
  }
  return out;
}

/** In-place lerp: плавно тянет `current` к `target` (коэффициент 0..1 на кадр). */
export function lerpPaletteInPlace(
  current: Float32Array,
  target: Float32Array,
  alpha: number,
): void {
  for (let i = 0; i < current.length; i++) {
    current[i] += (target[i] - current[i]) * alpha;
  }
}

/**
 * Эвристика «слабого устройства»: мало ядер CPU и узкий экран,
 * либо экономия заряда. В этом случае включаем упрощённый режим
 * (меньше пигментов, ниже разрешение рендера).
 */
export function isLowPowerDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const cores = navigator.hardwareConcurrency ?? 4;
  const narrow =
    typeof window !== "undefined" && window.innerWidth < 768;
  return cores <= 4 && narrow;
}

/** WebGL доступен? (сразу освобождаем проверочный контекст). */
export function isWebGLAvailable(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl =
      (canvas.getContext("webgl") ??
        canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (!gl) return false;
    const lose = gl.getExtension("WEBGL_lose_context");
    lose?.loseContext();
    return true;
  } catch {
    return false;
  }
}
