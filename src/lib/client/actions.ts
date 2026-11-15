"use client";

import { CLOSEUP_ROLES, MAX_PHOTOS_PER_ARTICLE, NO_DEWRINKLE_ROLES, ROLE_LABELS, ROLE_ORDER } from "../constants";
import type { Article, Photo, PhotoRole } from "../types";
import { deleteArticleCascade, deletePhotoRecords, putBlob } from "./db";
import { ImportError, prepareImport, validateFile } from "./image/decode";
import { forgetPhoto, getSource } from "./image/compose";
import { analyzeShot, isOverview, looksLikeLabel } from "./image/shot";
import { enqueuePhotos, isPhotoBusy } from "./processing";
import { runAnalysis, runWriting } from "./textgen";
import {
  articlePhotos,
  computeStatus,
  getArticle,
  newArticle,
  photoNeedsSegmentation,
  isGenerativeChoice,
  photoUsesCutout,
  matchingVersions,
  assignRole,
  putArticle,
  putPhotos,
  removeFromState,
  updateArticle,
  updatePhoto,
  useStudio,
  flushNow,
  setImporting,
} from "./store";
import { uid } from "./util";
import { DEMO_PHOTOS } from "./demo";
import { applyPhotoSettings, applyPreset, defaultPreset } from "./presets";

export function createArticle(): Article {
  const a = newArticle();
  putArticle(a);
  const preset = defaultPreset();
  if (preset) applyPreset(a.id, preset);
  void flushNow(); // enregistré tout de suite, même si l'on quitte la page aussitôt
  return getArticle(a.id) ?? a;
}

/** Réglages photo du préréglage appliqué à l'article (pour les photos importées ensuite). */
function presetForArticle(articleId: string) {
  const a = getArticle(articleId);
  return a?.presetId ? useStudio.getState().presets[a.presetId] : undefined;
}

/** Brouillon vide : aucune photo, aucune information, aucun texte. */
function isEmptyArticle(a: Article) {
  return !a.photoIds.length && !a.listing.title && !Object.values(a.fields).some((f) => f.value.trim()) && !a.defects.length && !a.measurements.length;
}

/** Nettoie les brouillons vides (ex. « Nouvel article » ouvert puis abandonné). */
export function cleanupEmptyArticles() {
  const s = useStudio.getState();
  for (const a of Object.values(s.articles)) {
    if (isEmptyArticle(a) && !s.importing[a.id]) void deleteArticle(a.id);
  }
}

export async function deleteArticle(id: string) {
  const a = getArticle(id);
  if (!a) return;
  const photos = articlePhotos(a);
  photos.forEach((p) => forgetPhoto(p.id));
  removeFromState(id, a.photoIds);
  // attendre les sauvegardes déjà parties, pour qu'aucune ne réécrive l'article après sa suppression
  await flushNow();
  await deleteArticleCascade(id, photos);
}

/** Rôle indiqué par le nom du fichier (« etiquette.jpg », « dos.jpg »…), sinon null. */
function nameRole(name: string): PhotoRole | null {
  const n = name.toLowerCase();
  if (/(etiquette|étiquette|label|tag)/.test(n)) return "etiquette";
  if (/logo/.test(n)) return "logo";
  if (/(defaut|défaut|tache|trou|defect)/.test(n)) return "defaut";
  if (/(dos|back|arriere|arrière)/.test(n)) return "dos";
  if (/(face|front|devant)/.test(n)) return "face";
  return null;
}

function guessRole(name: string, existing: Photo[]): PhotoRole {
  const named = nameRole(name);
  if (named) return named;
  const used = new Set(existing.map((p) => p.role));
  if (!used.has("face")) return "face";
  if (!used.has("dos")) return "dos";
  return "detail";
}

function basePhoto(articleId: string, role: PhotoRole, partial: Partial<Photo>): Photo {
  return {
    id: uid("p_"),
    articleId,
    fileName: "photo.jpg",
    role,
    mime: "image/jpeg",
    size: 0,
    width: 0,
    height: 0,
    originalKey: "",
    workKey: "",
    thumbKey: "",
    workWidth: 0,
    workHeight: 0,
    createdAt: Date.now(),
    keepOriginalBackground: CLOSEUP_ROLES.includes(role),
    versions: [],
    activeVersionId: null,
    choice: "retouche",
    adjust: { auto: true, exposure: 0, warmth: 0, rotation: 0, autoStraighten: true },
    job: { status: "idle", attempts: 0 },
    review: "pending",
    quality: {},
    detailCrop: null,
    includeInExport: true,
    dewrinkle: false,
    roleSource: "auto",
    ...partial,
  };
}

export interface ImportReport {
  added: number;
  /** Rôles devinés d'après le contenu des photos, à vérifier. */
  roles?: string;
  errors: { file: string; message: string; hint?: string }[];
}

/** Importe des fichiers dans un article : contrôle, conversion, miniatures, originaux conservés. */
export async function importFiles(
  articleId: string,
  files: File[],
  onProgress?: (done: number, total: number) => void,
): Promise<ImportReport> {
  const report: ImportReport = { added: 0, errors: [] };
  const a = getArticle(articleId);
  if (!a) return report;
  const room = MAX_PHOTOS_PER_ARTICLE - a.photoIds.length;
  let list = files;
  if (files.length > room) {
    report.errors.push({
      file: `${files.length - Math.max(0, room)} fichier(s)`,
      message: `Limite de ${MAX_PHOTOS_PER_ARTICLE} photos par article atteinte.`,
      hint: "Supprimez des photos ou créez un autre article.",
    });
    list = files.slice(0, Math.max(0, room));
  }
  let done = 0;
  onProgress?.(0, list.length);
  setImporting(articleId, { done: 0, total: list.length });
  for (const file of list) {
    try {
      validateFile(file);
      const prep = await prepareImport(file);
      const existing = articlePhotos(getArticle(articleId)!);
      const role = guessRole(file.name, existing);
      const photo = basePhoto(articleId, role, {
        fileName: prep.original instanceof File ? prep.original.name : file.name,
        mime: prep.mime,
        size: file.size,
        width: prep.width,
        height: prep.height,
        originalKey: uid("o_"),
        workKey: uid("w_"),
        thumbKey: uid("t_"),
        workWidth: prep.workWidth,
        workHeight: prep.workHeight,
        quality: { blurScore: prep.blurScore, isBlurry: prep.blurScore < 12, isDark: prep.isDark },
        shot: prep.shot,
      });
      const preset = presetForArticle(articleId);
      if (preset) applyPhotoSettings(photo, preset.settings, { demo: getArticle(articleId)?.demo });
      await Promise.all([putBlob(photo.originalKey, prep.original), putBlob(photo.workKey, prep.work), putBlob(photo.thumbKey, prep.thumb)]);
      putPhotos([photo]);
      updateArticle(articleId, (d) => void d.photoIds.push(photo.id));
      report.added++;
    } catch (e) {
      if (e instanceof ImportError) report.errors.push({ file: file.name, message: e.message, hint: e.hint });
      else report.errors.push({ file: file.name, message: `Import de « ${file.name} » impossible.`, hint: e instanceof Error ? e.message : undefined });
    }
    done++;
    onProgress?.(done, list.length);
    setImporting(articleId, { done, total: list.length });
  }
  setImporting(articleId, null);
  if (report.added) report.roles = autoAssignRoles(articleId) ?? undefined;
  await flushNow();
  return report;
}

/** Photo déjà préparée et enregistrée (import en masse) : rattachée à un article sans nouveau traitement. */
export interface PreparedPhotoRef {
  fileName: string;
  mime: string;
  size: number;
  width: number;
  height: number;
  originalKey: string;
  workKey: string;
  thumbKey: string;
  workWidth: number;
  workHeight: number;
  blurScore: number;
  isDark: boolean;
  shot?: Photo["shot"];
}

/** Crée un article à partir d'un groupe de photos déjà préparées ; renvoie son id et le résumé des rôles devinés. */
export function createArticleFromPrepared(photos: PreparedPhotoRef[]): { id: string; roles: string | null } {
  const a = createArticle();
  const list = photos.slice(0, MAX_PHOTOS_PER_ARTICLE);
  const created: Photo[] = [];
  for (const prep of list) {
    const role = guessRole(prep.fileName, created);
    const photo = basePhoto(a.id, role, {
      fileName: prep.fileName,
      mime: prep.mime,
      size: prep.size,
      width: prep.width,
      height: prep.height,
      originalKey: prep.originalKey,
      workKey: prep.workKey,
      thumbKey: prep.thumbKey,
      workWidth: prep.workWidth,
      workHeight: prep.workHeight,
      quality: { blurScore: prep.blurScore, isBlurry: prep.blurScore < 12, isDark: prep.isDark },
      shot: prep.shot,
    });
    const preset = presetForArticle(a.id);
    if (preset) applyPhotoSettings(photo, preset.settings, { demo: false });
    created.push(photo);
  }
  putPhotos(created);
  updateArticle(a.id, (d) => void d.photoIds.push(...created.map((p) => p.id)));
  return { id: a.id, roles: autoAssignRoles(a.id) };
}

/**
 * Rôles devinés d'après le contenu des photos, sans IA : vues d'ensemble (face, dos) et gros plans
 * (étiquette, détail). Ne touche qu'aux rôles devinés automatiquement, jamais à un rôle choisi par vous
 * ou par l'IA ; l'ordre n'est revu que si vous ne l'avez pas choisi.
 */
function autoAssignRoles(articleId: string): string | null {
  const a = getArticle(articleId);
  if (!a || a.demo) return null;
  const photos = articlePhotos(a);
  const autos = photos.filter((p) => p.roleSource === "auto" && !nameRole(p.fileName));
  if (!autos.length || autos.some((p) => !p.shot)) return null;
  const shots = photos.flatMap((p) => (p.shot ? [p.shot] : []));
  const overview = (p: Photo) => !!p.shot && isOverview(p.shot, shots);
  // aucune vue d'ensemble repérée : rien de sûr, on garde la déduction par ordre d'import
  if (!photos.some(overview)) return null;

  const taken = new Set(photos.filter((p) => !autos.includes(p)).map((p) => p.role));
  const roles = new Map<string, PhotoRole>();
  const wides = autos.filter(overview);
  // la face : la vue d'ensemble la plus texturée (imprimé, logo) si l'écart est net, sinon la première importée
  const byTexture = [...wides].sort((x, y) => y.shot!.texture - x.shot!.texture);
  const ordered =
    byTexture.length >= 2 && byTexture[0].shot!.texture >= 1.25 * byTexture[1].shot!.texture
      ? [byTexture[0], ...wides.filter((p) => p !== byTexture[0])]
      : wides;
  for (const p of ordered) {
    const role: PhotoRole = !taken.has("face") ? "face" : !taken.has("dos") ? "dos" : "autre";
    taken.add(role);
    roles.set(p.id, role);
  }
  for (const p of autos) if (!roles.has(p.id)) roles.set(p.id, looksLikeLabel(p.shot!) ? "etiquette" : "detail");
  for (const [id, role] of roles) {
    const p = useStudio.getState().photos[id];
    if (p && p.role !== role) updatePhoto(id, (d) => assignRole(d, role));
  }

  // ordre d'annonce : face, dos, puis gros plans (ordre d'import conservé à rôle égal)
  const cur = getArticle(articleId)!;
  if (cur.mainSource !== "utilisateur") {
    const all = useStudio.getState().photos;
    const ids = [...cur.photoIds].sort((x, y) => ROLE_ORDER.indexOf(all[x].role) - ROLE_ORDER.indexOf(all[y].role));
    if (ids.join() !== cur.photoIds.join()) updateArticle(articleId, (d) => void ((d.photoIds = ids), (d.mainSource = "auto")));
  }
  const fin = getArticle(articleId)!;
  const all = useStudio.getState().photos;
  const list = fin.photoIds.map((id, i) => `${i + 1} ${ROLE_LABELS[all[id].role].toLowerCase()}`).join(", ");
  return `Rôles devinés d'après les photos : ${list}. Vérifiez-les.`;
}

/** Calcule la lecture rapide des photos importées avant cette version (contrôles sans IA). */
export async function ensureShots(articleId: string) {
  const a = getArticle(articleId);
  if (!a || a.demo) return;
  for (const p of articlePhotos(a)) {
    if (p.shot) continue;
    try {
      const shot = analyzeShot(await getSource(p.workKey));
      updatePhoto(p.id, (d) => void (d.shot = shot));
    } catch {
      // photo illisible : le contrôle sans IA est simplement ignoré
    }
  }
}

export async function deletePhoto(photoId: string) {
  const p = useStudio.getState().photos[photoId];
  if (!p) return;
  if (isPhotoBusy(photoId)) throw new Error("Cette photo est en cours de traitement.");
  forgetPhoto(photoId);
  updateArticle(p.articleId, (d) => void (d.photoIds = d.photoIds.filter((id) => id !== photoId)));
  removeFromState(null, [photoId]);
  await flushNow();
  await deletePhotoRecords([p]);
}

export function reorderPhotos(articleId: string, ids: string[]) {
  updateArticle(articleId, (d) => void ((d.photoIds = ids), (d.mainSource = "utilisateur")));
}

export function movePhoto(articleId: string, photoId: string, delta: number) {
  updateArticle(articleId, (d) => {
    const i = d.photoIds.indexOf(photoId);
    const j = Math.max(0, Math.min(d.photoIds.length - 1, i + delta));
    if (i < 0 || i === j) return;
    d.photoIds.splice(i, 1);
    d.photoIds.splice(j, 0, photoId);
    d.mainSource = "utilisateur";
  });
}

export function setMainPhoto(articleId: string, photoId: string) {
  updateArticle(articleId, (d) => void ((d.photoIds = [photoId, ...d.photoIds.filter((id) => id !== photoId)]), (d.mainSource = "utilisateur")));
}

export function setRole(photoId: string, role: PhotoRole) {
  updatePhoto(photoId, (p) => {
    assignRole(p, role);
    p.roleSource = "utilisateur";
  });
}

// ---------------------------------------------------------------------------
// Repassage IA et actions groupées
// ---------------------------------------------------------------------------

/** Active ou désactive le repassage. Renvoie le nombre de photos ignorées (gros plans interdits). */
export function setDewrinkle(ids: string[], on: boolean): number {
  let skipped = 0;
  for (const id of ids) {
    const p = useStudio.getState().photos[id];
    if (!p) continue;
    if (on && NO_DEWRINKLE_ROLES.includes(p.role)) {
      skipped++;
      continue;
    }
    updatePhoto(id, (d) => {
      d.dewrinkle = on;
      const m = matchingVersions(d);
      if (m.length) d.activeVersionId = m[m.length - 1].id;
      d.choice = "retouche";
      d.review = "pending";
    });
  }
  return skipped;
}

export function updatePhotos(ids: string[], fn: (p: Photo) => void) {
  for (const id of ids) updatePhoto(id, (p) => void fn(p));
}

/** Retouche les photos sélectionnées : celles à traiter, ou toutes (régénération) si force. */
export function processPhotos(articleId: string, ids: string[], force = false): number {
  const a = getArticle(articleId);
  if (!a) return 0;
  const targets = ids.filter((id) => {
    const p = useStudio.getState().photos[id];
    if (!p || isPhotoBusy(id) || !photoUsesCutout(p, a)) return false;
    return force || photoNeedsSegmentation(p, a) || p.job.status === "error";
  });
  if (targets.length) enqueuePhotos(targets);
  return targets.length;
}

export async function deletePhotos(ids: string[]) {
  let failed = 0;
  for (const id of ids) {
    try {
      await deletePhoto(id);
    } catch {
      failed++;
    }
  }
  return failed;
}

export function sortByRole(articleId: string) {
  const a = getArticle(articleId);
  if (!a) return;
  const photos = articlePhotos(a);
  const ids = [...photos].sort((x, y) => ROLE_ORDER.indexOf(x.role) - ROLE_ORDER.indexOf(y.role)).map((p) => p.id);
  reorderPhotos(articleId, ids);
}

/** Photos à détourer : celles sans version (ou forcées). */
export function photosToProcess(articleId: string, opts?: { onlyFailed?: boolean; force?: string[] }) {
  const a = getArticle(articleId);
  if (!a) return [];
  const photos = articlePhotos(a);
  if (opts?.force) return opts.force;
  if (opts?.onlyFailed) return photos.filter((p) => p.job.status === "error" && p.job.retryable !== false && photoUsesCutout(p, a)).map((p) => p.id);
  return photos.filter((p) => photoNeedsSegmentation(p, a) && p.job.status !== "running" && p.job.status !== "queued").map((p) => p.id);
}

const generating = new Set<string>();

/** Action principale : améliorer les photos et rédiger l'annonce (protégée contre les clics répétés). */
export async function generateAll(articleId: string, opts: { photos: boolean; text: boolean }) {
  if (generating.has(articleId)) return;
  generating.add(articleId);
  try {
    if (opts.photos) {
      const ids = photosToProcess(articleId);
      if (ids.length) enqueuePhotos(ids);
    }
    if (opts.text) {
      const a = getArticle(articleId);
      if (!a) return;
      const caps = useStudio.getState().caps;
      if (a.demo || caps?.analysis.available) await runAnalysis(articleId);
      await runWriting(articleId, "all");
    }
  } finally {
    generating.delete(articleId);
  }
}

export function retryFailed(articleId: string) {
  const a = getArticle(articleId);
  if (!a) return;
  const ids = articlePhotos(a)
    .filter((p) => p.job.status === "error" && p.job.retryable !== false)
    .map((p) => p.id);
  // les photos en erreur qui n'ont plus besoin de détourage (fond d'origine) repassent simplement à « prêt »
  const segment: string[] = [];
  for (const id of ids) {
    const p = useStudio.getState().photos[id];
    if (!p) continue;
    if (!photoUsesCutout(p, a)) updatePhoto(id, (d) => void (d.job = { status: "idle", attempts: d.job.attempts }));
    else segment.push(id);
  }
  if (segment.length) enqueuePhotos(segment);
}

/**
 * Photos qu'un seul clic peut valider : retouchées, incluses, pas en cours de traitement.
 * Les photos repassées par IA (génératives) restent à comparer et valider une par une.
 */
export function photosToValidate(a: Article, photos: Photo[]) {
  return photos.filter(
    (p) => p.includeInExport && p.review !== "validated" && !photoNeedsSegmentation(p, a) && p.job.status !== "running" && p.job.status !== "queued" && p.job.status !== "error" && !isGenerativeChoice(p, a),
  );
}

export function validatePhotos(articleId: string, ids?: string[]) {
  const a = getArticle(articleId);
  if (!a) return;
  for (const p of articlePhotos(a)) {
    if (ids && !ids.includes(p.id)) continue;
    if (p.job.status === "running" || p.job.status === "queued") continue;
    updatePhoto(p.id, (d) => void (d.review = "validated"));
  }
}

/** Crée l'article d'exemple (mode démonstration), avec photos et masques identifiés. */
export async function createDemoArticle(): Promise<string> {
  const a = newArticle({ demo: true, style: "blanc" });
  putArticle(a);
  const preset = defaultPreset();
  if (preset) applyPreset(a.id, preset);
  const photos: Photo[] = [];
  for (const d of DEMO_PHOTOS) {
    const res = await fetch(d.url);
    if (!res.ok) throw new Error("Ressource de démonstration introuvable.");
    const blob = await res.blob();
    const file = new File([blob], d.name, { type: "image/jpeg" });
    const prep = await prepareImport(file);
    const photo = basePhoto(a.id, d.role, {
      fileName: d.name,
      mime: "image/jpeg",
      size: blob.size,
      width: prep.width,
      height: prep.height,
      originalKey: uid("o_"),
      workKey: uid("w_"),
      thumbKey: uid("t_"),
      workWidth: prep.workWidth,
      workHeight: prep.workHeight,
      quality: { blurScore: prep.blurScore, isBlurry: false, isDark: prep.isDark },
      demoMaskUrl: d.mask,
      roleSource: "utilisateur",
    });
    const preset = presetForArticle(a.id);
    if (preset) applyPhotoSettings(photo, preset.settings, { demo: true });
    await Promise.all([putBlob(photo.originalKey, blob), putBlob(photo.workKey, prep.work), putBlob(photo.thumbKey, prep.thumb)]);
    photos.push(photo);
  }
  putPhotos(photos);
  updateArticle(a.id, (d) => {
    d.photoIds = photos.map((p) => p.id);
    d.status = computeStatus(d, photos);
  });
  await flushNow();
  return a.id;
}
