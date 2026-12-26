import { useEffect, useState } from "react";
import type { Session } from "../platform/client";
import { isDesktop, readAchievements, type Achievements, type Playtime } from "../lib/tauri";

type AchFilter = "all" | "unlocked" | "locked";

export function playtimeText(playtime?: Playtime): string {
  if (!playtime) return "-";
  const minutes = Math.floor(playtime.milliseconds / 60_000);
  if (minutes === 0) return "< 1 min";
  if (minutes < 60) return `${minutes} min`;
  const remainder = minutes % 60;
  return `${Math.floor(minutes / 60)} hr${remainder ? ` ${remainder} min` : ""}`;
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
  const [result, setResult] = useState<Achievements | null>(null);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [filter, setFilter] = useState<AchFilter>("all");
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

  const achievements = canRead ? result?.achievements ?? [] : [];
  const unlocked = achievements.filter((entry) => entry.earnedAt).length;
  const pct = achievements.length > 0 ? Math.round((unlocked / achievements.length) * 100) : 0;
  const filtered = achievements
    .filter((entry) => {
      if (filter === "unlocked") return Boolean(entry.earnedAt);
      if (filter === "locked") return !entry.earnedAt;
      return true;
    })
    .sort((a, b) => Number(Boolean(b.earnedAt)) - Number(Boolean(a.earnedAt)));

  const status = !desktop
    ? "Available in the desktop launcher."
    : ahd && !session
      ? "Sign in with your linked account to sync A House Divided achievements."
      : failed
        ? result
          ? "Could not refresh. Showing the last successful sync."
          : "Could not load achievements. Try refreshing."
        : !result
          ? "Loading achievements..."
          : result.status === "pending"
            ? "A House Divided achievement sync is rolling out."
            : result.status === "unlinked"
              ? "Sign in with A House Divided to sync your game achievements."
              : result.status === "expired"
                ? "Your session has expired. Sign in again to sync."
                : result.status === "unsupported"
                  ? "This game has not connected achievements yet."
                  : achievements.length === 0
                    ? "No achievements earned yet."
                    : null;

  return (
    <section className="game-activity" aria-label="Game activity">
      <div className="playtime-summary">
        <div>
          <span className="muted small">Playtime on this device</span>
          <strong>{playtimeText(playtime)}</strong>
        </div>
        {playtime?.running ? (
          <span className="live-pill">
            <i className="pulse-dot" />
            Now playing
          </span>
        ) : null}
      </div>

      <header className="activity-heading">
        <h2>
          Achievements{" "}
          {achievements.length > 0 ? (
            <span className="ach-count">
              {unlocked}
              {ahd ? " earned" : ` / ${achievements.length}`}
            </span>
          ) : null}
        </h2>
        <div className="ach-controls">
          {achievements.length > 0 ? (
            <div className="segmented small" role="group" aria-label="Filter achievements">
              {(["all", "unlocked", "locked"] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  className={filter === id ? "on" : undefined}
                  onClick={() => setFilter(id)}
                >
                  {id === "all" ? "All" : id === "unlocked" ? "Unlocked" : "Locked"}
                </button>
              ))}
            </div>
          ) : null}
          {canRead && (ahd || failed) ? (
            <button type="button" className="btn sm" onClick={() => setRefresh((value) => value + 1)}>
              Refresh
            </button>
          ) : null}
        </div>
      </header>

      {achievements.length > 0 ? (
        <div className="ach-progress" aria-label={`${pct}% unlocked`}>
          <div className="prog">
            <i style={{ width: `${pct}%` }} />
          </div>
          <small className="muted">{pct}% complete</small>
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
                      ? "Earned"
                      : "Locked"}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
