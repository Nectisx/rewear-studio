/**
 * Préparation d'une annonce pour l'API officielle Vinted Pro Integrations (partagé navigateur / serveur) :
 * correspondance avec le référentiel Vinted, contrôles avant envoi, propositions automatiques.
 */
import type { Article, Photo } from "../types";
import { normalizeText } from "../listing/category";
import type { VintedAccount, VintedProMapping, VpiOntology } from "./types";

export const emptyMapping = (): VintedProMapping => ({
  catalogId: null,
  sizeId: null,
  packageSizeId: null,
  conditionId: null,
  colorIds: [],
  brand: "",
  photos: [],
  photosSig: null,
  photosAt: null,
});

export function mappingOf(a: Article): VintedProMapping {
  return { ...emptyMapping(), ...(a.vinted?.pro ?? {}) };
}

/** Empreinte des photos retenues : change dès qu'une retouche, un fond ou un cadrage change. */
export function photosSignature(a: Article, photos: Photo[]) {
  return JSON.stringify([a.style, a.sceneId, a.margin, a.exportPrefs.frame, photos.map((p) => [p.id, p.activeVersionId, p.choice, p.adjust, p.detailCrop])]);
}

export function proTitle(a: Article) {
  return (a.listing.title?.trim() || [a.fields.type.value, a.fields.marque.value, a.fields.couleur.value].map((x) => x.trim()).filter(Boolean).join(" ")).slice(0, 100);
}

export function proDescription(a: Article) {
  const l = a.listing;
  return (l[l.length] || l.standard || l.courte || l.detaillee || "").trim().slice(0, 2000);
}

export function proBrand(a: Article, m = mappingOf(a)) {
  return (m.brand || (a.fields.marque.status === "confirmed" ? a.fields.marque.value : "")).trim();
}

export const leafOf = (o: VpiOntology | null, id: number | null) => (o && id !== null ? (o.leaves.find((l) => l.id === id) ?? null) : null);

export function sizeOptions(o: VpiOntology | null, catalogId: number | null) {
  const leaf = leafOf(o, catalogId);
  if (!o || !leaf) return [];
  return leaf.sizeGroupIds.flatMap((g) => (o.sizeGroups[g]?.sizes ?? []).map((s) => ({ ...s, group: o.sizeGroups[g]?.title ?? "" })));
}

export function packageOptions(o: VpiOntology | null, catalogId: number | null) {
  if (!o) return [];
  if (o.source === "v1") return o.packageSizes.tous ?? [];
  const leaf = leafOf(o, catalogId);
  const groups = leaf?.packageSizeGroupIds.length ? leaf.packageSizeGroupIds : Object.keys(o.packageSizes);
  const seen = new Set<number>();
  return groups.flatMap((g) => o.packageSizes[g] ?? []).filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
}

/** Ce qui manque avant de pouvoir envoyer l'annonce à Vinted (vide : prêt). */
export function proProblems(a: Article, o: VpiOntology | null, account: VintedAccount, opts: { checkPhotos?: boolean } = {}): string[] {
  const p: string[] = [];
  const m = mappingOf(a);
  if (!o) return ["Référentiel Vinted non chargé : vérifiez la connexion du compte."];
  const title = proTitle(a);
  if (title.length < 5) p.push("Titre trop court (5 caractères au moins).");
  const desc = proDescription(a);
  if (desc.length < 5) p.push("Description manquante : rédigez l'annonce.");
  const price = a.pricing?.askingPrice ?? null;
  if (price === null) p.push("Prix demandé manquant.");
  else {
    if (o.rules.minPrice !== null && price < o.rules.minPrice) p.push(`Prix inférieur au minimum Vinted (${o.rules.minPrice}).`);
    if (o.rules.maxPrice !== null && price > o.rules.maxPrice) p.push(`Prix supérieur au maximum Vinted (${o.rules.maxPrice}).`);
  }
  if (!proBrand(a, m)) p.push("Marque à indiquer (ou « Sans marque »).");
  const leaf = leafOf(o, m.catalogId);
  if (!leaf) p.push("Catégorie Vinted à choisir.");
  else {
    const sizes = sizeOptions(o, m.catalogId);
    if (sizes.length && !sizes.some((s) => s.id === m.sizeId)) p.push("Taille Vinted à choisir.");
  }
  const pk = packageOptions(o, m.catalogId);
  if (!pk.some((x) => x.id === m.packageSizeId)) p.push("Format de colis à choisir.");
  if (o.conditions.length && !o.conditions.some((c) => c.id === m.conditionId)) p.push("État Vinted à choisir.");
  if (opts.checkPhotos !== false) {
    const kept = m.photos.filter((x) => a.photoIds.includes(x.photoId));
    if (!kept.length) p.push("Photos à préparer pour Vinted.");
    if (o.rules.maxPhotos !== null && kept.length > o.rules.maxPhotos) p.push(`Vinted accepte ${o.rules.maxPhotos} photos au plus.`);
  }
  if (!/^https:\/\/[^\s/]+/.test(account.publicUrl)) p.push("Adresse publique des photos à renseigner (Compte Vinted).");
  return p;
}

// ---------------------------------------------------------------------------
// Propositions automatiques (à confirmer dans l'onglet « Poster »)
// ---------------------------------------------------------------------------

const words = (s: string) => normalizeText(s).trim().split(" ").filter((w) => w.length > 2);

function overlap(a: string, b: string) {
  const wa = words(a);
  const nb = normalizeText(b);
  return wa.filter((w) => nb.includes(` ${w}`)).length;
}

/** Catégorie la plus proche du chemin proposé par l'app (« Hommes › Vêtements › Sweats et pulls »). */
export function suggestCatalog(o: VpiOntology, categoryPath: string | null): number | null {
  if (!categoryPath) return null;
  const parts = categoryPath.split("›").map((x) => x.trim()).filter(Boolean);
  let best: { id: number; score: number } | null = null;
  for (const leaf of o.leaves) {
    const joined = leaf.path.join(" ");
    let score = 0;
    parts.forEach((part, i) => {
      const hit = overlap(part, joined);
      score += hit * (i === parts.length - 1 ? 3 : 1);
    });
    // la feuille elle-même doit ressembler à la rubrique choisie
    score += overlap(parts[parts.length - 1] ?? "", leaf.path[leaf.path.length - 1] ?? "") * 2;
    if (score > 0 && (!best || score > best.score)) best = { id: leaf.id, score };
  }
  return best?.id ?? null;
}

export function suggestByTitle<T extends { id: number; title: string }>(options: T[], value: string): number | null {
  const v = normalizeText(value);
  if (!value.trim()) return null;
  const exact = options.find((o) => normalizeText(o.title) === v);
  if (exact) return exact.id;
  const inside = options.find((o) => v.includes(normalizeText(o.title)) || normalizeText(o.title).includes(v));
  return inside?.id ?? null;
}
