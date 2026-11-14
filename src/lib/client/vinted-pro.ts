"use client";

import { create } from "zustand";
import type { Article } from "../types";
import type { VintedProMapping, VpiOntology } from "../vinted/types";
import { emptyMapping, mappingOf, packageOptions, photosSignature, sizeOptions, suggestByTitle, suggestCatalog } from "../vinted/pro";
import { articlePhotos, flushNow, getArticle, updateArticle, useStudio } from "./store";
import { putBlob } from "./db";
import { exportPhotoBlob } from "./export";
import { categoryInfo, rayonOf } from "./vinted-info";
import { categoryFor } from "../listing/category";

/** Référentiel Vinted (API officielle), chargé depuis le PC. */
export const useOntology = create<{ ontology: VpiOntology | null; loaded: boolean }>(() => ({ ontology: null, loaded: false }));

export async function loadOntology() {
  try {
    const res = await fetch("/api/vinted/ontology", { cache: "no-store" });
    const j = res.ok ? ((await res.json()) as { ontology: VpiOntology | null }) : { ontology: null };
    useOntology.setState({ ontology: j.ontology, loaded: true });
  } catch {
    useOntology.setState({ loaded: true });
  }
}

export function setProMapping(id: string, patch: Partial<VintedProMapping>) {
  updateArticle(id, (a) => {
    const v = a.vinted ?? { rayon: null, category: null, categoryConfirmed: false };
    a.vinted = { ...v, pro: { ...mappingOf(a), ...patch } };
  });
}

/** Propositions (catégorie, taille, colis, état, marque) pour les champs encore vides. */
export function suggestMapping(a: Article, o: VpiOntology): Partial<VintedProMapping> {
  const m = mappingOf(a);
  const out: Partial<VintedProMapping> = {};
  // chemin complet si le rayon est connu, sinon la seule rubrique (« Shorts › Autres shorts »)
  const path = categoryInfo(a).value ?? categoryFor(a.fields.type.value, rayonOf(a), `${a.fields.matiere.value} ${a.fields.details.value}`);
  const catalogId = m.catalogId ?? suggestCatalog(o, path);
  if (m.catalogId === null && catalogId !== null) out.catalogId = catalogId;
  if (m.sizeId === null && a.fields.taille.value) {
    const id = suggestByTitle(sizeOptions(o, catalogId), a.fields.taille.value);
    if (id !== null) out.sizeId = id;
  }
  if (m.packageSizeId === null) {
    const pk = packageOptions(o, catalogId);
    const small = pk.find((p) => /petit|small/i.test(p.title)) ?? pk[0];
    if (small) out.packageSizeId = small.id;
  }
  if (m.conditionId === null && a.fields.etat.value) {
    const id = suggestByTitle(o.conditions, a.fields.etat.value);
    if (id !== null) out.conditionId = id;
  }
  if (!m.brand && a.fields.marque.status === "confirmed" && a.fields.marque.value) out.brand = a.fields.marque.value;
  if (m.colorIds.length === 0 && a.fields.couleur.value) {
    const id = suggestByTitle(o.colors, a.fields.couleur.value);
    if (id !== null) out.colorIds = [id];
  }
  return out;
}

export { photosSignature };

/** Rend les photos finales (fond, cadrage, lumière) et les dépose sur le PC pour que Vinted les télécharge. */
export async function prepareVintedPhotos(articleId: string, onProgress?: (done: number, total: number) => void) {
  const a = getArticle(articleId);
  if (!a) throw new Error("Article introuvable.");
  const photos = articlePhotos(a, useStudio.getState().photos).filter((p) => p.includeInExport);
  if (!photos.length) throw new Error("Aucune photo à envoyer.");
  const out: VintedProMapping["photos"] = [];
  const stamp = Date.now().toString(36);
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i];
    const blob = await exportPhotoBlob(a, p, "jpeg", a.exportPrefs.frame);
    const key = `vinted-${p.id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40)}-${stamp}`;
    await putBlob(key, blob);
    out.push({ photoId: p.id, key });
    onProgress?.(i + 1, photos.length);
  }
  setProMapping(articleId, { photos: out, photosAt: Date.now(), photosSig: photosSignature(a, photos) });
  await flushNow();
  return out.length;
}

export const proMappingOrEmpty = (a: Article | null) => (a ? mappingOf(a) : emptyMapping());
