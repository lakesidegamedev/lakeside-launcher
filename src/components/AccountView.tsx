import { CATALOG } from "../catalog";
import type { Entitlements } from "../catalog";
import { useT } from "../i18n";
import type { Session } from "../platform/client";
import type { SignInProvider } from "../lib/signin";
import { tierDescription, tierPrice, type LiveCatalog } from "../lib/liveCatalog";

interface Props {
  session: Session | null;
  entitlements: Entitlements;
  catalog: LiveCatalog | null;
  accountUrl: string;
  onSignIn: (provider: SignInProvider) => void;
  onSignOut: () => void;
  onOpenUrl: (url: string) => void;
  onRefresh: () => void;
}

export function AccountView({
  session,
  entitlements,
  catalog,
  accountUrl,
  onSignIn,
  onSignOut,
  onOpenUrl,
  onRefresh,
}: Props): JSX.Element {
  const t = useT();
  const providerNames: Record<string, string> = {
    ahd: "Lakeside Games",
    discord: t("account.discord"),
    demo: t("account.providerDemo"),
  };

  if (!session) {
    return (
      <section>
        <div className="head">
          <h1>{t("account.title")}</h1>
        </div>
        <div className="panel" style={{ maxWidth: 420 }}>
          <h3>{t("account.signedOutTitle")}</h3>
          <div className="sub" style={{ marginBottom: 10 }}>
            {t("account.signedOutBody")}
          </div>
          <button type="button" className="btn p" onClick={() => onSignIn("ahd")}>
            {t("account.signInLakeside")}
          </button>{" "}
          <button type="button" className="btn" onClick={() => onSignIn("discord")}>
            {t("account.discord")}
          </button>
        </div>
      </section>
    );
  }

  // Everything the platform says is owned, named from the live catalog.
  const owned = Object.entries(entitlements)
    .filter(([, state]) => state === "owned")
    .map(([id]) => {
      const game = CATALOG.find((product) => product.entitlementIds.includes(id));
      const live = catalog?.products.find((product) => product.id === id) ?? null;
      return { id, name: live?.name ?? game?.title ?? id, game: game?.title ?? null };
    });
  const providerName = providerNames[session.provider] ?? session.provider;
  const tiers = catalog?.subscriptions ?? [];

  return (
    <section>
      <div className="head">
        <h1>{t("account.title")}</h1>
        <div className="sp">
          <button type="button" className="btn sm" onClick={onRefresh}>
            {t("account.refreshPurchases")}
          </button>
          <button type="button" className="btn sm" onClick={onSignOut}>
            {t("account.signOut")}
          </button>
        </div>
      </div>
      <div className="two wide">
        <div>
          <div className="panel idrow">
            <span className="av big" aria-hidden="true">
              {session.username.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <div className="name">{session.username}</div>
              <div className="muted">
                {t("account.signedInWith", { provider: providerName })}
                {session.email ? `. ${session.email}` : ""}
              </div>
            </div>
          </div>

          <h2>{t("account.signInMethods")}</h2>
          <table>
            <tbody>
              <tr>
                <td>
                  <b>{providerName}</b>
                </td>
                <td>
                  <span className="owned">{t("account.connected")}</span>
                </td>
                <td className="r muted">{t("account.thisSession")}</td>
              </tr>
              <tr>
                <td colSpan={2} className="wrap muted">
                  {t("account.manageMethodsHint")}
                </td>
                <td className="r">
                  <button type="button" className="btn sm" onClick={() => onOpenUrl(accountUrl)}>
                    {t("common.manage")}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>

          <h2>{t("account.purchases")}</h2>
          {owned.length > 0 ? (
            <table>
              <thead>
                <tr>
                  <th>{t("account.item")}</th>
                  <th>{t("account.game")}</th>
                  <th className="r">{t("account.receipt")}</th>
                </tr>
              </thead>
              <tbody>
                {owned.map((item) => (
                  <tr key={item.id}>
                    <td>{item.name}</td>
                    <td className="muted">{item.game ?? ""}</td>
                    <td className="r">
                      <button type="button" className="btn sm" onClick={() => onOpenUrl(accountUrl)}>
                        {t("account.view")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="empty">{t("account.noPurchases")}</div>
          )}
        </div>
        <aside>
          {tiers.length > 0 && catalog ? (
            tiers.map((tier) => (
              <div className="panel" key={tier.id} style={{ marginBottom: 12 }}>
                <h3>{tier.name}</h3>
                <div className="sub" style={{ marginBottom: 8 }}>
                  {tierPrice(tier)}
                </div>
                <p className="sub">{tierDescription(tier, catalog)}</p>
              </div>
            ))
          ) : null}
          <div className="btnrow" style={{ marginBottom: 12 }}>
            <button
              type="button"
              className="btn sm"
              onClick={() => onOpenUrl("https://lakesidegames.net/account/subscription/manage")}
            >
              {t("account.manageSubscription")}
            </button>
          </div>
          <div className="note">
            {t("account.subscriptionNote")}
          </div>
        </aside>
      </div>
    </section>
  );
}
