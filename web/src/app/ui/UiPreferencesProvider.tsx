import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  applyTheme,
  persistTheme,
  readStoredTheme,
  readSystemTheme,
  subscribeSystemTheme,
  type ThemeMode,
  type ThemePreference
} from "./theme";

type UiPreferencesContextValue = {
  theme: ThemeMode;
  themePreference: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  toggleTheme: () => void;
  isSidebarCollapsed: boolean;
  setIsSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
};

const SIDEBAR_COLLAPSED_KEY = "sidebar_collapsed";

const UiPreferencesContext = createContext<UiPreferencesContextValue | null>(null);

export function UiPreferencesProvider({ children }: { children: ReactNode }) {
  const [themePreference, setTheme] = useState<ThemePreference>(readStoredTheme);
  const systemTheme = useSyncExternalStore(subscribeSystemTheme, readSystemTheme, readSystemTheme);
  const theme = themePreference === "system" ? systemTheme : themePreference;
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
    } catch {
      return false;
    }
  });

  useLayoutEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    persistTheme(themePreference);
  }, [themePreference]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(isSidebarCollapsed));
    } catch {
      // Preferences remain usable for the session without browser storage.
    }
  }, [isSidebarCollapsed]);

  const value = useMemo<UiPreferencesContextValue>(
    () => ({
      theme,
      themePreference,
      setTheme,
      toggleTheme: () => setTheme((currentTheme) => (
        (currentTheme === "system" ? readSystemTheme() : currentTheme) === "dark" ? "light" : "dark"
      )),
      isSidebarCollapsed,
      setIsSidebarCollapsed,
      toggleSidebar: () => setIsSidebarCollapsed((prev) => !prev)
    }),
    [isSidebarCollapsed, theme, themePreference]
  );

  return <UiPreferencesContext.Provider value={value}>{children}</UiPreferencesContext.Provider>;
}

export function useUiPreferences() {
  const context = useContext(UiPreferencesContext);
  if (!context) {
    throw new Error("useUiPreferences must be used within UiPreferencesProvider");
  }
  return context;
}

export function useUiTheme(): ThemeMode {
  const context = useContext(UiPreferencesContext);
  if (context) {
    return context.theme;
  }

  return typeof document !== "undefined" && document.documentElement.dataset.theme === "dark"
    ? "dark"
    : "light";
}
