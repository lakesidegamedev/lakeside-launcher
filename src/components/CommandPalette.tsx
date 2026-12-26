import { useEffect, useMemo, useRef, useState } from "react";
import type { GameRow } from "../lib/rows";
import type { View } from "./TopBar";
import type { ThemeId } from "../lib/preferences";

interface PaletteItem {
  id: string;
  group: "Games" | "Navigation" | "Appearance";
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
        group: "Games",
        title: row.title,
        subtitle: row.running ? "Now playing" : row.state.label,
        accent: row.product.accent,
        run: () => onOpenGame(row.product.id),
      });
      if (!row.actionDisabled && (row.action.kind === "launch" || row.action.kind === "web" || row.action.kind === "update")) {
        all.push({
          id: `act-${row.product.id}`,
          group: "Games",
          title: `${row.action.label}: ${row.title}`,
          subtitle: row.action.kind === "update" ? "Start download now" : "Launch directly",
          accent: row.product.accent,
          run: () => onLaunchGame(row),
        });
      }
    }
    const navs: { id: View; title: string; sub: string }[] = [
      { id: "home", title: "Go to Home", sub: "Featured stories and Jump back in" },
      { id: "library", title: "Go to Library", sub: "All games, filters, and favorites" },
      { id: "store", title: "Go to Store", sub: "Games, add-ons, and supporter tiers" },
      { id: "downloads", title: "Go to Downloads", sub: "Queue, speed limit, and storage" },
      { id: "settings", title: "Go to Settings", sub: "Themes, motion, and install folder" },
      { id: "account", title: "Go to Account", sub: "Profile, sign-in methods, and purchases" },
    ];
    for (const n of navs) {
      all.push({
        id: `nav-${n.id}`,
        group: "Navigation",
        title: n.title,
        subtitle: n.sub,
        run: () => onView(n.id),
      });
    }
    const themes: { id: ThemeId; name: string }[] = [
      { id: "midnight", name: "Midnight Lake" },
      { id: "obsidian", name: "Obsidian" },
      { id: "daybreak", name: "Daybreak" },
    ];
    for (const t of themes) {
      all.push({
        id: `theme-${t.id}`,
        group: "Appearance",
        title: `Switch theme: ${t.name}`,
        subtitle: "Apply launcher appearance immediately",
        run: () => onTheme(t.id),
      });
    }
    return all;
  }, [onLaunchGame, onOpenGame, onTheme, onView, rows]);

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
      aria-label="Quick command palette"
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
            placeholder="Jump to a game, launch, switch tab, or change theme..."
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
            <div className="palette-empty">No matching games or commands.</div>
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
