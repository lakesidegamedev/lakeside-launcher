import { useState } from "react";
import { useT } from "../i18n";
import { activeDownloads, etaSeconds, fractionOf, type DownloadItem } from "../lib/downloads";
import { formatBytes, formatDay, formatEta, formatSpeed } from "../lib/format";
import { BANDWIDTH_OPTIONS, formatBandwidthLimit } from "../lib/preferences";
import type { Capability, StorageEntry } from "../lib/tauri";
import { PRODUCTS_BY_ID } from "../catalog";

interface Props {
  items: readonly DownloadItem[];
  installRoot: string | null;
  storage: readonly StorageEntry[];
  bandwidthLimitBps: number;
  capabilities: ReadonlySet<Capability>;
  onCancelQueued: (id: string) => void;
  onPauseActive: (id: string) => void;
  onResumePaused: (id: string) => void;
  onMoveUp: (id: string) => void;
  onRetry: (id: string) => void;
  onBandwidthChange: (bps: number) => void;
  onOpenFolder: () => void;
  onSetInstallRoot: (path: string | null) => Promise<string>;
}

const VERB_KEY: Record<DownloadItem["kind"], "downloads.kindInstall" | "downloads.kindUpdate" | "downloads.kindReinstall"> = {
  install: "downloads.kindInstall",
  update: "downloads.kindUpdate",
  reinstall: "downloads.kindReinstall",
};

function Sparkline({ samples }: { samples: readonly number[] }): JSX.Element {
  const width = 260;
  const height = 46;
  const data = samples.length >= 2 ? samples : [0, ...samples];
  const peak = Math.max(...data, 1024);
  const step = width / Math.max(data.length - 1, 1);
  const points = data.map((value, idx) => {
    const x = (idx * step).toFixed(1);
    const y = (height - 4 - (value / peak) * (height - 10)).toFixed(1);
    return `${x},${y}`;
  });
  const line = points.join(" ");
  const area = `0,${height} ${line} ${width},${height}`;
  return (
    <svg className="sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <polygon className="spark-area" points={area} />
      <polyline className="spark-line" points={line} />
    </svg>
  );
}

function ItemCell({ item }: { item: DownloadItem }): JSX.Element {
  const t = useT();
  const verb = t(VERB_KEY[item.kind]);
  const channel = item.channel === "preview" ? t("downloads.preview") : null;
  return (
    <>
      <b>{item.title}</b>
      <br />
      <small className="muted">
        {verb} {item.version}
        {channel ? ` · ${channel}` : ""}
      </small>
    </>
  );
}

export function DownloadsView({
  items,
  installRoot,
  storage,
  bandwidthLimitBps,
  capabilities,
  onCancelQueued,
  onPauseActive,
  onResumePaused,
  onMoveUp,
  onRetry,
  onBandwidthChange,
  onOpenFolder,
  onSetInstallRoot,
}: Props): JSX.Element {
  const t = useT();
  const [draft, setDraft] = useState("");
  const [rootMessage, setRootMessage] = useState<string | null>(null);
  const active = activeDownloads(items);
  const running = active.find((item) => item.status === "running") ?? active.find((item) => item.status === "paused") ?? null;
  const queued = active.filter((item) => item.id !== running?.id);
  const finished = items.filter((item) => item.status === "done" || item.status === "failed");
  const folder = capabilities.has("open_install_folder");
  const canChangeRoot = capabilities.has("set_install_root");
  const totalStorage = storage.reduce((sum, entry) => sum + entry.bytes, 0);
  const capText = bandwidthLimitBps > 0 ? formatBandwidthLimit(bandwidthLimitBps) : t("downloads.unlimited");

  const applyRoot = async (next: string | null) => {
    setRootMessage(null);
    try {
      const updated = await onSetInstallRoot(next);
      setDraft("");
      setRootMessage(t("downloads.newRootSet", { path: updated }));
    } catch (error) {
      setRootMessage(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <section>
      <div className="head">
        <h1>{t("downloads.title")}</h1>
        <span className="muted">
          {active.length > 0 ? t("downloads.activeCount", { count: active.length }) : t("downloads.queueIdle")} · {t("downloads.cap", { limit: capText })}
        </span>
      </div>

      {running ? (
        <div className="panel download-hero">
          <div className="dh-head">
            <div>
              <span className={running.status === "paused" ? "state warn" : "state ok"}>
                {running.status === "paused" ? t("downloads.paused") : t("downloads.downloading")}
              </span>
              <h2>
                {running.title}{" "}
                <span className="muted">{running.version}</span>
                {running.channel === "preview" ? <span className="tag">{t("downloads.preview")}</span> : null}
              </h2>
              <p className="muted">
                {running.total
                  ? t("downloads.progressOf", {
                      downloaded: formatBytes(running.downloaded),
                      total: formatBytes(running.total),
                    })
                  : formatBytes(running.downloaded)}
                {running.status === "running" && running.speed ? ` · ${formatSpeed(running.speed)}` : ""}
                {running.status === "running" && etaSeconds(running) !== null
                  ? ` · ${t("downloads.remainingLeft", { eta: formatEta(etaSeconds(running)) })}`
                  : ""}
              </p>
            </div>
            <div className="dh-actions">
              {running.status === "paused" ? (
                <button type="button" className="btn p sm" onClick={() => onResumePaused(running.id)}>
                  {t("downloads.resume")}
                </button>
              ) : (
                <button type="button" className="btn sm" onClick={() => onPauseActive(running.id)}>
                  {t("downloads.pause")}
                </button>
              )}
              <button type="button" className="btn sm danger" onClick={() => onCancelQueued(running.id)}>
                {t("downloads.cancel")}
              </button>
            </div>
          </div>
          <div className="prog thick">
            <i
              className={running.status === "paused" ? "paused" : undefined}
              style={{ width: `${Math.round((fractionOf(running) ?? 0) * 100)}%` }}
            />
          </div>
          <Sparkline samples={running.speedHistory ?? []} />
        </div>
      ) : (
        <div className="empty">{t("downloads.empty")}</div>
      )}

      {queued.length > 0 ? (
        <>
          <h2>{t("downloads.upNext")}</h2>
          <table>
            <thead>
              <tr>
                <th>{t("downloads.colGame")}</th>
                <th>{t("downloads.colProgress")}</th>
                <th className="r">{t("downloads.colControls")}</th>
              </tr>
            </thead>
            <tbody>
              {queued.map((item, idx) => (
                <tr key={item.id}>
                  <td>
                    <ItemCell item={item} />
                  </td>
                  <td>
                    <span className="muted">
                      {item.status === "paused" ? t("downloads.paused") : t("downloads.waitingCurrent")}
                    </span>
                  </td>
                  <td className="r">
                    {item.status === "paused" ? (
                      <button type="button" className="btn sm p" onClick={() => onResumePaused(item.id)}>
                        {t("downloads.resume")}
                      </button>
                    ) : idx > 0 ? (
                      <button type="button" className="btn sm" onClick={() => onMoveUp(item.id)}>
                        {t("downloads.moveUp")}
                      </button>
                    ) : null}{" "}
                    <button type="button" className="btn sm" onClick={() => onCancelQueued(item.id)}>
                      {t("downloads.cancel")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}

      {finished.length > 0 ? (
        <>
          <h2>{t("downloads.finished")}</h2>
          <table>
            <tbody>
              {finished.map((item) => (
                <tr key={item.id}>
                  <td>
                    {item.title}
                    {item.channel === "preview" ? t("downloads.previewSuffix") : ""} {item.version}
                  </td>
                  <td className={item.status === "failed" ? "warnText" : "muted"}>
                    {item.status === "done"
                      ? t("downloads.installedChecked")
                      : (item.error ?? t("downloads.failed"))}
                  </td>
                  <td className="r muted">
                    {item.status === "failed" ? (
                      <button type="button" className="btn sm" onClick={() => onRetry(item.id)}>
                        {t("downloads.tryAgain")}
                      </button>
                    ) : (
                      formatDay(item.finishedAt)
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}

      <div className="two even" style={{ marginTop: 18 }}>
        <div className="panel">
          <h3>{t("downloads.whereFilesGo")}</h3>
          <div className="sub" style={{ marginBottom: 9 }}>
            {t("downloads.whereFilesGoBodySha")}
          </div>
          {installRoot ? (
            <div className="path" style={{ marginBottom: 9 }}>
              {installRoot}
            </div>
          ) : null}
          {canChangeRoot ? (
            <div className="btnrow" style={{ marginBottom: 9 }}>
              <input
                type="text"
                value={draft}
                placeholder={t("downloads.newFolderPlaceholder")}
                aria-label={t("downloads.newFolderLabel")}
                onChange={(event) => setDraft(event.target.value)}
                style={{ flex: 1, minWidth: 0 }}
              />
              <button
                type="button"
                className="btn sm"
                disabled={draft.trim().length === 0}
                onClick={() => void applyRoot(draft.trim())}
              >
                {t("downloads.useThisFolder")}
              </button>
              <button type="button" className="btn sm" onClick={() => void applyRoot(null)}>
                {t("downloads.defaultFolder")}
              </button>
            </div>
          ) : null}
          {rootMessage ? (
            <div className="sub" style={{ marginBottom: 9 }}>
              {rootMessage}
            </div>
          ) : null}
          <div className="btnrow">
            <button
              type="button"
              className="btn sm"
              disabled={!folder}
              title={folder ? undefined : t("downloads.unavailableInLauncher")}
              onClick={onOpenFolder}
            >
              {t("downloads.openFolder")}
            </button>
          </div>
        </div>

        <div className="panel">
          <h3>{t("downloads.speedLimitAndStorage")}</h3>
          <div className="pill-row" style={{ marginBottom: 14 }}>
            {BANDWIDTH_OPTIONS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                className={bandwidthLimitBps === opt.bps ? "chip on" : "chip"}
                aria-pressed={bandwidthLimitBps === opt.bps}
                onClick={() => onBandwidthChange(opt.bps)}
              >
                {opt.bps === 0 ? t("downloads.unlimited") : opt.label}
              </button>
            ))}
          </div>
          {storage.length > 0 && totalStorage > 0 ? (
            <>
              <div className="sub" style={{ marginBottom: 6 }}>
                {t("downloads.usedByGames")} <b>{formatBytes(totalStorage)}</b>
              </div>
              <div
                className="storage-bar"
                role="img"
                aria-label={t("downloads.totalStorageAria", { size: formatBytes(totalStorage) })}
              >
                {storage.map((entry) => {
                  const product = PRODUCTS_BY_ID.get(entry.productId);
                  const pct = Math.max(4, (entry.bytes / totalStorage) * 100);
                  return (
                    <span
                      key={entry.productId}
                      style={{ width: `${pct}%`, background: product?.accent ?? "var(--brass)" }}
                      title={`${product?.title ?? entry.productId}: ${formatBytes(entry.bytes)}`}
                    />
                  );
                })}
              </div>
              <ul className="storage-legend">
                {storage.map((entry) => {
                  const product = PRODUCTS_BY_ID.get(entry.productId);
                  return (
                    <li key={entry.productId}>
                      <span className="dot" style={{ background: product?.accent ?? "var(--brass)" }} />
                      <span>{product?.title ?? entry.productId}</span>
                      <span className="muted">{formatBytes(entry.bytes)}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <div className="sub muted">
              {t("downloads.emptyStorageBody")}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
