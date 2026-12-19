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
  colorIndex: number; // индекс в u_colors (1..5)
  phase: number; // индивидуальная фаза дрейфа
}

const BLOB_COUNT = RESIN_MAX_PIGMENTS - 1; // 5 пигментов + база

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
    if (container) container.dataset.fallback = "true";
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
      mouseActive: gl.getUniformLocation(program, "u_mouseActive"),
      colors: gl.getUniformLocation(program, "u_colors[0]"),
      blobs: gl.getUniformLocation(program, "u_blobs[0]"),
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
      active: 0, // плавно 0..1
      inside: false,
    };

    // История позиций курсора для «следа» с затуханием (u_trail в шейдере).
    // Кольцевой буфер: индекс 0 — самый свежий сэмпл; веса стареют со временем.
    const TRAIL_LEN = 8;
    const trailData = new Float32Array(TRAIL_LEN * 3);
    let lastTrailTs = 0;
    let mxPrev = 0.5;
    let myPrev = 0.5;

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
      const activeTarget = mouse.inside ? 1 : 0;
      mouse.active += (activeTarget - mouse.active) * Math.min(dt * 2.5, 1);

      /* --- Trail: новые точки истории раз в ~60мс, старые тают --- */
      const moved = Math.hypot(mouse.x - mxPrev, mouse.y - myPrev);
      mxPrev = mouse.x;
      myPrev = mouse.y;
      if (now - lastTrailTs > 60 && moved > 0.004) {
        lastTrailTs = now;
        // Сдвигаем историю назад, новая точка — самая «свежая» с весом 1
        for (let i = TRAIL_LEN - 1; i > 0; i--) {
          trailData[i * 3] = trailData[(i - 1) * 3];
          trailData[i * 3 + 1] = trailData[(i - 1) * 3 + 1];
          trailData[i * 3 + 2] = trailData[(i - 1) * 3 + 2] * 0.72;
        }
        trailData[0] = mouse.x;
        trailData[1] = mouse.y;
        trailData[2] = 1;
      } else {
        // Между сэмплами просто гасим веса — «след» тает плавно
        const fade = Math.pow(0.25, dt);
        for (let i = 0; i < TRAIL_LEN; i++) trailData[i * 3 + 2] *= fade;
      }

      /* --- Плавный lerp палитры при смене темы --- */
      lerpPaletteInPlace(currentPalette, targetPaletteRef.current, Math.min(dt * 2.2, 1));

      /* --- Движение капель: дрейф + притяжение к курсору --- */
      const mx = mouse.rawX;
      const my = mouse.rawY;
      for (let i = 0; i < blobs.length; i++) {
        const b = blobs[i];
        // Органичный дрейф: две частоты синусов с индивидуальной фазой
        const driftX =
          Math.cos(animTime * 0.11 + b.phase + i) * 0.018 +
          Math.sin(animTime * 0.047 + b.phase * 2.0) * 0.010;
        const driftY =
          Math.sin(animTime * 0.09 + b.phase * 1.7 - i) * 0.016 +
          Math.cos(animTime * 0.041 + b.phase) * 0.009;

        // Притяжение к курсору: чем ближе — тем сильнее «размешивание».
        const dx = mx - b.x;
        const dy = my - b.y;
        const dist = Math.hypot(dx, dy) + 1e-4;
        const pull = (mouse.active * 0.55) / (dist * dist + 0.08);
        b.vx += (dx / dist) * pull * dt;
        b.vy += (dy / dist) * pull * dt;

        // Тангенциальная составляющая -> капли закручиваются вокруг курсора
        b.vx += (-dy / dist) * pull * dt * 0.6;
        b.vy += (dx / dist) * pull * dt * 0.6;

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

        // Радиус «дышит» + увеличивается при размешивании рядом с курсором
        const breathe = 1 + Math.sin(animTime * 0.3 + b.phase) * 0.12;
        const stir = mouse.active * Math.exp(-dist * dist / 0.09) * 0.35;
        b.radius = (b.baseRadius + stir) * breathe;
      }

      /* --- upload uniforms --- */
      gl.uniform2f(u.resolution, cssW, cssH);
      gl.uniform1f(u.time, animTime);
      gl.uniform1f(u.scroll, scrollNorm);
      gl.uniform2f(u.mouse, mouse.x, mouse.y);
      gl.uniform1f(u.mouseActive, mouse.active);
      gl.uniform3fv(u.colors, currentPalette);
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
      gl.uniform4fv(u.blobs, blobData);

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
