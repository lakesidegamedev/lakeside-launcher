// Thin wrapper over Tauri commands. Every call degrades to a clear error in a
// plain browser, so the Vite build stays inspectable without the desktop shell.

import { FREE_ACCESS_OFF, parseFreeAccess, type FreeAccess } from "./freeAccess";

export function isDesktop(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isDesktop()) {
    throw new Error("This action needs the desktop launcher.");
  }
  const { invoke: tauriInvoke } = await import("@tauri-apps/api/core");
  return tauriInvoke<T>(command, args);
}

export interface SignInStart {
  returnUrl: string;
  port: number;
  state: string;
}

export async function beginSignIn(): Promise<SignInStart> {
  return invoke<SignInStart>("begin_sign_in");
}

export async function onSignInCode(handler: (code: string) => void): Promise<() => void> {
  if (!isDesktop()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  const unlisten = await listen<string>("sign-in-code", (event) => handler(event.payload));
  return unlisten;
}

export async function openExternal(url: string): Promise<void> {
  await invoke<void>("open_external", { url });
}

export async function openWebGame(productId: string, url: string, title: string): Promise<void> {
  await invoke<void>("open_web_game", { productId, url, title });
}

export async function launchProduct(
  productId: string,
  executable: string,
  handoffClientId?: string,
): Promise<void> {
  await invoke<void>("launch_product", {
    productId,
    executable,
    handoffClientId: handoffClientId ?? null,
  });
}

export interface DesktopApp {
  version: string;
  installLocation: string;
}

/** Windows app detected from its own uninstall registry entry, or null. */
export async function detectDesktopApp(productId: string): Promise<DesktopApp | null> {
  try {
    return await invoke<DesktopApp | null>("detect_desktop_app", { productId });
  } catch {
    return null;
  }
}

export async function launchDesktopApp(
  productId: string,
  handoffClientId?: string,
): Promise<void> {
  await invoke<void>("launch_desktop_app", {
    productId,
    handoffClientId: handoffClientId ?? null,
  });
}

export type BuildChannel = "full" | "preview";

export interface ReleaseArtifact {
  name: string;
  kind: string;
  url: string;
  size: number | null;
  sha256: string | null;
}

export interface ReleaseProduct {
  name: string;
  version: string;
  tag: string;
  publishedAt: string | null;
  notesUrl: string | null;
  artifacts: Record<string, ReleaseArtifact>;
}

export interface ReleaseManifest {
  schema: number;
  channel: string;
  generatedAt: string;
  products: Record<string, ReleaseProduct>;
  previews?: Record<string, ReleaseProduct>;
}

export async function getReleaseManifest(): Promise<ReleaseManifest> {
  return invoke<ReleaseManifest>("get_release_manifest");
}

/**
 * Release details for a paid product, read by the launcher backend with the
 * stored session. Null when nothing is published or the player is signed out.
 */
export async function getAccountRelease(commercialId: string, channel: BuildChannel = "full"): Promise<ReleaseProduct | null> {
  return invoke<ReleaseProduct | null>("account_release", { commercialId, channel });
}

export interface InstallProgress {
  productId: string;
  downloaded: number;
  total: number | null;
}

export interface InstallResult {
  version: string;
  executable: string;
  action: "install" | "update" | "reinstall" | "opened";
}

export interface InstalledProduct {
  version: string;
  executable: string;
  installedAt: number;
}

export async function installedProducts(): Promise<Record<string, InstalledProduct>> {
  return invoke<Record<string, InstalledProduct>>("installed_products");
}

export interface InstallRequest {
  productId: string;
  version: string;
  url: string;
  sha256: string;
  fileName: string;
  kind: string;
  /** Set for paid builds: the commercial product id for the accounts download. */
  commercialId?: string;
  /** Save-only package instead of this system's installer: "deb". */
  package?: string;
  channel?: BuildChannel;
  /** Attempt HTTP Range resume from an existing partial download. */
  resume?: boolean;
}

export async function isInstalled(executable: string): Promise<boolean> {
  try {
    return await invoke<boolean>("is_installed", { executable });
  } catch {
    return false;
  }
}

export async function installRelease(request: InstallRequest): Promise<InstallResult> {
  return invoke<InstallResult>("install_release", {
    ...request,
    commercialId: request.commercialId ?? null,
    package: request.package ?? null,
    channel: request.channel ?? null,
    resume: request.resume ?? false,
  });
}

export async function pauseDownload(productId: string): Promise<boolean> {
  return invoke<boolean>("pause_download", { productId });
}

export async function cancelDownload(productId: string): Promise<boolean> {
  return invoke<boolean>("cancel_download", { productId });
}

export async function setBandwidthLimit(bytesPerSec: number): Promise<void> {
  await invoke<void>("set_bandwidth_limit", { bytesPerSec });
}

export async function onInstallProgress(
  handler: (progress: InstallProgress) => void,
): Promise<() => void> {
  if (!isDesktop()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen<InstallProgress>("install-progress", (event) => handler(event.payload));
}

export interface PlatformSession {
  username: string;
  email: string | null;
  provider: string;
  avatarUrl: string | null;
}

export async function platformSession(): Promise<PlatformSession | null> {
  return invoke<PlatformSession | null>("platform_session");
}

export async function platformExchange(code: string): Promise<PlatformSession> {
  return invoke<PlatformSession>("platform_exchange", { code });
}

export async function platformEntitlements(): Promise<Record<string, string>> {
  return invoke<Record<string, string>>("platform_entitlements");
}

export async function platformSignOut(): Promise<void> {
  await invoke<void>("platform_sign_out");
}

/** The live store catalog as raw JSON. Browser previews ask the site directly. */
export async function fetchLiveCatalog(): Promise<unknown> {
  if (isDesktop()) return invoke<unknown>("fetch_live_catalog");
  const response = await fetch("https://lakesidegames.net/account/api/catalog");
  if (!response.ok) throw new Error(`The store catalog returned ${response.status}`);
  return response.json();
}

export interface PatchNote {
  version: string;
  publishedAt: string | null;
  body: string;
}

/** The latest published release notes behind a manifest notes link. Empty when none. */
export async function getPatchNotes(notesUrl: string, limit = 3): Promise<PatchNote[]> {
  return invoke<PatchNote[]>("patch_notes", { notesUrl, limit });
}

/**
 * Backend commands the redesigned screens use that may not exist in this build
 * of the desktop shell. The Rust side reports its own list through
 * `launcher_capabilities`; a shell without that command supports none of them.
 */
export type Capability =
  | "open_install_folder"
  | "uninstall_product"
  | "install_details"
  | "set_install_root"
  | "verify_product"
  | "storage_summary"
  | "pause_download"
  | "cancel_download"
  | "set_bandwidth_limit"
  | "preferences"
  | "running_products";

export async function getCapabilities(): Promise<ReadonlySet<Capability>> {
  try {
    const list = await invoke<string[]>("launcher_capabilities");
    return new Set(list as Capability[]);
  } catch {
    return new Set();
  }
}

/** Open a game's install folder, or the install root when no product is given. */
export async function openInstallFolder(productId: string | null): Promise<void> {
  await invoke<void>("open_install_folder", { productId });
}

export async function getInstallRoot(): Promise<string> {
  return invoke<string>("get_install_root");
}

/** Use a new install folder for new installs, or the default when null. Resolves to the folder in use. */
export async function setInstallRoot(path: string | null): Promise<string> {
  return invoke<string>("set_install_root", { path });
}

export async function uninstallProduct(productId: string): Promise<void> {
  await invoke<void>("uninstall_product", { productId });
}

export interface InstallDetails {
  location: string;
  sizeBytes: number | null;
  lastPlayedAt: number | null;
  freeSpaceBytes: number | null;
}

export async function installDetails(productId: string): Promise<InstallDetails> {
  return invoke<InstallDetails>("install_details", { productId });
}

/**
 * The home feed. The desktop shell fetches and validates it (https, studio
 * hosts, schema). A browser preview asks the site directly; if the site blocks
 * that, the caller falls back to the bundled slides. Slides are validated again
 * in the webview either way.
 */
export async function fetchHomeFeed(): Promise<import("../components/home/slides").HomeFeed | null> {
  if (isDesktop()) return invoke<import("../components/home/slides").HomeFeed>("fetch_home_feed");
  const response = await fetch("https://lakesidegames.net/download/launcher/home.json");
  if (!response.ok) return null;
  return (await response.json()) as import("../components/home/slides").HomeFeed;
}

/** The studio free-access switch (the public answer the entitlements read), with its end time. */
export async function fetchFreeAccess(): Promise<FreeAccess> {
  if (isDesktop()) return parseFreeAccess(await invoke<unknown>("free_access_status"));
  const response = await fetch("https://lakesidegames.net/account/api/free-access");
  if (!response.ok) return FREE_ACCESS_OFF;
  return parseFreeAccess(await response.json());
}

export interface Playtime {
  milliseconds: number;
  lastPlayedAt: number;
  running: boolean;
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  earnedAt: string | null;
}

export interface Achievements {
  status: "local" | "synced" | "unsupported" | "unlinked" | "expired" | "pending";
  achievements: Achievement[];
}

export function readPlaytime(): Promise<Record<string, Playtime>> {
  return invoke("playtime");
}

export interface VerifyReport {
  ok: boolean;
  status: string;
  checkedFiles: number;
  totalBytes: number;
  message: string;
}

export interface StorageEntry {
  productId: string;
  bytes: number;
  files: number;
  path: string;
}

export async function verifyProduct(productId: string, executable: string | null): Promise<VerifyReport> {
  return invoke<VerifyReport>("verify_product", { productId, executable });
}

export async function storageSummary(): Promise<StorageEntry[]> {
  return invoke<StorageEntry[]>("storage_summary");
}

export async function getPreferences(): Promise<import("./preferences").LauncherPreferences> {
  return invoke<import("./preferences").LauncherPreferences>("get_preferences");
}

export async function savePreferences(
  preferences: import("./preferences").LauncherPreferences,
): Promise<import("./preferences").LauncherPreferences> {
  return invoke<import("./preferences").LauncherPreferences>("save_preferences", { preferences });
}

/** Whether a product is open now, including one started outside the launcher. */
export async function productInUse(productId: string): Promise<boolean> {
  return invoke<boolean>("product_in_use", { productId });
}

export async function runningProducts(): Promise<string[]> {
  return invoke<string[]>("running_products");
}

export async function onRunningChanged(handler: (ids: string[]) => void): Promise<() => void> {
  if (!isDesktop()) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen<string[]>("running-changed", (event) => handler(event.payload));
}

export function readAchievements(productId: string): Promise<Achievements> {
  return productId === "ahd"
    ? invoke("ahd_achievements")
    : invoke("local_achievements", { productId });
}

export interface SaveBackup {
  id: string;
  productId: string;
  label: string;
  createdAt: number;
  fileCount: number;
  totalBytes: number;
}

export function listSaveBackups(productId: string): Promise<SaveBackup[]> {
  return invoke<SaveBackup[]>("list_save_backups", { productId });
}

export function createSaveBackup(productId: string, label?: string): Promise<SaveBackup> {
  return invoke<SaveBackup>("create_save_backup", { productId, label: label ?? null });
}

export function restoreSaveBackup(productId: string, backupId: string): Promise<SaveBackup> {
  return invoke<SaveBackup>("restore_save_backup", { productId, backupId });
}

export function deleteSaveBackup(productId: string, backupId: string): Promise<void> {
  return invoke<void>("delete_save_backup", { productId, backupId });
}
