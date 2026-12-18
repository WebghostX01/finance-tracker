import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { THEME_STORAGE_KEY, ThemeContext, type ThemeChoice } from "./useTheme";

const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");

function subscribeToDeviceTheme(onChange: () => void) {
  const query = darkQuery();
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function loadChoice(): ThemeChoice {
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  return saved === "light" || saved === "dark" ? saved : "system";
}

// Light, dark, or follow the device. index.html applies the saved choice before React loads,
// so a dark page never flashes white first; this keeps it in sync afterwards.
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeChoice>(loadChoice);
  const deviceIsDark = useSyncExternalStore(subscribeToDeviceTheme, () => darkQuery().matches);
  const resolved = theme === "system" ? (deviceIsDark ? "dark" : "light") : theme;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", resolved === "dark");
  }, [resolved]);

  function setTheme(next: ThemeChoice) {
    if (next === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, next);
    setThemeState(next);
  }

  return <ThemeContext.Provider value={{ theme, resolved, setTheme }}>{children}</ThemeContext.Provider>;
}
