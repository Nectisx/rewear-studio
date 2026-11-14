"use client";

import type { SaleStage, StockInfo } from "../types";
import { nextRef, stockOf, withStage } from "../stock";
import { updateArticle, useStudio } from "./store";

export function updateStock(id: string, patch: Partial<StockInfo>) {
  updateArticle(id, (a) => {
    a.stock = { ...stockOf(a), ...patch };
  });
}

export function setStage(id: string, stage: SaleStage, extra: { salePrice?: number | null } = {}) {
  updateArticle(id, (a) => {
    a.stock = withStage(stockOf(a), stage, extra);
  });
}

/** Emplacements déjà utilisés, du plus fréquent au moins fréquent (suggestions de saisie). */
export function knownLocations(): string[] {
  const n = new Map<string, number>();
  for (const a of Object.values(useStudio.getState().articles)) {
    const l = a.stock?.location.trim();
    if (l) n.set(l, (n.get(l) ?? 0) + 1);
  }
  return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr")).map(([l]) => l);
}

/** Référence déjà prise par un autre article ? */
export function refTaken(id: string, ref: string) {
  const r = ref.trim().toLowerCase();
  return !!r && Object.values(useStudio.getState().articles).some((a) => a.id !== id && a.stock?.ref.trim().toLowerCase() === r);
}

export function freshRef() {
  return nextRef(Object.values(useStudio.getState().articles).map((a) => a.stock?.ref ?? ""));
}

