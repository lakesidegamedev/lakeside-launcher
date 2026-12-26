import { useEffect, useState } from "react";
import { translate, useT, type Translator } from "../i18n";
import type { Session } from "../platform/client";
import { computeAchievementStats, filterAchievements, type AchievementFilter } from "../lib/achievements";
import { DEMO_ACHIEVEMENTS } from "../lib/demo";
import { isDesktop, readAchievements, type Achievements, type Playtime } from "../lib/tauri";


const defaultT: Translator = (key, vars) => translate("en", key, vars);

export function playtimeText(playtime?: Playtime, t: Translator = defaultT): string {
  if (!playtime) return "-";
  const minutes = Math.floor(playtime.milliseconds / 60_000);
  if (minutes === 0) return t("activity.lessThanMin");
  if (minutes < 60) return t("activity.minutes", { count: minutes });
  const remainder = minutes % 60;
  return remainder
    ? t("activity.hoursMinutes", { hours: Math.floor(minutes / 60), minutes: remainder })
    : t("activity.hours", { count: Math.floor(minutes / 60) });
}

export function GameActivity({
  productId,
  session,
  playtime,
}: {
  productId: string;
  session: Session | null;
  playtime?: Playtime;
}): JSX.Element {
  const t = useT();
  const [result, setResult] = useState<Achievements | null>(null);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [filter, setFilter] = useState<AchievementFilter>("all");
  const [query, setQuery] = useState("");
  const ahd = productId === "ahd";
  const desktop = isDesktop();
  const canRead = desktop && (!ahd || !!session);

  useEffect(() => {
    if (!canRead) return;
    let current = true;
    let request = 0;
    const load = () => {
      const id = ++request;
      void readAchievements(productId).then(
        (next) => {
          if (current && id === request) {
            setResult(next);
            setFailed(false);
          }
        },
        () => {
          if (current && id === request) setFailed(true);
        },
      );
    };
    load();
    window.addEventListener("focus", load);
    const timer = window.setInterval(load, ahd ? 300_000 : 5_000);
    return () => {
      current = false;
      window.removeEventListener("focus", load);
      window.clearInterval(timer);
    };
  }, [ahd, canRead, productId, refresh, session]);

  const demoResult = !desktop ? DEMO_ACHIEVEMENTS[productId] ?? null : null;
  const effectiveResult = canRead ? result : demoResult;
  const achievements = effectiveResult?.achievements ?? [];
  const stats = computeAchievementStats(achievements, 19);
  const unlocked = stats.unlocked;
  const pct = stats.percent;
  const filtered = filterAchievements(achievements, filter, query);
  const sourceLabel =
    effectiveResult?.status === "local"
      ? desktop ? "Native Snapshot" : "Preview Snapshot"
      : effectiveResult?.status === "synced"
        ? "Account Synced"
        : null;

  const status = !desktop && !demoResult
    ? t("activity.desktopOnly")
    : ahd && !session
      ? t("activity.signInAhdSync")
      : failed
        ? result
          ? t("activity.refreshFailedStale")
          : t("activity.loadFailed")
        : !result
          ? t("activity.loading")
          : result.status === "pending"
            ? t("activity.ahdRollingOut")
            : result.status === "unlinked"
              ? t("activity.unlinkedAhd")
              : result.status === "expired"
                ? t("activity.sessionExpired")
                : result.status === "unsupported"
                  ? t("activity.unsupported")
                  : achievements.length === 0
                    ? t("activity.noneYet")
                    : null;

  return (
    <section className="game-activity" aria-label={t("activity.ariaLabel")}>
      <div className="playtime-summary">
        <div>
          <span className="muted small">{t("activity.playtimeDevice")}</span>
          <strong>{playtimeText(playtime, t)}</strong>
        </div>
        {playtime?.running ? (
          <span className="live-pill">
            <i className="pulse-dot" />
            {t("activity.nowPlaying")}
          </span>
        ) : null}
      </div>

      <header className="activity-heading">
        <h2>
          {t("activity.achievements")}{" "}
          {achievements.length > 0 ? (
            <span className="ach-count">
              {ahd ? t("activity.earnedCount", { count: unlocked }) : `${unlocked} / ${achievements.length}`}
            </span>
          ) : null}
        </h2>
        <div className="ach-controls">
          {achievements.length > 0 ? (
            <div className="segmented small" role="group" aria-label={t("activity.filterAria")}>
              {(["all", "unlocked", "locked"] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  className={filter === id ? "on" : undefined}
                  onClick={() => setFilter(id)}
                >
                  {id === "all"
                    ? t("activity.filterAll")
                    : id === "unlocked"
                      ? t("activity.filterUnlocked")
                      : t("activity.filterLocked")}
                </button>
              ))}
            </div>
          ) : null}
          {canRead && (ahd || failed) ? (
            <button type="button" className="btn sm" onClick={() => setRefresh((value) => value + 1)}>
              {t("common.refresh")}
            </button>
          ) : null}
        </div>
      </header>

      {achievements.length > 0 ? (
        <div className="ach-overview">
          <div className="ach-ring-wrap" aria-label={t("activity.progressAria", { percent: pct })}>
            <svg className="ach-ring" viewBox="0 0 48 48" aria-hidden="true">
              <circle className="ach-ring-track" cx="24" cy="24" r="19" />
              <circle
                className="ach-ring-fill"
                cx="24"
                cy="24"
                r="19"
                strokeDasharray={stats.ringCircumference}
                strokeDashoffset={stats.ringOffset}
              />
            </svg>
            <span className="ach-ring-label">{pct}%</span>
          </div>
          <div className="ach-overview-copy">
            <div className="ach-meta-row">
              <strong>{stats.unlocked} / {stats.total}</strong>
              {sourceLabel ? <span className="source-pill">{sourceLabel}</span> : null}
            </div>
            <div className="prog"><i style={{ width: `${pct}%` }} /></div>
          </div>
          <input
            type="search"
            className="ach-search"
            value={query}
            placeholder="Filter achievements..."
            aria-label="Search achievements"
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      ) : null}

      {status ? (
        <p className="muted" role="status">
          {status}
        </p>
      ) : null}

      {filtered.length > 0 ? (
        <ul className="achievement-list">
          {filtered.map((entry) => {
            const date = entry.earnedAt ? new Date(entry.earnedAt) : null;
            const earned = Boolean(entry.earnedAt);
            return (
              <li key={entry.id} className={earned ? "earned" : "locked"}>
                <span className="ach-icon" aria-hidden="true">
                  {earned ? "★" : "○"}
                </span>
                <div className="ach-copy">
                  <strong>{entry.name}</strong>
                  <p>{entry.description}</p>
                </div>
                <span className="ach-date">
                  {date && !Number.isNaN(date.getTime())
                    ? date.toLocaleDateString()
                    : earned
                      ? t("activity.earned")
                      : t("activity.locked")}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
