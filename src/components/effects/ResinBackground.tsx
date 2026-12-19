"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "@/hooks/useTheme";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { getTheme, RESIN_MAX_PIGMENTS } from "@/lib/themes";
import {
  isLowPowerDevice,
  isWebGLAvailable,
  lerpPaletteInPlace,
  resinPaletteToFloats,
} from "@/lib/resin/utils";
import {
  RESIN_FRAGMENT_SHADER,
  RESIN_VERTEX_SHADER,
} from "@/lib/resin/shaders";

/* -------------------------------------------------------------------------- */
/*  Публичный API компонента                                                   */
/* -------------------------------------------------------------------------- */

export interface ResinSettings {
  /** Насыщенность разводов (0..2) */
  intensity: number;
  /** Скорость течения смолы (0..3) */
  speed: number;
  /** Мягкость границ пигментов (0..1) */
  blur: number;
  /** Количество активных капель-пигментов (1..5) */
  pigmentCount: number;
}

export const DEFAULT_RESIN_SETTINGS: ResinSettings = {
  intensity: 1.0,
  speed: 1.0,
  blur: 0.65,
  pigmentCount: 5,
};

interface ResinBackgroundProps {
  /** Переопределение настроек (для демо-страницы со слайдерами). */
  settings?: Partial<ResinSettings>;
  /** Принудительно включить упрощённый режим (низкое разрешение рендера). */
  forceSimple?: boolean;
  /** Колбэк с текущим FPS (для debug-оверлея). Вызывается ~2 раза в секунду. */
  onFps?: (fps: number) => void;
}

/** Данные одной капли-метаболла. */
interface Blob {
  x: number; // uv 0..1
  y: number;
  vx: number; // скорость (uv/сек) — для инерции и «растяжения за курсором»
  vy: number;
  baseRadius: number; // радиус покоя (uv по высоте)
  radius: number; // текущий радиус (растёт при «размешивании»)
  colorIndex: number; // индекс пигмента в палитре (1..5)
  phase: number; // индивидуальная фаза дрейфа
}

const BLOB_COUNT = RESIN_MAX_PIGMENTS - 1; // 5 пигментов + база

/** Ограничить значение симметричным порогом (анти-выбросы скорости). */
function clampUnit(v: number, limit: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(-limit, Math.min(limit, v));
}

/* -------------------------------------------------------------------------- */
/*  WebGL-хелперы                                                              */
/* -------------------------------------------------------------------------- */

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error("[ResinBackground] shader:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/* -------------------------------------------------------------------------- */
/*  Компонент                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * <ResinBackground /> — интерактивный WebGL-фон «эпоксидная смола с пигментами».
 *
 * Архитектура:
 *  - position:fixed контейнер на весь viewport, pointer-events:none;
 *    сам canvas ловит pointer-события через window-слушатели (не блокирует UI);
 *  - фрагментный шейдер рисует смолу процедурно (см. shaders.ts);
 *  - позиции метаболлов считаются на CPU: медленный дрейф + притяжение
 *    к курсору («pigments stretch & follow the cursor»), завихрение — в шейдере;
 *  - «след» — история позиций мыши с экспоненциальным затуханием;
 *  - скролл → параллакс слоёв (u_scroll);
 *  - смена темы → плавный lerp палитры (не резкая замена);
 *  - слабые устройства → пониженное разрешение рендера;
 *  - prefers-reduced-motion → один статичный кадр без анимации.
 */
export function ResinBackground({
  settings,
  forceSimple = false,
  onFps,
}: ResinBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { themeId } = useTheme();
  const reducedMotion = usePrefersReducedMotion();

  // Настройки держим в ref — чтобы не пересоздавать GL-контекст на каждый
  // movement слайдера: rAF читает актуальные значения из ref.
  const merged: ResinSettings = { ...DEFAULT_RESIN_SETTINGS, ...settings };
  const settingsRef = useRef<ResinSettings>(merged);
  settingsRef.current = merged;

  // Колбэк FPS — тоже через ref (стабильность для эффекта инициализации).
  const onFpsRef = useRef(onFps);
  onFpsRef.current = onFps;

  // Тема тоже через ref (меняется редко, но без пересоздания контекста).
  const targetPaletteRef = useRef<Float32Array>(
    resinPaletteToFloats(getTheme(themeId).resinColors),
  );
  useEffect(() => {
    targetPaletteRef.current = resinPaletteToFloats(
      getTheme(themeId).resinColors,
    );
  }, [themeId]);

  // Fallback-флаг: если WebGL недоступен, включаем CSS-градиент.
  // Используем ref + прямое управление стилями, чтобы не перерисовывать React
  // и не пересоздавать GL-контекст (useEffect зависит только от reducedMotion).
  const fallbackRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const enableFallback = () => {
    if (fallbackRef.current) return;
    fallbackRef.current = true;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (canvas) canvas.style.display = "none";
    // Проявляем CSS-градиент ЧИСЛОМ (1), как и начальный inline-style
    // `opacity: 0` — React сериализует оба в "0"/"1", без расхождений
    // вида 0 vs "0" при hydration.
    if (container) {
      container.dataset.fallback = "true";
      container.style.opacity = String(1);
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!isWebGLAvailable()) {
      enableFallback();
      return;
    }

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false, // полноэкранный quad, AA не нужен
      depth: false,
      powerPreference: "low-power",
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      enableFallback();
      return;
    }

    /* ----------------------------- program -------------------------------- */
    const vs = compileShader(gl, gl.VERTEX_SHADER, RESIN_VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, RESIN_FRAGMENT_SHADER);
    const program = gl.createProgram();
    if (!vs || !fs || !program) {
      enableFallback();
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error("[ResinBackground] link:", gl.getProgramInfoLog(program));
      enableFallback();
      return;
    }
    gl.useProgram(program);

    /* ------------------------- fullscreen quad ---------------------------- */
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      // Два треугольника, покрывающие clip-space [-1,1]^2
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const aPosition = gl.getAttribLocation(program, "a_position");
    gl.enableVertexAttribArray(aPosition);
    gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);

    /* ------------------------------ uniforms ------------------------------ */
    const u = {
      resolution: gl.getUniformLocation(program, "u_resolution"),
      time: gl.getUniformLocation(program, "u_time"),
      scroll: gl.getUniformLocation(program, "u_scroll"),
      mouse: gl.getUniformLocation(program, "u_mouse"),
      mouseVel: gl.getUniformLocation(program, "u_mouseVel"),
      mouseActive: gl.getUniformLocation(program, "u_mouseActive"),
      // цвета/капли — отдельные uniform'ы (u_color0..5 / u_blob0..5):
      // GLSL ES 1.0 запрещает динамическую индексацию массивов uniforms
      colors: [0, 1, 2, 3, 4, 5].map((i) =>
        gl.getUniformLocation(program, `u_color${i}`),
      ) as WebGLUniformLocation[],
      blobs: [0, 1, 2, 3, 4, 5].map((i) =>
        gl.getUniformLocation(program, `u_blob${i}`),
      ) as WebGLUniformLocation[],
      intensity: gl.getUniformLocation(program, "u_intensity"),
      blur: gl.getUniformLocation(program, "u_blur"),
      pigmentCount: gl.getUniformLocation(program, "u_pigmentCount"),
      trail: gl.getUniformLocation(program, "u_trail[0]"),
    };

    /* --------------------------- состояние -------------------------------- */
    const lowPower = isLowPowerDevice() || forceSimple;
    // На слабых устройствах ограничиваем число пигментов (меньше циклов в шейдере)
    const effectivePigments = lowPower
      ? Math.min(3, DEFAULT_RESIN_SETTINGS.pigmentCount)
      : BLOB_COUNT;

    // Текущая (интерполированная) палитра — стартуем сразу с целевой,
    // чтобы при первом рендере не было «чёрной вспышки».
    const currentPalette = new Float32Array(targetPaletteRef.current);

    // metaball-капли: случайные стартовые позиции, радиусы и фазы
    const blobs: Blob[] = Array.from({ length: BLOB_COUNT }, (_, i) => ({
      x: 0.15 + Math.random() * 0.7,
      y: 0.15 + Math.random() * 0.7,
      vx: 0,
      vy: 0,
      baseRadius: 0.14 + Math.random() * 0.16,
      radius: 0.18,
      colorIndex: i + 1,
      phase: Math.random() * Math.PI * 2,
    }));

    // Мышь: сырая позиция + сглаженная (инерция -> пигменты «тянутся» за курсором)
    const mouse = {
      rawX: 0.5,
      rawY: 0.5,
      x: 0.5,
      y: 0.5,
      vx: 0, // мгновенная скорость (uv/сек) — из сырых координат
      vy: 0,
      svx: 0, // СГЛАЖЕННАЯ скорость — именно она «движет» адvection в шейдере,
      svy: 0, // поэтому «мазок» продолжает тянуться и после остановки курсора
      active: 0, // плавно 0..1
      inside: false,
    };

    // История позиций курсора для «следа» (u_trail в шейдере).
    // Кольцевой буфер: индекс 0 — самый свежий сэмпл; веса стареют МЕДЛЕННО,
    // так что старые позиции долго продолжают «тянуть» смолу (trail smearing).
    const TRAIL_LEN = 12;
    const trailData = new Float32Array(TRAIL_LEN * 3);
    let lastTrailTs = 0;
    let mxPrev = 0.5;
    let myPrev = 0.5;
    // предыдущие СЫРЫЕ позиции — для расчёта мгновенной скорости курсора
    let mxPrevRaw = 0.5;
    let myPrevRaw = 0.5;

    let scrollNorm = 0; // скролл в «экранах»
    let cssW = 1;
    let cssH = 1;
    let animTime = 0; // собственные часы анимации (масштабируются speed)
    let raf = 0;
    let lastTs = 0;
    let frames = 0;
    let fpsAccum = 0;

    /* ------------------------- resize / DPR ------------------------------- */
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2); // ограничение DPR
      cssW = window.innerWidth;
      cssH = window.innerHeight;
      // На слабых устройствах рендерим в 0.75 масштаба — экономия fill-rate
      const scale = lowPower ? 0.75 : 1;
      canvas.width = Math.max(1, Math.floor(cssW * dpr * scale));
      canvas.height = Math.max(1, Math.floor(cssH * dpr * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();

    /* --------------------------- события ---------------------------------- */
    const onPointerMove = (e: PointerEvent) => {
      mouse.rawX = e.clientX / cssW;
      // uv.y: сверху вниз совпадает с gl_Position.y после нашей трансформации
      // (вершинный шейдер даёт v_uv = pos*0.5+0.5, y растёт вверх),
      // поэтому инвертируем экранную координату.
      mouse.rawY = 1 - e.clientY / cssH;
      mouse.inside = true;
    };
    const onPointerLeave = () => {
      mouse.inside = false;
    };
    const onTouchMove = (e: TouchEvent) => {
      const touch = e.touches[0];
      if (!touch) return;
      mouse.rawX = touch.clientX / cssW;
      mouse.rawY = 1 - touch.clientY / cssH;
      mouse.inside = true;
    };
    const onScroll = () => {
      scrollNorm = window.scrollY / Math.max(1, cssH);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave);
    document.addEventListener("mouseleave", onPointerLeave);
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onPointerLeave, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", resize);

    /* ------------------------------ цикл ---------------------------------- */
    // Плоские буферы загрузки: палитра vec3*6 и капли vec4*6.
    const colorData = new Float32Array(RESIN_MAX_PIGMENTS * 3);
    const blobData = new Float32Array(RESIN_MAX_PIGMENTS * 4);

    const step = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000 || 0.016, 0.05); // delta time, сек
      lastTs = now;

      const s = settingsRef.current;
      animTime += dt * s.speed;

      /* --- FPS (для debug-оверлея) --- */
      frames++;
      fpsAccum += dt;
      if (fpsAccum >= 0.5) {
        onFpsRef.current?.(Math.round(frames / fpsAccum));
        frames = 0;
        fpsAccum = 0;
      }

      /* --- Мышь: экспоненциальное сглаживание = инерционный «след» --- */
      const smoothing = 1 - Math.pow(0.0001, dt); // быстро, но с хвостом
      mouse.x += (mouse.rawX - mouse.x) * smoothing * 0.35;
      mouse.y += (mouse.rawY - mouse.y) * smoothing * 0.35;

      // Мгновенная скорость — из СЫРЫХ координат (не из сглаженных, иначе
      // адvection запаздывал бы и был бы вялым). Ограничиваем выбросы.
      const rawVx = (mouse.rawX - mxPrevRaw) / dt;
      const rawVy = (mouse.rawY - myPrevRaw) / dt;
      mxPrevRaw = mouse.rawX;
      myPrevRaw = mouse.rawY;
      mouse.vx = clampUnit(rawVx, 4);
      mouse.vy = clampUnit(rawVy, 4);

      // Сглаженная скорость: тяжёлый low-pass (~0.6с) — после того как курсор
      // остановился/ушёл, «мазок» ещё долго дотекает (persistent smearing).
      const velLerp = 1 - Math.exp(-dt * 1.8);
      mouse.svx += (mouse.vx - mouse.svx) * velLerp;
      mouse.svy += (mouse.vy - mouse.svy) * velLerp;

      const activeTarget = mouse.inside ? 1 : 0;
      mouse.active += (activeTarget - mouse.active) * Math.min(dt * 2.5, 1);

      /* --- Trail: новые точки истории раз в ~45мс, старые тают МЕДЛЕННО --- */
      const moved = Math.hypot(mouse.x - mxPrev, mouse.y - myPrev);
      mxPrev = mouse.x;
      myPrev = mouse.y;
      if (now - lastTrailTs > 45 && moved > 0.003) {
        lastTrailTs = now;
        // Сдвигаем историю назад, новая точка — самая «свежая» с весом 1
        for (let i = TRAIL_LEN - 1; i > 0; i--) {
          trailData[i * 3] = trailData[(i - 1) * 3];
          trailData[i * 3 + 1] = trailData[(i - 1) * 3 + 1];
          // 0.94 вместо 0.72: звенья живут ~полсекунды и продолжают тянуть смолу
          trailData[i * 3 + 2] = trailData[(i - 1) * 3 + 2] * 0.94;
        }
        trailData[0] = mouse.x;
        trailData[1] = mouse.y;
        trailData[2] = 1;
      } else {
        // Между сэмплами просто гасим веса — очень медленно (τ ≈ 1.4с),
        // поэтому след не «гаснет», а смазывается в длинный мазок
        const fade = Math.pow(0.48, dt);
        for (let i = 0; i < TRAIL_LEN; i++) trailData[i * 3 + 2] *= fade;
      }

      /* --- Плавный lerp палитры при смене темы --- */
      lerpPaletteInPlace(currentPalette, targetPaletteRef.current, Math.min(dt * 2.2, 1));

      /* --- Движение капель: сильный дрейф (idle) + мощное притяжение к курсору --- */
      const mx = mouse.rawX;
      const my = mouse.rawY;
      // величина сглаженной скорости — «сила размешивания»
      const stirPower = Math.min(Math.hypot(mouse.svx, mouse.svy), 3);
      for (let i = 0; i < blobs.length; i++) {
        const b = blobs[i];
        // Органичный дрейф: две частоты синусов с индивидуальной фазой.
        // Амплитуды увеличены — смола «дышит» и без мыши.
        const driftX =
          Math.cos(animTime * 0.17 + b.phase + i) * 0.05 +
          Math.sin(animTime * 0.061 + b.phase * 2.0) * 0.03;
        const driftY =
          Math.sin(animTime * 0.14 + b.phase * 1.7 - i) * 0.045 +
          Math.cos(animTime * 0.053 + b.phase) * 0.028;

        // Притяжение к курсору: радиус влияния — полэкрана (огромный).
        const dx = mx - b.x;
        const dy = my - b.y;
        const dist = Math.hypot(dx, dy) + 1e-4;
        const pull =
          mouse.active * (0.9 + stirPower * 1.6) / (dist * dist + 0.05);
        b.vx += (dx / dist) * pull * dt;
        b.vy += (dy / dist) * pull * dt;

        // Тангенциальная составляющая -> капли закручиваются вокруг курсора
        b.vx += (-dy / dist) * pull * dt * 0.9;
        b.vy += (dx / dist) * pull * dt * 0.9;

        // Адvection на CPU: капли немного сносятся по вектору движения мыши —
        // они «тянутся» за курсором даже после его остановки (svx тает медленно)
        b.vx += mouse.svx * 0.5 * mouse.active * dt;
        b.vy += mouse.svy * 0.5 * mouse.active * dt;

        // Дрейф как внешняя сила
        b.vx += driftX * dt * s.speed;
        b.vy += driftY * dt * s.speed;

        // Затухание (смола вязкая)
        const damping = Math.pow(0.35, dt);
        b.vx *= damping;
        b.vy *= damping;

        b.x += b.vx * dt;
        b.y += b.vy * dt;

        // Мягкие границы экрана (bounce)
        if (b.x < 0.02) { b.x = 0.02; b.vx = Math.abs(b.vx) * 0.6; }
        if (b.x > 0.98) { b.x = 0.98; b.vx = -Math.abs(b.vx) * 0.6; }
        if (b.y < 0.02) { b.y = 0.02; b.vy = Math.abs(b.vy) * 0.6; }
        if (b.y > 0.98) { b.y = 0.98; b.vy = -Math.abs(b.vy) * 0.6; }

        // Радиус «дышит» сильнее + растёт при размешивании рядом с курсором
        const breathe = 1 + Math.sin(animTime * 0.45 + b.phase) * 0.2;
        const stir =
          mouse.active * Math.exp(-dist * dist / 0.22) * (0.3 + stirPower * 0.25);
        b.radius = (b.baseRadius + stir) * breathe;
      }

      /* --- upload uniforms --- */
      gl.uniform2f(u.resolution, cssW, cssH);
      gl.uniform1f(u.time, animTime);
      gl.uniform1f(u.scroll, scrollNorm);
      gl.uniform2f(u.mouse, mouse.x, mouse.y);
      // Сглаженная скорость: адvection «догорает» после остановки курсора
      gl.uniform2f(u.mouseVel, mouse.svx, mouse.svy);
      gl.uniform1f(u.mouseActive, mouse.active);
      // Палитра: по одному vec3 на uniform (без массивов — см. shaders.ts)
      colorData.set(currentPalette);
      for (let i = 0; i < RESIN_MAX_PIGMENTS; i++) {
        gl.uniform3fv(u.colors[i], colorData.subarray(i * 3, i * 3 + 3));
      }
      gl.uniform1f(u.intensity, s.intensity);
      gl.uniform1f(u.blur, s.blur);
      gl.uniform1f(
        u.pigmentCount,
        Math.min(s.pigmentCount, effectivePigments),
      );
      gl.uniform3fv(u.trail, trailData);

      blobData.fill(0);
      for (let i = 0; i < blobs.length; i++) {
        const b = blobs[i];
        const o = i * 4;
        blobData[o] = b.x;
        blobData[o + 1] = b.y;
        blobData[o + 2] = b.radius;
        blobData[o + 3] = b.colorIndex;
      }
      for (let i = 0; i < RESIN_MAX_PIGMENTS; i++) {
        gl.uniform4fv(u.blobs[i], blobData.subarray(i * 4, i * 4 + 4));
      }

      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (!reducedMotion) {
        raf = requestAnimationFrame(step);
      }
    };

    // Lazy-init: первый кадр на следующем rAF после mount
    lastTs = performance.now();
    raf = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("mouseleave", onPointerLeave);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onPointerLeave);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", resize);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buffer);
      // Освобождаем контекст принудительно (важно для мобильных)
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
    // Пересоздаём контекст только при смене reducedMotion / forceSimple.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion, forceSimple]);

  /* ------------------------------ fallback -------------------------------- */
  // CSS-градиент по палитре текущей темы — показывается через data-fallback,
  // если WebGL недоступен (см. enableFallback).
  const theme = getTheme(themeId);
  const gradient = `radial-gradient(120% 90% at 20% 20%, ${theme.resinColors[1]} 0%, transparent 55%),
     radial-gradient(100% 80% at 80% 60%, ${theme.resinColors[2]} 0%, transparent 50%),
     radial-gradient(90% 90% at 50% 100%, ${theme.resinColors[3]} 0%, transparent 60%),
     ${theme.resinColors[0]}`;

  return (
    <div
      ref={containerRef}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0"
      style={{
        background: gradient,
        opacity: 0,
        transition: "opacity 0.6s ease, background 0.6s ease",
      }}
      // data-fallback="true" -> контейнер проявляет градиент (см. globals.css)
    >
      <canvas ref={canvasRef} className="h-full w-full" />
    </div>
  );
}

export default ResinBackground;
