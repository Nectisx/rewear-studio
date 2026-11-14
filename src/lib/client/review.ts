"use client";

import { CONDITIONS, FIELD_DEFS } from "../constants";
import type { Article, FieldKey, Photo } from "../types";
import { stockOf } from "../stock";
import { articlePhotos, updateArticle, useStudio } from "./store";
import { categoryInfo, priceAdviceFor, setAskingPrice, setCategory } from "./vinted-info";

/**
 * Revue rapide : ce qui se règle au clavier, article par article.
 * - champs proposés par l'IA et pas encore confirmés ;
 * - état manquant (obligatoire sur Vinted, il empêche le statut « Prêt ») ;
 * - catégorie Vinted proposée ;
 * - prix : conseillé quand c'est possible, sinon à saisir.
 * Ce qui demande la fiche (photos à valider, texte à rédiger…) est listé à part, avec un lien.
 */

export type ReviewItem =
  | { id: string; kind: "field"; articleId: string; key: FieldKey; label: string; suggestion: string; evidence?: string; confidence?: string; missing?: boolean }
  | { id: string; kind: "category"; articleId: string; label: string; suggestion: string; missing?: boolean }
  | { id: string; kind: "price"; articleId: string; label: string; suggestion: string; detail: string; missing?: boolean };

const REVIEW_FIELDS: FieldKey[] = ["type", "marque", "taille", "couleur", "etat", "matiere", "coupe"];

export function buildReview(articles: Article[] = Object.values(useStudio.getState().articles)): ReviewItem[] {
  const out: ReviewItem[] = [];
  const all = useStudio.getState().articles;
  const list = articles.filter((a) => !a.demo && stockOf(a).stage === "atelier").sort((x, y) => stockOf(x).ref.localeCompare(stockOf(y).ref, "fr", { numeric: true }));
  for (const a of list) {
    for (const key of REVIEW_FIELDS) {
      const f = a.fields[key];
      if (f.status !== "suggested" || !f.value.trim()) continue;
      const def = FIELD_DEFS.find((d) => d.key === key)!;
      out.push({ id: `${a.id}:${key}`, kind: "field", articleId: a.id, key, label: def.label, suggestion: f.value, evidence: f.evidence, confidence: f.confidence });
    }
    const etat = a.fields.etat;
    if (etat.status !== "confirmed" && !(etat.status === "suggested" && etat.value.trim()))
      out.push({ id: `${a.id}:etat`, kind: "field", articleId: a.id, key: "etat", label: "État", suggestion: "", missing: true });
    const cat = categoryInfo(a);
    if (cat.value && !cat.confirmed) out.push({ id: `${a.id}:cat`, kind: "category", articleId: a.id, label: "Catégorie Vinted", suggestion: cat.value });
    if (a.pricing?.askingPrice == null) {
      const adv = priceAdviceFor(a, all);
      if (adv.suggested === null)
        out.push({ id: `${a.id}:price`, kind: "price", articleId: a.id, label: "Prix demandé", suggestion: "", detail: "Aucun comparable ni vente passée : saisissez votre prix.", missing: true });
      else
        out.push({
          id: `${a.id}:price`,
          kind: "price",
          articleId: a.id,
          label: "Prix demandé",
          suggestion: String(adv.suggested).replace(".", ","),
          detail: `Conseillé d'après ${adv.basis}${adv.floor !== null ? ` · plancher ${String(adv.floor).replace(".", ",")} €` : ""}.`,
        });
    }
  }
  return out;
}

/** Valide un élément avec la valeur (éventuellement corrigée). Une valeur vide efface la proposition. */
export function applyReview(item: ReviewItem, value: string): "ok" | "invalid" {
  const v = value.trim();
  if (item.kind === "field") {
    if (item.key === "etat" && v && !CONDITIONS.some((c) => c.toLowerCase() === v.toLowerCase())) return "invalid";
    updateArticle(item.articleId, (a) => {
      if (!v) a.fields[item.key] = { value: "", status: "empty" };
      else {
        const canonical = item.key === "etat" ? CONDITIONS.find((c) => c.toLowerCase() === v.toLowerCase())! : v;
        const same = canonical === a.fields[item.key].value;
        a.fields[item.key] = { ...a.fields[item.key], value: canonical, status: "confirmed", source: same ? a.fields[item.key].source : "utilisateur" };
      }
    });
    return "ok";
  }
  if (item.kind === "category") {
    setCategory(item.articleId, v || null, !!v);
    return "ok";
  }
  const n = Number(v.replace(/€|\s/g, "").replace(",", "."));
  if (v && (!Number.isFinite(n) || n <= 0 || n > 100_000)) return "invalid";
  setAskingPrice(item.articleId, v ? Math.round(n * 100) / 100 : null);
  return "ok";
}

/** Photo à montrer : celle citée comme preuve, sinon l'étiquette pour marque/taille/matière, sinon la principale. */
export function reviewPhoto(item: ReviewItem, a: Article, photos: Record<string, Photo>): Photo | null {
  const ps = articlePhotos(a, photos);
  if (!ps.length) return null;
  if (item.kind === "field") {
    const m = item.evidence ? /photo\s+(\d+)/i.exec(item.evidence) : null;
    if (m && ps[Number(m[1]) - 1]) return ps[Number(m[1]) - 1];
    if (item.key === "marque" || item.key === "taille" || item.key === "matiere") {
      const label = ps.find((p) => p.role === "etiquette");
      if (label) return label;
    }
  }
  return ps[0];
}
