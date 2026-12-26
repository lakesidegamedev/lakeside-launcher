import { createContext, createElement, useCallback, useContext, useMemo, type ReactNode } from "react";
import { DE } from "./i18n.de";
import { EN, type TranslationCatalog, type TranslationKey } from "./i18n.en";
import { ES } from "./i18n.es";
import { FR } from "./i18n.fr";
import { IT } from "./i18n.it";
import { PT } from "./i18n.pt";

export type { TranslationCatalog, TranslationKey };

export type LauncherLanguage = "en" | "de" | "es" | "fr" | "pt" | "it";

export const SUPPORTED_LANGUAGES: readonly LauncherLanguage[] = ["en", "de", "es", "fr", "pt", "it"];

export const LANGUAGE_LABELS: Readonly<Record<LauncherLanguage, string>> = {
  en: "English",
  de: "Deutsch",
  es: "Español",
  fr: "Français",
  pt: "Português",
  it: "Italiano",
};

export const LANGUAGE_LOCALES: Readonly<Record<LauncherLanguage, string>> = {
  en: "en-US",
  de: "de-DE",
  es: "es-ES",
  fr: "fr-FR",
  pt: "pt-BR",
  it: "it-IT",
};

export const LANGUAGE_STORAGE_KEY = "lakeside.launcher.language";

export const CATALOGS: Readonly<Record<LauncherLanguage, TranslationCatalog>> = {
  en: EN,
  de: DE,
  es: ES,
  fr: FR,
  pt: PT,
  it: IT,
};

export type TranslationVars = Readonly<Record<string, string | number | undefined>>;
export type Translator = (key: TranslationKey, vars?: TranslationVars) => string;

function isSupportedLanguage(value: unknown): value is LauncherLanguage {
  return typeof value === "string" && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

const LOCALE_PREFIXES: readonly LauncherLanguage[] = ["de", "es", "fr", "pt", "it", "en"];

export function defaultLanguage(locales?: readonly string[]): LauncherLanguage {
  const candidates: readonly string[] =
    locales ??
    (typeof navigator !== "undefined"
      ? navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : navigator.language
          ? [navigator.language]
          : []
      : []);
  for (const raw of candidates) {
    if (typeof raw !== "string") continue;
    const normalized = raw.trim().toLowerCase();
    for (const code of LOCALE_PREFIXES) {
      if (normalized === code || normalized.startsWith(`${code}-`) || normalized.startsWith(`${code}_`)) {
        return code;
      }
    }
  }
  return "en";
}

export function readLanguage(): LauncherLanguage {
  try {
    if (typeof localStorage === "undefined") return defaultLanguage();
    const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isSupportedLanguage(stored) ? stored : defaultLanguage();
  } catch {
    return defaultLanguage();
  }
}

export function writeLanguage(language: LauncherLanguage): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Ignore storage errors (private mode, quota, non-browser environments).
  }
}

function interpolate(template: string, vars?: TranslationVars): string {
  if (!vars) return template;
  let out = "";
  let cursor = 0;
  while (cursor < template.length) {
    const open = template.indexOf("{", cursor);
    if (open < 0) {
      out += template.slice(cursor);
      break;
    }
    const close = template.indexOf("}", open + 1);
    if (close < 0) {
      out += template.slice(cursor);
      break;
    }
    const nextOpen = template.indexOf("{", open + 1);
    if (nextOpen >= 0 && nextOpen < close) {
      out += template.slice(cursor, nextOpen);
      cursor = nextOpen;
      continue;
    }
    out += template.slice(cursor, open);
    const name = template.slice(open + 1, close);
    if (name.length > 0 && Object.prototype.hasOwnProperty.call(vars, name)) {
      const value = vars[name];
      out += value === undefined ? template.slice(open, close + 1) : String(value);
    } else {
      out += template.slice(open, close + 1);
    }
    cursor = close + 1;
  }
  return out;
}

export function translate(language: LauncherLanguage, key: TranslationKey, vars?: TranslationVars): string {
  const catalog = CATALOGS[language] ?? EN;
  const template = catalog[key] ?? EN[key] ?? key;
  return interpolate(template, vars);
}

interface LanguageContextValue {
  language: LauncherLanguage;
  setLanguage: (language: LauncherLanguage) => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: "en",
  setLanguage: () => undefined,
});

export interface LanguageProviderProps {
  language: LauncherLanguage;
  onLanguage: (language: LauncherLanguage) => void;
  children: ReactNode;
}

export function LanguageProvider({ language, onLanguage, children }: LanguageProviderProps): JSX.Element {
  const value = useMemo<LanguageContextValue>(
    () => ({ language, setLanguage: onLanguage }),
    [language, onLanguage],
  );
  return createElement(LanguageContext.Provider, { value }, children);
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}

export function useT(): Translator {
  const { language } = useLanguage();
  return useCallback((key: TranslationKey, vars?: TranslationVars) => translate(language, key, vars), [language]);
}
