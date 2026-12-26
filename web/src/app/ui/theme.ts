export type ThemeMode = "light" | "dark";
export type ThemePreference = ThemeMode | "system";

export const THEME_STORAGE_KEY = "app_theme";
const SYSTEM_THEME_QUERY = "(prefers-color-scheme: dark)";

export function readStoredTheme(): ThemePreference {
  try {
    const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    return storedTheme === "light" || storedTheme === "dark" || storedTheme === "system" ? storedTheme : "light";
  } catch {
    return "light";
  }
}

export function readSystemTheme(): ThemeMode {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    && window.matchMedia(SYSTEM_THEME_QUERY).matches ? "dark" : "light";
}

export function subscribeSystemTheme(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(SYSTEM_THEME_QUERY);
  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }
  // Older Safari exposes MediaQueryList listeners through this pair of methods.
  media.addListener(onChange);
  return () => media.removeListener(onChange);
}

export function applyTheme(theme: ThemeMode) {
  const root = document.documentElement;
  root.setAttribute("data-theme", theme);
  root.classList.toggle("dark", theme === "dark");
  root.classList.toggle("light", theme === "light");
  root.style.colorScheme = theme;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    ?.setAttribute("content", theme === "dark" ? "#111111" : "#f7f8fa");
}

export function resolveThemeForPath(_pathname: string, preferredTheme: ThemePreference): ThemeMode {
  return preferredTheme === "system" ? readSystemTheme() : preferredTheme;
}

export function persistTheme(theme: ThemePreference) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // The selected theme still applies for this session when storage is unavailable.
  }
}
