import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, existsSync, rmSync, statfsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

/**
 * Stockage sur le PC : une base SQLite (articles, photos, préréglages, décors, appareils appairés,
 * boîte d'envoi du téléphone) et un dossier de fichiers (photos et retouches).
 * Tout reste sur la machine ; rien n'est envoyé ailleurs.
 */

export type RecordKind = "articles" | "photos" | "presets" | "scenes";
export const RECORD_KINDS: RecordKind[] = ["articles", "photos", "presets", "scenes"];

export function dataDir() {
  const fromEnv = process.env.REWEAR_DATA_DIR?.trim();
  return path.resolve(fromEnv || path.join(/* turbopackIgnore: true */ process.cwd(), "data"));
}

/** Le stockage sur le PC est actif, sauf si REWEAR_STORAGE=navigateur. */
export function storageEnabled() {
  return (process.env.REWEAR_STORAGE ?? "").trim().toLowerCase() !== "navigateur";
}

const g = globalThis as unknown as { __rewearDb?: { db: DatabaseSync; dir: string } };

export function store() {
  const dir = dataDir();
  if (g.__rewearDb && g.__rewearDb.dir === dir) return g.__rewearDb.db;
  mkdirSync(path.join(dir, "fichiers"), { recursive: true });
  const db = new DatabaseSync(path.join(dir, "rewear.sqlite"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS records (
      kind TEXT NOT NULL, id TEXT NOT NULL, parent TEXT, json TEXT NOT NULL, updated_at INTEGER NOT NULL,
      PRIMARY KEY (kind, id)
    );
    CREATE INDEX IF NOT EXISTS records_parent ON records(kind, parent);
    CREATE TABLE IF NOT EXISTS blobs (key TEXT PRIMARY KEY, mime TEXT NOT NULL, size INTEGER NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS inbox (
      id TEXT PRIMARY KEY, blob_key TEXT NOT NULL, file_name TEXT NOT NULL, size INTEGER NOT NULL,
      mime TEXT NOT NULL, modified_at INTEGER, device_id TEXT, created_at INTEGER NOT NULL
    );
  `);
  if (!db.prepare("SELECT v FROM meta WHERE k = 'schema'").get()) {
    db.prepare("INSERT INTO meta (k, v) VALUES ('schema', '1')").run();
  }
  g.__rewearDb = { db, dir };
  return db;
}

export function meta(k: string): string | null {
  const row = store().prepare("SELECT v FROM meta WHERE k = ?").get(k) as { v: string } | undefined;
  return row?.v ?? null;
}
export function setMeta(k: string, v: string) {
  store().prepare("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").run(k, v);
}

export function transaction<T>(fn: () => T): T {
  const db = store();
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Enregistrements (JSON)
// ---------------------------------------------------------------------------

export function allRecords() {
  const rows = store().prepare("SELECT kind, json FROM records").all() as { kind: RecordKind; json: string }[];
  const out: Record<RecordKind, unknown[]> = { articles: [], photos: [], presets: [], scenes: [] };
  for (const r of rows) out[r.kind]?.push(JSON.parse(r.json));
  return out;
}

export function putRecord(kind: RecordKind, value: { id: string; articleId?: string }) {
  store()
    .prepare(
      "INSERT INTO records (kind, id, parent, json, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(kind, id) DO UPDATE SET parent = excluded.parent, json = excluded.json, updated_at = excluded.updated_at",
    )
    .run(kind, value.id, kind === "photos" ? (value.articleId ?? null) : null, JSON.stringify(value), Date.now());
}

export function getRecord<T>(kind: RecordKind, id: string): T | null {
  const row = store().prepare("SELECT json FROM records WHERE kind = ? AND id = ?").get(kind, id) as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as T) : null;
}

export function deleteRecord(kind: RecordKind, id: string) {
  store().prepare("DELETE FROM records WHERE kind = ? AND id = ?").run(kind, id);
}

export function photosOfArticle<T>(articleId: string): T[] {
  return (store().prepare("SELECT json FROM records WHERE kind = 'photos' AND parent = ?").all(articleId) as { json: string }[]).map(
    (r) => JSON.parse(r.json) as T,
  );
}

export function countRecords(): Record<RecordKind, number> {
  const rows = store().prepare("SELECT kind, COUNT(*) AS n FROM records GROUP BY kind").all() as { kind: RecordKind; n: number }[];
  const out = { articles: 0, photos: 0, presets: 0, scenes: 0 };
  for (const r of rows) out[r.kind] = Number(r.n);
  return out;
}

// ---------------------------------------------------------------------------
// Fichiers
// ---------------------------------------------------------------------------

const KEY_RE = /^[A-Za-z0-9_-]{1,80}$/;
export function validKey(key: string) {
  return KEY_RE.test(key);
}

/** Chemin du fichier : un sous-dossier par préfixe de hachage pour éviter les dossiers géants. */
export function blobPath(key: string) {
  if (!validKey(key)) throw new Error("clé de fichier invalide");
  const shard = createHash("sha1").update(key).digest("hex").slice(0, 2);
  return path.join(dataDir(), "fichiers", shard, key);
}

export function recordBlob(key: string, mime: string, size: number) {
  store()
    .prepare("INSERT INTO blobs (key, mime, size, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET mime = excluded.mime, size = excluded.size")
    .run(key, mime, size, Date.now());
}

export function blobInfo(key: string) {
  return (store().prepare("SELECT key, mime, size FROM blobs WHERE key = ?").get(key) as { key: string; mime: string; size: number } | undefined) ?? null;
}

export function deleteBlobFiles(keys: string[]) {
  const del = store().prepare("DELETE FROM blobs WHERE key = ?");
  for (const k of keys) {
    if (!validKey(k)) continue;
    del.run(k);
    try {
      rmSync(blobPath(k), { force: true });
    } catch {
      // fichier déjà absent
    }
  }
}

export function usage() {
  const row = store().prepare("SELECT COALESCE(SUM(size), 0) AS bytes, COUNT(*) AS n FROM blobs").get() as { bytes: number; n: number };
  let free: number | null = null;
  try {
    const s = statfsSync(dataDir());
    free = Number(s.bavail) * Number(s.bsize);
  } catch {
    free = null;
  }
  return { bytes: Number(row.bytes), files: Number(row.n), free };
}

/** Efface toute la base et tous les fichiers (« Supprimer toutes mes données »). */
/** Ferme la base (elle se rouvre d'elle-même au prochain accès). */
export function closeStore() {
  if (!g.__rewearDb) return;
  try {
    g.__rewearDb.db.close();
  } catch {
    // déjà fermée
  }
  g.__rewearDb = undefined;
}

export function wipeStore() {
  const dir = dataDir();
  closeStore();
  for (const f of ["rewear.sqlite", "rewear.sqlite-wal", "rewear.sqlite-shm"]) rmSync(path.join(/* turbopackIgnore: true */ dir, f), { force: true });
  const files = path.join(dir, "fichiers");
  if (existsSync(files)) {
    for (const shard of readdirSync(files)) {
      const p = path.join(files, shard);
      if (statSync(p).isDirectory()) rmSync(p, { recursive: true, force: true });
    }
  }
  // le journal écrit du serveur peut citer des références ou des titres : effacé aussi
  rmSync(path.join(/* turbopackIgnore: true */ dir, "logs"), { recursive: true, force: true });
  store();
}

// ---------------------------------------------------------------------------
// Secrets et jetons
// ---------------------------------------------------------------------------

export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}
export function hashToken(token: string) {
  return createHash("sha256").update(`rewear-device:${token}`).digest("hex");
}
