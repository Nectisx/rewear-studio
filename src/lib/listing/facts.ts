import { SENSITIVE_FIELDS, VISUAL_FIELDS } from "../constants";
import type { Article, FieldKey, ListingFacts, Photo } from "../types";

/**
 * Construit les faits transmis à la rédaction.
 * - Les champs confirmés sont utilisables tels quels.
 * - Les propositions IA « visibles » (type, couleur, coupe, détails) peuvent être utilisées,
 *   l'interface signale qu'elles restent à confirmer.
 * - Les propositions sensibles (marque, taille, matière, état) non confirmées sont exclues
 *   et servent uniquement à vérifier qu'elles n'apparaissent pas dans le texte.
 */
export function buildFacts(article: Article, photos: Photo[]): ListingFacts {
  const confirmed: Partial<Record<FieldKey, string>> = {};
  const visibleUnconfirmed: Partial<Record<FieldKey, string>> = {};
  const unconfirmedSensitive: Partial<Record<FieldKey, string>> = {};

  for (const [key, field] of Object.entries(article.fields) as [FieldKey, Article["fields"][FieldKey]][]) {
    const value = field.value.trim();
    if (!value) continue;
    if (field.status === "confirmed") confirmed[key] = value;
    else if (field.status === "suggested") {
      if (VISUAL_FIELDS.includes(key)) visibleUnconfirmed[key] = value;
      else if (SENSITIVE_FIELDS.includes(key)) unconfirmedSensitive[key] = value;
    }
  }

  const ordered = article.photoIds.map((id) => photos.find((p) => p.id === id)).filter(Boolean) as Photo[];

  return {
    confirmed,
    visibleUnconfirmed,
    unconfirmedSensitive,
    defects: article.defects
      .filter((d) => d.status === "confirmed" && d.text.trim())
      .map((d) => ({ text: d.text.trim(), photo: d.photo ?? null })),
    unconfirmedDefects: article.defects.filter((d) => d.status === "suggested").length,
    noDefectConfirmed: article.noDefectConfirmed,
    measurements: article.measurements
      .filter((m) => m.label.trim() && m.value.trim())
      .map((m) => ({ label: m.label.trim(), value: m.value.trim() })),
    sizeGuide:
      article.sizeGuide && article.sizeGuide.kind !== "aucune" && article.sizeGuide.rows.length
        ? { kind: article.sizeGuide.kind, sourceName: article.sizeGuide.sourceName, size: article.sizeGuide.size, rows: article.sizeGuide.rows.slice(0, 10) }
        : null,
    photoCount: ordered.length,
    photos: ordered.map((p, i) => ({ index: i + 1, role: p.role })),
  };
}

/** Champs non confirmés effectivement utilisables dans le texte. */
export function unconfirmedUsed(facts: ListingFacts): FieldKey[] {
  return Object.keys(facts.visibleUnconfirmed) as FieldKey[];
}

/** Empreinte stable des faits (pour savoir si le texte est à jour). */
export function factsKey(f: ListingFacts): string {
  return JSON.stringify([f.confirmed, f.visibleUnconfirmed, f.defects, f.noDefectConfirmed, f.measurements, f.sizeGuide ?? null, f.photoCount]);
}
