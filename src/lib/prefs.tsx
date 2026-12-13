import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Lang, Theme } from "../types";

type Prefs = {
  language: Lang;
  setLanguage: (l: Lang) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  /** Pick Thai or English text. */
  t: (th: string, en: string) => string;
};

const Ctx = createContext<Prefs | null>(null);

function read<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return allowed.includes(v as T) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => read("ff-theme", ["light", "dark"] as const, "light"));
  const [language, setLanguage] = useState<Lang>(() => read("ff-language", ["th", "en"] as const, "th"));

  useEffect(() => {
    write("ff-theme", theme);
    document.documentElement.dataset.theme = theme;
    const meta = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    meta.forEach((m) => m.setAttribute("content", theme === "dark" ? "#171717" : "#FFFFFF"));
  }, [theme]);
  useEffect(() => {
    write("ff-language", language);
    document.documentElement.lang = language;
  }, [language]);

  const value = useMemo<Prefs>(() => ({
    language, setLanguage, theme, setTheme,
    t: (th, en) => (language === "th" ? th : en),
  }), [language, theme]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrefs(): Prefs {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePrefs must be used inside PrefsProvider");
  return v;
}
