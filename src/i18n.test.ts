import { afterEach, describe, expect, it } from "vitest";
import {
  CATALOGS,
  LANGUAGE_LABELS,
  LANGUAGE_STORAGE_KEY,
  SUPPORTED_LANGUAGES,
  defaultLanguage,
  readLanguage,
  translate,
  writeLanguage,
  type LauncherLanguage,
  type TranslationKey,
} from "./i18n";

function extractPlaceholders(text: string): string[] {
  const found = new Set<string>();
  let cursor = 0;
  while (cursor < text.length) {
    const open = text.indexOf("{", cursor);
    if (open < 0) break;
    const close = text.indexOf("}", open + 1);
    if (close < 0) break;
    const nextOpen = text.indexOf("{", open + 1);
    if (nextOpen >= 0 && nextOpen < close) {
      cursor = nextOpen;
      continue;
    }
    const name = text.slice(open + 1, close);
    if (name.length > 0) found.add(name);
    cursor = close + 1;
  }
  return Array.from(found).sort();
}

function makeMemoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      return data.has(key) ? (data.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(data.keys())[index] ?? null;
    },
    removeItem(key: string) {
      data.delete(key);
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");

afterEach(() => {
  if (originalStorage) {
    Object.defineProperty(globalThis, "localStorage", originalStorage);
  } else {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  }
});

describe("supported languages", () => {
  it("exposes en, de, es, fr, pt, it with native labels", () => {
    expect(SUPPORTED_LANGUAGES).toEqual(["en", "de", "es", "fr", "pt", "it"]);
    expect(LANGUAGE_LABELS).toEqual({
      en: "English",
      de: "Deutsch",
      es: "Español",
      fr: "Français",
      pt: "Português",
      it: "Italiano",
    });
  });
});

describe("defaultLanguage", () => {
  it("matches supported OS locale prefixes case-insensitively", () => {
    expect(defaultLanguage(["de-DE"])).toBe("de");
    expect(defaultLanguage(["DE_AT"])).toBe("de");
    expect(defaultLanguage(["es-419", "en-US"])).toBe("es");
    expect(defaultLanguage(["fr-CA"])).toBe("fr");
    expect(defaultLanguage(["pt-BR"])).toBe("pt");
    expect(defaultLanguage(["PT_PT"])).toBe("pt");
    expect(defaultLanguage(["it-IT"])).toBe("it");
    expect(defaultLanguage(["it-CH"])).toBe("it");
    expect(defaultLanguage(["en-GB"])).toBe("en");
  });

  it("picks the first supported locale and falls back to en", () => {
    expect(defaultLanguage(["ja-JP", "it-IT", "de-DE"])).toBe("it");
    expect(defaultLanguage(["zh-CN", "ko-KR"])).toBe("en");
    expect(defaultLanguage([])).toBe("en");
    expect(defaultLanguage(["des", "fra", "ita"])).toBe("en");
  });
});

describe("readLanguage and writeLanguage", () => {
  it("persists and reads back valid languages", () => {
    const storage = makeMemoryStorage();
    Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });

    for (const lang of SUPPORTED_LANGUAGES) {
      writeLanguage(lang);
      expect(storage.getItem(LANGUAGE_STORAGE_KEY)).toBe(lang);
      expect(readLanguage()).toBe(lang);
    }
  });

  it("falls back to defaultLanguage for invalid stored values", () => {
    const storage = makeMemoryStorage({ [LANGUAGE_STORAGE_KEY]: "klingon" });
    Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
    expect(readLanguage()).toBe(defaultLanguage());
  });

  it("handles missing localStorage safely", () => {
    Object.defineProperty(globalThis, "localStorage", { value: undefined, configurable: true });
    expect(() => writeLanguage("it")).not.toThrow();
    expect(readLanguage()).toBe(defaultLanguage());
  });

  it("handles throwing localStorage safely", () => {
    const broken: Storage = {
      length: 0,
      clear: () => {
        throw new Error("blocked");
      },
      getItem: () => {
        throw new Error("blocked");
      },
      key: () => null,
      removeItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    Object.defineProperty(globalThis, "localStorage", { value: broken, configurable: true });
    expect(() => writeLanguage("de")).not.toThrow();
    expect(readLanguage()).toBe(defaultLanguage());
  });
});

describe("translate", () => {
  it("replaces placeholders across all languages", () => {
    expect(translate("en", "app.signedInAs", { username: "ada" })).toBe("Signed in as ada.");
    expect(translate("de", "app.signedInAs", { username: "ada" })).toBe("Angemeldet als ada.");
    expect(translate("es", "app.signedInAs", { username: "ada" })).toBe("Sesión iniciada como ada.");
    expect(translate("fr", "app.signedInAs", { username: "ada" })).toBe("Connecté en tant que ada.");
    expect(translate("pt", "app.signedInAs", { username: "ada" })).toBe("Conectado como ada.");
    expect(translate("it", "app.signedInAs", { username: "ada" })).toBe("Accesso effettuato come ada.");
  });

  it("replaces multiple placeholders cleanly", () => {
    expect(translate("en", "library.summary", { total: 5, installed: 2 })).toBe("5 games, 2 installed");
    expect(translate("it", "library.summary", { total: 5, installed: 2 })).toBe("5 giochi, 2 installati");
  });

  it("leaves missing or undefined placeholders intact", () => {
    expect(translate("en", "app.signedInAs")).toBe("Signed in as {username}.");
    expect(translate("en", "app.signedInAs", {})).toBe("Signed in as {username}.");
    expect(translate("en", "app.signedInAs", { username: undefined })).toBe("Signed in as {username}.");
    expect(translate("en", "downloads.progressOf", { downloaded: "10 MB" })).toBe("10 MB of {total}");
  });
});

describe("catalog parity and typography", () => {
  const enKeys = Object.keys(CATALOGS.en).sort() as TranslationKey[];

  it("has 100% key parity across all 6 languages", () => {
    for (const lang of SUPPORTED_LANGUAGES) {
      const keys = Object.keys(CATALOGS[lang]).sort();
      expect(keys, `key mismatch in ${lang}`).toEqual(enKeys);
    }
  });

  it("has identical placeholder sets across all 6 languages", () => {
    for (const lang of SUPPORTED_LANGUAGES) {
      for (const key of enKeys) {
        const expected = extractPlaceholders(CATALOGS.en[key]);
        const actual = extractPlaceholders(CATALOGS[lang][key]);
        expect(actual, `placeholder mismatch in ${lang}:${key}`).toEqual(expected);
      }
    }
  });

  it("contains no empty values and no en or em dashes in any catalog", () => {
    const enDash = "\u2013";
    const emDash = "\u2014";
    for (const lang of SUPPORTED_LANGUAGES as readonly LauncherLanguage[]) {
      for (const key of enKeys) {
        const value = CATALOGS[lang][key];
        expect(value.trim().length, `empty value in ${lang}:${key}`).toBeGreaterThan(0);
        expect(value.includes(enDash), `en dash found in ${lang}:${key}`).toBe(false);
        expect(value.includes(emDash), `em dash found in ${lang}:${key}`).toBe(false);
      }
    }
  });
});
