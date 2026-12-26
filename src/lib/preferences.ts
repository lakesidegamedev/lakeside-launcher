// Client-side launcher preferences model and browser-preview persistence.

export type ThemeId = "midnight" | "obsidian" | "daybreak";

export interface LauncherPreferences {
  theme: ThemeId;
  reducedMotion: boolean;
  bandwidthLimitBps: number;
  minimizeOnLaunch: boolean;
  favorites: string[];
  launchArgs: Record<string, string>;
}

export const DEFAULT_PREFERENCES: LauncherPreferences = {
  theme: "midnight",
  reducedMotion: false,
  bandwidthLimitBps: 0,
  minimizeOnLaunch: false,
  favorites: [],
  launchArgs: {},
};

export const BANDWIDTH_OPTIONS: readonly { label: string; bps: number }[] = [
  { label: "Unlimited", bps: 0 },
  { label: "5 MB/s", bps: 5 * 1024 * 1024 },
  { label: "10 MB/s", bps: 10 * 1024 * 1024 },
  { label: "25 MB/s", bps: 25 * 1024 * 1024 },
  { label: "50 MB/s", bps: 50 * 1024 * 1024 },
];

export const THEME_OPTIONS: readonly { id: ThemeId; name: string; description: string }[] = [
  { id: "midnight", name: "Midnight Lake", description: "Deep maritime slate with translucent plates and warm brass actions." },
  { id: "obsidian", name: "Obsidian", description: "High-contrast dark graphite tuned for OLED and low-light play." },
  { id: "daybreak", name: "Daybreak", description: "Crisp sunlit slate theme with dark ink and soft frosted cards." },
];

const STORAGE_KEY = "lakeside.launcher.preferences.v1";

export function normalizePreferences(raw: Partial<LauncherPreferences> | null | undefined): LauncherPreferences {
  const theme: ThemeId =
    raw?.theme === "obsidian" || raw?.theme === "daybreak" || raw?.theme === "midnight"
      ? raw.theme
      : "midnight";
  const bandwidthLimitBps =
    typeof raw?.bandwidthLimitBps === "number" && Number.isFinite(raw.bandwidthLimitBps) && raw.bandwidthLimitBps >= 0
      ? Math.min(raw.bandwidthLimitBps, 1_000_000_000)
      : 0;
  const favorites = Array.isArray(raw?.favorites)
    ? [...new Set(raw.favorites.filter((id): id is string => typeof id === "string" && id.length > 0))]
    : [];
  const launchArgs: Record<string, string> = {};
  if (raw?.launchArgs && typeof raw.launchArgs === "object") {
    for (const [k, v] of Object.entries(raw.launchArgs)) {
      if (typeof v === "string" && v.trim().length > 0) {
        launchArgs[k] = v.trim();
      }
    }
  }
  return {
    theme,
    reducedMotion: Boolean(raw?.reducedMotion),
    bandwidthLimitBps,
    minimizeOnLaunch: Boolean(raw?.minimizeOnLaunch),
    favorites,
    launchArgs,
  };
}

export function loadLocalPreferences(): LauncherPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES, favorites: [], launchArgs: {} };
    return normalizePreferences(JSON.parse(raw) as Partial<LauncherPreferences>);
  } catch {
    return { ...DEFAULT_PREFERENCES, favorites: [], launchArgs: {} };
  }
}

export function saveLocalPreferences(prefs: LauncherPreferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors in restricted preview browsers.
  }
}

export function applyPreferencesToDocument(prefs: LauncherPreferences): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = prefs.theme;
  document.documentElement.dataset.reducedMotion = prefs.reducedMotion ? "1" : "0";
}

export function toggleFavorite(prefs: LauncherPreferences, productId: string): LauncherPreferences {
  const exists = prefs.favorites.includes(productId);
  return {
    ...prefs,
    favorites: exists
      ? prefs.favorites.filter((id) => id !== productId)
      : [...prefs.favorites, productId],
  };
}

export function formatBandwidthLimit(bps: number): string {
  if (!bps || bps <= 0) return "Unlimited";
  return `${Math.round(bps / (1024 * 1024))} MB/s`;
}
