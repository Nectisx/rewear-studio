import type { Article, Photo } from "./types";
import { lifecycleOf, marginOf, stockOf } from "./stock";
import { normalizeText } from "./listing/category";

/** Indicateurs de vente et alertes, calculés à partir du stock (aucune donnée externe). */

const DAY = 86_400_000;

export type Period = "7j" | "30j" | "tout";
export const PERIOD_LABELS: Record<Period, string> = { "7j": "7 jours", "30j": "30 jours", tout: "Depuis le début" };

export interface Kpis {
  sales: number;
  revenue: number;
  /** Marge brute sur les ventes dont le prix d'achat est connu. */
  margin: number;
  marginKnown: number;
  avgBasket: number | null;
  /** Délai moyen mise en ligne → vente, en jours. */
  avgDaysToSell: number | null;
  online: number;
  onlineValue: number;
  /** Prix d'achat des articles pas encore vendus. */
  tiedUp: number;
  views: number;
  favorites: number;
  dormant: number;
  /** Vendus sur la période / (vendus sur la période + en ligne aujourd'hui). null sans données. */
  sellThrough: number | null;
  topBrands: { brand: string; sales: number; revenue: number; avgDays: number | null }[];
}

export function computeKpis(articles: Article[], period: Period, now = Date.now()): Kpis {
  const since = period === "7j" ? now - 7 * DAY : period === "30j" ? now - 30 * DAY : 0;
  let sales = 0,
    revenue = 0,
    margin = 0,
    marginKnown = 0,
    sellDays = 0,
    sellCount = 0,
    online = 0,
    onlineValue = 0,
    tiedUp = 0,
    views = 0,
    favorites = 0,
    dormant = 0;
  const brands = new Map<string, { brand: string; sales: number; revenue: number; days: number; dayCount: number }>();
  for (const a of articles) {
    if (a.demo) continue;
    const s = stockOf(a);
    const sold = s.stage === "vendu" || s.stage === "expedie";
    if (sold && s.soldAt && s.soldAt >= since) {
      sales++;
      revenue += s.salePrice ?? 0;
      const m = marginOf(s);
      if (m !== null) {
        margin += m;
        marginKnown++;
      }
      if (s.listedAt) {
        sellDays += (s.soldAt - s.listedAt) / DAY;
        sellCount++;
      }
      const brand = a.fields.marque.value.trim();
      const key = normalizeText(brand).trim() || "~";
      const b = brands.get(key) ?? { brand: brand || "Sans marque", sales: 0, revenue: 0, days: 0, dayCount: 0 };
      b.sales++;
      b.revenue += s.salePrice ?? 0;
      if (s.listedAt) {
        b.days += (s.soldAt - s.listedAt) / DAY;
        b.dayCount++;
      }
      brands.set(key, b);
    }
    if (!sold) tiedUp += s.purchasePrice ?? 0;
    if (s.stage === "en_ligne") {
      online++;
      onlineValue += a.pricing?.askingPrice ?? 0;
      views += s.views ?? 0;
      favorites += s.favorites ?? 0;
      if (s.listedAt && now - s.listedAt > 30 * DAY) dormant++;
    }
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    sales,
    revenue: r2(revenue),
    margin: r2(margin),
    marginKnown,
    avgBasket: sales ? r2(revenue / sales) : null,
    avgDaysToSell: sellCount ? Math.round((sellDays / sellCount) * 10) / 10 : null,
    online,
    onlineValue: r2(onlineValue),
    tiedUp: r2(tiedUp),
    views,
    favorites,
    dormant,
    sellThrough: sales + online ? Math.round((sales / (sales + online)) * 100) / 100 : null,
    topBrands: [...brands.values()]
      .sort((x, y) => y.sales - x.sales || y.revenue - x.revenue)
      .slice(0, 5)
      .map((b) => ({ brand: b.brand, sales: b.sales, revenue: r2(b.revenue), avgDays: b.dayCount ? Math.round((b.days / b.dayCount) * 10) / 10 : null })),
  };
}

export type AlertKind = "expedier" | "dormant" | "sans_favori" | "pret" | "erreurs" | "revue" | "sans_prix";

export interface Alert {
  kind: AlertKind;
  tone: "urgent" | "conseil" | "info";
  title: string;
  detail: string;
  articleIds: string[];
  href?: string;
}

/** Alertes à traiter, de la plus urgente à la moins urgente. */
export function computeAlerts(articles: Article[], photos: Record<string, Photo>, reviewCount: number, now = Date.now()): Alert[] {
  const list = articles.filter((a) => !a.demo);
  const out: Alert[] = [];
  const plural = (n: number, s: string, p = `${s}s`) => (n > 1 ? p : s);

  const toShip = list
    .filter((a) => stockOf(a).stage === "vendu")
    .sort((x, y) => (stockOf(x).soldAt ?? 0) - (stockOf(y).soldAt ?? 0));
  if (toShip.length) {
    const oldest = Math.max(0, Math.floor((now - (stockOf(toShip[0]).soldAt ?? now)) / DAY));
    out.push({
      kind: "expedier",
      tone: "urgent",
      title: `${toShip.length} ${plural(toShip.length, "vente")} à expédier`,
      detail: `${oldest === 0 ? "La plus ancienne date d'aujourd'hui" : `La plus ancienne attend depuis ${oldest} j`}. Vinted laisse 5 jours ouvrés pour envoyer le colis.`,
      articleIds: toShip.map((a) => a.id),
    });
  }

  const failed = list.filter((a) => a.photoIds.some((id) => photos[id]?.job.status === "error"));
  if (failed.length)
    out.push({
      kind: "erreurs",
      tone: "urgent",
      title: `${failed.length} ${plural(failed.length, "article")} avec des photos en erreur`,
      detail: "Ouvrez l'article pour relancer la retouche ou garder la photo d'origine.",
      articleIds: failed.map((a) => a.id),
    });

  const online = list.filter((a) => stockOf(a).stage === "en_ligne");
  const dormant = online.filter((a) => {
    const s = stockOf(a);
    return s.listedAt !== null && now - s.listedAt > 30 * DAY;
  });
  if (dormant.length)
    out.push({
      kind: "dormant",
      tone: "conseil",
      title: `${dormant.length} ${plural(dormant.length, "article")} en ligne depuis plus de 30 jours`,
      detail: "Baissez le prix (sans passer sous le plancher), changez la photo principale ou republiez l'annonce.",
      articleIds: dormant.map((a) => a.id),
    });

  const coldViews = online.filter((a) => {
    const s = stockOf(a);
    return (s.views ?? 0) >= 50 && (s.favorites ?? 0) === 0 && !dormant.includes(a);
  });
  if (coldViews.length)
    out.push({
      kind: "sans_favori",
      tone: "conseil",
      title: `${coldViews.length} ${plural(coldViews.length, "annonce")} vue${coldViews.length > 1 ? "s" : ""} sans aucun favori`,
      detail: "Beaucoup de vues mais aucun favori : le prix ou la première photo freinent probablement.",
      articleIds: coldViews.map((a) => a.id),
    });

  const noPrice = online.filter((a) => a.pricing?.askingPrice == null);
  if (noPrice.length)
    out.push({
      kind: "sans_prix",
      tone: "info",
      title: `${noPrice.length} ${plural(noPrice.length, "article")} en ligne sans prix noté`,
      detail: "Notez le prix demandé pour suivre la valeur du stock et conseiller les offres.",
      articleIds: noPrice.map((a) => a.id),
    });

  const ready = list.filter((a) => lifecycleOf(a) === "pret");
  if (ready.length)
    out.push({
      kind: "pret",
      tone: "info",
      title: `${ready.length} ${plural(ready.length, "article")} prêt${ready.length > 1 ? "s" : ""} à mettre en ligne`,
      detail: "Exportez les photos et le texte, publiez sur Vinted, puis « Marquer en ligne ».",
      articleIds: ready.map((a) => a.id),
    });

  if (reviewCount > 0)
    out.push({
      kind: "revue",
      tone: "info",
      title: `${reviewCount} ${plural(reviewCount, "information")} à vérifier`,
      detail: "Propositions de l'IA, catégories et prix en attente de votre validation.",
      articleIds: [],
      href: "/revue",
    });
  return out;
}
