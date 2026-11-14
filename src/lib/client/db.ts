import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Article, Photo, Preset, Scene } from "../types";
import { photoBlobKeys } from "../photo-keys";

export { photoBlobKeys };

/**
 * Persistance des articles, photos et fichiers.
 * - Sur le PC (par défaut quand l'app tourne avec « npm run start ») : base SQLite + dossier de fichiers,
 *   partagés entre ce PC et les appareils appairés (téléphone).
 * - Dans le navigateur (IndexedDB) : quand le serveur n'offre pas de stockage (autre hébergement,
 *   REWEAR_STORAGE=navigateur). Les données restent alors sur l'appareil.
 * Au premier lancement en mode PC, ce qui était déjà dans le navigateur est copié sur le PC.
 */

// ---------------------------------------------------------------------------
// Choix du stockage
// ---------------------------------------------------------------------------

export interface StorageInfo {
  mode: "pc" | "navigateur" | "refuse";
  /** Ce navigateur tourne sur le PC lui-même (accès complet). */
  local: boolean;
  device: { id: string; name: string } | null;
  dataDir: string | null;
  usage: { bytes: number; files: number; free: number | null } | null;
}

interface StatusResponse {
  enabled: boolean;
  authorized?: boolean;
  local?: boolean;
  device?: { id: string; name: string } | null;
  dataDir?: string | null;
  usage?: StorageInfo["usage"];
}

let info: StorageInfo | null = null;
let detecting: Promise<StorageInfo> | null = null;

export class StorageError extends Error {
  constructor(
    message: string,
    public code: string,
  ) {
    super(message);
  }
}

async function fetchStatus(): Promise<StatusResponse | null> {
  try {
    const res = await fetch("/api/store/status", { cache: "no-store", signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    return (await res.json()) as StatusResponse;
  } catch {
    return null;
  }
}

/** Détermine (une fois) où sont enregistrées les données. */
export function detectStorage(): Promise<StorageInfo> {
  if (info) return Promise.resolve(info);
  if (!detecting) {
    detecting = (async () => {
      const s = await fetchStatus();
      if (s?.enabled && s.authorized)
        info = { mode: "pc", local: !!s.local, device: s.device ?? null, dataDir: s.dataDir ?? null, usage: s.usage ?? null };
      else if (s?.enabled && !s.authorized) info = { mode: "refuse", local: false, device: null, dataDir: null, usage: null };
      else info = { mode: "navigateur", local: true, device: null, dataDir: null, usage: null };
      return info;
    })();
  }
  return detecting;
}

export function storageInfo() {
  return info;
}

/** Rafraîchit les chiffres d'occupation (mode PC). */
export async function refreshStorageInfo(): Promise<StorageInfo | null> {
  if (info?.mode !== "pc") return info;
  const s = await fetchStatus();
  if (s?.enabled && s.authorized) info = { ...info, usage: s.usage ?? null, dataDir: s.dataDir ?? info.dataDir };
  return info;
}

const onPc = () => info?.mode === "pc";

// ---------------------------------------------------------------------------
// Mode PC : API du serveur
// ---------------------------------------------------------------------------

async function call(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(path, { cache: "no-store", ...init });
  } catch {
    throw new StorageError("Le PC ne répond pas : l'app y est-elle toujours lancée ?", "unreachable");
  }
  if (!res.ok) {
    let message = `Erreur du stockage sur le PC (${res.status}).`;
    let code = "http";
    try {
      const j = (await res.json()) as { error?: { message?: string; code?: string } };
      message = j.error?.message ?? message;
      code = j.error?.code ?? code;
    } catch {
      // réponse sans détail
    }
    throw new StorageError(message, code);
  }
  return res;
}

interface Batch {
  put?: { articles?: Article[]; photos?: Photo[]; presets?: Preset[]; scenes?: Scene[] };
  delete?: { articles?: string[]; photos?: string[]; presets?: string[]; scenes?: string[] };
  deleteBlobs?: string[];
}

async function batch(b: Batch) {
  await call("/api/store/batch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
}

/** Petit cache mémoire : les fichiers ne changent jamais sous une même clé. */
const blobCache = new Map<string, Blob>();
let cacheBytes = 0;
const CACHE_MAX = 160 * 1024 * 1024;
function cachePut(key: string, blob: Blob) {
  if (blob.size > CACHE_MAX / 4) return;
  const prev = blobCache.get(key);
  if (prev) cacheBytes -= prev.size;
  blobCache.delete(key);
  blobCache.set(key, blob);
  cacheBytes += blob.size;
  for (const [k, v] of blobCache) {
    if (cacheBytes <= CACHE_MAX) break;
    blobCache.delete(k);
    cacheBytes -= v.size;
  }
}
function cacheDrop(keys: string[]) {
  for (const k of keys) {
    const v = blobCache.get(k);
    if (v) cacheBytes -= v.size;
    blobCache.delete(k);
  }
}

// ---------------------------------------------------------------------------
// Mode navigateur : IndexedDB
// ---------------------------------------------------------------------------

interface Schema extends DBSchema {
  articles: { key: string; value: Article };
  photos: { key: string; value: Photo; indexes: { byArticle: string } };
  blobs: { key: string; value: Blob };
  presets: { key: string; value: Preset };
  scenes: { key: string; value: Scene };
}

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

export function db() {
  if (!dbPromise) {
    dbPromise = openDB<Schema>("rewear-studio", 2, {
      upgrade(d, oldVersion) {
        if (oldVersion < 1) {
          d.createObjectStore("articles", { keyPath: "id" });
          const photos = d.createObjectStore("photos", { keyPath: "id" });
          photos.createIndex("byArticle", "articleId");
          d.createObjectStore("blobs");
        }
        if (oldVersion < 2) {
          d.createObjectStore("presets", { keyPath: "id" });
          d.createObjectStore("scenes", { keyPath: "id" });
        }
      },
    });
  }
  return dbPromise;
}

async function loadIdb() {
  const d = await db();
  const [articles, photos, presets, scenes] = await Promise.all([d.getAll("articles"), d.getAll("photos"), d.getAll("presets"), d.getAll("scenes")]);
  return { articles, photos, presets, scenes };
}

// ---------------------------------------------------------------------------
// Transfert unique du navigateur vers le PC
// ---------------------------------------------------------------------------

const MIGRATED = "rewear-migration-pc-v1";

async function browserHasData(): Promise<boolean> {
  try {
    if (localStorage.getItem(MIGRATED)) return false;
  } catch {
    return false;
  }
  try {
    if (typeof indexedDB.databases === "function") {
      const list = await indexedDB.databases();
      if (!list.some((d) => d.name === "rewear-studio")) return false;
    }
    const d = await db();
    const [a, p, s] = await Promise.all([d.count("articles"), d.count("presets"), d.count("scenes")]);
    if (a + p + s === 0) markMigrated();
    return a + p + s > 0;
  } catch {
    return false;
  }
}

function markMigrated() {
  try {
    localStorage.setItem(MIGRATED, String(Date.now()));
  } catch {
    // stockage indisponible : le transfert sera simplement revérifié (sans doublon, les clés sont stables)
  }
}

/**
 * Copie articles, photos, préréglages et décors du navigateur vers le PC.
 * Les copies du navigateur ne sont pas effacées. Sans danger si relancé : les identifiants sont conservés.
 */
async function migrateToPc(onProgress?: (done: number, total: number) => void): Promise<{ articles: number; files: number }> {
  const local = await loadIdb();
  const keys = [...local.photos.flatMap(photoBlobKeys), ...local.scenes.map((s) => s.blobKey)];
  const d = await db();
  let done = 0;
  onProgress?.(0, keys.length);
  for (const key of keys) {
    const blob = await d.get("blobs", key);
    if (blob) await call(`/api/store/blob/${encodeURIComponent(key)}`, { method: "PUT", headers: { "Content-Type": blob.type || "application/octet-stream" }, body: blob });
    onProgress?.(++done, keys.length);
  }
  // par paquets, pour rester sous la taille maximale d'une requête
  const chunk = <T,>(arr: T[], n: number) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
  for (const photos of chunk(local.photos, 200)) await batch({ put: { photos } });
  for (const articles of chunk(local.articles, 100)) await batch({ put: { articles } });
  await batch({ put: { presets: local.presets, scenes: local.scenes } });
  markMigrated();
  return { articles: local.articles.length, files: keys.length };
}

// ---------------------------------------------------------------------------
// API commune
// ---------------------------------------------------------------------------

export interface LoadResult {
  articles: Article[];
  photos: Photo[];
  presets: Preset[];
  scenes: Scene[];
  migrated?: { articles: number; files: number } | null;
}

export async function loadAll(onMigrate?: (done: number, total: number) => void): Promise<LoadResult> {
  const where = await detectStorage();
  if (where.mode === "refuse") throw new StorageError("Cet appareil n'est pas appairé au PC.", "pair_required");
  if (where.mode === "navigateur") return loadIdb();
  let migrated: LoadResult["migrated"] = null;
  if (await browserHasData()) migrated = await migrateToPc(onMigrate);
  const res = await call("/api/store/all");
  const all = (await res.json()) as Omit<LoadResult, "migrated">;
  return { ...all, migrated };
}

export async function putPreset(p: Preset) {
  if (onPc()) return batch({ put: { presets: [p] } });
  await (await db()).put("presets", p);
}
export async function removePreset(id: string) {
  if (onPc()) return batch({ delete: { presets: [id] } });
  await (await db()).delete("presets", id);
}
export async function putScene(s: Scene) {
  if (onPc()) return batch({ put: { scenes: [s] } });
  await (await db()).put("scenes", s);
}
export async function removeScene(s: Scene) {
  if (onPc()) {
    cacheDrop([s.blobKey]);
    return batch({ delete: { scenes: [s.id] } });
  }
  const d = await db();
  const tx = d.transaction(["scenes", "blobs"], "readwrite");
  tx.objectStore("scenes").delete(s.id);
  tx.objectStore("blobs").delete(s.blobKey);
  await tx.done;
}

export async function saveRecords(articles: Article[], photos: Photo[]) {
  if (!articles.length && !photos.length) return;
  if (onPc()) return batch({ put: { articles, photos } });
  const d = await db();
  const tx = d.transaction(["articles", "photos"], "readwrite");
  for (const a of articles) tx.objectStore("articles").put(a);
  for (const p of photos) tx.objectStore("photos").put(p);
  await tx.done;
}

export async function putBlob(key: string, blob: Blob) {
  if (onPc()) {
    await call(`/api/store/blob/${encodeURIComponent(key)}`, { method: "PUT", headers: { "Content-Type": blob.type || "application/octet-stream" }, body: blob });
    cachePut(key, blob);
    return;
  }
  const d = await db();
  await d.put("blobs", blob, key);
}

export async function getBlob(key: string): Promise<Blob | undefined> {
  if (onPc()) {
    const hit = blobCache.get(key);
    if (hit) return hit;
    let res: Response;
    try {
      res = await fetch(`/api/store/blob/${encodeURIComponent(key)}`);
    } catch {
      throw new StorageError("Le PC ne répond pas : l'app y est-elle toujours lancée ?", "unreachable");
    }
    if (res.status === 404) return undefined;
    if (!res.ok) throw new StorageError(`Lecture impossible sur le PC (${res.status}).`, "http");
    const blob = await res.blob();
    cachePut(key, blob);
    return blob;
  }
  const d = await db();
  return d.get("blobs", key);
}

export async function deletePhotoRecords(photos: Photo[]) {
  if (onPc()) {
    cacheDrop(photos.flatMap(photoBlobKeys));
    return batch({ delete: { photos: photos.map((p) => p.id) } });
  }
  const d = await db();
  const tx = d.transaction(["photos", "blobs"], "readwrite");
  for (const p of photos) {
    tx.objectStore("photos").delete(p.id);
    for (const k of photoBlobKeys(p)) tx.objectStore("blobs").delete(k);
  }
  await tx.done;
}

export async function deleteBlobs(keys: string[]) {
  if (!keys.length) return;
  if (onPc()) {
    cacheDrop(keys);
    return batch({ deleteBlobs: keys });
  }
  const d = await db();
  const tx = d.transaction("blobs", "readwrite");
  for (const k of keys) tx.store.delete(k);
  await tx.done;
}

/** Supprime un article, toutes ses photos et tous leurs fichiers, en une transaction. */
export async function deleteArticleCascade(articleId: string, photos: Photo[] = []) {
  if (onPc()) {
    cacheDrop(photos.flatMap(photoBlobKeys));
    return batch({ delete: { articles: [articleId] } });
  }
  const d = await db();
  const tx = d.transaction(["articles", "photos", "blobs"], "readwrite");
  const stored = await tx.objectStore("photos").index("byArticle").getAll(articleId);
  for (const p of stored) {
    for (const k of photoBlobKeys(p)) tx.objectStore("blobs").delete(k);
    tx.objectStore("photos").delete(p.id);
  }
  tx.objectStore("articles").delete(articleId);
  await tx.done;
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (onPc()) {
    const i = await refreshStorageInfo();
    if (!i?.usage) return null;
    return { usage: i.usage.bytes, quota: i.usage.free !== null ? i.usage.bytes + i.usage.free : 0 };
  }
  try {
    const e = await navigator.storage?.estimate?.();
    return e ? { usage: e.usage ?? 0, quota: e.quota ?? 0 } : null;
  } catch {
    return null;
  }
}

async function wipeBrowser() {
  if (dbPromise) {
    try {
      (await dbPromise).close();
    } catch {
      // base déjà fermée ou jamais ouverte
    }
    dbPromise = null;
  }
  await deleteDB("rewear-studio", {
    blocked() {
      // un autre onglet garde la base ouverte : elle sera supprimée dès sa fermeture
    },
  });
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("rewear")) localStorage.removeItem(k);
    for (const k of Object.keys(sessionStorage)) if (k.startsWith("rewear")) sessionStorage.removeItem(k);
  } catch {
    // stockage indisponible
  }
}

/**
 * Efface toutes les données de l'application : en mode PC, la base et les fichiers du PC
 * (uniquement depuis le PC lui-même), puis tout ce que ce navigateur garde (copie IndexedDB,
 * compteur de consommation, préférences). Les services IA tiers appliquent leur propre durée de conservation.
 */
export async function wipeAllData(): Promise<void> {
  if (onPc()) {
    await call("/api/store/all", { method: "DELETE" });
    blobCache.clear();
    cacheBytes = 0;
  }
  // la copie du navigateur part aussi : il n'y aura plus rien à transférer au prochain chargement
  await wipeBrowser();
}
