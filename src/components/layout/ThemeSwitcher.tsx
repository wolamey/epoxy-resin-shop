"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Palette } from "lucide-react";
import { THEME_LIST } from "@/lib/themes";
import { useTheme } from "@/hooks/useTheme";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

/**
 * Переключатель цветовых тем: кнопка-палитра открывает панель
 * со всеми доступными темами; выбор сохраняется в localStorage.
 */
export function ThemeSwitcher({ className }: { className?: string }) {
  const { themeId, setTheme } = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <div className={cn("relative", className)}>
      <Button
        variant="outline"
        size="sm"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Palette className="h-4 w-4" />
        <span className="hidden sm:inline">Тема</span>
      </Button>

      <AnimatePresence>
        {open && (
          <>
            {/* Клик вне панели закрывает её */}
            <button
              aria-label="Закрыть меню тем"
              className="fixed inset-0 z-40 cursor-default"
              onClick={() => setOpen(false)}
            />
            <motion.div
              role="menu"
              initial={{ opacity: 0, y: -8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="absolute right-0 z-50 mt-2 w-72 rounded-2xl border border-border bg-card p-2 text-card-foreground shadow-lg"
            >
              <p className="px-3 py-2 font-heading text-xs uppercase tracking-widest text-muted-foreground">
                Палитры смолы
              </p>
              <ul className="max-h-80 overflow-y-auto">
                {THEME_LIST.map((theme) => {
                  const active = theme.id === themeId;
                  return (
                    <li key={theme.id}>
                      <button
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => {
                          setTheme(theme.id);
                          setOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors",
                          "hover:bg-muted cursor-pointer",
                          active && "bg-muted",
                        )}
                      >
                        <span className="flex -space-x-1">
                          {theme.swatches.map((color) => (
                            <span
                              key={color}
                              className="h-4 w-4 rounded-full border border-border"
                              style={{ backgroundColor: color }}
                            />
                          ))}
                        </span>
                        <span className="flex-1">
                          <span className="block text-sm font-medium">
                            {theme.name}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {theme.description}
                          </span>
                        </span>
                        {active && (
                          <Check className="h-4 w-4 shrink-0 text-primary" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
