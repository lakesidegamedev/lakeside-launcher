import { formatPrice, type Entitlements, type Product } from "../catalog";
import { useT } from "../i18n";
import {
  addOnRows,
  addonsFor,
  findLive,
  tierDescription,
  ownedLabel,
  priceSummary,
  tiersIncluding,
  tierPrice,
  type LiveCatalog,
} from "../lib/liveCatalog";
import { KEY_ART } from "./home/keyart";
import { gameKeyForRow } from "../lib/home";

interface Props {
  catalog: LiveCatalog | null;
  live: boolean;
  entitlements: Entitlements;
  freeIds?: ReadonlySet<string>;
  freeText?: string | null;
  freeWeek?: string | null;
  products: readonly Product[];
  signedIn: boolean;
  onBuy: (product: Product) => void;
  onSignIn?: () => void;
  onOpenUrl: (url: string) => void;
  onOpenGame: (product: Product) => void;
  onRefresh: () => void;
}

const PLATFORM_NAMES: Record<string, string> = {
  windows: "Windows",
  macos: "macOS",
  linux: "Linux",
  android: "Android",
  browser: "Web",
};

export function StoreView({
  catalog,
  live,
  entitlements,
  freeIds,
  freeText,
  freeWeek = null,
  products,
  signedIn,
  onBuy,
  onSignIn,
  onOpenUrl,
  onOpenGame,
  onRefresh,
}: Props): JSX.Element {
  const t = useT();
  if (!catalog) return <div className="loading">{t("store.loading")}</div>;

  const addonItems = products.flatMap((product) =>
    addOnRows(addonsFor(product, catalog), entitlements).map((row) => ({ product, row })),
  );
  const free = freeWeek !== null;
  const paid = (product: Product): boolean => product.entitlementIds.length > 0 && !product.staffOnly;
  const addonFree = (product: Product): boolean => !product.staffOnly;
  const freePrice = (usual: string): JSX.Element => (
    <>
      {t("store.free")}{" "}
      <small className="muted">
        <s>{usual}</s>
      </small>
    </>
  );
  const bought = (product: Product, owned: boolean): boolean =>
    owned && !(free && freeIds?.has(product.id) && product.entitlementIds.length > 0);
  const freeAction = (owned: boolean): JSX.Element =>
    owned ? (
      <span className="owned">{t("store.owned")}</span>
    ) : signedIn ? (
      <span className="tag">{t("store.free")}</span>
    ) : (
      <button type="button" className="btn sm p" onClick={onSignIn}>
        {t("store.signInToPlayFree")}
      </button>
    );
  const editions = products
    .map((product) => ({ product, edition: findLive(catalog, product.liveId) }))
    .filter((entry) => entry.edition !== null && entry.product.webUrl !== null);

  return (
    <section>
      <div className="trust">
        <span>
          {t("store.trustSoldBy")} <b>Lakeside Games</b>
        </span>
        <span>
          {t("store.trustPaymentsBy")} <b>Stripe</b>
        </span>
        <span>
          <b>{t("store.trustRefunds")}</b>
        </span>
        <span>{t("store.trustReceipt")}</span>
        <span>{t("store.trustOneAccount")}</span>
      </div>
      <div className="head tight">
        <h1>{t("store.title")}</h1>
        <span className="muted">
          {free
            ? (signedIn ? t("store.freeRightNowSignedIn") : t("store.freeRightNowSignedOut"))
            : t("store.buyOnce")}
        </span>
        <div className="sp">
          {signedIn ? (
            <button type="button" className="btn sm" onClick={onRefresh}>
              {t("store.refreshPurchases")}
            </button>
          ) : null}
        </div>
      </div>
      {!live ? (
        <div className="note" style={{ marginTop: 8 }}>
          {t("store.offlineNote")}
        </div>
      ) : null}

      {freeText || freeWeek ? (
        <div className="note" style={{ marginBottom: 8 }}>
          {t("store.freeBanner", { text: freeText ?? freeWeek ?? "" })}
          {!signedIn && onSignIn ? (
            <>
              {" "}
              <button type="button" className="btn sm p" onClick={onSignIn}>
                {t("store.signInToPlayFree")}
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      <h2>{t("store.games")}</h2>
      <div className="store-grid">
        {products.map((product) => {
          const owned = ownedLabel(product, entitlements);
          const key = gameKeyForRow(product.id);
          const art = (key ? KEY_ART[key] : undefined) ?? product.art;
          const isFreePromo =
            free &&
            (paid(product) || Boolean(product.addonGame && addonFree(product))) &&
            !bought(product, owned === "owned");
          return (
            <article
              key={product.id}
              className="store-card"
              style={{ ["--game-accent" as string]: product.accent }}
            >
              <button type="button" className="store-art" onClick={() => onOpenGame(product)}>
                {art ? <img src={art} alt="" /> : null}
                <div className="store-art-scrim" />
                {freeIds?.has(product.id) && freeText ? (
                  <span className="store-badge ok">{freeText}</span>
                ) : owned === "owned" ? (
                  <span className="store-badge ok">{t("store.owned")}</span>
                ) : owned === "free" ? (
                  <span className="store-badge">{t("store.free")}</span>
                ) : null}
              </button>
              <div className="store-card-body">
                <div className="store-title-row">
                  <span className="dot" style={{ background: product.accent }} />
                  <h3>{product.title}</h3>
                </div>
                <p className="muted small">
                  {product.platforms.map((platform) => PLATFORM_NAMES[platform] ?? platform).join(", ")}.{" "}
                  {product.blurb}
                </p>
                <div className="store-card-foot">
                  <b className="store-price">
                    {isFreePromo
                      ? freePrice(
                          priceSummary(product, catalog, entitlements).replace(
                            /^Free (to play|base game), /,
                            "",
                          ),
                        )
                      : priceSummary(product, catalog, entitlements)}
                  </b>
                  <div className="btnrow">
                    {owned === "buy" && free && !signedIn ? (
                      <button type="button" className="btn sm p" onClick={onSignIn}>
                        {t("store.signInToPlayFree")}
                      </button>
                    ) : owned === "buy" && !free ? (
                      <button type="button" className="btn sm p" onClick={() => onBuy(product)}>
                        {t("store.buy")}
                      </button>
                    ) : null}
                    <button type="button" className="btn sm" onClick={() => onOpenGame(product)}>
                      {t("common.details")}
                    </button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {addonItems.length > 0 ? (
        <>
          <h2>{t("store.addons")}</h2>
          <table>
            <thead>
              <tr>
                <th>{t("store.colItem")}</th>
                <th>{t("store.colGame")}</th>
                <th>{t("store.colWhatYouGet")}</th>
                <th className="r">{t("store.colPrice")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {addonItems.map(({ product, row }) => (
                <tr key={`${product.id}-${row.key}`}>
                  <td>
                    <b>{row.name}</b>
                  </td>
                  <td>{product.title}</td>
                  <td className="wrap">{row.detail}</td>
                  <td className="r">
                    <b>
                      {free && addonFree(product) && !bought(product, row.owned)
                        ? freePrice(row.priceText)
                        : row.priceText}
                    </b>
                  </td>
                  <td className="r">
                    {free && addonFree(product) ? (
                      freeAction(bought(product, row.owned))
                    ) : row.owned ? (
                      <span className="owned">{t("store.owned")}</span>
                    ) : (
                      <button
                        type="button"
                        className={row.group ? "btn sm" : "btn sm p"}
                        onClick={() => onBuy(product)}
                      >
                        {row.group ? t("store.choose") : t("store.buy")}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {editions.map(({ product, edition }) =>
                edition ? (
                  <tr key={`${product.id}-edition`}>
                    <td>
                      <b>{edition.name}</b>
                    </td>
                    <td>{product.title}</td>
                    <td className="wrap">
                      {(() => {
                        const included = tiersIncluding(catalog, product.liveId).map((tier) => tier.name);
                        return included.length > 0
                          ? t("store.yoursOrIncluded", { tiers: included.join(", ") })
                          : t("store.yoursToKeep");
                      })()}
                    </td>
                    <td className="r">
                      <b>
                        {free &&
                        paid(product) &&
                        !bought(
                          product,
                          product.entitlementIds.some((id) => entitlements[id] === "owned"),
                        )
                          ? freePrice(formatPrice(edition.priceCents, edition.currency))
                          : formatPrice(edition.priceCents, edition.currency)}
                      </b>
                    </td>
                    <td className="r">
                      {free && paid(product) ? (
                        freeAction(
                          bought(
                            product,
                            product.entitlementIds.some((id) => entitlements[id] === "owned"),
                          ),
                        )
                      ) : product.entitlementIds.some((id) => entitlements[id] === "owned") ? (
                        <span className="owned">{t("store.owned")}</span>
                      ) : (
                        <button type="button" className="btn sm p" onClick={() => onBuy(product)}>
                          {t("store.buy")}
                        </button>
                      )}
                    </td>
                  </tr>
                ) : null,
              )}
            </tbody>
          </table>
        </>
      ) : null}

      {catalog.subscriptionsAvailable && catalog.subscriptions.length > 0 ? (
        <>
          <h2>{t("store.supportStudio")}</h2>
          <div className="tier-grid">
            {catalog.subscriptions.map((tier, idx) => (
              <article
                className={idx === 1 ? "tier-card featured" : "tier-card"}
                key={tier.id}
              >
                <header>
                  <h3>{tier.name}</h3>
                  <div className="tier-price">{tierPrice(tier)}</div>
                </header>
                <p className="muted">{tierDescription(tier, catalog)}</p>
                <button
                  type="button"
                  className={idx === 1 ? "btn p sm" : "btn sm"}
                  onClick={() => onOpenUrl("https://lakesidegames.net/account")}
                >
                  {t("store.subscribe")}
                </button>
              </article>
            ))}
          </div>
          {catalog.tiersNote ? (
            <p className="muted small" style={{ marginTop: 10 }}>
              {catalog.tiersNote}
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
