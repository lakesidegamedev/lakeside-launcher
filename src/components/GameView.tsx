import { useEffect, useState } from "react";
import { formatPrice, type Entitlements, type Platform } from "../catalog";
import { useT } from "../i18n";
import type { GameRow } from "../lib/rows";
import type { BuildChannel, Capability, PatchNote, VerifyReport } from "../lib/tauri";
import {
  addOnRows,
  addonsFor,
  findLive,
  tierDescription,
  tierPrice,
  type LiveCatalog,
} from "../lib/liveCatalog";
import { formatDay, plainNotes } from "../lib/format";
import type { Session } from "../platform/client";
import { GameActivity } from "./GameActivity";
import { SaveBackupsPanel } from "./SaveBackupsPanel";
import { KEY_ART } from "./home/keyart";
import { gameKeyForRow } from "../lib/home";

interface Props {
  row: GameRow;
  session: Session | null;
  entitlements: Entitlements;
  catalog: LiveCatalog | null;
  notes: readonly PatchNote[];
  location: string | null;
  capabilities: ReadonlySet<Capability>;
  platform: Platform;
  busy: boolean;
  launchArgs: string;
  onSaveLaunchArgs: (value: string) => Promise<void> | void;
  onToggleFavorite: () => void;
  onVerify: () => Promise<VerifyReport>;
  onBack: () => void;
  onAction: () => void;
  onWeb: () => void;
  onExtraDownload: () => void;
  onBuy: () => void;
  onOpenUrl: (url: string) => void;
  onOpenFolder: () => void;
  buildOptions: readonly { channel: BuildChannel; label: string; version: string; current: boolean; action: string }[];
  onRefreshBuilds?: () => void;
  changingBuild: boolean;
  onBuild: (channel: BuildChannel) => void;
  canReinstall: boolean;
  onReinstall: () => void;
  onUninstall: () => void;
}

const WHERE: Record<string, string> = {
  windows: "Windows",
  macos: "macOS",
  linux: "Linux",
  android: "Android",
};

export function GameView({
  row,
  session,
  entitlements,
  catalog,
  notes,
  location,
  capabilities,
  busy,
  launchArgs,
  onSaveLaunchArgs,
  onToggleFavorite,
  onVerify,
  onBack,
  onAction,
  onWeb,
  onExtraDownload,
  onBuy,
  onOpenUrl,
  onOpenFolder,
  buildOptions,
  onRefreshBuilds,
  changingBuild,
  onBuild,
  canReinstall,
  onReinstall,
  onUninstall,
}: Props): JSX.Element {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyReport | null>(null);
  const [argsDraft, setArgsDraft] = useState(launchArgs);
  const [argsStatus, setArgsStatus] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);

  useEffect(() => {
    setArgsDraft(launchArgs);
    setArgsStatus(null);
  }, [launchArgs, row.product.id]);

  useEffect(() => {
    setVerifyResult(null);
  }, [row.product.id]);

  const { product } = row;
  const key = gameKeyForRow(product.id);
  const heroArt = (key ? KEY_ART[key] : undefined) ?? product.art;
  const edition = catalog ? findLive(catalog, product.liveId) : null;
  const addons = catalog ? addOnRows(addonsFor(product, catalog), entitlements) : [];
  const tiers = catalog
    ? catalog.subscriptions.filter(
        (tier) =>
          (product.liveId !== null && tier.grants.includes(product.liveId)) ||
          (product.addonGame === "electioneer" && tier.grants.includes("complete")),
      )
    : [];
  const editionOwned = product.entitlementIds.some((id) => entitlements[id] === "owned");
  const showWebSecondary = row.hasWeb && row.action.kind !== "web";
  const desktopPlatforms = product.platforms
    .filter((platform) => platform !== "browser")
    .map((platform) => WHERE[platform] ?? platform);
  const installed = row.installedVersion !== null;
  const shownNotes = notes.filter((note) => note.body.trim().length > 0).slice(0, 4);

  const folder = capabilities.has("open_install_folder");
  const uninstall = capabilities.has("uninstall_product");
  const canVerify = capabilities.has("verify_product");

  const runVerify = async () => {
    setVerifying(true);
    setVerifyResult(null);
    try {
      const report = await onVerify();
      setVerifyResult(report);
    } catch (error) {
      setVerifyResult({
        ok: false,
        status: "error",
        checkedFiles: 0,
        totalBytes: 0,
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setVerifying(false);
    }
  };

  const saveArgs = async () => {
    setArgsStatus(null);
    try {
      await onSaveLaunchArgs(argsDraft);
      setArgsStatus(t("game.launchOptionsSaved"));
    } catch (error) {
      setArgsStatus(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <section style={{ ["--game-accent" as string]: product.accent }}>
      <div className="crumbs">
        <button type="button" className="textlink" onClick={onBack}>
          {t("nav.library")}
        </button>{" "}
        / <span>{row.title}</span>
      </div>

      <div className="game-hero">
        {heroArt ? <div className="game-hero-bg" style={{ backgroundImage: `url(${JSON.stringify(heroArt)})` }} /> : null}
        <div className="game-hero-scrim" />
        <div className="gamehead">
          {heroArt ? <img className="game-art" src={heroArt} alt="" /> : null}
          <div className="grow">
            <div className="hero-meta-row">
              {row.running ? (
                <span className="live-pill">
                  <i className="pulse-dot" />
                  {t("game.nowPlaying")}
                </span>
              ) : (
                <span className={`state ${row.state.tone}`}>{row.state.label}</span>
              )}
              <button
                type="button"
                className={row.favorite ? "chip on" : "chip"}
                aria-pressed={Boolean(row.favorite)}
                onClick={onToggleFavorite}
              >
                {row.favorite ? `★ ${t("game.favorited")}` : `☆ ${t("game.favorite")}`}
              </button>
            </div>
            <h1>{row.title}</h1>
            <p>{row.blurb}</p>
            {row.freeText ? <div className="sub owned">{row.freeText}</div> : null}
          </div>
          <div className="actions">
            <button
              type="button"
              className="btn p hero-btn"
              disabled={row.actionDisabled || busy}
              onClick={onAction}
            >
              {busy ? t("game.opening") : row.action.label}
            </button>
            {row.extraDownload ? (
              <button type="button" className="btn s" onClick={onExtraDownload}>
                {row.extraDownload.label}
              </button>
            ) : null}
            {showWebSecondary ? (
              <button type="button" className="btn s" onClick={onWeb}>
                {t("game.playInBrowser")}
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="two game-layout">
        <div>
          {product.tool ? null : (
            <GameActivity
              key={session ? `${session.provider}:${session.username}` : "guest"}
              session={session}
              productId={product.id}
              playtime={row.playtime}
            />
          )}

          {shownNotes.length > 0 ? (
            <>
              <div className="section-head-row">
                <h2>{t("game.patchNotes")}</h2>
                <button type="button" className="btn sm" onClick={() => setNotesOpen(true)}>Release notes</button>
              </div>
              <div className="notes-timeline">
                {shownNotes.map((note) => (
                  <article className="note-card" key={note.version}>
                    <header>
                      <span className="tag">{note.version}</span>
                      <span className="muted small">{formatDay(note.publishedAt)}</span>
                    </header>
                    <p>{plainNotes(note.body)}</p>
                  </article>
                ))}
              </div>
            </>
          ) : null}

          {edition || addons.length > 0 || tiers.length > 0 ? (
            <>
              <h2>{t("game.addonsTitle")}</h2>
              <table>
                <thead>
                  <tr>
                    <th>{t("game.colItem")}</th>
                    <th>{t("game.colStatus")}</th>
                    <th className="r" />
                  </tr>
                </thead>
                <tbody>
                  {edition ? (
                    <tr>
                      <td>
                        <b>{edition.name}</b>
                      </td>
                      <td>
                        {editionOwned ? (
                          <span className="owned">{t("game.owned")}</span>
                        ) : (
                          <span className="muted">{t("game.notOwned")}</span>
                        )}
                      </td>
                      <td className="r">
                        {editionOwned ? null : (
                          <button type="button" className="btn sm p" onClick={onBuy}>
                            {t("game.buyPrice", { price: formatPrice(edition.priceCents, edition.currency) })}
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : null}
                  {addons.map((addon) => (
                    <tr key={addon.key}>
                      <td>
                        <b>{addon.name}</b>
                        <br />
                        <small className="muted">{addon.detail}</small>
                      </td>
                      <td>
                        {addon.owned ? <span className="owned">{t("game.owned")}</span> : <span>{addon.priceText}</span>}
                      </td>
                      <td className="r">
                        {addon.owned ? null : (
                          <button type="button" className="btn sm" onClick={onBuy}>
                            {addon.group ? t("game.choose") : t("game.buy")}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {tiers.map((tier) => (
                    <tr key={tier.id}>
                      <td className="wrap">
                        <b>{tier.name}</b>
                        <br />
                        <small className="muted">{tierDescription(tier, catalog as LiveCatalog)}</small>
                      </td>
                      <td>{tierPrice(tier)}</td>
                      <td className="r">
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => onOpenUrl("https://lakesidegames.net/account")}
                        >
                          {t("common.details")}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
        </div>

        <aside>
          {buildOptions.length > 0 ? (
            <div className="panel build-options">
              <div className="build-option">
                <h3>{t("game.desktopBuilds")}</h3>
                <button type="button" className="textlink" onClick={onRefreshBuilds} disabled={changingBuild}>
                  {t("game.checkForBuilds")}
                </button>
              </div>
              {buildOptions.map((build) => (
                <div className={build.current ? "build-option current" : "build-option"} key={build.channel}>
                  <div>
                    <b>{build.label}</b> <span className="muted">{build.version}</span>
                    {build.current ? <div className="sub owned">{t("game.installed")}</div> : null}
                  </div>
                  <button
                    type="button"
                    className="btn sm"
                    aria-label={`${build.action} ${build.label} ${build.version}`}
                    disabled={changingBuild || busy || Boolean(row.running)}
                    onClick={() => onBuild(build.channel)}
                  >
                    {build.action}
                  </button>
                </div>
              ))}
              <p className="sub muted">{t("game.buildsNote")}</p>
            </div>
          ) : null}

          {row.desktop && installed ? (
            <div className="panel">
              <h3>{t("game.installed")}</h3>
              <div className="kv">
                <span>{t("game.version")}</span>
                <span>{row.installedVersion}</span>
                <span>{t("game.latest")}</span>
                <span className={row.updateAvailable ? "upd" : ""}>{row.latestVersion ?? "-"}</span>
                <span>{t("game.sizeOnDisk")}</span>
                <span>{row.sizeText}</span>
                <span>{t("game.location")}</span>
                <span className="path">{location ?? t("game.managedByLauncher")}</span>
                <span>{t("game.lastPlayed")}</span>
                <span>{row.lastPlayed}</span>
              </div>

              {verifyResult ? (
                <div className={verifyResult.ok ? "verify-banner ok" : "verify-banner bad"} role="status">
                  <b>{verifyResult.ok ? t("game.verified") : t("game.checkFailed")}:</b> {verifyResult.message}
                </div>
              ) : null}

              <div className="btnrow">
                <button
                  type="button"
                  className="btn sm"
                  disabled={!folder}
                  title={folder ? undefined : t("game.unavailableInLauncher")}
                  onClick={onOpenFolder}
                >
                  {t("game.openFolder")}
                </button>
                <button
                  type="button"
                  className="btn sm"
                  disabled={!canVerify || verifying}
                  onClick={() => void runVerify()}
                >
                  {verifying ? t("game.checking") : t("game.verifyFiles")}
                </button>
                {buildOptions.length === 0 ? (
                  <button
                    type="button"
                    className="btn sm"
                    disabled={!canReinstall || changingBuild || Boolean(row.running)}
                    onClick={onReinstall}
                  >
                    {t("game.reinstall")}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn sm danger"
                  disabled={!uninstall || Boolean(row.running)}
                  title={row.running ? t("game.closeBeforeUninstall") : undefined}
                  onClick={() => setConfirming(true)}
                >
                  {t("game.uninstall")}
                </button>
              </div>

              {confirming ? (
                <div className="confirm-box">
                  <p>
                    {t("game.confirmRemoveBody", { title: row.title })}
                  </p>
                  <div className="btnrow">
                    <button
                      type="button"
                      className="btn sm danger"
                      onClick={() => {
                        setConfirming(false);
                        onUninstall();
                      }}
                    >
                      {t("game.confirmUninstall")}
                    </button>
                    <button type="button" className="btn sm" onClick={() => setConfirming(false)}>
                      {t("game.cancel")}
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="launch-args-box">
                <label htmlFor={`launch-args-${product.id}`} className="small muted">
                  {t("game.launchOptions")}
                </label>
                <div className="btnrow">
                  <input
                    id={`launch-args-${product.id}`}
                    type="text"
                    value={argsDraft}
                    placeholder={t("game.launchOptionsPlaceholder")}
                    onChange={(event) => setArgsDraft(event.target.value)}
                  />
                  <button type="button" className="btn sm" onClick={() => void saveArgs()}>
                    {t("game.save")}
                  </button>
                </div>
                {argsStatus ? <div className="sub">{argsStatus}</div> : null}
              </div>
            </div>
          ) : null}

          <SaveBackupsPanel productId={product.id} running={Boolean(row.running)} />

          <div className="panel">
            <h3>{t("game.whereToPlay")}</h3>
            <div className="kv">
              {desktopPlatforms.length > 0 ? (
                <>
                  <span>{t("game.desktop")}</span>
                  <span>{desktopPlatforms.join(", ")}</span>
                </>
              ) : null}
              {row.hasWeb ? (
                <>
                  <span>{t("game.browser")}</span>
                  <span>{t("game.browserFree")}</span>
                </>
              ) : null}
            </div>
          </div>

          <div className="note">
            {t("game.reinstallNote")}
          </div>
        </aside>
      </div>
      {notesOpen ? (
        <div className="palette-backdrop" role="dialog" aria-modal="true" aria-label="Release notes" onClick={() => setNotesOpen(false)}>
          <div className="shortcuts-modal release-modal" onClick={(e) => e.stopPropagation()}>
            <header className="shortcuts-head">
              <h2>{row.title} — Release notes</h2>
              <button type="button" className="btn sm" onClick={() => setNotesOpen(false)}>Close</button>
            </header>
            <div className="notes-timeline">
              {shownNotes.map((note) => (
                <article className="note-card" key={note.version}>
                  <header>
                    <span className="tag">{note.version}</span>
                    <span className="muted small">{formatDay(note.publishedAt)}</span>
                  </header>
                  <p>{plainNotes(note.body)}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
