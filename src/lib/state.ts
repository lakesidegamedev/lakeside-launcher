// What a library row says about a game, and which action it offers. Pure, so
// the labels can be tested without rendering anything.

import { translate, type Translator } from "../i18n";

const defaultT: Translator = (key, vars) => translate("en", key, vars);

export type StateKind = "update" | "installed" | "web" | "not-installed" | "included" | "not-owned";

export interface GameStateInput {
  /** The player may use the desktop build (free, purchased, or via a tier). */
  owned: boolean;
  /** The game has a desktop build at all. */
  hasDesktop: boolean;
  hasWeb: boolean;
  installedVersion: string | null;
  latestVersion: string | null;
  updateAvailable: boolean;
  /** The launcher can install it on this system. */
  canInstall: boolean;
  /** Name of the supporter tier that includes it, when that is how it is owned. */
  includedWith?: string | null;
}

export interface GameState {
  kind: StateKind;
  label: string;
  detail: string | null;
  tone: "ok" | "warn" | "plain" | "muted";
}

export function gameState(input: GameStateInput, t: Translator = defaultT): GameState {
  const { installedVersion, latestVersion } = input;
  if (input.hasDesktop && input.owned && installedVersion) {
    if (input.updateAvailable) {
      return {
        kind: "update",
        label: t("state.updateAvailable"),
        detail: latestVersion
          ? t("state.installedAndNew", { installed: installedVersion, latest: latestVersion })
          : t("state.installedVersion", { version: installedVersion }),
        tone: "warn",
      };
    }
    return {
      kind: "installed",
      label: t("state.installedVersion", { version: installedVersion }),
      detail: t("state.upToDate"),
      tone: "ok",
    };
  }
  if (input.hasWeb) {
    return {
      kind: "web",
      label: t("state.playInBrowser"),
      detail:
        input.hasDesktop && input.owned && input.canInstall
          ? t("state.desktopNotInstalled")
          : input.hasDesktop && !input.owned
            ? t("state.desktopNotOwned")
            : null,
      tone: "plain",
    };
  }
  if (input.hasDesktop && input.owned) {
    return {
      kind: input.includedWith ? "included" : "not-installed",
      label: input.includedWith
        ? t("state.includedWith", { tier: input.includedWith })
        : t("state.notInstalled"),
      detail: input.includedWith ? t("state.notInstalled") : latestVersion,
      tone: "muted",
    };
  }
  return { kind: "not-owned", label: t("state.notOwned"), detail: null, tone: "muted" };
}

export type ActionKind = "update" | "install" | "launch" | "web" | "buy" | "none";

export interface GameAction {
  kind: ActionKind;
  label: string;
}

export interface GameActionInput extends GameStateInput {
  /** Install or update in progress, 0..1, or null when the size is unknown. */
  installing: boolean;
  installFraction: number | null;
  /** The desktop build can be started (executable known for this system). */
  canLaunch: boolean;
  priceText: string | null;
}

/** The single next thing a player would do with this game. */
export function gameAction(input: GameActionInput, t: Translator = defaultT): GameAction {
  if (input.installing) {
    return {
      kind: "none",
      label:
        input.installFraction === null
          ? t("action.installing")
          : t("action.installingPercent", { percent: Math.round(input.installFraction * 100) }),
    };
  }
  if (input.hasDesktop && input.owned) {
    if (input.installedVersion) {
      if (input.updateAvailable && input.canInstall) return { kind: "update", label: t("action.update") };
      if (input.canLaunch) return { kind: "launch", label: t("action.play") };
    } else if (input.canInstall) {
      return { kind: "install", label: t("action.install") };
    }
  }
  if (input.hasWeb) {
    return {
      kind: "web",
      label: input.hasDesktop ? t("action.playInBrowser") : t("action.play"),
    };
  }
  if (input.priceText) return { kind: "buy", label: t("action.buyPrice", { price: input.priceText }) };
  return { kind: "none", label: t("action.unavailable") };
}
