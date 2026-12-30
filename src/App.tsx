import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CATALOG,
  PRODUCTS_BY_ID,
  canLaunchDesktop,
  executableFor,
  installerSupported,
  libraryProducts,
  visibleProducts,
  type Entitlements,
  type Platform,
  type Product,
} from "./catalog";
import { createPlatformClient, type Session } from "./platform/client";
import {
  LANGUAGE_LOCALES,
  LanguageProvider,
  readLanguage,
  translate,
  writeLanguage,
  type LauncherLanguage,
  type TranslationKey,
  type TranslationVars,
} from "./i18n";
import { buildSignInUrl, type SignInProvider } from "./lib/signin";
import {
  beginSignIn,
  cancelDownload,
  getAccountRelease,
  getCapabilities,
  getPatchNotes,
  getPreferences,
  getReleaseManifest,
  installDetails,
  installRelease,
  installedProducts,
  isDesktop,
  launchDesktopApp,
  launchProduct,
  detectDesktopApp,
  onInstallProgress,
  onRunningChanged,
  onSignInCode,
  openExternal,
  openInstallFolder,
  openWebGame,
  pauseDownload,
  readPlaytime,
  productInUse,
  runningProducts,
  savePreferences,
  setBandwidthLimit,
  storageSummary,
  type Playtime,
  type StorageEntry,
  getInstallRoot as getInstallRootSetting,
  setInstallRoot as setInstallRootSetting,
  uninstallProduct,
  verifyProduct,
  type Capability,
  type InstallDetails,
  type InstalledProduct,
  type PatchNote,
  type ReleaseArtifact,
  type ReleaseProduct,
  type BuildChannel,
} from "./lib/tauri";
import { checkForUpdate, installUpdate, type UpdateInfo } from "./lib/updater";
import { isNewerVersion } from "./lib/version";
import { gameAction, gameState } from "./lib/state";
import { loadCatalog, findLive, type CatalogResult } from "./lib/liveCatalog";
import { formatBytes } from "./lib/format";
import { formatPrice } from "./catalog";
import {
  activeDownloads,
  applyProgress,
  dueAutoUpdates,
  moveDownloadUp,
  newDownload,
  nextToStart,
  pauseDownloadState,
  resumeDownloadState,
  type DownloadItem,
} from "./lib/downloads";
import {
  applyPreferencesToDocument,
  loadLocalPreferences,
  saveLocalPreferences,
  toggleFavorite,
  type LauncherPreferences,
} from "./lib/preferences";
import { DEMO_DOWNLOADS, DEMO_INSTALLED, DEMO_NOTES, DEMO_RELEASES } from "./lib/demo";
import type { GameRow } from "./lib/rows";
import { TopBar, type View } from "./components/TopBar";
import { LibraryView } from "./components/LibraryView";
import { GameView } from "./components/GameView";
import { StoreView } from "./components/StoreView";
import { DownloadsView } from "./components/DownloadsView";
import { SettingsView } from "./components/SettingsView";
import { CommandPalette } from "./components/CommandPalette";
import { ShortcutsModal } from "./components/ShortcutsModal";
import { AccountView } from "./components/AccountView";
import { SignInView } from "./components/SignInView";
import { StatusBar } from "./components/StatusBar";
import { HomeView } from "./components/HomeView";
import type { ActionType, HomeFeed } from "./components/home/slides";
import { loadFreeAccess, loadHomeFeed } from "./lib/homeFeed";
import {
  FREE_ACCESS_OFF,
  freeGrantedIds,
  freeUntilText,
  withFreeAccess,
  type FreeAccess,
} from "./lib/freeAccess";
import { SLIDE_GAME_TO_ROW, accountSummary, continuePlaying, playerState, recentlyUpdated } from "./lib/home";

const GUEST_KEY = "lakeside.launcher.guest";
const ACCOUNT_URL = "https://lakesidegames.net/account";

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "android";
  if (/Windows/i.test(ua)) return "windows";
  if (/Mac OS X|Macintosh/i.test(ua)) return "macos";
  if (/Linux|X11/i.test(ua)) return "linux";
  return "browser";
}

export function App(): JSX.Element {
  const [client] = useState(createPlatformClient);
  const demo = client.mode === "demo" && !isDesktop();
  const platform = useMemo(detectPlatform, []);
  const [language, setLanguage] = useState<LauncherLanguage>(readLanguage);
  const handleLanguage = useCallback((next: LauncherLanguage) => {
    setLanguage(next);
    writeLanguage(next);
  }, []);
  const t = useCallback(
    (key: TranslationKey, vars?: TranslationVars) => translate(language, key, vars),
    [language],
  );
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const [session, setSession] = useState<Session | null>(null);
  const [serverEntitlements, setEntitlements] = useState<Entitlements>({});
  const [view, setView] = useState<View>("home");
  const [gameId, setGameId] = useState<string | null>(null);
  const [guest, setGuest] = useState(() => {
    try {
      return localStorage.getItem(GUEST_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [playtime, setPlaytime] = useState<Record<string, Playtime>>({});
  const [ready, setReady] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateProgress, setUpdateProgress] = useState<number | null>(null);
  const [updating, setUpdating] = useState(false);
  const [releases, setReleases] = useState<Record<string, ReleaseProduct>>(
    demo ? DEMO_RELEASES : {},
  );
  const [buildRefresh, setBuildRefresh] = useState(0);
  const [previewReleases, setPreviewReleases] = useState<Record<string, ReleaseProduct>>({});
  const [installed, setInstalled] = useState<Record<string, InstalledProduct>>(
    demo ? DEMO_INSTALLED : {},
  );
  // Paid products whose release lookup finished, so "Coming tonight" only
  // shows once the accounts service actually said nothing is published.
  const [releaseChecked, setReleaseChecked] = useState<Record<string, boolean>>({});
  const [downloads, setDownloads] = useState<DownloadItem[]>(demo ? DEMO_DOWNLOADS : []);
  const [catalogResult, setCatalogResult] = useState<CatalogResult | null>(null);
  const [capabilities, setCapabilities] = useState<ReadonlySet<Capability>>(new Set());
  const [notes, setNotes] = useState<Record<string, PatchNote[]>>(demo ? DEMO_NOTES : {});
  const [details, setDetails] = useState<Record<string, InstallDetails>>({});
  const [installRoot, setInstallRoot] = useState<string | null>(null);
  const [homeFeed, setHomeFeed] = useState<HomeFeed | null>(null);
  const [freeAccess, setFreeAccess] = useState<FreeAccess>(FREE_ACCESS_OFF);
  const [preferences, setPreferences] = useState<LauncherPreferences>(() => loadLocalPreferences());
  const [runningIds, setRunningIds] = useState<string[]>([]);
  const [storage, setStorage] = useState<StorageEntry[]>(() =>
    demo
      ? [
          { productId: "ahd", bytes: 272 * 1024 * 1024, files: 14, path: "AHDClient" },
          { productId: "corporate-warfare", bytes: 64 * 1024 * 1024, files: 6, path: "CorporateWarfare" },
        ]
      : [],
  );
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // Free weekend: while the studio switch is on, signed-in players can install and play paid games.
  const freeNow = session ? freeAccess : FREE_ACCESS_OFF;
  const freeText = freeUntilText(freeNow, new Date(), language);
  const freeIds = freeGrantedIds(freeNow, serverEntitlements);
  const entitlements = withFreeAccess(freeNow, serverEntitlements);
  // Staff-only previews appear only for an account that really holds the grant.
  const catalogProducts = useMemo(() => visibleProducts(serverEntitlements), [serverEntitlements]);

  // Session and purchases.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [nextSession, nextEntitlements] = await Promise.all([
        client.getSession(),
        client.getEntitlements(),
      ]);
      if (cancelled) return;
      setSession(nextSession);
      setEntitlements(nextEntitlements);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [client]);

  useEffect(() => {
    if (!isDesktop()) return;
    let cancelled = false;
    let request = 0;
    const refresh = () => {
      const id = ++request;
      void readPlaytime().then((next) => {
        if (!cancelled && id === request) setPlaytime(next);
      }).catch(() => {});
    };
    refresh();
    window.addEventListener("focus", refresh);
    const timer = window.setInterval(refresh, 5_000);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", refresh);
      window.clearInterval(timer);
    };
  }, []);

  // The live store catalog.
  useEffect(() => {
    let cancelled = false;
    void loadCatalog().then((result) => {
      if (!cancelled) setCatalogResult(result);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Home slides, events and the free-access switch. They are read again when the
  // window comes back into focus (at most once a minute) and every ten minutes,
  // so a new event or the end of free access shows up without a restart.
  useEffect(() => {
    let cancelled = false;
    let last = 0;
    const refresh = (force: boolean) => {
      const at = Date.now();
      if (!force && at - last < 60_000) return;
      last = at;
      void loadHomeFeed().then((result) => {
        if (!cancelled) setHomeFeed(result.feed);
      });
      void loadFreeAccess().then((on) => {
        if (!cancelled) setFreeAccess(on);
      });
    };
    refresh(true);
    const onFocus = () => refresh(false);
    const onVisible = () => {
      if (!document.hidden) refresh(false);
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => refresh(true), 600_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 7000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!isDesktop()) return;
    let cancelled = false;
    void checkForUpdate()
      .then((info) => {
        if (!cancelled && info) setUpdateInfo(info);
      })
      .catch(() => {
        // Offline or the feed is unreachable: stay quiet on startup.
      });
    void getCapabilities().then((next) => {
      if (!cancelled) setCapabilities(next);
    });
    void getPreferences()
      .then((prefs) => {
        if (!cancelled) setPreferences(prefs);
      })
      .catch(() => {});
    void runningProducts()
      .then((ids) => {
        if (!cancelled) setRunningIds(ids);
      })
      .catch(() => {});
    let stopRunning: (() => void) | null = null;
    void onRunningChanged((ids) => {
      if (!cancelled) setRunningIds(ids);
    }).then((stop) => {
      stopRunning = stop;
    });
    return () => {
      cancelled = true;
      stopRunning?.();
    };
  }, []);

  useEffect(() => {
    applyPreferencesToDocument(preferences);
    saveLocalPreferences(preferences);
  }, [preferences]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = Boolean(target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable));
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setShortcutsOpen(false);
        setPaletteOpen((open) => !open);
      } else if (event.key === "Escape") {
        setPaletteOpen(false);
        setShortcutsOpen(false);
      } else if (!typing && event.key === "?") {
        event.preventDefault();
        setPaletteOpen(false);
        setShortcutsOpen((open) => !open);
      } else if (!typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const map: Record<string, View> = { "1": "home", "2": "library", "3": "store", "4": "downloads", "5": "settings" };
        const next = map[event.key];
        if (next) {
          setView(next);
          setGameId(null);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!isDesktop() || !capabilities.has("storage_summary")) return;
    let cancelled = false;
    void storageSummary()
      .then((entries) => {
        if (!cancelled) setStorage(entries);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [capabilities, installed]);

  useEffect(() => {
    if (!isDesktop()) return;
    let cancelled = false;
    void getReleaseManifest()
      .then((manifest) => {
        if (cancelled) return;
        // Paid builds are described by the accounts service, never by the
        // public manifest.
        const publicProducts = { ...manifest.products };
        for (const product of CATALOG) {
          if (product.authenticatedDownload) delete publicProducts[product.id];
        }
        setPreviewReleases((previous) => {
          const publicPreviews = { ...manifest.previews };
          for (const product of CATALOG) {
            if (!product.authenticatedDownload) continue;
            delete publicPreviews[product.id];
            const existing = previous[product.id];
            if (existing) publicPreviews[product.id] = existing;
          }
          return publicPreviews;
        });
        setReleases((previous) => {
          const paid: Record<string, ReleaseProduct> = {};
          for (const product of CATALOG) {
            const existing = previous[product.id];
            if (product.authenticatedDownload && existing) paid[product.id] = existing;
          }
          return { ...publicProducts, ...paid };
        });
      })
      .catch(() => {
        // The library still works without release metadata.
      });
    return () => {
      cancelled = true;
    };
  }, [buildRefresh]);

  useEffect(() => {
    if (!isDesktop()) return;
    let cancelled = false;
    void installedProducts()
      .then((next) => {
        if (!cancelled) setInstalled(next);
      })
      .catch(() => {
        // Installed games simply show as not installed.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const signedInUser = session?.username ?? null;
  useEffect(() => {
    if (!isDesktop()) return;
    let cancelled = false;
    const paid = catalogProducts.filter((product) => product.authenticatedDownload && product.entitlementIds[0]);
    if (!signedInUser) {
      setReleaseChecked({});
      setPreviewReleases((previous) => {
        const next = { ...previous };
        for (const product of paid) delete next[product.id];
        return next;
      });
      setReleases((previous) => {
        const next = { ...previous };
        for (const product of paid) delete next[product.id];
        return next;
      });
      return;
    }
    for (const product of paid) {
      void getAccountRelease(product.entitlementIds[0] as string, "preview")
        .catch(() => null)
        .then((release) => {
          if (cancelled) return;
          setPreviewReleases((previous) => {
            const next = { ...previous };
            if (release) next[product.id] = release;
            else delete next[product.id];
            return next;
          });
        });
      void getAccountRelease(product.entitlementIds[0] as string)
        .catch(() => null)
        .then((release) => {
          if (cancelled) return;
          setReleases((previous) => {
            const next = { ...previous };
            if (release) next[product.id] = release;
            else delete next[product.id];
            return next;
          });
          setReleaseChecked((previous) => ({ ...previous, [product.id]: true }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [signedInUser, catalogProducts, buildRefresh]);

  useEffect(() => {
    if (!isDesktop() || platform !== "windows") return;
    let cancelled = false;
    for (const product of CATALOG.filter((entry) => entry.registryApp)) {
      void detectDesktopApp(product.id).then((app) => {
        if (cancelled || !app) return;
        setInstalled((previous) => ({
          ...previous,
          [product.id]: {
            version: app.version,
            executable: app.installLocation,
            installedAt: 0,
          },
        }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [platform]);

  // Real progress from the install events, folded into the queue.
  useEffect(() => {
    if (!isDesktop()) return;
    let unlisten: (() => void) | null = null;
    void onInstallProgress((progress) => {
      const now = Date.now();
      setDownloads((previous) =>
        previous.map((item) =>
          item.id === progress.productId && item.status === "running"
            ? applyProgress(item, progress.downloaded, progress.total, now)
            : item,
        ),
      );
    }).then((stop) => {
      unlisten = stop;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (!capabilities.has("set_install_root")) return;
    let cancelled = false;
    void getInstallRootSetting()
      .then((root) => {
        if (!cancelled) setInstallRoot(root);
      })
      .catch(() => {
        // The folder just is not shown.
      });
    return () => {
      cancelled = true;
    };
  }, [capabilities]);

  // Details about each installed game, when this build of the shell can report them.
  useEffect(() => {
    if (!capabilities.has("install_details")) return;
    let cancelled = false;
    for (const id of Object.keys(installed)) {
      void installDetails(id)
        .then((next) => {
          if (!cancelled) setDetails((previous) => ({ ...previous, [id]: next }));
        })
        .catch(() => {
          // Leave the details blank rather than guess.
        });
    }
    return () => {
      cancelled = true;
    };
  }, [capabilities, installed]);

  // Patch notes for the open game page: the latest three, from its release notes.
  const selectedDesktopId = gameId
    ? (PRODUCTS_BY_ID.get(gameId)?.companion ?? gameId)
    : null;
  const selectedDesktop = selectedDesktopId ? PRODUCTS_BY_ID.get(selectedDesktopId) : undefined;
  const notesUrl = selectedDesktop ? (releaseFor(selectedDesktop)?.notesUrl ?? null) : null;
  useEffect(() => {
    if (!selectedDesktopId || !notesUrl || !isDesktop() || notes[selectedDesktopId]) return;
    let cancelled = false;
    void getPatchNotes(notesUrl, 3)
      .then((list) => {
        if (!cancelled) setNotes((previous) => ({ ...previous, [selectedDesktopId]: list }));
      })
      .catch(() => {
        // No notes is fine: the section stays hidden.
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDesktopId, notesUrl, notes]);

  // Release notes for the Home "Recently updated" list: the newest few per game.
  const homeNoteTargets = Object.entries(releases)
    .filter(([, release]) => !!release.notesUrl)
    .map(([id, release]) => `${id}|${release.notesUrl}`)
    .sort()
    .join(",");
  useEffect(() => {
    if (view !== "home" || !isDesktop() || !homeNoteTargets) return;
    let cancelled = false;
    for (const target of homeNoteTargets.split(",")) {
      const [id, url] = target.split("|");
      if (!id || !url || notes[id]) continue;
      void getPatchNotes(url, 3)
        .then((list) => {
          if (!cancelled) setNotes((previous) => (previous[id] ? previous : { ...previous, [id]: list }));
        })
        .catch(() => {
          // A game without public notes simply has no row.
        });
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, homeNoteTargets]);

  const catalog = catalogResult?.catalog ?? null;
  const libraryIds = new Set(libraryProducts(entitlements).map((product) => product.id));

  async function refreshEntitlements(): Promise<void> {
    const next = await client.getEntitlements();
    setEntitlements(next);
  }

  async function handleSignIn(provider: SignInProvider): Promise<void> {
    if (client.mode === "demo") {
      const next = await client.exchange("demo");
      setSession(next);
      await refreshEntitlements();
      setNotice(t("app.signedInDemo"));
      return;
    }

    try {
      const start = await beginSignIn();
      let stop: (() => void) | null = null;
      stop = await onSignInCode(async (code) => {
        stop?.();
        try {
          const next = await client.exchange(code);
          setSession(next);
          await refreshEntitlements();
          setNotice(t("app.signedInAs", { username: next.username }));
        } catch (error) {
          setNotice(message(error));
        }
      });
      await openExternal(buildSignInUrl(provider, start.port, start.state));
      setNotice(t("app.finishSignInBrowser"));
    } catch (error) {
      setNotice(message(error));
    }
  }

  async function handleSignOut(): Promise<void> {
    await client.signOut();
    setSession(null);
    setEntitlements({});
    setGameId(null);
    setView("library");
    setNotice(t("app.signedOut"));
  }

  function continueAsGuest(): void {
    try {
      localStorage.setItem(GUEST_KEY, "1");
    } catch {
      // Not persisted; the sign-in page shows again next start.
    }
    setGuest(true);
  }

  async function handleInstallUpdate(): Promise<void> {
    setUpdating(true);
    setUpdateProgress(null);
    try {
      await installUpdate(setUpdateProgress);
      // relaunch() replaces the process; reaching here means it returned.
      setUpdating(false);
    } catch (error) {
      setNotice(message(error));
      setUpdating(false);
    }
  }

  function installedChannel(product: Product): BuildChannel {
    return /-preview\.\d+$/i.test(installed[product.id]?.version ?? "") ? "preview" : "full";
  }

  function releaseFor(product: Product, channel = installedChannel(product)): ReleaseProduct | undefined {
    return (channel === "preview" ? previewReleases : releases)[product.id];
  }

  function artifactFor(product: Product, channel?: BuildChannel): ReleaseArtifact | null {
    const release = releaseFor(product, channel);
    if (!release) return null;
    const key =
      platform === "windows"
        ? "windows-x64"
        : platform === "linux"
          ? "linux-x64"
          : platform === "macos"
            ? "macos-arm64"
            : platform === "android"
              ? "android"
              : null;
    return key ? (release.artifacts[key] ?? null) : null;
  }

  /** Paid build on a Mac with no disk image published yet: send the player to the account page. */
  function macBrowserDownload(product: Product): boolean {
    const artifact = artifactFor(product);
    return (
      platform === "macos" &&
      !!product.browserDownloadUrl &&
      canLaunchDesktop(product, entitlements) &&
      !(artifact?.sha256 && installerSupported(artifact.kind, "macos"))
    );
  }

  function canInstall(product: Product): boolean {
    if (!isDesktop() && !demo) return false;
    if (product.delivery !== "native") return false;
    if (macBrowserDownload(product)) return true;
    const artifact = artifactFor(product);
    // Registry-detected apps are installed by their own setup, opened from the download link.
    if (product.registryApp) return artifact !== null && platform === "windows";
    if (!artifact?.sha256) return false;
    return installerSupported(artifact.kind, platform);
  }

  /** Entitled paid product with nothing to install yet. */
  function comingTonight(product: Product): boolean {
    return (
      !!product.authenticatedDownload &&
      canLaunchDesktop(product, entitlements) &&
      !installed[product.id] &&
      !canInstall(product)
    );
  }

  function latestVersion(product: Product): string | null {
    return releaseFor(product)?.version ?? null;
  }

  function hasUpdate(product: Product): boolean {
    const latest = latestVersion(product);
    const current = installed[product.id]?.version ?? null;
    return !!latest && isNewerVersion(latest, current);
  }

  async function updatePreferences(next: LauncherPreferences): Promise<LauncherPreferences> {
    setPreferences(next);
    if (isDesktop()) {
      const saved = await savePreferences(next);
      setPreferences(saved);
      void setBandwidthLimit(saved.bandwidthLimitBps).catch(() => {});
      return saved;
    }
    return next;
  }

  function handlePauseDownload(id: string): void {
    const active = downloads.find((item) => item.id === id);
    if (!active) return;
    if (active.status === "running" && isDesktop()) {
      void pauseDownload(id).catch(() => {});
    }
    setDownloads((previous) => pauseDownloadState(previous, id));
  }

  function handleCancelDownload(id: string): void {
    const active = downloads.find((item) => item.id === id);
    if (!active) return;
    if (active.status === "running" && isDesktop()) {
      void cancelDownload(id).catch(() => {});
    }
    setDownloads((previous) => previous.filter((item) => item.id !== id));
  }

  function handleResumeDownload(id: string): void {
    setDownloads((previous) => resumeDownloadState(previous, id));
  }

  function handleUpdateAll(): void {
    const updates = allRows.filter((entry) => entry.updateAvailable && entry.desktop);
    if (updates.length === 0) return;
    for (const entry of updates) {
      if (entry.desktop) enqueueInstall(entry.desktop);
    }
    setNotice(
      updates.length === 1
        ? t("app.queuedUpdatesOne")
        : t("app.queuedUpdatesMany", { count: updates.length }),
    );
  }

  function enqueueInstall(product: Product, channel = installedChannel(product), resume = false): void {
    const release = releaseFor(product, channel);
    if (!release || !artifactFor(product, channel)?.sha256) {
      setNotice(t("app.noVerifiedInstaller"));
      return;
    }
    const current = installed[product.id]?.version;
    const kind = current ? (current === release.version ? "reinstall" : "update") : "install";
    setDownloads((previous) => {
      if (activeDownloads(previous).some((item) => item.id === product.id)) return previous;
      const rest = previous.filter((item) => item.id !== product.id);
      const item = newDownload(product.id, product.title, kind, release.version, channel);
      return [...rest, resume ? { ...item, status: "queued" } : item];
    });
  }

  async function handleInstall(product: Product, channel = installedChannel(product)): Promise<void> {
    const artifact = artifactFor(product, channel);
    if (channel === "full" && macBrowserDownload(product) && product.browserDownloadUrl) {
      try {
        await openExternal(product.browserDownloadUrl);
        setNotice(t("app.downloadOnAccountPage", { title: product.title }));
      } catch (error) {
        setNotice(message(error));
      }
      return;
    }
    if (product.registryApp) {
      if (!artifact) return;
      try {
        await openExternal(artifact.url);
        setNotice(t("app.downloadOpenedInBrowser", { title: product.title }));
      } catch (error) {
        setNotice(message(error));
      }
      return;
    }
    enqueueInstall(product, channel);
  }

  // Programs that keep themselves current: look for a newer build every half hour,
  // and install it once the program is closed.
  const hasAutoUpdate = catalogProducts.some((product) => product.autoUpdate && installed[product.id]);
  useEffect(() => {
    if (!isDesktop() || !hasAutoUpdate) return;
    const timer = setInterval(() => setBuildRefresh((refresh) => refresh + 1), 1_800_000);
    return () => clearInterval(timer);
  }, [hasAutoUpdate]);
  const autoUpdated = useRef<Set<string>>(new Set());
  const autoUpdates = dueAutoUpdates(
    catalogProducts,
    (product) => (installed[product.id] && hasUpdate(product) && canInstall(product) ? latestVersion(product) : null),
    autoUpdated.current,
  );
  const autoUpdateKey = autoUpdates.map((entry) => `${entry.product.id} ${entry.version}`).join(",");
  useEffect(() => {
    if (!isDesktop() || !autoUpdateKey) return;
    let cancelled = false;
    const attempt = () => {
      for (const { product, version } of autoUpdates) {
        const key = `${product.id} ${version}`;
        if (autoUpdated.current.has(key)) continue;
        void productInUse(product.id)
          .then((open) => {
            if (cancelled || open || autoUpdated.current.has(key)) return;
            autoUpdated.current.add(key);
            enqueueInstall(product);
          })
          .catch(() => {
            // Update stays one press away.
          });
      }
    };
    attempt();
    const timer = setInterval(attempt, 30_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoUpdateKey]);

  // Run queued installs one at a time.
  const startId = nextToStart(downloads);
  useEffect(() => {
    if (!startId) return;
    const product = PRODUCTS_BY_ID.get(startId);
    const queued = downloads.find((item) => item.id === startId);
    const channel = queued?.channel ?? "full";
    const release = product ? releaseFor(product, channel) : null;
    const artifact = product ? artifactFor(product, channel) : null;
    if (!product || !release || release.version !== queued?.version || !artifact?.sha256) {
      setDownloads((previous) =>
        previous.map((item) =>
          item.id === startId
            ? { ...item, status: "failed", error: t("app.buildUnavailable"), finishedAt: Date.now() }
            : item,
        ),
      );
      return;
    }
    setDownloads((previous) =>
      previous.map((item) => (item.id === startId ? { ...item, status: "running" } : item)),
    );
    if (!isDesktop()) {
      // The browser preview has no installer; show the failure instead of hanging.
      setDownloads((previous) =>
        previous.map((item) =>
          item.id === startId
            ? { ...item, status: "failed", error: t("app.installNeedsDesktop"), finishedAt: Date.now() }
            : item,
        ),
      );
      return;
    }
    void installRelease({
      productId: product.id,
      version: release.version,
      channel,
      url: artifact.url,
      sha256: artifact.sha256,
      fileName: artifact.name,
      kind: artifact.kind,
      commercialId: product.authenticatedDownload ? (product.entitlementIds[0] ?? undefined) : undefined,
      resume: (queued?.downloaded ?? 0) > 0,
    })
      .then((result) => {
        if (result.action === "opened") {
          // A Mac disk image or a .deb was saved and its folder opened.
          setDownloads((previous) =>
            previous.map((item) =>
              item.id === startId ? { ...item, status: "done", finishedAt: Date.now() } : item,
            ),
          );
          setNotice(
            platform === "macos"
              ? t("app.savedMacDmg", { title: product.title })
              : t("app.savedPackage", { title: product.title }),
          );
          return;
        }
        setInstalled((previous) => ({
          ...previous,
          [product.id]: {
            version: result.version,
            executable: result.executable,
            installedAt: Date.now(),
          },
        }));
        setDownloads((previous) =>
          previous.map((item) =>
            item.id === startId ? { ...item, status: "done", finishedAt: Date.now() } : item,
          ),
        );
        setNotice(t("app.installedGame", { title: product.title, version: result.version }));
      })
      .catch((error: unknown) => {
        const text = message(error);
        if (text === "DOWNLOAD_PAUSED") {
          setDownloads((previous) => pauseDownloadState(previous, startId));
          setNotice(t("app.pausedGame", { title: product.title }));
          return;
        }
        if (text === "DOWNLOAD_CANCELLED") {
          setDownloads((previous) => previous.filter((item) => item.id !== startId));
          setNotice(t("app.cancelledGame", { title: product.title }));
          return;
        }
        setDownloads((previous) =>
          previous.map((item) =>
            item.id === startId
              ? { ...item, status: "failed", error: text, finishedAt: Date.now() }
              : item,
          ),
        );
        setNotice(text);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startId]);

  /** Save the .deb to Downloads and open the folder. No install is run. */
  async function handleExtraDownload(product: Product): Promise<void> {
    const release = releaseFor(product);
    const artifact = release?.artifacts["linux-deb"];
    if (!release || !artifact?.sha256) {
      setNotice(t("app.noVerifiedPackage"));
      return;
    }
    try {
      await installRelease({
        productId: product.id,
        version: release.version,
        url: artifact.url,
        sha256: artifact.sha256,
        fileName: artifact.name,
        kind: artifact.kind,
        commercialId: product.authenticatedDownload ? (product.entitlementIds[0] ?? undefined) : undefined,
        package: "deb",
        channel: installedChannel(product),
      });
      setNotice(t("app.savedPackage", { title: product.title }));
    } catch (error) {
      setNotice(message(error));
    }
  }

  async function handleLaunch(product: Product): Promise<void> {
    if (product.registryApp) {
      if (!isDesktop()) {
        setNotice(t("app.launchAppsNeedsDesktop"));
        return;
      }
      setBusy(product.id);
      try {
        await launchDesktopApp(product.id, product.handoffClientId);
        setNotice(t("app.launchedGame", { title: product.title }));
      } catch (error) {
        setNotice(message(error));
      } finally {
        setBusy(null);
      }
      return;
    }
    const executable = executableFor(product, platform);
    if (!executable) {
      setNotice(t("app.noPlatformBuild", { platform, title: product.title }));
      return;
    }
    if (!isDesktop()) {
      setNotice(t("app.launchGamesNeedsDesktop"));
      return;
    }
    setBusy(product.id);
    try {
      await launchProduct(product.id, executable, product.handoffClientId);
      setNotice(t("app.launchedGame", { title: product.title }));
    } catch (error) {
      setNotice(message(error));
    } finally {
      setBusy(null);
    }
  }

  async function handleWeb(product: Product): Promise<void> {
    if (!product.webUrl) return;
    try {
      if (isDesktop()) {
        await openWebGame(product.id, product.webUrl, product.title);
      } else {
        window.open(product.webUrl, "_blank", "noopener,noreferrer");
      }
    } catch (error) {
      setNotice(message(error));
    }
  }

  const openUrl = useCallback((url: string, doneNotice?: string): void => {
    if (isDesktop()) {
      void openExternal(url).then(
        () => {
          if (doneNotice) setNotice(doneNotice);
        },
        (error: unknown) => setNotice(message(error)),
      );
    } else {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }, []);

  function handleBuy(product: Product): void {
    openUrl(product.storeUrl, t("app.storeOpenedInBrowser"));
  }

  async function runBackend(label: string, action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      setNotice(`${label}: ${message(error)}`);
    }
  }

  function rowFor(product: Product): GameRow {
    const desktopCandidate = product.companion
      ? (PRODUCTS_BY_ID.get(product.companion) ?? null)
      : product.delivery === "native"
        ? product
        : null;
    const desktop =
      desktopCandidate && desktopCandidate.platforms.includes(platform) ? desktopCandidate : null;
    const owned = desktop ? canLaunchDesktop(desktop, entitlements) : false;
    const installedVersion = desktop ? (installed[desktop.id]?.version ?? null) : null;
    const latest = desktop ? latestVersion(desktop) : null;
    const installable = desktop ? canInstall(desktop) : false;
    const updateAvailable = !!desktop && hasUpdate(desktop) && installable;
    const hasWeb = product.webUrl !== null;
    const stateInput = {
      owned,
      hasDesktop: desktop !== null,
      hasWeb,
      installedVersion,
      latestVersion: latest,
      updateAvailable,
      canInstall: installable,
      includedWith: null,
    };
    const installing = desktop ? activeDownloads(downloads).find((item) => item.id === desktop.id) : undefined;
    const fraction =
      installing && installing.total ? Math.min(installing.downloaded / installing.total, 1) : null;
    const canLaunch =
      !!desktop && (desktop.registryApp === true || executableFor(desktop, platform) !== null);
    const live = catalog ? findLive(catalog, product.liveId) : null;
    let action = gameAction(
      {
        ...stateInput,
        installing: !!installing,
        installFraction: fraction,
        canLaunch,
        priceText: live ? formatPrice(live.priceCents, live.currency) : null,
      },
      t,
    );
    if (product.tool && action.kind === "launch") action = { kind: "launch", label: t("action.open") };
    let actionDisabled = action.kind === "none";
    if (desktop && comingTonight(desktop) && !installing) {
      action = {
        kind: "none",
        label: releaseChecked[desktop.id] ? t("app.noFullBuild") : t("app.checking"),
      };
      actionDisabled = true;
    } else if (desktop && macBrowserDownload(desktop) && action.kind === "install") {
      action = { kind: "install", label: t("app.downloadForMac") };
    } else if (desktop && platform === "macos" && action.kind === "install" && artifactFor(desktop)?.kind === "dmg") {
      action = { kind: "install", label: t("app.download") };
    }
    const debArtifact = desktop && platform === "linux" ? (releaseFor(desktop)?.artifacts["linux-deb"] ?? null) : null;
    const extraDownload = debArtifact?.sha256 && debArtifact.kind === "deb" ? { label: t("app.downloadDeb") } : null;
    const artifact = desktop ? artifactFor(desktop) : null;
    const detail = desktop ? details[desktop.id] : undefined;
    const sizeBytes =
      detail?.sizeBytes ??
      artifact?.size ??
      (desktop?.installSizeMb ? desktop.installSizeMb * 1024 * 1024 : null);
    const lastPlayedAt = playtime[product.id]?.lastPlayedAt ?? detail?.lastPlayedAt;
    const lastPlayed = lastPlayedAt
      ? new Date(lastPlayedAt).toLocaleDateString(LANGUAGE_LOCALES[language], { month: "short", day: "numeric" })
      : "-";
    return {
      product,
      desktop,
      title: product.title,
      blurb: product.blurb,
      state: gameState(stateInput, t),
      action,
      actionDisabled,
      sizeText: desktop ? formatBytes(sizeBytes) : t("common.web"),
      lastPlayed,
      playtime: playtime[product.id],
      running: Boolean(playtime[product.id]?.running || runningIds.includes(product.id) || (desktop && runningIds.includes(desktop.id))),
      favorite: preferences.favorites.includes(product.id),
      installedVersion,
      latestVersion: latest,
      updateAvailable,
      owned,
      hasWeb,
      freeText: desktop && freeIds.has(desktop.id) ? freeText : null,
      extraDownload,
    };
  }

  function buildOptions(row: GameRow) {
    const product = row.desktop;
    if (!product || !row.owned || !isDesktop()) return [];
    const preview = previewReleases[product.id];
    if (!preview && installedChannel(product) !== "preview") return [];
    const channels: readonly BuildChannel[] = ["full", "preview"];
    return channels.flatMap((channel) => {
      const release = releaseFor(product, channel);
      const artifact = artifactFor(product, channel);
      if (!release || !artifact?.sha256 || !installerSupported(artifact.kind, platform)) return [];
      const current = row.installedVersion === release.version;
      const label = channel === "full" ? t("app.buildFull") : t("app.buildPreview");
      return [{
        channel,
        label,
        version: release.version,
        current,
        action:
          artifact.kind === "dmg" || product.registryApp
            ? t("app.download")
            : current
              ? t("app.buildReinstall")
              : row.installedVersion
                ? t("app.buildSwitch")
                : t("app.buildInstall"),
      }];
    });
  }

  function runAction(row: GameRow): void {
    switch (row.action.kind) {
      case "update":
      case "install":
        if (row.desktop) void handleInstall(row.desktop);
        break;
      case "launch":
        if (row.desktop) void handleLaunch(row.desktop);
        break;
      case "web":
        void handleWeb(row.product);
        break;
      case "buy":
        handleBuy(row.product);
        break;
      default:
        break;
    }
  }

  const allRows = catalogProducts.filter((product) => !product.companionOf).map(rowFor);
  function runSlideAction(action: { type: ActionType; target: string }): void {
    if (action.type === "store" || action.type === "news") {
      openUrl(`https://lakesidegames.net${action.target}`);
      return;
    }
    const rowId = SLIDE_GAME_TO_ROW[action.target];
    const row = rowId ? allRows.find((entry) => entry.product.id === rowId) : undefined;
    if (!row) return;
    // The row decides what Install, Update or Play means for this machine.
    runAction(row);
  }
  const rows = allRows.filter((row) => libraryIds.has(row.product.id));
  const selectedRow = gameId ? (allRows.find((row) => row.product.id === gameId) ?? null) : null;
  const running = activeDownloads(downloads);
  const showSignIn = ready && !session && !guest;
  const quickGames = rows
    .filter((row) => row.favorite || row.running || row.installedVersion !== null)
    .slice(0, 4);
  const installedCount = rows.filter((row) => row.installedVersion !== null).length;
  const updatesCount = rows.filter((row) => row.updateAvailable).length;
  const favoritesCount = rows.filter((row) => row.favorite).length;
  const totalPlaytimeMs = rows.reduce((sum, row) => sum + (row.playtime?.milliseconds ?? 0), 0);
  const runningTitles = rows.filter((row) => row.running).map((row) => row.title);

  const signedInAccountName = session?.username ?? null;

  return (
    <LanguageProvider language={language} onLanguage={handleLanguage}>
    <div className="app">
      <TopBar
        view={view}
        onView={(next) => {
          setView(next);
          setGameId(null);
        }}
        downloadCount={running.length}
        accountName={signedInAccountName}
        onAccount={() => {
          if (session) {
            setView("account");
            setGameId(null);
          } else {
            setGuest(false);
            setView("library");
          }
        }}
        onOpenPalette={() => setPaletteOpen(true)}
        quickGames={quickGames}
        onQuickPlay={(row) => {
          if (row.action.kind === "launch" || row.action.kind === "web") {
            runAction(row);
          } else {
            setView("library");
            setGameId(row.product.id);
          }
        }}
      />

      <div className="workspace">
      {updateInfo ? (
        <div className="update-bar" role="status">
          <span>
            <strong>{t("app.updateAvailable", { version: updateInfo.version })}</strong>{" "}
            {updateInfo.notes || t("app.updateNotesFallback")}
          </span>
          <button
            type="button"
            className="btn sm p"
            onClick={() => void handleInstallUpdate()}
            disabled={updating}
          >
            {updating
              ? updateProgress === null
                ? t("app.updateDownloading")
                : t("app.updateInstalling", { percent: Math.round(updateProgress * 100) })
              : t("app.updateAndRestart")}
          </button>
          <button
            type="button"
            className="btn sm"
            onClick={() => setUpdateInfo(null)}
            disabled={updating}
          >
            {t("app.later")}
          </button>
        </div>
      ) : null}

      <main className={view === "home" && ready && !showSignIn ? "page flush" : "page"}>
        {!ready ? (
          <div className="loading">{t("app.loadingLibrary")}</div>
        ) : showSignIn ? (
          <SignInView
            freeGames={rows.filter((row) => row.product.entitlementIds.length === 0)}
            language={language}
            onLanguage={handleLanguage}
            onSignIn={(provider) => void handleSignIn(provider)}
            onGuest={continueAsGuest}
          />
        ) : view === "home" ? (
          <HomeView
            feed={homeFeed}
            freeAccess={freeAccess}
            player={playerState(rows)}
            onSlideAction={runSlideAction}
            continueList={continuePlaying(rows, installed, details)}
            recent={recentlyUpdated(
              notes,
              Object.fromEntries(catalogProducts.map((product) => [product.id, product.companionOf ? (PRODUCTS_BY_ID.get(product.companionOf)?.title ?? product.title) : product.title])),
              5,
            )}
            account={session ? accountSummary(session.username, catalog, serverEntitlements, freeText, language) : null}
            libraryCount={rows.length}
            installedCount={installedCount}
            updatesCount={updatesCount}
            favoritesCount={favoritesCount}
            totalPlaytimeMs={totalPlaytimeMs}
            onUpdateAll={handleUpdateAll}
            onPlay={(row) => (row.desktop ? void handleLaunch(row.desktop) : undefined)}
            onUpdate={(row) => runAction(row)}
            onOpenGame={(id) => {
              setView("library");
              setGameId(PRODUCTS_BY_ID.get(id)?.companionOf ?? id);
            }}
            onLibrary={() => setView("library")}
            onAccount={() => {
              setView("account");
              setGameId(null);
            }}
          />
        ) : view === "library" && selectedRow ? (
          <GameView
            key={selectedRow.product.id}
            row={selectedRow}
            session={session}
            entitlements={entitlements}
            catalog={catalog}
            notes={selectedRow.desktop ? (notes[selectedRow.desktop.id] ?? []) : []}
            location={selectedRow.desktop ? (details[selectedRow.desktop.id]?.location ?? null) : null}
            capabilities={capabilities}
            platform={platform}
            busy={busy === selectedRow.desktop?.id}
            launchArgs={selectedRow.desktop ? (preferences.launchArgs[selectedRow.desktop.id] ?? "") : ""}
            onSaveLaunchArgs={async (value) => {
              const targetId = selectedRow.desktop?.id;
              if (!targetId) return;
              const nextArgs = { ...preferences.launchArgs };
              if (value.trim()) nextArgs[targetId] = value.trim();
              else delete nextArgs[targetId];
              await updatePreferences({ ...preferences, launchArgs: nextArgs });
            }}
            onToggleFavorite={() => void updatePreferences(toggleFavorite(preferences, selectedRow.product.id))}
            onVerify={async () => {
              const desktop = selectedRow.desktop;
              if (!desktop) {
                return { ok: false, status: "unsupported", checkedFiles: 0, totalBytes: 0, message: t("app.verifyBrowserUnsupported") };
              }
              return verifyProduct(desktop.id, executableFor(desktop, platform));
            }}
            onBack={() => setGameId(null)}
            onAction={() => runAction(selectedRow)}
            onWeb={() => void handleWeb(selectedRow.product)}
            onExtraDownload={() => (selectedRow.desktop ? void handleExtraDownload(selectedRow.desktop) : undefined)}
            onBuy={() => handleBuy(selectedRow.product)}
            onOpenUrl={(url) => openUrl(url)}
            onOpenFolder={() =>
              selectedRow.desktop
                ? void runBackend(t("app.openFolder"), () => openInstallFolder(selectedRow.desktop!.id))
                : undefined
            }
            buildOptions={buildOptions(selectedRow)}
            onRefreshBuilds={isDesktop() && selectedRow.desktop && selectedRow.owned ? () => {
              setBuildRefresh((refresh) => refresh + 1);
              setNotice(t("app.checkingBuilds"));
            } : undefined}
            changingBuild={activeDownloads(downloads).some((item) => item.id === selectedRow.desktop?.id)}
            onBuild={(channel) => {
              if (selectedRow.desktop) void handleInstall(selectedRow.desktop, channel);
            }}
            canReinstall={
              !!selectedRow.desktop && canInstall(selectedRow.desktop) && !macBrowserDownload(selectedRow.desktop)
            }
            onReinstall={() => (selectedRow.desktop ? void handleInstall(selectedRow.desktop) : undefined)}
            onUninstall={() => {
              const desktop = selectedRow.desktop;
              if (!desktop) return;
              void runBackend(t("app.uninstall"), async () => {
                await uninstallProduct(desktop.id);
                setInstalled((previous) => {
                  const next = { ...previous };
                  delete next[desktop.id];
                  return next;
                });
                setNotice(t("app.uninstalledGame", { title: desktop.title }));
              });
            }}
          />
        ) : view === "library" ? (
          <LibraryView
            rows={rows}
            signedIn={session !== null}
            onSelect={(row) => setGameId(row.product.id)}
            onAction={runAction}
            onToggleFavorite={(id) => void updatePreferences(toggleFavorite(preferences, id))}
            onUpdateAll={handleUpdateAll}
            onSignIn={() => setGuest(false)}
          />
        ) : view === "store" ? (
          <StoreView
            catalog={catalog}
            live={catalogResult?.live ?? false}
            entitlements={entitlements}
            freeIds={freeIds}
            freeText={freeText}
            freeWeek={freeUntilText(freeAccess, new Date(), language)}
            products={catalogProducts.filter((product) => !product.companionOf)}
            signedIn={session !== null}
            onBuy={handleBuy}
            onSignIn={() => setGuest(false)}
            onOpenUrl={(url) => openUrl(url)}
            onOpenGame={(product) => {
              setView("library");
              setGameId(product.id);
            }}
            onRefresh={() =>
              void refreshEntitlements().then(
                () => setNotice(t("app.purchasesRefreshed")),
                (error: unknown) => setNotice(message(error)),
              )
            }
          />
        ) : view === "downloads" ? (
          <DownloadsView
            items={downloads}
            storage={storage}
            bandwidthLimitBps={preferences.bandwidthLimitBps}
            capabilities={capabilities}
            onCancelQueued={handleCancelDownload}
            onPauseActive={handlePauseDownload}
            onResumePaused={handleResumeDownload}
            onMoveUp={(id) => setDownloads((previous) => moveDownloadUp(previous, id))}
            onRetry={(id) => {
              const product = PRODUCTS_BY_ID.get(id);
              if (product) enqueueInstall(product, downloads.find((item) => item.id === id)?.channel);
            }}
            onBandwidthChange={(bps) =>
              void updatePreferences({ ...preferences, bandwidthLimitBps: bps })
            }
            onOpenFolder={() => {
              void runBackend(t("app.openFolder"), () => openInstallFolder(null));
            }}
            installRoot={installRoot}
            onSetInstallRoot={async (path) => {
              const used = await setInstallRootSetting(path);
              setInstallRoot(used);
              return used;
            }}
          />
        ) : view === "settings" ? (
          <SettingsView
            preferences={preferences}
            language={language}
            onLanguage={handleLanguage}
            installRoot={installRoot}
            capabilities={capabilities}
            platform={platform}
            desktop={isDesktop()}
            onUpdatePreferences={(next) => void updatePreferences(next)}
            onSetInstallRoot={async (path) => {
              const used = await setInstallRootSetting(path);
              setInstallRoot(used);
              return used;
            }}
            onOpenRootFolder={() => {
              void runBackend(t("app.openFolder"), () => openInstallFolder(null));
            }}
            onCheckUpdate={() => {
              if (!isDesktop()) {
                setNotice(t("app.autoUpdateDesktopOnly"));
                return;
              }
              void checkForUpdate()
                .then((info) => {
                  if (info) setUpdateInfo(info);
                  else setNotice(t("app.launcherUpToDate"));
                })
                .catch((error: unknown) => setNotice(message(error)));
            }}
          />
        ) : (
          <AccountView
            session={session}
            entitlements={entitlements}
            catalog={catalog}
            onSignIn={(provider) => void handleSignIn(provider)}
            onSignOut={() => void handleSignOut()}
            onOpenUrl={(url) => openUrl(url)}
            onRefresh={() =>
              void refreshEntitlements().then(
                () => setNotice(t("app.purchasesRefreshed")),
                (error: unknown) => setNotice(message(error)),
              )
            }
            accountUrl={ACCOUNT_URL}
          />
        )}
      </main>
      </div>

      {notice ? (
        <div className="toast" role="status">
          {notice}
        </div>
      ) : null}

      <CommandPalette
        open={paletteOpen}
        rows={rows}
        onClose={() => setPaletteOpen(false)}
        onOpenGame={(id) => {
          setView("library");
          setGameId(id);
        }}
        onLaunchGame={runAction}
        onView={(next) => {
          setView(next);
          setGameId(null);
        }}
        onTheme={(theme) => void updatePreferences({ ...preferences, theme })}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <StatusBar
        items={downloads}
        runningTitles={runningTitles}
        bandwidthLimitBps={preferences.bandwidthLimitBps}
        onOpenDownloads={() => {
          setView("downloads");
          setGameId(null);
        }}
        onOpenSettings={() => {
          setView("settings");
          setGameId(null);
        }}
        onPauseResume={(id, paused) => {
          if (paused) handleResumeDownload(id);
          else handlePauseDownload(id);
        }}
      />
    </div>
    </LanguageProvider>
  );
}
