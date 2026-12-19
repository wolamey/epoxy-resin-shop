"use client";

import { useEffect, useState } from "react";

/**
 * Хук отслеживания prefers-reduced-motion.
 * Возвращает true, если пользователь просит уменьшить анимацию —
 * в этом случае ResinBackground полностью останавливает rAF-цикл.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return reduced;
}
