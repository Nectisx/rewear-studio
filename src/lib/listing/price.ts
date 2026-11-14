/**
 * Prix conseillé à partir de prix comparables : annonces collées par l'utilisateur et ses propres ventes.
 * Aucun accès à Vinted : le texte collé est lu comme des données (on n'en extrait que des montants).
 * Plancher = prix d'achat + marge minimale : on ne conseille jamais en dessous.
 */

export interface Comparable {
  price: number;
  source: "colle" | "vente";
  /** Poids : une vente réelle de la même marque compte double. */
  weight: number;
  label?: string;
}

/** Frais « Protection acheteurs » de Vinted (France) : 0,70 € + 5 % du prix de l'article. */
export function withBuyerProtection(price: number) {
  return Math.round((price * 1.05 + 0.7) * 100) / 100;
}

const AMOUNT = /(\d{1,5}(?:[   ]\d{3})*(?:[.,]\d{1,2})?)\s*(?:€|eur\b|euros?\b)/gi;
const BARE = /^\s*(\d{1,5}(?:[.,]\d{1,2})?)\s*$/;

/**
 * Extrait les prix d'un texte collé (page de recherche Vinted, liste tapée à la main…).
 * - un nombre seul par ligne, ou des montants suivis de « € » ;
 * - les montants « protection acheteurs incluse » sont ignorés (mention « incl. », ou paire prix → prix + 5 % + 0,70 €).
 */
export function parseComparables(text: string): number[] {
  const out: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (/(incl\.|inclus|protection acheteur)/i.test(line) && !/marque\s*:/i.test(line)) continue;
    if (/(envoi|livraison|frais de port|exp[ée]dition)/i.test(line)) continue;
    const bare = BARE.exec(line);
    const found: number[] = [];
    if (bare) found.push(Number(bare[1].replace(",", ".")));
    else
      for (const m of line.matchAll(AMOUNT)) {
        const n = Number(m[1].replace(/[   ]/g, "").replace(",", "."));
        if (Number.isFinite(n)) found.push(n);
      }
    // « 23.00 €, 24.85 € » : le second est le prix avec protection acheteurs
    for (let i = 0; i < found.length; i++) {
      const prev = out[out.length - 1];
      const n = found[i];
      if (n <= 0 || n > 20_000) continue;
      if (prev !== undefined && Math.abs(withBuyerProtection(prev) - n) <= 0.02) continue;
      out.push(n);
    }
  }
  // un même article affiché deux fois (texte de l'aperçu + prix affiché) : doublons consécutifs retirés
  return out.filter((n, i) => i === 0 || n !== out[i - 1]);
}

function weightedQuantile(items: { v: number; w: number }[], q: number) {
  const s = [...items].sort((a, b) => a.v - b.v);
  const total = s.reduce((n, x) => n + x.w, 0);
  let acc = 0;
  for (const x of s) {
    acc += x.w;
    if (acc >= q * total) return x.v;
  }
  return s[s.length - 1].v;
}

/** Arrondi « vendeur » : au demi-euro sous 10 €, à l'euro au-dessus. */
export function roundPrice(n: number) {
  return n < 10 ? Math.round(n * 2) / 2 : Math.round(n);
}

export interface PriceAdvice {
  suggested: number | null;
  low: number | null;
  high: number | null;
  floor: number | null;
  /** Le conseil a été remonté au plancher. */
  raisedToFloor: boolean;
  pasted: number;
  sales: number;
  basis: string;
}

export function advisePrice(input: { comparables: Comparable[]; purchasePrice: number | null; minMargin: number }): PriceAdvice {
  const { comparables, purchasePrice, minMargin } = input;
  const floor = purchasePrice !== null ? Math.max(1, Math.round((purchasePrice + Math.max(0, minMargin)) * 100) / 100) : null;
  const pasted = comparables.filter((c) => c.source === "colle").length;
  const sales = comparables.filter((c) => c.source === "vente").length;
  const parts: string[] = [];
  if (pasted) parts.push(`${pasted} annonce${pasted > 1 ? "s" : ""} comparable${pasted > 1 ? "s" : ""}`);
  if (sales) parts.push(`${sales} de vos ventes`);
  const basis = parts.join(" + ");
  if (!comparables.length) return { suggested: null, low: null, high: null, floor, raisedToFloor: false, pasted, sales, basis };
  const items = comparables.map((c) => ({ v: c.price, w: c.weight }));
  const median = weightedQuantile(items, 0.5);
  const low = roundPrice(weightedQuantile(items, 0.25));
  const high = roundPrice(weightedQuantile(items, 0.75));
  let suggested = roundPrice(median);
  let raisedToFloor = false;
  if (floor !== null && suggested < floor) {
    suggested = floor < 10 ? Math.ceil(floor * 2) / 2 : Math.ceil(floor);
    raisedToFloor = true;
  }
  return { suggested, low, high, floor, raisedToFloor, pasted, sales, basis };
}
