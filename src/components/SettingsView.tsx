import { useState } from "react";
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
  installRoot: string | null;
  capabilities: ReadonlySet<Capability>;
  platform: string;
  desktop: boolean;
  onUpdatePreferences: (next: LauncherPreferences) => void;
  onSetInstallRoot: (path: string | null) => Promise<string>;
  onOpenRootFolder: () => void;
  onCheckUpdate: () => void;
}

export function SettingsView({
  preferences,
  installRoot,
  capabilities,
  platform,
  desktop,
  onUpdatePreferences,
  onSetInstallRoot,
  onOpenRootFolder,
  onCheckUpdate,
}: Props): JSX.Element {
  const [draftRoot, setDraftRoot] = useState("");
  const [rootStatus, setRootStatus] = useState<string | null>(null);
  const canChangeRoot = capabilities.has("set_install_root");
  const canOpenFolder = capabilities.has("open_install_folder");

  const applyRoot = async (next: string | null) => {
    setRootStatus(null);
    try {
      const updated = await onSetInstallRoot(next);
      setDraftRoot("");
      setRootStatus(`New installs now go to ${updated}.`);
    } catch (error) {
      setRootStatus(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <section className="settings-page">
      <div className="head">
        <h1>Settings</h1>
        <span className="muted">Appearance, downloads, launch defaults, and diagnostics.</span>
      </div>

      <div className="settings-grid">
        <div className="panel settings-card span-2">
          <h3>Appearance</h3>
          <p className="sub">Choose a visual theme for the launcher. Changes apply immediately.</p>
          <div className="theme-grid">
            {THEME_OPTIONS.map((option) => {
              const active = preferences.theme === option.id;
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
                  <b>{option.name}</b>
                  <small>{option.description}</small>
                </button>
              );
            })}
          </div>
          <label className="setting-toggle">
            <div>
              <b>Reduce motion</b>
              <small>Disables ambient transitions, hover lifts, and hero image drift.</small>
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
          <h3>Downloads &amp; bandwidth</h3>
          <p className="sub">
            Limit download speed while playing online. Current cap:{" "}
            <b>{formatBandwidthLimit(preferences.bandwidthLimitBps)}</b>.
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
                {opt.label}
              </button>
            ))}
          </div>
          <div className="sub muted" style={{ marginTop: 12 }}>
            Downloads support pausing, resuming via HTTP Range requests, and full SHA-256 verification before any installer runs.
          </div>
        </div>

        <div className="panel settings-card">
          <h3>Game launch behavior</h3>
          <label className="setting-toggle">
            <div>
              <b>Minimize launcher after launching a game</b>
              <small>Keeps focus on the game window while playtime tracking continues.</small>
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
            Per-game launch options can be edited on each game page under Installed &gt; Launch options.
          </p>
        </div>

        <div className="panel settings-card span-2">
          <h3>Install folder</h3>
          <p className="sub">
            Where the launcher installs native games. Existing saves live outside this folder and are never modified.
          </p>
          {installRoot ? <div className="path" style={{ marginBottom: 10 }}>{installRoot}</div> : null}
          {canChangeRoot ? (
            <div className="btnrow" style={{ marginBottom: 10 }}>
              <input
                type="text"
                value={draftRoot}
                placeholder="New install folder (full path)"
                aria-label="New install folder"
                onChange={(event) => setDraftRoot(event.target.value)}
                style={{ flex: 1, minWidth: 220 }}
              />
              <button
                type="button"
                className="btn sm p"
                disabled={draftRoot.trim().length === 0}
                onClick={() => void applyRoot(draftRoot.trim())}
              >
                Use this folder
              </button>
              <button type="button" className="btn sm" onClick={() => void applyRoot(null)}>
                Default
              </button>
            </div>
          ) : null}
          {rootStatus ? <p className="sub" style={{ marginBottom: 8 }}>{rootStatus}</p> : null}
          <div className="btnrow">
            <button type="button" className="btn sm" disabled={!canOpenFolder} onClick={onOpenRootFolder}>
              Open folder
            </button>
          </div>
        </div>

        <div className="panel settings-card span-2">
          <h3>About &amp; diagnostics</h3>
          <div className="kv compact">
            <span>Mode</span>
            <span>{desktop ? "Desktop shell (Tauri)" : "Browser preview"}</span>
            <span>Platform</span>
            <span>{platform}</span>
            <span>Capabilities</span>
            <span>{capabilities.size} active</span>
            <span>Theme</span>
            <span>{preferences.theme}</span>
          </div>
          <div className="btnrow" style={{ marginTop: 12 }}>
            <button type="button" className="btn sm" onClick={onCheckUpdate}>
              Check for launcher updates
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
