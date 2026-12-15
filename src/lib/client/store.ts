"use client";

import { usePrefs } from "./prefs";
import { create } from "zustand";
import type { Article, ArticleStatus, Capabilities, FieldKey, FieldValue, Photo, Preset, Scene } from "../types";
import { loadAll, saveRecords, StorageError, storageInfo, type StorageInfo } from "./db";
import { uid } from "./util";
import { buildFacts } from "../listing/facts";
import { checkListing } from "../listing/rules";
import { CLOSEUP_ROLES, FIELD_DEFS, NO_DEWRINKLE_ROLES, ROLE_LABELS, SENSITIVE_FIELDS } from "../constants";
import type { PhotoRole } from "../types";
import { localTypeMismatch, mainPhotoIssue } from "./typecheck";
import { emptyStock, nextRef } from "../stock";

export interface StudioState {
  ready: boolean;
  storageError: string | null;
  articles: Record<string, Article>;
  photos: Record<string, Photo>;
  caps: Capabilities | null;
  capsError: boolean;
  /** Imports en cours, par article. */
  importing: Record<string, { done: number; total: number }>;
  presets: Record<string, Preset>;
  scenes: Record<string, Scene>;
  /** Scènes en cours de génération (identifiant du catalogue → étape). */
  sceneJobs: Record<string, string>;
  /** Où sont enregistrées les données (PC ou navigateur). */
  storage: StorageInfo | null;
  /** Transfert unique des données du navigateur vers le PC. */
  migration: { done: number; total: number } | null;
  migrated: { articles: number; files: number } | null;
}

export const useStudio = create<StudioState>(() => ({
  ready: false,
  storageError: null,
  articles: {},
  photos: {},
  caps: null,
  capsError: false,
  importing: {},
  presets: {},
  scenes: {},
  sceneJobs: {},
  storage: null,
  migration: null,
  migrated: null,
}));

export function setImporting(articleId: string, v: { done: number; total: number } | null) {
  useStudio.setState((s) => {
    const importing = { ...s.importing };
    if (v) importing[articleId] = v;
    else delete importing[articleId];
    return { importing };
  });
}

const EMPTY_FIELD: FieldValue = { value: "", status: "empty" };

function emptyFields(): Record<FieldKey, FieldValue> {
  return {
    type: { ...EMPTY_FIELD },
    marque: { ...EMPTY_FIELD },
    taille: { ...EMPTY_FIELD },
    couleur: { ...EMPTY_FIELD },
    etat: { ...EMPTY_FIELD },
    matiere: { ...EMPTY_FIELD },
    coupe: { ...EMPTY_FIELD },
    details: { ...EMPTY_FIELD },
    infos: { ...EMPTY_FIELD },
  };
}

export function newArticle(partial?: Partial<Article>): Article {
  const now = Date.now();
  return {
    id: uid("a_"),
    createdAt: now,
    updatedAt: now,
    style: "blanc",
    photoIds: [],
    fields: emptyFields(),
    defects: [],
    noDefectConfirmed: false,
    measurements: [],
    listing: {
      title: "",
      courte: "",
      standard: "",
      detaillee: "",
      length: "standard",
      titleEdited: false,
      editedLengths: [],
      usedUnconfirmed: [],
      warnings: [],
    },
    analysis: { status: "idle" },
    writing: { status: "idle" },
    exportPrefs: { format: "jpeg", frame: "portrait", includeOriginals: false, includeText: true },
    sceneId: null,
    margin: "normal",
    presetId: null,
    status: "brouillon",
    stock: emptyStock(nextRef(Object.values(useStudio.getState().articles).map((x) => x.stock?.ref ?? ""))),
    ...partial,
  };
}

/** Complète les enregistrements créés par une version précédente de l'application. */
function normalizeArticle(a: Article): Article {
  return { ...a, sceneId: a.sceneId ?? null, margin: a.margin ?? "normal", presetId: a.presetId ?? null };
}
function normalizePhoto(p: Photo): Photo {
  return { ...p, dewrinkle: p.dewrinkle ?? false, roleSource: p.roleSource ?? "utilisateur" };
}

// ---------------------------------------------------------------------------
// Sauvegarde différée et regroupée (PC ou navigateur)
// ---------------------------------------------------------------------------

const dirtyArticles = new Set<string>();
const dirtyPhotos = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let flushing: Promise<void> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
const SAVE_ERROR_PC = "Sauvegarde sur le PC impossible pour le moment (app arrêtée sur le PC ?). Vos modifications sont gardées et renvoyées automatiquement.";
const SAVE_ERROR_BROWSER = "Sauvegarde locale impossible : espace de stockage du navigateur plein ou indisponible.";

export function flushNow(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  const s = useStudio.getState();
  const articles = [...dirtyArticles].map((id) => s.articles[id]).filter(Boolean);
  const photos = [...dirtyPhotos].map((id) => s.photos[id]).filter(Boolean);
  dirtyArticles.clear();
  dirtyPhotos.clear();
  const run = (flushing ?? Promise.resolve())
    .then(() => saveRecords(articles, photos))
    .then(() => {
      if (useStudio.getState().storageError === SAVE_ERROR_PC || useStudio.getState().storageError === SAVE_ERROR_BROWSER) useStudio.setState({ storageError: null });
    })
    .catch((e) => {
      console.error("[rewear] sauvegarde impossible", e);
      const onPc = storageInfo()?.mode === "pc";
      useStudio.setState({ storageError: onPc ? SAVE_ERROR_PC : SAVE_ERROR_BROWSER });
      // rien n'est perdu : les modifications restent en mémoire et seront renvoyées
      for (const a of articles) dirtyArticles.add(a.id);
      for (const p of photos) dirtyPhotos.add(p.id);
      if (onPc && e instanceof StorageError && !retryTimer) {
        retryTimer = setTimeout(() => {
          retryTimer = null;
          void flushNow();
        }, 4000);
      }
    });
  flushing = run;
  return run;
}

function schedule() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    void flushNow();
  }, 250);
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => void flushNow());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flushNow();
  });
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export function getArticle(id: string) {
  return useStudio.getState().articles[id];
}
export function getPhoto(id: string) {
  return useStudio.getState().photos[id];
}
export function articlePhotos(a: Article, photos = useStudio.getState().photos): Photo[] {
  return a.photoIds.map((id) => photos[id]).filter(Boolean);
}

export function putArticle(a: Article) {
  useStudio.setState((s) => ({ articles: { ...s.articles, [a.id]: a } }));
  dirtyArticles.add(a.id);
  schedule();
}

/**
 * Les défauts, notes et indices de l'IA désignent les photos par leur numéro.
 * Quand l'ordre change (réordonnancement, photo principale, suppression), on renumérote
 * pour qu'une annonce ne renvoie jamais vers la mauvaise photo.
 */
function remapPhotoRefs(prev: string[], a: Article) {
  const order = a.photoIds;
  if (prev.length === order.length && prev.every((id, i) => id === order[i])) return;
  // undefined : numéro inconnu, laissé tel quel ; null : photo supprimée
  const map = (n: number): number | null | undefined => {
    const id = prev[n - 1];
    if (!id) return undefined;
    const j = order.indexOf(id);
    return j >= 0 ? j + 1 : null;
  };
  const text = (s: string) =>
    s.replace(/\b(photos?)\s+(\d+(?:\s*(?:,|et|&)\s*\d+)*)/gi, (_m, word: string, nums: string) => {
      const out = nums.replace(/\d+/g, (d) => {
        const m = map(Number(d));
        return m === undefined ? d : m === null ? "(supprimée)" : String(m);
      });
      return `${word} ${out}`;
    });
  for (const f of Object.values(a.fields)) if (f.evidence) f.evidence = text(f.evidence);
  for (const d of a.defects) {
    const m = d.photo ? map(d.photo) : undefined;
    if (m !== undefined) d.photo = m;
  }
  const an = a.analysis;
  if (an.photoNotes) an.photoNotes = an.photoNotes.flatMap((n) => {
    const m = map(n.photo);
    return m === null ? [] : [{ photo: m ?? n.photo, note: text(n.note) }];
  });
  if (an.suggestions) an.suggestions = an.suggestions.map(text);
  if (an.photoRoles) an.photoRoles = an.photoRoles.map((r) => ({ ...r, note: r.note ? text(r.note) : r.note }));
}

export function updateArticle(id: string, fn: (a: Article) => Article | void) {
  const cur = useStudio.getState().articles[id];
  if (!cur) return;
  const draft = structuredClone(cur);
  const next = (fn(draft) as Article | undefined) ?? draft;
  remapPhotoRefs(cur.photoIds, next);
  // le résumé « rôles corrigés » cite des numéros : il n'a plus de sens après un nouveau tri
  if (
    next.analysis.rolesApplied &&
    next.photoIds.join() !== cur.photoIds.join() &&
    JSON.stringify(next.analysis.rolesApplied) === JSON.stringify(cur.analysis.rolesApplied)
  )
    next.analysis.rolesApplied = undefined;
  next.updatedAt = Date.now();
  next.status = computeStatus(next, articlePhotos(next));
  useStudio.setState((s) => ({ articles: { ...s.articles, [id]: next } }));
  dirtyArticles.add(id);
  schedule();
}

export function putPhotos(list: Photo[]) {
  useStudio.setState((s) => {
    const photos = { ...s.photos };
    for (const p of list) photos[p.id] = p;
    return { photos };
  });
  for (const p of list) dirtyPhotos.add(p.id);
  schedule();
}

export function updatePhoto(id: string, fn: (p: Photo) => Photo | void) {
  const cur = useStudio.getState().photos[id];
  if (!cur) return;
  const draft = structuredClone(cur);
  const next = (fn(draft) as Photo | undefined) ?? draft;
  useStudio.setState((s) => ({ photos: { ...s.photos, [id]: next } }));
  dirtyPhotos.add(id);
  refreshStatus(next.articleId);
  schedule();
}

export function removeFromState(articleId: string | null, photoIds: string[]) {
  useStudio.setState((s) => {
    const photos = { ...s.photos };
    for (const id of photoIds) delete photos[id];
    const articles = { ...s.articles };
    if (articleId) delete articles[articleId];
    return { photos, articles };
  });
  for (const id of photoIds) dirtyPhotos.delete(id);
  if (articleId) dirtyArticles.delete(articleId);
}

function refreshStatus(articleId: string) {
  const a = useStudio.getState().articles[articleId];
  if (!a) return;
  const status = computeStatus(a, articlePhotos(a));
  if (status !== a.status) {
    useStudio.setState((s) => ({ articles: { ...s.articles, [articleId]: { ...a, status } } }));
    dirtyArticles.add(articleId);
  }
}

// ---------------------------------------------------------------------------
// Statut et liste de vérification
// ---------------------------------------------------------------------------

/** La photo est détourée (fond de l'article) plutôt que gardée avec son fond d'origine. */
export function photoUsesCutout(p: Photo, a: Article) {
  return !p.keepOriginalBackground && !p.detailCrop && a.style !== "original";
}

/** Une version correspondant au réglage de repassage existe-t-elle ? */
export function matchingVersions(p: Photo) {
  return p.versions.filter((v) => !!v.generative === !!p.dewrinkle);
}

/** Change le rôle d'une photo (brouillon) en gardant les règles : fond d'origine des gros plans, pas de repassage. */
export function assignRole(p: Photo, role: PhotoRole) {
  const wasCloseup = CLOSEUP_ROLES.includes(p.role);
  p.role = role;
  // on n'écrase pas un choix manuel inverse : seulement si l'état suivait le rôle
  if (wasCloseup === p.keepOriginalBackground) p.keepOriginalBackground = CLOSEUP_ROLES.includes(role);
  if (NO_DEWRINKLE_ROLES.includes(role) && p.dewrinkle) {
    p.dewrinkle = false;
    const m = matchingVersions(p);
    if (m.length) p.activeVersionId = m[m.length - 1].id;
  }
  p.review = "pending";
}

export function photoNeedsSegmentation(p: Photo, a: Article) {
  return photoUsesCutout(p, a) && matchingVersions(p).length === 0;
}

function normalizeWord(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/s\b/g, "");
}

export interface CheckItem {
  id: string;
  label: string;
  ok: boolean;
  blocking?: boolean;
}

export function reviewChecklist(a: Article, photos: Photo[]): CheckItem[] {
  const included = photos.filter((p) => p.includeInExport);
  const failed = photos.filter((p) => p.job.status === "error");
  const toProcess = photos.filter((p) => photoNeedsSegmentation(p, a) && p.job.status !== "error");
  const unvalidated = included.filter((p) => p.review !== "validated");
  const genUnvalidated = included.filter((p) => isGenerativeChoice(p, a) && p.review !== "validated");
  const suggested = (Object.entries(a.fields) as [FieldKey, FieldValue][]).filter(([, f]) => f.status === "suggested" && f.value.trim());
  const sensitiveSuggested = suggested.filter(([k]) => SENSITIVE_FIELDS.includes(k));
  const unconfirmedDefects = a.defects.filter((d) => d.status === "suggested");
  const text = a.listing[a.listing.length];
  const violations = a.listing.title || text ? checkListing({ title: a.listing.title, courte: "", standard: text, detaillee: "" }, buildFacts(a, photos), { allowed: usePrefs.getState().snippets.map((x) => x.text) }) : [];

  const seen = a.analysis.observed?.type?.trim();
  const typeConflict =
    !!seen &&
    a.fields.type.status === "confirmed" &&
    !!a.fields.type.value.trim() &&
    !normalizeWord(a.fields.type.value).includes(normalizeWord(seen).split(" ")[0]) &&
    !normalizeWord(seen).includes(normalizeWord(a.fields.type.value).split(" ")[0]);
  const main = photos[0];
  const mainIssue = mainPhotoIssue(a, photos);
  const other = photos.filter((p) => p.quality.otherItem);

  return [
    ...(mainIssue
      ? [
          {
            id: "main",
            label:
              mainIssue.kind === "role"
                ? `La photo principale est un gros plan (${ROLE_LABELS[main.role].toLowerCase()}) : mettez une vue d'ensemble en premier`
                : "La photo principale ne montre pas l'article en entier : mettez une vue d'ensemble en premier",
            ok: false,
          },
        ]
      : []),
    ...(typeConflict ? [{ id: "type", label: `Type « ${a.fields.type.value} » différent de ce que montrent les photos (« ${seen} »)`, ok: false }] : []),
    ...(!typeConflict && localTypeMismatch(a, photos)
      ? [{ id: "type", label: `Type « ${a.fields.type.value} » : la silhouette des photos ressemble plutôt à ${localTypeMismatch(a, photos) === "haut" ? "un haut" : "un bas"}`, ok: false }]
      : []),
    ...(other.length
      ? [{ id: "other", label: `${other.length} photo${other.length > 1 ? "s semblent" : " semble"} montrer un autre article (photo ${other.map((p) => photos.indexOf(p) + 1).join(", ")})`, ok: false }]
      : []),
    { id: "photos", label: photos.length ? `${photos.length} photo${photos.length > 1 ? "s" : ""} importée${photos.length > 1 ? "s" : ""}` : "Importer au moins une photo", ok: photos.length > 0, blocking: true },
    { id: "process", label: toProcess.length ? `${toProcess.length} photo${toProcess.length > 1 ? "s" : ""} à retoucher` : "Photos retouchées", ok: toProcess.length === 0 },
    { id: "errors", label: failed.length ? `${failed.length} traitement${failed.length > 1 ? "s" : ""} en échec` : "Aucun échec de traitement", ok: failed.length === 0 },
    { id: "review", label: unvalidated.length ? `${unvalidated.length} photo${unvalidated.length > 1 ? "s" : ""} à valider` : "Photos vérifiées", ok: unvalidated.length === 0 && included.length > 0 },
    ...(genUnvalidated.length
      ? [{ id: "generative", label: `${genUnvalidated.length} photo${genUnvalidated.length > 1 ? "s" : ""} repassée${genUnvalidated.length > 1 ? "s" : ""} par IA à comparer et valider (export bloqué)`, ok: false, blocking: true }]
      : []),
    {
      id: "fields",
      label: suggested.length
        ? `${suggested.length} proposition${suggested.length > 1 ? "s" : ""} à confirmer${sensitiveSuggested.length ? ` (dont ${sensitiveSuggested.map(([k]) => FIELD_DEFS.find((d) => d.key === k)?.label.toLowerCase() ?? k).join(", ")})` : ""}`
        : "Informations confirmées",
      ok: suggested.length === 0,
    },
    {
      id: "etat",
      label: a.fields.etat.value.trim() && a.fields.etat.status === "confirmed" ? "État renseigné" : "Indiquer et confirmer l'état (obligatoire sur Vinted)",
      ok: !!a.fields.etat.value.trim() && a.fields.etat.status === "confirmed",
    },
    { id: "defects", label: unconfirmedDefects.length ? `${unconfirmedDefects.length} défaut${unconfirmedDefects.length > 1 ? "s" : ""} repéré${unconfirmedDefects.length > 1 ? "s" : ""} à confirmer ou écarter` : "Défauts vérifiés", ok: unconfirmedDefects.length === 0 },
    { id: "text", label: a.listing.title && text ? "Titre et description rédigés" : "Rédiger le titre et la description", ok: !!(a.listing.title && text) },
    { id: "rules", label: violations.length ? violations[0].message : "Texte conforme aux règles de fiabilité", ok: violations.length === 0 },
  ];
}

const SHORT: Record<string, (label: string) => string> = {
  main: () => "photo principale à changer",
  type: () => "type à revoir",
  other: () => "photo d'un autre article",
  photos: () => "aucune photo",
  process: (l) => l.replace(/ à retoucher$/, " à retoucher"),
  errors: (l) => l,
  review: (l) => l.replace(/ à valider$/, " à valider"),
  generative: () => "photos IA à valider",
  fields: (l) => l.replace(/ \(dont .*\)$/, ""),
  etat: () => "état à indiquer",
  defects: () => "défauts à confirmer",
  text: () => "texte à rédiger",
  rules: () => "texte à corriger",
};

/** Ce qui manque pour qu'un article soit « Prêt », en mots courts (« état à indiquer », « 2 photos à valider »). */
export function missingReasons(a: Article, photos: Photo[]): string[] {
  return reviewChecklist(a, photos)
    .filter((c) => !c.ok)
    .map((c) => (SHORT[c.id] ?? ((l: string) => l))(c.label));
}

/** La version exportée de cette photo est-elle générative (repassage IA) ? */
export function isGenerativeChoice(p: Photo, a: Article) {
  if (p.choice === "original" || !photoUsesCutout(p, a)) return false;
  const v = p.versions.find((x) => x.id === p.activeVersionId) ?? p.versions[p.versions.length - 1];
  return !!v?.generative;
}

export function computeStatus(a: Article, photos: Photo[]): ArticleStatus {
  const busy =
    a.analysis.status === "running" ||
    a.writing.status === "running" ||
    photos.some((p) => p.job.status === "queued" || p.job.status === "running");
  if (busy) return "traitement";
  const touched = !!a.listing.generatedAt || photos.some((p) => p.versions.length > 0 || p.review === "validated" || p.job.status === "error");
  if (!photos.length || !touched) return "brouillon";
  return reviewChecklist(a, photos).every((c) => c.ok) ? "pret" : "a_verifier";
}

// ---------------------------------------------------------------------------
// Initialisation
// ---------------------------------------------------------------------------

let initPromise: Promise<void> | null = null;

export function initStudio() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const {
        articles: rawArticles,
        photos: rawPhotos,
        presets,
        scenes,
        migrated,
      } = await loadAll((done, total) => useStudio.setState({ migration: { done, total } }));
      const articles = rawArticles.map(normalizeArticle);
      const photos = rawPhotos.map(normalizePhoto);
      const pMap: Record<string, Photo> = {};
      const interrupted: Photo[] = [];
      for (const p of photos) {
        // Un traitement synchrone ne survit pas au rechargement : on le marque interrompu
        // (sans relancer d'appel payant). Les tâches asynchrones seront reprises.
        if ((p.job.status === "running" || p.job.status === "queued") && !p.job.remoteJob) {
          p.job = { ...p.job, status: "error", step: undefined, error: "Traitement interrompu par le rechargement de la page.", retryable: true };
          interrupted.push(p);
        }
        pMap[p.id] = p;
      }
      const aMap: Record<string, Article> = {};
      for (const a of articles) {
        if (a.analysis.status === "running") a.analysis = { ...a.analysis, status: "error", error: "Analyse interrompue par le rechargement.", retryable: true };
        if (a.writing.status === "running") a.writing = { ...a.writing, status: "error", error: "Rédaction interrompue par le rechargement.", retryable: true };
        a.photoIds = a.photoIds.filter((id) => pMap[id]);
        a.status = computeStatus(a, a.photoIds.map((id) => pMap[id]));
        aMap[a.id] = a;
      }
      // articles d'avant la gestion du stock : références attribuées dans l'ordre de création
      const noStock = Object.values(aMap)
        .filter((a) => !a.stock)
        .sort((x, y) => x.createdAt - y.createdAt);
      const refs = Object.values(aMap).map((a) => a.stock?.ref ?? "");
      for (const a of noStock) {
        a.stock = emptyStock(nextRef(refs));
        refs.push(a.stock.ref);
      }
      useStudio.setState({
        articles: aMap,
        photos: pMap,
        presets: Object.fromEntries(presets.map((x) => [x.id, x])),
        scenes: Object.fromEntries(scenes.map((x) => [x.id, x])),
        storage: storageInfo(),
        migration: null,
        migrated: migrated && migrated.articles > 0 ? migrated : null,
        ready: true,
      });
      if (interrupted.length) putPhotos(interrupted);
      for (const a of noStock) putArticle(a);
      try {
        await navigator.storage?.persist?.();
      } catch {
        /* facultatif */
      }
    } catch (e) {
      console.error(e);
      const where = storageInfo();
      useStudio.setState({
        ready: true,
        storage: where,
        migration: null,
        storageError:
          e instanceof StorageError && e.code === "pair_required"
            ? "Cet appareil n'est pas relié au PC. Sur le PC, ouvrez « Connecter mon téléphone » et scannez le QR code."
            : where?.mode === "pc"
              ? `Impossible de charger le stock depuis le PC : ${e instanceof Error ? e.message : "erreur inconnue"}`
              : "Le stockage local du navigateur est indisponible (navigation privée ?). Les articles ne pourront pas être conservés.",
      });
    }
  })();
  return initPromise;
}

export async function loadCapabilities() {
  try {
    const res = await fetch("/api/status", { cache: "no-store" });
    if (!res.ok) throw new Error(String(res.status));
    const caps = (await res.json()) as Capabilities;
    useStudio.setState({ caps, capsError: false });
    return caps;
  } catch {
    useStudio.setState({ capsError: true });
    return null;
  }
}
