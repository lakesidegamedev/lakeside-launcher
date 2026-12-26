import {
  LANGUAGE_LABELS,
  SUPPORTED_LANGUAGES,
  useT,
  type LauncherLanguage,
} from "../i18n";
import type { GameRow } from "../lib/rows";
import type { SignInProvider } from "../lib/signin";
import { Thumb } from "./Thumb";

interface Props {
  freeGames: readonly GameRow[];
  language: LauncherLanguage;
  onLanguage: (language: LauncherLanguage) => void;
  onSignIn: (provider: SignInProvider) => void;
  onGuest: () => void;
}

export function SignInView({ freeGames, language, onLanguage, onSignIn, onGuest }: Props): JSX.Element {
  const t = useT();
  return (
    <section className="signin">
      <div>
        <div className="signin-head">
          <h1 className="big">{t("signin.title")}</h1>
          <label className="lang-compact">
            <span className="sr-only">{t("common.language")}</span>
            <select
              className="lang-select sm"
              value={language}
              aria-label={t("common.language")}
              onChange={(event) => onLanguage(event.target.value as LauncherLanguage)}
            >
              {SUPPORTED_LANGUAGES.map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_LABELS[code]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="sub" style={{ margin: "3px 0 16px" }}>
          {t("signin.subtitle")}
        </div>
        <button type="button" className="btn p block" onClick={() => onSignIn("ahd")}>
          {t("signin.withLakeside")}
        </button>
        <div className="muted small" style={{ marginTop: 7 }}>
          {t("signin.ahdHint")}
        </div>
        <div className="divider">{t("signin.otherWays")}</div>
        <div className="grid1">
          <button type="button" className="btn s block" onClick={() => onSignIn("discord")}>
            {t("signin.discord")}
          </button>
        </div>
        <div style={{ height: 14 }} />
        <button type="button" className="btn block" onClick={onGuest}>
          {t("signin.continueGuest")}
        </button>
        <div className="muted small" style={{ marginTop: 7 }}>
          {t("signin.guestHint")}
        </div>
        <div className="note" style={{ marginTop: 18 }}>
          <b>{t("signin.paymentsNoteTitle")}</b> {t("signin.paymentsNoteBody")}
        </div>
      </div>
      <div>
        <h2 style={{ marginTop: 6 }}>{t("signin.playableTitle")}</h2>
        <table>
          <tbody>
            {freeGames.map((row) => (
              <tr key={row.product.id}>
                <td>
                  <div className="rowlink static">
                    <Thumb product={row.product} />
                    <span>
                      <b>{row.title}</b>
                      <small>{row.blurb}</small>
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="muted small" style={{ marginTop: 9 }}>
          {t("signin.playableHint")}
        </div>
      </div>
    </section>
  );
}
