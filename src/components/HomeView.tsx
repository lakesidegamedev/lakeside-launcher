import { HomeShowcase } from "./home/HomeShowcase";
import { KEY_ART } from "./home/keyart";
import type { ActionType, HomeFeed, PlayerState } from "./home/slides";
import { LANGUAGE_LOCALES, useLanguage, useT, type Translator } from "../i18n";
import type { FreeAccess } from "../lib/freeAccess";
import { gameKeyForRow, lastPlayedText, type AccountSummary, type ContinueEntry, type RecentUpdate } from "../lib/home";
import type { GameRow } from "../lib/rows";
import { playtimeText } from "./GameActivity";

interface Props {
  feed: HomeFeed | null;
  freeAccess: FreeAccess;
  player: PlayerState;
  onSlideAction: (action: { type: ActionType; target: string }) => void;
  continueList: readonly ContinueEntry[];
  recent: readonly RecentUpdate[];
  account: AccountSummary | null;
  libraryCount: number;
  installedCount: number;
  updatesCount: number;
  favoritesCount: number;
  totalPlaytimeMs: number;
  onUpdateAll: () => void;
  onPlay: (row: GameRow) => void;
  onUpdate: (row: GameRow) => void;
  onOpenGame: (id: string) => void;
  onLibrary: () => void;
  onAccount: () => void;
}

function shortDate(iso: string | null, locale: string): string {
  if (!iso) return "";
  const time = Date.parse(iso);
  return Number.isNaN(time) ? "" : new Date(time).toLocaleDateString(locale, { month: "short", day: "numeric" });
}

function totalPlaytimeLabel(ms: number, t: Translator): string {
  if (ms <= 0) return t("activity.minutes", { count: 0 });
  return playtimeText({ milliseconds: ms, lastPlayedAt: 0, running: false }, t);
}

const accent = (game: string | null): string => (game ? `${game}c` : "lkc");

export function HomeView({
  feed,
  freeAccess,
  player,
  onSlideAction,
  continueList,
  recent,
  account,
  libraryCount,
  installedCount,
  updatesCount,
  favoritesCount,
  totalPlaytimeMs,
  onUpdateAll,
  onPlay,
  onUpdate,
  onOpenGame,
  onLibrary,
  onAccount,
}: Props): JSX.Element {
  const t = useT();
  const { language } = useLanguage();
  const locale = LANGUAGE_LOCALES[language];
  return (
    <section className="home">
      <HomeShowcase feed={feed} player={player} freeAccess={freeAccess} onAction={onSlideAction} />

      <div className="below">
        <div className="studio-snapshot" aria-label={t("home.studioSummaryAria")}>
          <div className="snap-card">
            <small>{t("home.statInstalled")}</small>
            <strong>{installedCount}</strong>
            <span>{t("home.statOfGames", { count: libraryCount })}</span>
          </div>
          <div className="snap-card">
            <small>{t("home.statTotalPlaytime")}</small>
            <strong>{totalPlaytimeLabel(totalPlaytimeMs, t)}</strong>
            <span>{t("home.statTrackedDevice")}</span>
          </div>
          <div className="snap-card">
            <small>{t("home.statFavorites")}</small>
            <strong>{favoritesCount}</strong>
            <span>{t("home.statPinned")}</span>
          </div>
          <div className={updatesCount > 0 ? "snap-card warn" : "snap-card ok"}>
            <small>{t("home.statUpdates")}</small>
            <strong>
              {updatesCount > 0
                ? t("home.statUpdatesReady", { count: updatesCount })
                : t("home.statAllCurrent")}
            </strong>
            {updatesCount > 0 ? (
              <button type="button" className="btn p sm" onClick={onUpdateAll}>
                {t("home.statUpdateAll")}
              </button>
            ) : (
              <span>{t("home.statUpToDate")}</span>
            )}
          </div>
        </div>

        <div>
          <h2>
            {t("home.jumpBackIn")}
            <button type="button" onClick={onLibrary}>
              {libraryCount === 1
                ? t("home.oneGameInLibrary")
                : t("home.allGamesInLibrary", { count: libraryCount })}
            </button>
          </h2>
          {continueList.length > 0 ? (
            <div className="jb">
              {continueList.map(({ row, playedAt }) => {
                const game = gameKeyForRow(row.product.id);
                const art = (game ? KEY_ART[game] : undefined) ?? row.product.art;
                return (
                  <div className={`jt ${accent(game)}`} key={row.product.id}>
                    <div
                      className="jart"
                      style={art ? { backgroundImage: `url(${JSON.stringify(art)})`, backgroundPosition: "58% 45%" } : undefined}
                    />
                    <button type="button" className="jopen" onClick={() => onOpenGame(row.product.id)}>
                      <span className="jtitle-row">
                        <b>{row.title}</b>
                        {row.running ? <span className="live-pill"><i className="pulse-dot" />{t("home.running")}</span> : null}
                      </span>
                      <small>
                        {playedAt ? (
                          <>
                            {t("home.lastPlayed")} <em>{lastPlayedText(playedAt, new Date(), language)}</em>
                          </>
                        ) : (
                          t("home.notPlayedYet")
                        )}
                        {row.playtime ? ` · ${playtimeText(row.playtime, t)}` : ""}
                      </small>
                      <small>
                        {row.updateAvailable && row.latestVersion ? (
                          <span className="upd">{t("home.versionReady", { version: row.latestVersion })}</span>
                        ) : (
                          row.installedVersion
                            ? t("home.installedVersion", { version: row.installedVersion })
                            : t("home.webGame")
                        )}
                      </small>
                    </button>
                    <div className="jact">
                      {row.updateAvailable ? (
                        <button type="button" className="btn p sm" onClick={() => onUpdate(row)}>
                          {t("home.update")}
                        </button>
                      ) : (
                        <button type="button" className="btn p sm" onClick={() => onPlay(row)}>
                          {t("home.play")}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="none">{t("home.nothingInstalled")}</p>
          )}
        </div>

        <div className="cols2">
          <div>
            <h2>{t("home.whatChanged")}</h2>
            {recent.length > 0 ? (
              <div className="feed-cards">
                {recent.map((entry) => {
                  const game = gameKeyForRow(entry.id);
                  return (
                    <button
                      type="button"
                      key={entry.id}
                      className={`feed-card ${accent(game)}`}
                      onClick={() => onOpenGame(entry.id)}
                    >
                      <span className="feed-top">
                        <span className="g2">
                          <span className="dot" />
                          {entry.title}
                        </span>
                        <span className="tag">{entry.version.replace(/^v/i, "").replace(/\.0$/, "")}</span>
                        <span className="d">{shortDate(entry.publishedAt, locale)}</span>
                      </span>
                      <span className="feed-summary">{entry.summary}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="none">{t("home.noReleaseNotes")}</p>
            )}
          </div>

          {account ? (
            <div>
              <h2>
                {t("home.yourAccount")}
                <button type="button" onClick={onAccount}>
                  {t("common.manage")}
                </button>
              </h2>
              <div className="acc">
                <div className="ah">
                  <span className="av" aria-hidden="true">
                    {account.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div>
                    <b>{account.name}</b>
                    <small>
                      {account.access
                        ? t("home.accessMatches", { access: account.access })
                        : t("home.noSupporterTier")}
                    </small>
                  </div>
                </div>
                <ul>
                  {account.lines.map((line) => (
                    <li key={line}>
                      <span className="dot" style={{ background: "var(--ok)" }} />
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
