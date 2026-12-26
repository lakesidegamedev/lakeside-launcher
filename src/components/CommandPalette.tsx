import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../i18n";
import type { GameRow } from "../lib/rows";
import type { View } from "./TopBar";
import type { ThemeId } from "../lib/preferences";

interface PaletteItem {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  accent?: string;
  run: () => void;
}

interface Props {
  open: boolean;
  rows: readonly GameRow[];
  onClose: () => void;
  onOpenGame: (id: string) => void;
  onLaunchGame: (row: GameRow) => void;
  onView: (view: View) => void;
  onTheme: (theme: ThemeId) => void;
}

export function CommandPalette({
  open,
  rows,
  onClose,
  onOpenGame,
  onLaunchGame,
  onView,
  onTheme,
}: Props): JSX.Element | null {
  const t = useT();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelected(0);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const all: PaletteItem[] = [];
    for (const row of rows) {
      all.push({
        id: `game-${row.product.id}`,
        group: t("palette.groupGames"),
        title: row.title,
        subtitle: row.running ? t("library.nowPlaying") : row.state.label,
        accent: row.product.accent,
        run: () => onOpenGame(row.product.id),
      });
      if (!row.actionDisabled && (row.action.kind === "launch" || row.action.kind === "web" || row.action.kind === "update")) {
        all.push({
          id: `act-${row.product.id}`,
          group: t("palette.groupGames"),
          title: `${row.action.label}: ${row.title}`,
          subtitle: row.action.kind === "update" ? t("palette.startDownloadNow") : t("palette.launchDirectly"),
          accent: row.product.accent,
          run: () => onLaunchGame(row),
        });
      }
    }
    const navs: { id: View; title: string; sub: string }[] = [
      { id: "home", title: t("palette.goToHome"), sub: t("palette.goToHomeSub") },
      { id: "library", title: t("palette.goToLibrary"), sub: t("palette.goToLibrarySub") },
      { id: "store", title: t("palette.goToStore"), sub: t("palette.goToStoreSub") },
      { id: "downloads", title: t("palette.goToDownloads"), sub: t("palette.goToDownloadsSub") },
      { id: "settings", title: t("palette.goToSettings"), sub: t("palette.goToSettingsSub") },
      { id: "account", title: t("palette.goToAccount"), sub: t("palette.goToAccountSub") },
    ];
    for (const n of navs) {
      all.push({
        id: `nav-${n.id}`,
        group: t("palette.groupNavigation"),
        title: n.title,
        subtitle: n.sub,
        run: () => onView(n.id),
      });
    }
    const themes: { id: ThemeId; name: string }[] = [
      { id: "midnight", name: t("settings.themeMidnightName") },
      { id: "obsidian", name: t("settings.themeObsidianName") },
      { id: "daybreak", name: t("settings.themeDaybreakName") },
    ];
    for (const theme of themes) {
      all.push({
        id: `theme-${theme.id}`,
        group: t("palette.groupAppearance"),
        title: t("palette.switchTheme", { theme: theme.name }),
        subtitle: t("palette.switchThemeSub"),
        run: () => onTheme(theme.id),
      });
    }
    return all;
  }, [onLaunchGame, onOpenGame, onTheme, onView, rows, t]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 12);
    return items
      .filter((item) => item.title.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q))
      .slice(0, 14);
  }, [items, query]);

  if (!open) return null;

  const choose = (item: PaletteItem | undefined) => {
    if (!item) return;
    item.run();
    onClose();
  };

  return (
    <div
      className="palette-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("palette.ariaLabel")}
      onClick={onClose}
    >
      <div className="palette" onClick={(event) => event.stopPropagation()}>
        <div className="palette-input-wrap">
          <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-4-4" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            value={query}
            placeholder={t("palette.placeholder")}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelected(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                onClose();
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                setSelected((cur) => Math.min(cur + 1, Math.max(0, filtered.length - 1)));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setSelected((cur) => Math.max(cur - 1, 0));
              } else if (event.key === "Enter") {
                event.preventDefault();
                choose(filtered[selected]);
              }
            }}
          />
          <kbd>ESC</kbd>
        </div>
        <div className="palette-list">
          {filtered.length === 0 ? (
            <div className="palette-empty">{t("palette.empty")}</div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className={idx === selected ? "palette-item on" : "palette-item"}
                onMouseEnter={() => setSelected(idx)}
                onClick={() => choose(item)}
              >
                <span className="palette-dot" style={item.accent ? { background: item.accent } : undefined} />
                <span className="palette-copy">
                  <b>{item.title}</b>
                  <small>{item.subtitle}</small>
                </span>
                <span className="palette-group">{item.group}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
