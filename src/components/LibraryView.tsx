import { useState } from "react";
import { useT } from "../i18n";
import { playtimeText } from "./GameActivity";
import type { GameRow } from "../lib/rows";
import { KEY_ART } from "./home/keyart";
import { gameKeyForRow } from "../lib/home";

type Filter = "all" | "installed" | "updates" | "favorites" | "browser";
type SortBy = "recent" | "name" | "playtime";
type Layout = "grid" | "list";

interface Props {
  rows: readonly GameRow[];
  signedIn: boolean;
  onSelect: (row: GameRow) => void;
  onAction: (row: GameRow) => void;
  onToggleFavorite: (id: string) => void;
  onUpdateAll: () => void;
  onSignIn: () => void;
}

export function matchesFilter(row: GameRow, filter: Filter): boolean {
  switch (filter) {
    case "installed":
      return row.installedVersion !== null;
    case "updates":
      return row.updateAvailable;
    case "favorites":
      return Boolean(row.favorite);
    case "browser":
      return row.hasWeb;
    default:
      return true;
  }
}

export function matchesQuery(row: GameRow, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return row.title.toLowerCase().includes(needle) || row.blurb.toLowerCase().includes(needle);
}

export function LibraryView({
  rows,
  signedIn,
  onSelect,
  onAction,
  onToggleFavorite,
  onUpdateAll,
  onSignIn,
}: Props): JSX.Element {
  const t = useT();
  const [filter, setFilter] = useState<Filter>("all");
  const [sortBy, setSortBy] = useState<SortBy>("recent");
  const [layout, setLayout] = useState<Layout>("grid");
  const [query, setQuery] = useState("");

  const counts: Record<Filter, number> = {
    all: rows.length,
    installed: rows.filter((row) => matchesFilter(row, "installed")).length,
    updates: rows.filter((row) => matchesFilter(row, "updates")).length,
    favorites: rows.filter((row) => matchesFilter(row, "favorites")).length,
    browser: rows.filter((row) => matchesFilter(row, "browser")).length,
  };

  const visible = rows
    .filter((row) => matchesFilter(row, filter) && matchesQuery(row, query))
    .slice()
    .sort((a, b) => {
      if (Boolean(b.favorite) !== Boolean(a.favorite)) {
        return Number(Boolean(b.favorite)) - Number(Boolean(a.favorite));
      }
      if (sortBy === "name") return a.title.localeCompare(b.title);
      if (sortBy === "playtime") {
        return (b.playtime?.milliseconds ?? 0) - (a.playtime?.milliseconds ?? 0);
      }
      return (b.playtime?.lastPlayedAt ?? 0) - (a.playtime?.lastPlayedAt ?? 0);
    });

  const chips: ReadonlyArray<{ id: Filter; label: string }> = [
    { id: "all", label: t("library.filterAll") },
    { id: "installed", label: t("library.filterInstalled") },
    { id: "updates", label: t("library.filterUpdates") },
    { id: "favorites", label: t("library.filterFavorites") },
    { id: "browser", label: t("library.filterBrowser") },
  ];

  return (
    <section>
      <div className="head library-heading">
        <h1>{t("library.title")}</h1>
        <span className="muted">
          {t("library.summary", { total: rows.length, installed: counts.installed })}
        </span>
        <div className="sp">
          {counts.updates > 0 ? (
            <button type="button" className="btn p sm" onClick={onUpdateAll}>
              {t("library.updateAllCount", { count: counts.updates })}
            </button>
          ) : null}
          <div className="segmented" role="group" aria-label={t("library.layoutAria")}>
            <button
              type="button"
              className={layout === "grid" ? "on" : undefined}
              aria-pressed={layout === "grid"}
              onClick={() => setLayout("grid")}
            >
              {t("library.layoutGrid")}
            </button>
            <button
              type="button"
              className={layout === "list" ? "on" : undefined}
              aria-pressed={layout === "list"}
              onClick={() => setLayout("list")}
            >
              {t("library.layoutList")}
            </button>
          </div>
          <label className="search">
            <span className="sr-only">{t("library.searchLabel")}</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("library.searchLabel")}
            />
          </label>
        </div>
      </div>

      <div className="library-toolbar">
        <div className="pill-row">
          {chips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              className={filter === chip.id ? "chip on" : "chip"}
              aria-pressed={filter === chip.id}
              onClick={() => setFilter(chip.id)}
            >
              {chip.label} {counts[chip.id]}
            </button>
          ))}
        </div>
        <label className="sort-label">
          <span>{t("library.sort")}</span>
          <select value={sortBy} onChange={(event) => setSortBy(event.target.value as SortBy)}>
            <option value="recent">{t("library.sortRecent")}</option>
            <option value="name">{t("library.sortName")}</option>
            <option value="playtime">{t("library.sortPlaytime")}</option>
          </select>
        </label>
      </div>

      {visible.length === 0 ? (
        <div className="empty">
          {rows.length === 0 ? t("library.emptyAll") : t("library.emptyFiltered")}
        </div>
      ) : layout === "grid" ? (
        <ul className="library-grid">
          {visible.map((row) => {
            const key = gameKeyForRow(row.product.id);
            const art = key ? KEY_ART[key] : row.product.art;
            return (
              <li
                key={row.product.id}
                className="library-game"
                style={{ ["--game-accent" as string]: row.product.accent }}
              >
                <div className="library-cover-wrap">
                  <button type="button" className="library-cover" onClick={() => onSelect(row)}>
                    {art ? <img src={art} alt="" /> : null}
                    <span>{row.title}</span>
                  </button>
                  <button
                    type="button"
                    className={row.favorite ? "fav-btn on" : "fav-btn"}
                    aria-label={
                      row.favorite
                        ? t("library.removeFavorite", { title: row.title })
                        : t("library.addFavorite", { title: row.title })
                    }
                    aria-pressed={Boolean(row.favorite)}
                    onClick={() => onToggleFavorite(row.product.id)}
                  >
                    {row.favorite ? "★" : "☆"}
                  </button>
                  {row.running ? (
                    <span className="cover-badge ok">
                      <i className="pulse-dot" />
                      {t("library.running")}
                    </span>
                  ) : row.updateAvailable ? (
                    <span className="cover-badge warn">{t("library.update")}</span>
                  ) : null}
                </div>
                <div className="library-game-body">
                  <div className="library-game-info">
                    <span className={`state ${row.state.tone}`}>
                      {row.running ? t("library.nowPlaying") : row.state.label}
                    </span>
                    <span className="muted">{row.freeText ?? row.state.detail ?? row.blurb}</span>
                  </div>
                  <dl className="library-playtime">
                    <div>
                      <dt>{t("library.playtime")}</dt>
                      <dd>{playtimeText(row.playtime, t)}</dd>
                    </div>
                    <div>
                      <dt>{t("library.size")}</dt>
                      <dd>{row.sizeText}</dd>
                    </div>
                    <div>
                      <dt>{t("library.lastPlayed")}</dt>
                      <dd>{row.lastPlayed}</dd>
                    </div>
                  </dl>
                </div>
                <div className="library-game-actions">
                  <button
                    type="button"
                    className="textlink"
                    aria-label={t("library.detailsFor", { title: row.title })}
                    onClick={() => onSelect(row)}
                  >
                    {t("common.details")}
                  </button>
                  <button type="button" className="btn p sm" disabled={row.actionDisabled} onClick={() => onAction(row)}>
                    {row.action.label}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <table className="library-table">
          <thead>
            <tr>
              <th>{t("library.colGame")}</th>
              <th>{t("library.colStatus")}</th>
              <th>{t("library.colSize")}</th>
              <th>{t("library.playtime")}</th>
              <th>{t("library.lastPlayed")}</th>
              <th className="r">{t("library.colAction")}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const key = gameKeyForRow(row.product.id);
              const art = key ? KEY_ART[key] : row.product.art;
              return (
                <tr key={row.product.id} className="library-game">
                  <td>
                    <div className="list-game-cell">
                      {art ? <img src={art} alt="" className="list-thumb" /> : null}
                      <div>
                        <button type="button" className="textlink strong-link" onClick={() => onSelect(row)}>
                          {row.title}
                        </button>
                        <div className="muted small">{row.blurb}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className={`state ${row.state.tone}`}>
                      {row.running ? t("library.nowPlaying") : row.state.label}
                    </span>
                  </td>
                  <td>{row.sizeText}</td>
                  <td>{playtimeText(row.playtime, t)}</td>
                  <td className="muted">{row.lastPlayed}</td>
                  <td className="r">
                    <button
                      type="button"
                      className={row.favorite ? "btn sm on-fav" : "btn sm"}
                      aria-label={
                        row.favorite
                          ? t("library.removeFavorite", { title: row.title })
                          : t("library.addFavorite", { title: row.title })
                      }
                      onClick={() => onToggleFavorite(row.product.id)}
                    >
                      {row.favorite ? "★" : "☆"}
                    </button>{" "}
                    <button type="button" className="btn p sm" disabled={row.actionDisabled} onClick={() => onAction(row)}>
                      {row.action.label}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {!signedIn ? (
        <div className="note" style={{ marginTop: 12 }}>
          {t("library.signedOutNote")}{" "}
          <button type="button" className="textlink" onClick={onSignIn}>
            {t("library.signInPurchases")}
          </button>
          .
        </div>
      ) : null}
    </section>
  );
}
