"use client";

import { ANALYSIS_MAX_EDGE, ANALYSIS_MAX_PHOTOS, ANALYSIS_OVERVIEW_EDGE, CLOSEUP_ROLES, CONDITIONS, ROLE_LABELS, ROLE_ORDER } from "../constants";
import { buildFacts, factsKey, unconfirmedUsed } from "../listing/facts";
import { composeListing, hasEnoughFacts } from "../listing/compose";
import type { AnalysisResult, AnalyzedField, Article, DescriptionLength, FieldKey, ListingTexts, Photo, WriteResult } from "../types";
import { canvasToBlob, resizeTo } from "./image/canvas";
import { getSource } from "./image/compose";
import { articlePhotos, assignRole, getArticle, loadCapabilities, updateArticle, updatePhoto, useStudio } from "./store";
import { blobToBase64, uid } from "./util";
import { DEMO_ANALYSIS } from "./demo";
import { recordUsage } from "./usage";
import { appendSnippets, autoSnippets, usePrefs } from "./prefs";
import { fallbackKeywords, formatVinted, rulesIntro } from "../listing/vinted-format";

const busy = new Set<string>();

export function isTextBusy(articleId: string, kind: "analysis" | "writing") {
  return busy.has(`${kind}:${articleId}`);
}

async function apiError(res: Response, fallback: string) {
  try {
    const j = (await res.json()) as { error?: { message?: string; retryable?: boolean } };
    return { message: j.error?.message ?? fallback, retryable: j.error?.retryable ?? res.status >= 500 };
  } catch {
    return { message: `${fallback} (erreur ${res.status})`, retryable: res.status >= 500 };
  }
}

// ---------------------------------------------------------------------------
// 1. Analyse des photos
// ---------------------------------------------------------------------------

const ROLE_PRIORITY: Record<string, number> = { etiquette: 0, logo: 1, face: 2, dos: 3, defaut: 4, detail: 5, autre: 6 };

async function photosForAnalysis(photos: Photo[]) {
  const picked = photos
    .map((p, i) => ({ p, index: i + 1 }))
    .sort((a, b) => ROLE_PRIORITY[a.p.role] - ROLE_PRIORITY[b.p.role] || a.index - b.index)
    .slice(0, ANALYSIS_MAX_PHOTOS)
    .sort((a, b) => a.index - b.index);
  // gros plans en 1024 px pour lire les étiquettes, vues d'ensemble en 768 px (moins cher, suffisant)
  const out = [];
  const idByIndex: Record<number, string> = {};
  for (const { p, index } of picked) {
    const src = await getSource(p.workKey);
    const small = resizeTo(src, CLOSEUP_ROLES.includes(p.role) ? ANALYSIS_MAX_EDGE : ANALYSIS_OVERVIEW_EDGE);
    const blob = await canvasToBlob(small, "image/jpeg", 0.84);
    out.push({ index, role: p.role, mediaType: "image/jpeg", data: await blobToBase64(blob) });
    idByIndex[index] = p.id;
  }
  return { photos: out, idByIndex };
}

function mergeAnalysis(a: Article, r: AnalysisResult, source: "ia" | "exemple", idByIndex: Record<number, string> = {}) {
  const keys = ["type", "marque", "taille", "couleur", "matiere", "coupe", "etat"] as const satisfies readonly FieldKey[];
  for (const k of keys) {
    const cur = a.fields[k];
    if (cur.status === "confirmed") continue; // jamais d'écrasement d'une information confirmée
    const f: AnalyzedField | undefined = r[k];
    let value = (f?.value ?? "").trim();
    if (k === "etat" && value) {
      const match = CONDITIONS.find((c) => c.toLowerCase() === value.toLowerCase());
      value = match ?? "";
    }
    // remplissage automatique : ce que l'analyse lit nettement (et l'état, approximatif) est validé d'office,
    // vous pouvez tout corriger ensuite ; une lecture « faible » reste une simple proposition
    const auto = source === "ia" && usePrefs.getState().autoConfirm && (k === "etat" || f?.confidence !== "faible");
    a.fields[k] = value
      ? { value, status: auto ? "confirmed" : "suggested", source, evidence: f.evidence ?? undefined, confidence: f.confidence }
      : { value: "", status: "empty" };
  }
  if (a.fields.details.status !== "confirmed") {
    const details = r.details.map((d) => d.trim()).filter(Boolean).join(", ");
    a.fields.details = details ? { value: details, status: "suggested", source } : { value: "", status: "empty" };
  }
  const confirmed = a.defects.filter((d) => d.status === "confirmed");
  const known = new Set(confirmed.map((d) => d.text.toLowerCase()));
  a.defects = [
    ...confirmed,
    ...r.defauts
      .filter((d) => d.description.trim() && !known.has(d.description.trim().toLowerCase()))
      // un numéro de photo qui ne correspond à aucune photo envoyée est écarté (sinon « visible sur la photo 7 » pour 5 photos)
      .map((d) => ({
        id: uid("d_"),
        text: d.description.trim(),
        photo: d.photo && (source === "exemple" || idByIndex[d.photo]) ? d.photo : null,
        // un défaut visible est toujours signalé dans l'annonce quand le remplissage est automatique
        status: source === "ia" && usePrefs.getState().autoConfirm ? ("confirmed" as const) : ("suggested" as const),
        source,
      })),
  ];
  if (r.defauts.length) a.noDefectConfirmed = false;
  a.analysis = {
    status: "done",
    at: Date.now(),
    mode: source,
    suggestions: r.suggestions.slice(0, 3),
    photoNotes: r.photo_notes,
    photoRoles: (r.photos ?? [])
      .filter((x) => idByIndex[x.photo] && ROLE_ORDER.includes(x.role))
      .map((x) => ({ photoId: idByIndex[x.photo], role: x.role, sameItem: x.same_item, note: x.note })),
    mainPhotoId: r.main_photo ? (idByIndex[r.main_photo] ?? null) : null,
    observed: { type: r.type?.value ?? null, couleur: r.couleur?.value ?? null },
  };
}

/**
 * Applique les rôles proposés par l'IA :
 * - automatiquement pour les rôles devinés à l'import (jamais pour un rôle choisi par l'utilisateur, sauf force) ;
 * - photo principale déplacée si l'utilisateur ne l'a pas choisie lui-même ;
 * - signale les photos qui semblent montrer un autre article.
 * Renvoie la liste lisible des changements effectués.
 */
export function applyAiRoles(articleId: string, opts?: { force?: boolean }): string[] {
  const a = getArticle(articleId);
  if (!a) return [];
  const changed: { id: string; role: Photo["role"] }[] = [];
  const photos = useStudio.getState().photos;
  for (const sug of a.analysis.photoRoles ?? []) {
    const p = photos[sug.photoId];
    if (!p) continue;
    const canChange = opts?.force || p.roleSource !== "utilisateur";
    updatePhoto(p.id, (d) => {
      d.quality = { ...d.quality, otherItem: sug.sameItem === "non" ? sug.note || "Cette photo semble montrer un autre article." : null };
      if (sug.role !== d.role && canChange) {
        assignRole(d, sug.role);
        d.roleSource = "ia";
        changed.push({ id: p.id, role: sug.role });
      }
    });
  }
  const mainId = a.analysis.mainPhotoId;
  let movedMain = false;
  if (mainId && a.photoIds[0] !== mainId && a.photoIds.includes(mainId) && (opts?.force || a.mainSource !== "utilisateur")) {
    updateArticle(articleId, (d) => void ((d.photoIds = [mainId, ...d.photoIds.filter((id) => id !== mainId)]), (d.mainSource = "ia")));
    movedMain = true;
  }
  // numéros donnés dans l'ordre final, celui que l'utilisateur voit
  const order = getArticle(articleId)?.photoIds ?? [];
  const changes = changed
    .map((c) => ({ n: order.indexOf(c.id) + 1, role: c.role }))
    .sort((x, y) => x.n - y.n)
    .map((c) => `photo ${c.n} → ${ROLE_LABELS[c.role]}`);
  if (movedMain) {
    const main = useStudio.getState().photos[mainId!];
    changes.push(`${main ? ROLE_LABELS[main.role] : "vue d'ensemble"} placée en photo 1 (principale)`);
  }
  return changes;
}

/** Suggestions de rôle encore en attente (rôles choisis par l'utilisateur, différents de l'avis de l'IA). */
export function pendingRoleSuggestions(a: Article, photos: Photo[]) {
  const out: { photo: Photo; index: number; role: Photo["role"] }[] = [];
  for (const sug of a.analysis.photoRoles ?? []) {
    const p = photos.find((x) => x.id === sug.photoId);
    if (p && p.role !== sug.role) out.push({ photo: p, index: photos.indexOf(p) + 1, role: sug.role });
  }
  const mainId = a.analysis.mainPhotoId;
  const mainPending = !!mainId && photos[0]?.id !== mainId && photos.some((p) => p.id === mainId);
  return { roles: out, mainPending, mainIndex: mainId ? photos.findIndex((p) => p.id === mainId) + 1 : 0 };
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Le type confirmé contredit-il ce que l'IA voit sur les photos ? */
export function typeMismatch(a: Article): string | null {
  const seen = a.analysis.observed?.type?.trim();
  const f = a.fields.type;
  if (!seen || f.status !== "confirmed" || !f.value.trim()) return null;
  const x = norm(seen);
  const y = norm(f.value);
  if (!x || !y || x.includes(y) || y.includes(x)) return null;
  const head = (s: string) => s.split(" ")[0].replace(/s$/, "");
  if (head(x) === head(y)) return null;
  return seen;
}

export async function runAnalysis(articleId: string): Promise<boolean> {
  const key = `analysis:${articleId}`;
  if (busy.has(key)) return false;
  const a = getArticle(articleId);
  if (!a) return false;
  const photos = articlePhotos(a);
  if (!photos.length) return false;
  const caps = useStudio.getState().caps ?? (await loadCapabilities());

  if (a.demo) {
    busy.add(key);
    updateArticle(articleId, (d) => void (d.analysis = { status: "running", mode: "exemple" }));
    await new Promise((r) => setTimeout(r, 700));
    const idByIndex = Object.fromEntries(photos.map((p, i) => [i + 1, p.id]));
    updateArticle(articleId, (d) => mergeAnalysis(d, DEMO_ANALYSIS, "exemple", idByIndex));
    applyAiRoles(articleId);
    busy.delete(key);
    return true;
  }
  if (!caps) {
    updateArticle(articleId, (d) => void (d.analysis = { status: "error", error: "Serveur injoignable : analyse impossible pour le moment.", retryable: true }));
    return false;
  }
  if (!caps.analysis.available) {
    updateArticle(articleId, (d) => {
      d.analysis = {
        status: "error",
        error: "Analyse IA non configurée sur le serveur (mode démonstration). Remplissez les informations à la main.",
        retryable: false,
      };
    });
    return false;
  }

  busy.add(key);
  updateArticle(articleId, (d) => void (d.analysis = { status: "running", mode: "ia" }));
  try {
    const prepared = await photosForAnalysis(photos);
    const payload = { requestId: uid("r_"), photos: prepared.photos };
    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const e = await apiError(res, "Analyse impossible");
      updateArticle(articleId, (d) => void (d.analysis = { status: "error", error: e.message, retryable: e.retryable }));
      return false;
    }
    const { result } = (await res.json()) as { result: AnalysisResult };
    recordUsage("analysis");
    updateArticle(articleId, (d) => mergeAnalysis(d, result, "ia", prepared.idByIndex));
    const changes = applyAiRoles(articleId);
    if (changes.length) updateArticle(articleId, (d) => void (d.analysis.rolesApplied = changes));
    return true;
  } catch {
    updateArticle(articleId, (d) => void (d.analysis = { status: "error", error: "Connexion au serveur impossible.", retryable: true }));
    return false;
  } finally {
    busy.delete(key);
  }
}

// ---------------------------------------------------------------------------
// 2. Rédaction
// ---------------------------------------------------------------------------

export type ApplyTarget = "all" | "title" | "description";

export function hasManualEdits(a: Article, target: ApplyTarget) {
  const t = target !== "description" && a.listing.titleEdited;
  const d = target !== "title" && a.listing.editedLengths.length > 0;
  return t || d;
}

function applyTexts(d: Article, texts: ListingTexts, target: ApplyTarget, generator: "ia" | "regles", warnings: string[], used: FieldKey[], key: string) {
  if (target !== "description") {
    d.listing.title = texts.title;
    d.listing.titleEdited = false;
  }
  if (target !== "title") {
    // vos blocs « automatiques » (conditions d'envoi, lots…) sont ajoutés à la fin de chaque description
    const auto = autoSnippets();
    for (const len of ["courte", "standard", "detaillee"] as DescriptionLength[]) d.listing[len] = auto.length && texts[len].trim() ? appendSnippets(texts[len], auto) : texts[len];
    d.listing.editedLengths = [];
  }
  d.listing.generatedAt = Date.now();
  d.listing.generator = generator;
  d.listing.warnings = warnings;
  d.listing.usedUnconfirmed = used;
  if (target === "all") d.listing.factsKey = key;
}

export async function runWriting(articleId: string, target: ApplyTarget = "all"): Promise<boolean> {
  const key = `writing:${articleId}`;
  if (busy.has(key)) return false;
  const a = getArticle(articleId);
  if (!a) return false;
  const photos = articlePhotos(a);
  const facts = buildFacts(a, photos);
  const used = unconfirmedUsed(facts);
  const caps = useStudio.getState().caps;

  if (!hasEnoughFacts(facts)) {
    updateArticle(articleId, (d) => {
      d.writing = {
        status: "error",
        error: "Pas assez d'informations pour rédiger : renseignez au moins le type d'article (ex. « Short »).",
        retryable: false,
      };
    });
    return false;
  }

  const vinted = usePrefs.getState().descriptionStyle === "vinted";
  if (!caps?.writing.available || a.demo) {
    const texts = vinted ? formatVinted(rulesIntro(facts, composeListing(facts).title), facts, fallbackKeywords(facts)) : composeListing(facts);
    updateArticle(articleId, (d) => {
      applyTexts(d, texts, target, "regles", [], used, factsKey(facts));
      d.writing = { status: "done", at: Date.now(), mode: "regles" };
    });
    return true;
  }

  busy.add(key);
  updateArticle(articleId, (d) => void (d.writing = { status: "running", mode: "ia" }));
  try {
    // mesures en ligne d'abord (une seule recherche par marque, type et taille)
    let f = facts;
    if (vinted && usePrefs.getState().searchMeasures && caps.analysis.available && (await runMeasure(articleId))) {
      const fresh = getArticle(articleId);
      if (fresh) f = buildFacts(fresh, articlePhotos(fresh));
    }
    const res = await fetch("/api/write", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId: uid("r_"), facts: f, style: vinted ? "vinted" : "classique" }),
    });
    if (!res.ok) {
      const e = await apiError(res, "Rédaction impossible");
      updateArticle(articleId, (d) => void (d.writing = { status: "error", error: e.message, retryable: e.retryable }));
      return false;
    }
    const { result } = (await res.json()) as { result: WriteResult };
    if (result.generator === "ia") recordUsage("writing");
    updateArticle(articleId, (d) => {
      applyTexts(d, result, target, result.generator, result.warnings, used, factsKey(f));
      d.writing = { status: "done", at: Date.now(), mode: result.generator === "ia" ? "ia" : "regles" };
    });
    return true;
  } catch {
    updateArticle(articleId, (d) => void (d.writing = { status: "error", error: "Connexion au serveur impossible.", retryable: true }));
    return false;
  } finally {
    busy.delete(key);
  }
}

/** Rédaction par règles, sans IA (bouton de secours si le service est indisponible). */
export function writeWithRules(articleId: string, target: ApplyTarget = "all") {
  const a = getArticle(articleId);
  if (!a) return;
  const facts = buildFacts(a, articlePhotos(a));
  if (!hasEnoughFacts(facts)) {
    updateArticle(articleId, (d) => void (d.writing = { status: "error", error: "Renseignez au moins le type d'article pour rédiger.", retryable: false }));
    return;
  }
  const texts = usePrefs.getState().descriptionStyle === "vinted" ? formatVinted(rulesIntro(facts, composeListing(facts).title), facts, fallbackKeywords(facts)) : composeListing(facts);
  updateArticle(articleId, (d) => {
    applyTexts(d, texts, target, "regles", [], unconfirmedUsed(facts), factsKey(facts));
    d.writing = { status: "done", at: Date.now(), mode: "regles" };
  });
}

// ---------------------------------------------------------------------------
// 3. Mesures en ligne
// ---------------------------------------------------------------------------

/** Clé de recherche : une nouvelle recherche n'a lieu que si la marque, le type ou la taille change. */
export function measureKey(a: Article) {
  const v = (k: FieldKey) => (a.fields[k].status === "confirmed" ? a.fields[k].value.trim().toLowerCase() : "");
  return v("marque") && v("type") && v("taille") ? `${v("marque")}|${v("type")}|${v("taille")}` : "";
}

/**
 * Cherche les mesures du vêtement en ligne (fiche du modèle, sinon guide des tailles de la marque) et les garde sur
 * l'article. Renvoie true si de nouvelles mesures ont été trouvées. Marque, type et taille confirmés sont nécessaires.
 */
export async function runMeasure(articleId: string, opts?: { force?: boolean }): Promise<boolean> {
  const a = getArticle(articleId);
  if (!a || a.demo) return false;
  const k = measureKey(a);
  if (!k || (!opts?.force && a.sizeGuide?.key === k)) return false;
  const busyKey = `measure:${articleId}`;
  if (busy.has(busyKey)) return false;
  busy.add(busyKey);
  const val = (f: FieldKey) => a.fields[f].value.trim();
  try {
    const res = await fetch("/api/measure", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        requestId: uid("r_"),
        q: {
          type: val("type"),
          marque: val("marque"),
          taille: val("taille"),
          couleur: val("couleur") || undefined,
          coupe: val("coupe") || undefined,
          rayon: a.vinted?.category?.split(" › ")[0] || undefined,
          details: val("details").slice(0, 300) || undefined,
          titre: a.listing.title.slice(0, 120) || undefined,
        },
      }),
    });
    if (!res.ok) {
      const e = await apiError(res, "Recherche des mesures impossible");
      // erreur définitive (clé, recherche web désactivée) : notée pour ne pas réessayer à chaque rédaction
      if (!e.retryable) updateArticle(articleId, (d) => void (d.sizeGuide = { key: k, kind: "aucune", sourceUrl: null, sourceName: e.message.slice(0, 80), size: null, rows: [], at: Date.now() }));
      return false;
    }
    const { result } = (await res.json()) as { result: { kind: "produit" | "guide" | "aucune"; source_url: string | null; source_name: string | null; size: string | null; rows: { label: string; value: string }[] } };
    updateArticle(articleId, (d) => {
      d.sizeGuide =
        result.kind === "aucune"
          ? { key: k, kind: "aucune", sourceUrl: null, sourceName: null, size: null, rows: [], at: Date.now() }
          : { key: k, kind: result.kind, sourceUrl: result.source_url, sourceName: result.source_name, size: result.size, rows: result.rows, at: Date.now() };
    });
    return result.kind !== "aucune";
  } catch {
    return false;
  } finally {
    busy.delete(busyKey);
  }
}
