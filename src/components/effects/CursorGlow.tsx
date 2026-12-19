"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "@/hooks/useTheme";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";

/**
 * <CursorGlow /> — мягкое «подсвечивающее» пятно, следующее за курсором.
 *
 * Реализация без WebGL: один fixed-элемент с radial-gradient и blend-mode
 * `screen` (для тёмных тем) / `multiply` (для светлых), поэтому он реально
 * «просвечивает» смолу изнутри. Движение — через rAF + lerp (плавный хвост),
 * transform'ом, без re-layout. pointer-events: none.
 */
export function CursorGlow() {
  const glowRef = useRef<HTMLDivElement>(null);
  const { theme } = useTheme();
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const el = glowRef.current;
    if (!el || reducedMotion) return;

    const target = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const pos = { ...target };
    let opacity = 0;
    // Последнее ЗАПИСАННОЕ в style значение opacity (число). Стартуем с 0 —
    // ровно как сериализует SSR inline-style `opacity: 0` ("0"). Это
    // исключает hydration-расхождение "0" vs "0.000": первый кадр ничего не
    // пишет, пока число реально не изменится.
    let lastOpacity = 0;
    let inside = false;
    let raf = 0;
    let last = performance.now();

    const onMove = (e: PointerEvent) => {
      target.x = e.clientX;
      target.y = e.clientY;
      inside = true;
    };
    const onLeave = () => {
      inside = false;
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("mouseleave", onLeave);
    window.addEventListener("blur", onLeave);

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      // Экспоненциальное сглаживание — независимое от FPS
      const k = 1 - Math.pow(0.0005, dt);
      pos.x += (target.x - pos.x) * k;
      pos.y += (target.y - pos.y) * k;

      const targetOpacity = inside ? 1 : 0;
      opacity += (targetOpacity - opacity) * Math.min(dt * 4, 1);

      el.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0) translate(-50%, -50%)`;
      // Hydration-safe: inline style на SSR сериализуется как "opacity:0"
      // (число). Присваиваем то же каноническое числовое значение — если бы
      // здесь писалась строка вида "0.000", React сравнивал бы style.opacity
      // "0" vs "0.000" и ругался. Пишем только при реальном изменении.
      const op = Math.round(opacity * 1000) / 1000;
      if (op !== lastOpacity) {
        lastOpacity = op;
        el.style.opacity = String(op);
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("mouseleave", onLeave);
      window.removeEventListener("blur", onLeave);
    };
  }, [reducedMotion]);

  const accent = theme.palette.accent;
  const primary = theme.palette.primary;

  return (
    <div
      ref={glowRef}
      aria-hidden
      className="pointer-events-none fixed left-0 top-0 z-[1] hidden h-72 w-72 rounded-full sm:block"
      style={{
        background: `radial-gradient(circle at center,
          ${accent}59 0%,
          ${primary}2e 35%,
          transparent 70%)`,
        filter: "blur(28px)",
        mixBlendMode: "soft-light",
        willChange: "transform, opacity",
        opacity: 0,
      }}
    />
  );
}

export default CursorGlow;
