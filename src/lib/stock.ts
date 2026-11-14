import type { Article, ArticleStatus, SaleStage, StockInfo } from "./types";

/** Cycle de vie affiché : l'état de préparation tant que l'article est à l'atelier, puis l'étape de vente. */
export type Lifecycle = "brouillon" | "a_verifier" | "pret" | "en_ligne" | "vendu" | "expedie";

export const LIFECYCLE_ORDER: Lifecycle[] = ["brouillon", "a_verifier", "pret", "en_ligne", "vendu", "expedie"];

/** Libellés des statuts (définis avec leurs couleurs et icônes dans status.ts). */
export const LIFECYCLE_LABELS: Record<Lifecycle, string> = {
  brouillon: "Brouillon",
  a_verifier: "À compléter",
  pret: "Prêt",
  en_ligne: "En ligne",
  vendu: "Vendu",
  expedie: "Expédié",
};

export const STAGE_LABELS: Record<SaleStage, string> = { atelier: "À l'atelier", en_ligne: "En ligne", vendu: "Vendu", expedie: "Expédié" };

export function emptyStock(ref = ""): StockInfo {
  return { ref, location: "", purchasePrice: null, stage: "atelier", listedAt: null, soldAt: null, shippedAt: null, salePrice: null, views: null, favorites: null };
}

export function stockOf(a: Article): StockInfo {
  return a.stock ?? emptyStock();
}

export function lifecycleOf(a: Article): Lifecycle {
  const st = stockOf(a).stage;
  if (st !== "atelier") return st;
  const s: ArticleStatus = a.status;
  return s === "pret" ? "pret" : s === "a_verifier" ? "a_verifier" : "brouillon";
}

const REF_RE = /^R-(\d{1,6})$/;

/** Prochaine référence libre : R-0001, R-0002… (au-delà de la plus grande déjà utilisée). */
export function nextRef(existing: Iterable<string>): string {
  let max = 0;
  for (const r of existing) {
    const m = REF_RE.exec(r);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `R-${String(max + 1).padStart(4, "0")}`;
}

const DAY = 86_400_000;

/** Jours depuis l'entrée en stock, ou depuis la mise en ligne si l'article est en ligne. */
export function ageInfo(a: Article, now = Date.now()): { days: number; label: string } {
  const s = stockOf(a);
  if (s.stage === "en_ligne" && s.listedAt) {
    const d = Math.max(0, Math.floor((now - s.listedAt) / DAY));
    return { days: d, label: d === 0 ? "en ligne depuis aujourd'hui" : `en ligne depuis ${d} j` };
  }
  if ((s.stage === "vendu" || s.stage === "expedie") && s.soldAt) {
    const from = s.listedAt ?? a.createdAt;
    const d = Math.max(0, Math.round((s.soldAt - from) / DAY));
    return { days: d, label: d === 0 ? "vendu le jour même" : `vendu en ${d} j` };
  }
  const d = Math.max(0, Math.floor((now - a.createdAt) / DAY));
  return { days: d, label: d === 0 ? "en stock depuis aujourd'hui" : `en stock depuis ${d} j` };
}

/** Marge brute (prix de vente − prix d'achat), si les deux sont connus. */
export function marginOf(s: StockInfo): number | null {
  return s.salePrice !== null && s.purchasePrice !== null ? Math.round((s.salePrice - s.purchasePrice) * 100) / 100 : null;
}

/** Passe à une étape : horodate en avançant, efface les dates des étapes suivantes en revenant en arrière. */
export function withStage(s: StockInfo, stage: SaleStage, extra: { salePrice?: number | null } = {}, now = Date.now()): StockInfo {
  const order: SaleStage[] = ["atelier", "en_ligne", "vendu", "expedie"];
  const to = order.indexOf(stage);
  const next: StockInfo = { ...s, stage };
  if (to >= 1) next.listedAt = s.listedAt ?? now;
  else next.listedAt = null;
  if (to >= 2) {
    next.soldAt = s.soldAt ?? now;
    if (extra.salePrice !== undefined) next.salePrice = extra.salePrice;
  } else {
    next.soldAt = null;
    next.salePrice = null;
  }
  next.shippedAt = to >= 3 ? (s.shippedAt ?? now) : null;
  return next;
}

/** Montant en euros, saisi en français (« 12,50 », « 12.5 € »). null si vide, NaN si illisible. */
export function parseEuros(input: string): number | null {
  const t = input.replace(/€|\s/g, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n < 100_000 ? Math.round(n * 100) / 100 : Number.NaN;
}

export const euros = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: n % 1 ? 2 : 0 });

/** Pour les recherches : ni casse, ni accents, ni ponctuation (« r0001 » trouve « R-0001 »). */
export const foldText = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
