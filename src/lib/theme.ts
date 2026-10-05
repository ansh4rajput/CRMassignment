export const THEME_STORAGE_KEY = "assignment-crm-theme";
export const THEME_PREFERENCE_STORAGE_KEY = "assignment-crm-theme-preference";
export const THEME_CHANGE_EVENT = "assignment-crm-theme-change";

export const THEME_MODES = ["normal", "dark", "soft-purple", "deep-purple", "custom"] as const;

export type ThemeMode = (typeof THEME_MODES)[number];
export type ThemeRole = "staff" | "client" | "writer" | "partner";

export interface CustomTheme {
  background: string;
  card: string;
  foreground: string;
  primary: string;
  sidebar: string;
}

export interface ThemePreference {
  mode: ThemeMode;
  custom: CustomTheme;
}

export const DEFAULT_CUSTOM_THEME: CustomTheme = {
  background: "#f8fafc",
  card: "#ffffff",
  foreground: "#172033",
  primary: "#2563eb",
  sidebar: "#eef2ff",
};

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR_PATTERN.test(value);
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === "string" && THEME_MODES.includes(value as ThemeMode);
}

export function normalizeCustomTheme(value: unknown): CustomTheme {
  const candidate = value && typeof value === "object" ? (value as Partial<CustomTheme>) : {};
  return {
    background: isHexColor(candidate.background)
      ? candidate.background
      : DEFAULT_CUSTOM_THEME.background,
    card: isHexColor(candidate.card) ? candidate.card : DEFAULT_CUSTOM_THEME.card,
    foreground: isHexColor(candidate.foreground)
      ? candidate.foreground
      : DEFAULT_CUSTOM_THEME.foreground,
    primary: isHexColor(candidate.primary) ? candidate.primary : DEFAULT_CUSTOM_THEME.primary,
    sidebar: isHexColor(candidate.sidebar) ? candidate.sidebar : DEFAULT_CUSTOM_THEME.sidebar,
  };
}

export function normalizeThemePreference(value: unknown): ThemePreference | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as { mode?: unknown; custom?: unknown };
  if (!isThemeMode(candidate.mode)) return null;
  return { mode: candidate.mode, custom: normalizeCustomTheme(candidate.custom) };
}

function hexToRgb(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  return {
    red: (value >> 16) & 255,
    green: (value >> 8) & 255,
    blue: value & 255,
  };
}

function relativeLuminance(hex: string) {
  const { red, green, blue } = hexToRgb(hex);
  const channels = [red, green, blue].map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function contrastColor(background: string) {
  return relativeLuminance(background) > 0.42 ? "#111827" : "#ffffff";
}

export function isDarkColor(color: string) {
  return relativeLuminance(color) < 0.32;
}

export function applyTheme(preference: ThemePreference) {
  const root = document.documentElement;
  const custom = normalizeCustomTheme(preference.custom);
  const customIsDark = preference.mode === "custom" && isDarkColor(custom.background);

  root.classList.toggle(
    "dark",
    preference.mode === "dark" ||
      preference.mode === "soft-purple" ||
      preference.mode === "deep-purple" ||
      customIsDark,
  );
  root.classList.toggle("theme-soft-purple", preference.mode === "soft-purple");
  root.classList.toggle("theme-deep-purple", preference.mode === "deep-purple");
  root.classList.toggle("theme-custom", preference.mode === "custom");
  root.dataset.theme = preference.mode;

  root.style.setProperty("--custom-background", custom.background);
  root.style.setProperty("--custom-card", custom.card);
  root.style.setProperty("--custom-foreground", custom.foreground);
  root.style.setProperty("--custom-primary", custom.primary);
  root.style.setProperty("--custom-primary-foreground", contrastColor(custom.primary));
  root.style.setProperty("--custom-sidebar", custom.sidebar);
  root.style.setProperty("--custom-sidebar-foreground", contrastColor(custom.sidebar));
}

export function themeStorageKey(role: ThemeRole, identityKey?: string) {
  return `${THEME_PREFERENCE_STORAGE_KEY}:${role}:${identityKey || "current"}`;
}

export function readCachedTheme(role: ThemeRole, identityKey?: string): ThemePreference | null {
  try {
    const scoped = window.localStorage.getItem(themeStorageKey(role, identityKey));
    if (scoped) {
      const preference = normalizeThemePreference(JSON.parse(scoped));
      if (preference) return preference;
    }

    // Once an account identity is known, never borrow another account's last-used theme.
    if (identityKey) return null;

    const current = window.localStorage.getItem(THEME_PREFERENCE_STORAGE_KEY);
    if (current) {
      const preference = normalizeThemePreference(JSON.parse(current));
      if (preference) return preference;
    }

    const legacyMode = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isThemeMode(legacyMode)) {
      return { mode: legacyMode, custom: DEFAULT_CUSTOM_THEME };
    }
  } catch {
    // A blocked or malformed localStorage cache should never prevent the UI loading.
  }
  return null;
}

export function cacheTheme(preference: ThemePreference, role: ThemeRole, identityKey?: string) {
  try {
    const serialized = JSON.stringify(preference);
    window.localStorage.setItem(themeStorageKey(role, identityKey), serialized);
    window.localStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, serialized);
    // Keep the old key in sync so existing deployments and cached HTML remain compatible.
    window.localStorage.setItem(THEME_STORAGE_KEY, preference.mode);
  } catch {
    // The server preference still works when browser storage is unavailable.
  }
}
