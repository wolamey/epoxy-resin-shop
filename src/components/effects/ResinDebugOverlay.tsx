"use client";

import { useEffect, useState } from "react";
import { useTheme } from "@/hooks/useTheme";
import type { ResinSettings } from "@/components/effects/ResinBackground";
import { isLowPowerDevice } from "@/lib/resin/utils";

/**
 * Debug-оверлей для <ResinBackground />.
 * Включается/выключается клавишей **D**. Показывает FPS, активную тему,
 * текущие настройки смолы и режим качества.
 */
export function ResinDebugOverlay({
  fps,
  settings,
}: {
  fps: number;
  settings: ResinSettings;
}) {
  const [visible, setVisible] = useState(false);
  const { themeId } = useTheme();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Игнорируем набор в полях ввода
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "KeyD") setVisible((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!visible) return null;

  const rows: Array<[string, string]> = [
    ["FPS", String(fps)],
    ["theme", themeId],
    ["intensity", settings.intensity.toFixed(2)],
    ["speed", settings.speed.toFixed(2)],
    ["blur", settings.blur.toFixed(2)],
    ["pigments", String(settings.pigmentCount)],
    ["quality", isLowPowerDevice() ? "simple (low-power)" : "full"],
  ];

  return (
    <div className="pointer-events-none fixed bottom-4 left-4 z-50 rounded-lg border border-white/10 bg-black/70 p-3 font-mono text-[11px] leading-relaxed text-emerald-300 backdrop-blur-sm">
      <div className="mb-1 text-white/60">RESIN DEBUG — press D to hide</div>
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-6">
          <span className="text-white/50">{k}</span>
          <span>{v}</span>
        </div>
      ))}
    </div>
  );
}

export default ResinDebugOverlay;
