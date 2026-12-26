import { useT } from "../i18n";
import { activeDownloads, fractionOf, type DownloadItem } from "../lib/downloads";
import { formatBytes, formatSpeed } from "../lib/format";
import { formatBandwidthLimit } from "../lib/preferences";

interface Props {
  items: readonly DownloadItem[];
  runningTitles: readonly string[];
  bandwidthLimitBps: number;
  onOpenDownloads: () => void;
  onOpenSettings: () => void;
  onPauseResume: (id: string, paused: boolean) => void;
}

export function StatusBar({
  items,
  runningTitles,
  bandwidthLimitBps,
  onOpenDownloads,
  onOpenSettings,
  onPauseResume,
}: Props): JSX.Element {
  const t = useT();
  const active = activeDownloads(items);
  const current =
    active.find((item) => item.status === "running") ??
    active.find((item) => item.status === "paused") ??
    active[0];

  const runningBadge =
    runningTitles.length > 0 ? (
      <span className="status-running">
        <i className="pulse-dot" aria-hidden="true" />
        {t("status.playing", { title: runningTitles[0] ?? "" })}
        {runningTitles.length > 1 ? ` +${runningTitles.length - 1}` : ""}
      </span>
    ) : null;

  const capBadge =
    bandwidthLimitBps > 0 ? (
      <button type="button" className="textlink status-cap" onClick={onOpenSettings}>
        {t("status.cap", { limit: formatBandwidthLimit(bandwidthLimitBps) })}
      </button>
    ) : null;

  if (!current) {
    return (
      <footer className="status">
        <span>{t("status.idle")}</span>
        {runningBadge}
        <span className="sp" />
        {capBadge}
        <button type="button" className="textlink" onClick={onOpenDownloads}>
          {t("status.downloads")}
        </button>
      </footer>
    );
  }
  const fraction = fractionOf(current);
  const waiting = active.length - 1;
  const paused = current.status === "paused";
  return (
    <footer className="status">
      <span>
        <b>
          {paused
            ? t("status.paused")
            : current.status === "running"
              ? t("status.downloading")
              : t("status.waiting")}
        </b>{" "}
        {current.title} {current.version}
      </span>
      <span className="bar" aria-hidden="true">
        <i
          className={paused ? "paused" : undefined}
          style={{ width: `${Math.round((fraction ?? 0) * 100)}%` }}
        />
      </span>
      <span>
        {fraction === null
          ? formatBytes(current.downloaded)
          : `${Math.round(fraction * 100)}%`}
        {current.speed && !paused ? `, ${formatSpeed(current.speed)}` : ""}
      </span>
      {waiting > 0 ? <span className="muted">{t("status.moreWaiting", { count: waiting })}</span> : null}
      {runningBadge}
      <span className="sp" />
      {current.status === "running" || paused ? (
        <button
          type="button"
          className="textlink"
          onClick={() => onPauseResume(current.id, paused)}
        >
          {paused ? t("status.resume") : t("status.pause")}
        </button>
      ) : null}
      {capBadge}
      <button type="button" className="textlink" onClick={onOpenDownloads}>
        {t("status.downloads")}
      </button>
    </footer>
  );
}
