"use client";

import type { Article } from "../types";
import { suggestCategory, type Rayon } from "../listing/category";
import { advisePrice, parseComparables, type Comparable, type PriceAdvice } from "../listing/price";
import { normalizeText } from "../listing/category";
import { stockOf } from "../stock";
import { updateArticle, useStudio } from "./store";
import { usePrefs } from "./prefs";

/** Rayon de l'article : choisi pour lui, sinon le rayon par défaut des préférences. */
export function rayonOf(a: Article): Rayon | null {
  return a.vinted?.rayon ?? usePrefs.getState().defaultRayon;
}

export interface CategoryInfo {
  value: string | null;
  confirmed: boolean;
  suggestion: string | null;
}

export function categoryInfo(a: Article): CategoryInfo {
  const rayon = rayonOf(a);
  const extra = `${a.fields.matiere.value} ${a.fields.details.value} ${a.fields.coupe.value}`;
  const suggestion = suggestCategory(a.fields.type.value, rayon, extra);
  const own = a.vinted?.category ?? null;
  return { value: own ?? suggestion, confirmed: !!a.vinted?.categoryConfirmed && !!own, suggestion };
}

function vintedOf(a: Article) {
  return a.vinted ?? { rayon: null, category: null, categoryConfirmed: false };
}

export function setRayon(id: string, rayon: Rayon | null) {
  updateArticle(id, (a) => {
    const v = vintedOf(a);
    // un nouveau rayon invalide une catégorie seulement proposée
    a.vinted = { ...v, rayon, ...(v.categoryConfirmed ? {} : { category: null }) };
  });
}

export function setCategory(id: string, category: string | null, confirmed = true) {
  updateArticle(id, (a) => {
    a.vinted = { ...vintedOf(a), category: category?.trim() || null, categoryConfirmed: confirmed && !!category?.trim() };
  });
}

export function setComparablesText(id: string, text: string) {
  updateArticle(id, (a) => {
    a.pricing = { comparablesText: text.slice(0, 20_000), askingPrice: a.pricing?.askingPrice ?? null };
  });
}

export function setAskingPrice(id: string, price: number | null) {
  updateArticle(id, (a) => {
    a.pricing = { comparablesText: a.pricing?.comparablesText ?? "", askingPrice: price };
  });
}

const rubric = (path: string | null) => (path ? path.split(" › ").slice(2).join(" › ") : "");

/** Comparables : annonces collées + ventes passées de la même rubrique (même marque : poids double). */
export function comparablesFor(a: Article, all: Record<string, Article> = useStudio.getState().articles): Comparable[] {
  const out: Comparable[] = parseComparables(a.pricing?.comparablesText ?? "").map((price) => ({ price, source: "colle" as const, weight: 1 }));
  const myRubric = rubric(categoryInfo(a).value);
  const myBrand = normalizeText(a.fields.marque.value).trim();
  if (!myRubric) return out;
  for (const o of Object.values(all)) {
    if (o.id === a.id) continue;
    const s = stockOf(o);
    if ((s.stage !== "vendu" && s.stage !== "expedie") || s.salePrice === null) continue;
    if (rubric(categoryInfo(o).value) !== myRubric) continue;
    const sameBrand = !!myBrand && normalizeText(o.fields.marque.value).trim() === myBrand;
    out.push({ price: s.salePrice, source: "vente", weight: sameBrand ? 2 : 1, label: s.ref });
  }
  return out;
}

export function priceAdviceFor(a: Article, all?: Record<string, Article>): PriceAdvice {
  return advisePrice({ comparables: comparablesFor(a, all), purchasePrice: stockOf(a).purchasePrice, minMargin: usePrefs.getState().minMargin });
}
