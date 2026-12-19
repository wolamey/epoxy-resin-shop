/**
 * Цветовые темы магазина эпоксидной смолы «Epoxy Resin Shop».
 *
 * Каждая тема описана CSS-переменными, которые прокидываются в `:root`
 * через ThemeProvider / хук useTheme и используются Tailwind (см. globals.css).
 */

export interface ThemePalette {
  /** Основной фон страницы */
  background: string;
  /** Основной текст */
  foreground: string;
  /** Вторичный приглушённый текст */
  mutedForeground: string;
  /** Фон карточек / панелей */
  card: string;
  /** Текст на карточках */
  cardForeground: string;
  /** Акцентный цвет (кнопки, ссылки) */
  primary: string;
  /** Текст на акцентном цвете */
  primaryForeground: string;
  /** Дополнительный акцент / подсветка */
  accent: string;
  /** Рамки и разделители */
  border: string;
  /** Мягкий нейтральный фон (поля ввода, плашки) */
  muted: string;
}

export interface Theme {
  id: ThemeId;
  /** Отображаемое название */
  name: string;
  /** Короткое описание настроения темы */
  description: string;
  /** Кружки-превью палитры для переключателя тем */
  swatches: [string, string, string];
  palette: ThemePalette;
}

export type ThemeId =
  | "obsidian"
  | "ivory"
  | "aurora"
  | "ocean"
  | "sunset"
  | "forest"
  | "amethyst"
  | "rose"
  | "concrete"
  | "citrus";

export const THEMES: Record<ThemeId, Theme> = {
  obsidian: {
    id: "obsidian",
    name: "Obsidian",
    description: "Глубокий вулканический чёрный с лавовым акцентом",
    swatches: ["#0b0b10", "#e8e6f0", "#ff5c39"],
    palette: {
      background: "#0b0b10",
      foreground: "#e8e6f0",
      mutedForeground: "#9a97ad",
      card: "#14141d",
      cardForeground: "#e8e6f0",
      primary: "#ff5c39",
      primaryForeground: "#120a07",
      accent: "#ffb45c",
      border: "#26263a",
      muted: "#1c1c28",
    },
  },
  ivory: {
    id: "ivory",
    name: "Ivory",
    description: "Тёплая слоновая кость и мягкая бронза",
    swatches: ["#faf6ee", "#2b2419", "#a9784b"],
    palette: {
      background: "#faf6ee",
      foreground: "#2b2419",
      mutedForeground: "#7d7263",
      card: "#fffdf8",
      cardForeground: "#2b2419",
      primary: "#a9784b",
      primaryForeground: "#fdf8f1",
      accent: "#d9b382",
      border: "#e6dcc9",
      muted: "#f0e9db",
    },
  },
  aurora: {
    id: "aurora",
    name: "Aurora",
    description: "Северное сияние: тёмная ночь, бирюза и фуксия",
    swatches: ["#0a1220", "#3ef0c0", "#b06bff"],
    palette: {
      background: "#0a1220",
      foreground: "#e6f4ff",
      mutedForeground: "#8fa6bf",
      card: "#101c30",
      cardForeground: "#e6f4ff",
      primary: "#3ef0c0",
      primaryForeground: "#04241b",
      accent: "#b06bff",
      border: "#1e3049",
      muted: "#152540",
    },
  },
  ocean: {
    id: "ocean",
    name: "Ocean",
    description: "Смола цвета глубокого моря с пенным акцентом",
    swatches: ["#071a2b", "#37b6f5", "#f2fbff"],
    palette: {
      background: "#071a2b",
      foreground: "#dff1ff",
      mutedForeground: "#7fa3c0",
      card: "#0c2540",
      cardForeground: "#dff1ff",
      primary: "#37b6f5",
      primaryForeground: "#041f33",
      accent: "#6fe3d6",
      border: "#143657",
      muted: "#0f2c4a",
    },
  },
  sunset: {
    id: "sunset",
    name: "Sunset",
    description: "Закатная смола: кораллы, янтарь и сливки",
    swatches: ["#fff4e8", "#3d1c14", "#f0603c"],
    palette: {
      background: "#fff4e8",
      foreground: "#3d1c14",
      mutedForeground: "#95624f",
      card: "#fffbf5",
      cardForeground: "#3d1c14",
      primary: "#f0603c",
      primaryForeground: "#fff6f1",
      accent: "#f7a13b",
      border: "#f3ddc8",
      muted: "#fbe9d8",
    },
  },
  forest: {
    id: "forest",
    name: "Forest",
    description: "Эпокси со мхом: тёмно-зелёная хвоя и лайм",
    swatches: ["#0c1712", "#c9f27e", "#f4efe6"],
    palette: {
      background: "#0c1712",
      foreground: "#e7f3e9",
      mutedForeground: "#8fae97",
      card: "#12241b",
      cardForeground: "#e7f3e9",
      primary: "#c9f27e",
      primaryForeground: "#10240d",
      accent: "#4fd6a0",
      border: "#1e3a2b",
      muted: "#16301f",
    },
  },
  amethyst: {
    id: "amethyst",
    name: "Amethyst",
    description: "Фиолетовая кристаллическая смола на ночи",
    swatches: ["#150e24", "#c084fc", "#f5eefc"],
    palette: {
      background: "#150e24",
      foreground: "#f1e9fb",
      mutedForeground: "#a493c4",
      card: "#1e1433",
      cardForeground: "#f1e9fb",
      primary: "#c084fc",
      primaryForeground: "#22103a",
      accent: "#7c5cff",
      border: "#322153",
      muted: "#251a3f",
    },
  },
  rose: {
    id: "rose",
    name: "Rose Quartz",
    description: "Нежный розовый кварц с вишнёвым акцентом",
    swatches: ["#fdf2f5", "#43172a", "#e35d8c"],
    palette: {
      background: "#fdf2f5",
      foreground: "#43172a",
      mutedForeground: "#9c6479",
      card: "#fffafc",
      cardForeground: "#43172a",
      primary: "#e35d8c",
      primaryForeground: "#fff5f9",
      accent: "#f2a3c0",
      border: "#f3d5e0",
      muted: "#f9e4ec",
    },
  },
  concrete: {
    id: "concrete",
    name: "Concrete",
    description: "Индустриальный бетон с сигнальным жёлтым",
    swatches: ["#17181a", "#e9eaec", "#ffd23f"],
    palette: {
      background: "#17181a",
      foreground: "#e9eaec",
      mutedForeground: "#9b9da3",
      card: "#1f2124",
      cardForeground: "#e9eaec",
      primary: "#ffd23f",
      primaryForeground: "#241f05",
      accent: "#f97316",
      border: "#313438",
      muted: "#26282c",
    },
  },
  citrus: {
    id: "citrus",
    name: "Citrus",
    description: "Лимонно-мятная свежесть на белом фоне",
    swatches: ["#fefcf2", "#22301f", "#f3c410"],
    palette: {
      background: "#fefcf2",
      foreground: "#22301f",
      mutedForeground: "#6f7d66",
      card: "#ffffff",
      cardForeground: "#22301f",
      primary: "#f3c410",
      primaryForeground: "#2c2402",
      accent: "#2fbf8f",
      border: "#e9e4cd",
      muted: "#f4efd9",
    },
  },
};

/** Список всех тем в порядке отображения в переключателе. */
export const THEME_LIST: Theme[] = Object.values(THEMES);

/** Тема по умолчанию. */
export const DEFAULT_THEME: ThemeId = "obsidian";

/** Типизированный getter темы с фолбэком на тему по умолчанию. */
export function getTheme(id: string): Theme {
  return (THEMES as Record<string, Theme>)[id] ?? THEMES[DEFAULT_THEME];
}

/** Проверка валидности идентификатора темы. */
export function isThemeId(id: string): id is ThemeId {
  return id in THEMES;
}

/** CSS-переменные палитры темы — применяются к document.documentElement. */
export function themeToCssVars(theme: Theme): Record<string, string> {
  return {
    "--background": theme.palette.background,
    "--foreground": theme.palette.foreground,
    "--muted-foreground": theme.palette.mutedForeground,
    "--card": theme.palette.card,
    "--card-foreground": theme.palette.cardForeground,
    "--primary": theme.palette.primary,
    "--primary-foreground": theme.palette.primaryForeground,
    "--accent": theme.palette.accent,
    "--border": theme.palette.border,
    "--muted": theme.palette.muted,
  };
}

/** Ключ localStorage, в котором хранится выбранная тема. */
export const THEME_STORAGE_KEY = "ers-theme";
