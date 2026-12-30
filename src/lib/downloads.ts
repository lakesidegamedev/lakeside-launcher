// The download queue as plain data, so the Downloads tab, the bottom bar and
// the tests all read the same thing.

import type { BuildChannel } from "./tauri";

/**
 * Programs whose newer build should be installed now without being asked.
 * Each version is tried once, so a failed update waits for the player.
 */
export function dueAutoUpdates<T extends { id: string; autoUpdate?: boolean }>(
  products: readonly T[],
  newer: (product: T) => string | null,
  tried: ReadonlySet<string>,
): readonly { product: T; version: string }[] {
  return products.flatMap((product) => {
    const version = product.autoUpdate ? newer(product) : null;
    return version && !tried.has(`${product.id} ${version}`) ? [{ product, version }] : [];
  });
}

export type DownloadStatus = "queued" | "running" | "paused" | "done" | "failed";

export const SPARKLINE_SAMPLES = 30;

export interface DownloadItem {
  /** Product id; one active item per product. */
  id: string;
  title: string;
  kind: "install" | "update" | "reinstall";
  version: string;
  channel?: BuildChannel;
  status: DownloadStatus;
  downloaded: number;
  total: number | null;
  /** Smoothed bytes per second, null until two samples exist. */
  speed: number | null;
  /** Rolling throughput history (bytes/sec) for the live sparkline. */
  speedHistory?: number[];
  sampleAt: number | null;
  error: string | null;
  finishedAt: number | null;
}

export function newDownload(
  id: string,
  title: string,
  kind: "install" | "update" | "reinstall",
  version: string,
  channel: BuildChannel = "full",
): DownloadItem {
  return {
    id,
    title,
    kind,
    version,
    channel,
    status: "queued",
    downloaded: 0,
    total: null,
    speed: null,
    speedHistory: [],
    sampleAt: null,
    error: null,
    finishedAt: null,
  };
}

/** Fold a progress event into an item, smoothing the speed and appending sparkline history. */
export function applyProgress(
  item: DownloadItem,
  downloaded: number,
  total: number | null,
  now: number,
): DownloadItem {
  let speed = item.speed;
  const history = item.speedHistory ? [...item.speedHistory] : [];
  if (item.sampleAt !== null && now > item.sampleAt && downloaded >= item.downloaded) {
    const instant = ((downloaded - item.downloaded) * 1000) / (now - item.sampleAt);
    speed = item.speed === null ? instant : item.speed * 0.7 + instant * 0.3;
    history.push(Math.max(0, speed));
    if (history.length > SPARKLINE_SAMPLES) {
      history.splice(0, history.length - SPARKLINE_SAMPLES);
    }
  }
  return { ...item, downloaded, total, speed, speedHistory: history, sampleAt: now };
}

export function fractionOf(item: DownloadItem): number | null {
  if (!item.total || item.total <= 0) return null;
  return Math.min(item.downloaded / item.total, 1);
}

export function etaSeconds(item: DownloadItem): number | null {
  if (!item.total || !item.speed || item.speed <= 0) return null;
  return Math.max(item.total - item.downloaded, 0) / item.speed;
}

export function activeDownloads(items: readonly DownloadItem[]): readonly DownloadItem[] {
  return items.filter(
    (item) => item.status === "queued" || item.status === "running" || item.status === "paused",
  );
}

/** The id to start next: nothing while one runs, else the first queued. */
export function nextToStart(items: readonly DownloadItem[]): string | null {
  if (items.some((item) => item.status === "running")) return null;
  return items.find((item) => item.status === "queued")?.id ?? null;
}

/** Moves a queued item one slot earlier in the queue (behind any running item). */
export function moveDownloadUp(items: readonly DownloadItem[], id: string): DownloadItem[] {
  const index = items.findIndex((item) => item.id === id);
  if (index <= 0 || items[index]?.status !== "queued") return [...items];
  let swapIndex = -1;
  for (let i = index - 1; i >= 0; i -= 1) {
    if (items[i]?.status === "queued") {
      swapIndex = i;
      break;
    }
  }
  if (swapIndex < 0) return [...items];
  const next = [...items];
  const current = next[index]!;
  next[index] = next[swapIndex]!;
  next[swapIndex] = current;
  return next;
}

export function pauseDownloadState(items: readonly DownloadItem[], id: string): DownloadItem[] {
  return items.map((item) =>
    item.id === id && (item.status === "running" || item.status === "queued")
      ? { ...item, status: "paused", speed: null, sampleAt: null, error: null }
      : item,
  );
}

export function resumeDownloadState(items: readonly DownloadItem[], id: string): DownloadItem[] {
  return items.map((item) =>
    item.id === id && item.status === "paused"
      ? { ...item, status: "queued", sampleAt: null, error: null }
      : item,
  );
}
