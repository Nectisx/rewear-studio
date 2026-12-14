/**
 * Points de la courbe du chiffre d'affaires de l'accueil : ventes regroupées par jour, semaine ou mois,
 * selon la longueur de la période, sans trou (une période sans vente vaut 0).
 */

export type Bucket = "jour" | "semaine" | "mois";

export interface SalePoint {
  date: number;
  amount: number;
}

export interface SeriesPoint {
  start: number;
  label: string;
  value: number;
  /** Période en cours : pas encore terminée (tracée en pointillé). */
  partial: boolean;
}

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

export function bucketFor(from: number, to: number): Bucket {
  const days = (to - from) / 86_400_000;
  return days <= 14 ? "jour" : days <= 120 ? "semaine" : "mois";
}

function bucketStart(t: number, b: Bucket): number {
  const d = new Date(t);
  if (b === "mois") return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (b === "jour") return day.getTime();
  const wd = (day.getDay() + 6) % 7; // lundi = 0
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() - wd).getTime();
}

function next(t: number, b: Bucket): number {
  const d = new Date(t);
  if (b === "mois") return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (b === "jour" ? 1 : 7)).getTime();
}

function label(t: number, b: Bucket): string {
  const d = new Date(t);
  return b === "mois" ? `${MOIS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}` : `${d.getDate()} ${MOIS[d.getMonth()]}`;
}

export function revenueSeries(sales: SalePoint[], from: number, to: number, bucket: Bucket = bucketFor(from, to)): SeriesPoint[] {
  const points: SeriesPoint[] = [];
  const index = new Map<number, number>();
  for (let s = bucketStart(from, bucket); s <= to; s = next(s, bucket)) {
    index.set(s, points.length);
    points.push({ start: s, label: label(s, bucket), value: 0, partial: next(s, bucket) > to });
  }
  for (const sale of sales) {
    if (sale.date < from || sale.date > to) continue;
    const i = index.get(bucketStart(sale.date, bucket));
    if (i !== undefined) points[i].value = Math.round((points[i].value + sale.amount) * 100) / 100;
  }
  return points;
}
