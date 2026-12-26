import markUrl from "../assets/lakeside-mark.svg";
import { useT } from "../i18n";
import type { GameRow } from "../lib/rows";

export type View = "home" | "library" | "store" | "downloads" | "settings" | "account";

interface Props {
  view: View;
  onView: (view: View) => void;
  downloadCount: number;
  /** Signed-in name, or null when signed out. */
  accountName: string | null;
  onAccount: () => void;
  onOpenPalette: () => void;
  quickGames: readonly GameRow[];
  onQuickPlay: (row: GameRow) => void;
}

const TABS: ReadonlyArray<{
  id: Exclude<View, "account">;
  labelKey: "nav.home" | "nav.library" | "nav.store" | "nav.downloads" | "nav.settings";
}> = [
  { id: "home", labelKey: "nav.home" },
  { id: "library", labelKey: "nav.library" },
  { id: "store", labelKey: "nav.store" },
  { id: "downloads", labelKey: "nav.downloads" },
  { id: "settings", labelKey: "nav.settings" },
];

function TabIcon({ id }: { id: Exclude<View, "account"> }): JSX.Element {
  switch (id) {
    case "home":
      return (
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />
        </svg>
      );
    case "library":
      return (
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      );
    case "store":
      return (
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 7h12l1 13H5z" />
          <path d="M9 7V5a3 3 0 0 1 6 0v2" />
        </svg>
      );
    case "downloads":
      return (
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 4v11" />
          <path d="M7.5 11.5L12 16l4.5-4.5" />
          <path d="M4 20h16" />
        </svg>
      );
    case "settings":
      return (
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" />
        </svg>
      );
  }
}

export function TopBar({
  view,
  onView,
  downloadCount,
  accountName,
  onAccount,
  onOpenPalette,
  quickGames,
  onQuickPlay,
}: Props): JSX.Element {
  const t = useT();
  return (
    <header className="top">
      <div className="brand">
        <img src={markUrl} alt="" />
        <span>Lakeside Games</span>
      </div>

      <button type="button" className="palette-trigger" onClick={onOpenPalette}>
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-4-4" />
        </svg>
        <span>{t("nav.quickJump")}</span>
        <kbd>Ctrl K</kbd>
      </button>

      <nav className="tabs" aria-label={t("nav.ariaLabel")}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={view === tab.id ? "tab on" : "tab"}
            aria-current={view === tab.id ? "page" : undefined}
            onClick={() => onView(tab.id)}
          >
            <span className="tab-inner">
              <TabIcon id={tab.id} />
              <span>{t(tab.labelKey)}</span>
            </span>
            {tab.id === "downloads" && downloadCount > 0 ? (
              <span className="n">{downloadCount}</span>
            ) : null}
          </button>
        ))}
      </nav>

      {quickGames.length > 0 ? (
        <div className="rail-section">
          <div className="rail-label">{t("nav.quickLaunch")}</div>
          <div className="rail-games">
            {quickGames.map((row) => {
              const title = row.running
                ? t("nav.runningTitle", { title: row.title })
                : t("nav.quickLaunchTitle", { title: row.title });
              return (
                <button
                  key={row.product.id}
                  type="button"
                  className="rail-game"
                  title={title}
                  aria-label={title}
                  onClick={() => onQuickPlay(row)}
                >
                  <span
                    className={row.running ? "rail-dot running" : "rail-dot"}
                    style={{ background: row.running ? "var(--ok)" : row.product.accent }}
                  />
                  <span className="rail-title">{row.title}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <button
        type="button"
        className={accountName ? (view === "account" ? "acct on" : "acct") : "acct out"}
        onClick={onAccount}
      >
        {accountName ? (
          <>
            <span className="av" aria-hidden="true">
              {accountName.slice(0, 1).toUpperCase()}
            </span>
            <span className="acct-name">{accountName}</span>
          </>
        ) : (
          t("nav.signIn")
        )}
      </button>
    </header>
  );
}
