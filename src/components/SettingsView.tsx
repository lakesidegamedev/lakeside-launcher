import { useState } from "react";
import {
  LANGUAGE_LABELS,
  SUPPORTED_LANGUAGES,
  useT,
  type LauncherLanguage,
} from "../i18n";
import {
  BANDWIDTH_OPTIONS,
  THEME_OPTIONS,
  formatBandwidthLimit,
  type LauncherPreferences,
  type ThemeId,
} from "../lib/preferences";
import type { Capability } from "../lib/tauri";

interface Props {
  preferences: LauncherPreferences;
  language: LauncherLanguage;
  onLanguage: (language: LauncherLanguage) => void;
  installRoot: string | null;
  capabilities: ReadonlySet<Capability>;
  platform: string;
  desktop: boolean;
  onUpdatePreferences: (next: LauncherPreferences) => void;
  onSetInstallRoot: (path: string | null) => Promise<string>;
  onOpenRootFolder: () => void;
  onCheckUpdate: () => void;
}

const THEME_LABEL_KEYS: Record<ThemeId, { name: "settings.themeMidnightName" | "settings.themeObsidianName" | "settings.themeDaybreakName"; desc: "settings.themeMidnightDesc" | "settings.themeObsidianDesc" | "settings.themeDaybreakDesc" }> = {
  midnight: { name: "settings.themeMidnightName", desc: "settings.themeMidnightDesc" },
  obsidian: { name: "settings.themeObsidianName", desc: "settings.themeObsidianDesc" },
  daybreak: { name: "settings.themeDaybreakName", desc: "settings.themeDaybreakDesc" },
};

export function SettingsView({
  preferences,
  language,
  onLanguage,
  installRoot,
  capabilities,
  platform,
  desktop,
  onUpdatePreferences,
  onSetInstallRoot,
  onOpenRootFolder,
  onCheckUpdate,
}: Props): JSX.Element {
  const t = useT();
  const [draftRoot, setDraftRoot] = useState("");
  const [rootStatus, setRootStatus] = useState<string | null>(null);
  const canChangeRoot = capabilities.has("set_install_root");
  const canOpenFolder = capabilities.has("open_install_folder");

  const capText =
    preferences.bandwidthLimitBps > 0
      ? formatBandwidthLimit(preferences.bandwidthLimitBps)
      : t("downloads.unlimited");

  const applyRoot = async (next: string | null) => {
    setRootStatus(null);
    try {
      const updated = await onSetInstallRoot(next);
      setDraftRoot("");
      setRootStatus(t("settings.newRootSet", { path: updated }));
    } catch (error) {
      setRootStatus(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <section className="settings-page">
      <div className="head">
        <h1>{t("settings.title")}</h1>
        <span className="muted">{t("settings.subtitle")}</span>
      </div>

      <div className="settings-grid">
        <div className="panel settings-card span-2">
          <h3>{t("settings.languageTitle")}</h3>
          <div className="lang-row">
            <label htmlFor="settings-language-select" className="sub">
              {t("settings.languageHint")}
            </label>
            <select
              id="settings-language-select"
              className="lang-select"
              aria-label={t("common.language")}
              value={language}
              onChange={(event) => onLanguage(event.target.value as LauncherLanguage)}
            >
              {SUPPORTED_LANGUAGES.map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_LABELS[code]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="panel settings-card span-2">
          <h3>{t("settings.appearance")}</h3>
          <p className="sub">{t("settings.appearanceHint")}</p>
          <div className="theme-grid">
            {THEME_OPTIONS.map((option) => {
              const active = preferences.theme === option.id;
              const keys = THEME_LABEL_KEYS[option.id];
              return (
                <button
                  key={option.id}
                  type="button"
                  className={active ? `theme-tile on ${option.id}` : `theme-tile ${option.id}`}
                  aria-pressed={active}
                  onClick={() => onUpdatePreferences({ ...preferences, theme: option.id as ThemeId })}
                >
                  <div className="theme-swatch" aria-hidden="true">
                    <span />
                    <i />
                  </div>
                  <b>{t(keys.name)}</b>
                  <small>{t(keys.desc)}</small>
                </button>
              );
            })}
          </div>
          <label className="setting-toggle">
            <div>
              <b>{t("settings.reduceMotion")}</b>
              <small>{t("settings.reduceMotionHint")}</small>
            </div>
            <input
              type="checkbox"
              checked={preferences.reducedMotion}
              onChange={(event) =>
                onUpdatePreferences({ ...preferences, reducedMotion: event.target.checked })
              }
            />
          </label>
        </div>

        <div className="panel settings-card">
          <h3>{t("settings.downloadsBandwidth")}</h3>
          <p className="sub">
            {t("settings.bandwidthHint", { cap: capText })}
          </p>
          <div className="pill-row">
            {BANDWIDTH_OPTIONS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                className={preferences.bandwidthLimitBps === opt.bps ? "chip on" : "chip"}
                aria-pressed={preferences.bandwidthLimitBps === opt.bps}
                onClick={() =>
                  onUpdatePreferences({ ...preferences, bandwidthLimitBps: opt.bps })
                }
              >
                {opt.bps === 0 ? t("downloads.unlimited") : opt.label}
              </button>
            ))}
          </div>
          <div className="sub muted" style={{ marginTop: 12 }}>
            {t("settings.downloadsFeatures")}
          </div>
        </div>

        <div className="panel settings-card">
          <h3>{t("settings.launchBehavior")}</h3>
          <label className="setting-toggle">
            <div>
              <b>{t("settings.minimizeOnLaunch")}</b>
              <small>{t("settings.minimizeOnLaunchHint")}</small>
            </div>
            <input
              type="checkbox"
              checked={preferences.minimizeOnLaunch}
              onChange={(event) =>
                onUpdatePreferences({ ...preferences, minimizeOnLaunch: event.target.checked })
              }
            />
          </label>
          <p className="sub muted" style={{ marginTop: 10 }}>
            {t("settings.launchOptionsHint")}
          </p>
        </div>

        <div className="panel settings-card span-2">
          <h3>{t("settings.installFolder")}</h3>
          <p className="sub">
            {t("settings.installFolderHint")}
          </p>
          {installRoot ? <div className="path" style={{ marginBottom: 10 }}>{installRoot}</div> : null}
          {canChangeRoot ? (
            <div className="btnrow" style={{ marginBottom: 10 }}>
              <input
                type="text"
                value={draftRoot}
                placeholder={t("downloads.newFolderPlaceholder")}
                aria-label={t("downloads.newFolderLabel")}
                onChange={(event) => setDraftRoot(event.target.value)}
                style={{ flex: 1, minWidth: 220 }}
              />
              <button
                type="button"
                className="btn sm p"
                disabled={draftRoot.trim().length === 0}
                onClick={() => void applyRoot(draftRoot.trim())}
              >
                {t("downloads.useThisFolder")}
              </button>
              <button type="button" className="btn sm" onClick={() => void applyRoot(null)}>
                {t("downloads.defaultFolder")}
              </button>
            </div>
          ) : null}
          {rootStatus ? <p className="sub" style={{ marginBottom: 8 }}>{rootStatus}</p> : null}
          <div className="btnrow">
            <button type="button" className="btn sm" disabled={!canOpenFolder} onClick={onOpenRootFolder}>
              {t("downloads.openFolder")}
            </button>
          </div>
        </div>

        <div className="panel settings-card span-2">
          <h3>{t("settings.aboutTitle")}</h3>
          <div className="kv compact">
            <span>{t("settings.mode")}</span>
            <span>{desktop ? t("settings.modeDesktop") : t("settings.modeBrowser")}</span>
            <span>{t("settings.platform")}</span>
            <span>{platform}</span>
            <span>{t("settings.capabilities")}</span>
            <span>{t("settings.capabilitiesActive", { count: capabilities.size })}</span>
            <span>{t("settings.theme")}</span>
            <span>{t(THEME_LABEL_KEYS[preferences.theme].name)}</span>
          </div>
          <div className="btnrow" style={{ marginTop: 12 }}>
            <button type="button" className="btn sm" onClick={onCheckUpdate}>
              {t("settings.checkUpdates")}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
