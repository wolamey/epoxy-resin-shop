"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_THEME,
  getTheme,
  isThemeId,
  THEME_LIST,
  THEME_STORAGE_KEY,
  themeToCssVars,
  type Theme,
  type ThemeId,
} from "@/lib/themes";

interface ThemeContextValue {
  /** Текущий идентификатор темы */
  themeId: ThemeId;
  /** Полный объект текущей темы */
  theme: Theme;
  /** Явно выбранная тема (null — использована тема по умолчанию) */
  setTheme: (id: ThemeId) => void;
  /** Переключить на следующую тему из списка */
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Прочитать сохранённую тему из localStorage (только на клиенте). */
function readStoredTheme(): ThemeId {
  if (typeof window === "undefined") return DEFAULT_THEME;
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored && isThemeId(stored)) return stored;
  } catch {
    /* localStorage может быть недоступен (приватный режим) */
  }
  return DEFAULT_THEME;
}

/** Применить палитру темы к <html> через CSS-переменные. */
function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const vars = themeToCssVars(theme);
  for (const [name, value] of Object.entries(vars)) {
    root.style.setProperty(name, value);
  }
  root.dataset.theme = theme.id;
  // Подсказка для браузерных стилей (скроллбары, form controls)
  root.style.colorScheme =
    parseInt(theme.palette.background.slice(1, 3), 16) < 128 ? "dark" : "light";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Ленивая инициализация: на клиенте сразу читаем сохранённую тему,
  // на сервере — тема по умолчанию (значения CSS-переменных в globals.css
  // совпадают с фолбэком, поэтому гидратация не «мигает»).
  const [themeId, setThemeId] = useState<ThemeId>(readStoredTheme);

  // Применяем переменные и сохраняем выбор при каждой смене темы.
  useEffect(() => {
    const theme = getTheme(themeId);
    applyTheme(theme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, themeId);
    } catch {
      /* игнорируем недоступный localStorage */
    }
  }, [themeId]);

  const setTheme = useCallback((id: ThemeId) => setThemeId(id), []);

  const toggleTheme = useCallback(() => {
    setThemeId((current) => {
      const index = THEME_LIST.findIndex((t) => t.id === current);
      return THEME_LIST[(index + 1) % THEME_LIST.length].id;
    });
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeId,
      theme: getTheme(themeId),
      setTheme,
      toggleTheme,
    }),
    [themeId, setTheme, toggleTheme],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

/**
 * Хук доступа к текущей теме и управлению ею.
 * Бросает ошибку, если используется вне <ThemeProvider>.
 */
export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within a <ThemeProvider>");
  }
  return ctx;
}
