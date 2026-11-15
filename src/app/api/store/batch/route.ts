import { connection } from "next/server";
import { deleteBlobFiles, deleteRecord, getRecord, photosOfArticle, putRecord, RECORD_KINDS, transaction, type RecordKind } from "@/lib/server/store/db";
import { storeGuard } from "@/lib/server/store/access";
import { photoBlobKeys } from "@/lib/photo-keys";
import type { Article, Photo, Scene } from "@/lib/types";
import { RECORD_SCHEMAS } from "@/lib/schemas";

const MAX_BYTES = 25 * 1024 * 1024;
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

interface Batch {
  put?: Partial<Record<RecordKind, { id: string; articleId?: string }[]>>;
  /** Suppressions en cascade : un article emporte ses photos, une photo ses fichiers, un décor son image. */
  delete?: Partial<Record<RecordKind, string[]>>;
  deleteBlobs?: string[];
}

const bad = (message: string) => Response.json({ error: { code: "bad_request", message, retryable: false } }, { status: 400 });

/** Écritures groupées, en une transaction. */
export async function POST(req: Request) {
  await connection();
  const { blocked } = storeGuard(req);
  if (blocked) return blocked;
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BYTES) return bad("Lot trop volumineux.");
  let body: Batch;
  try {
    body = (await req.json()) as Batch;
  } catch {
    return bad("Requête invalide.");
  }
  for (const kind of RECORD_KINDS) {
    for (const v of body.put?.[kind] ?? []) {
      const r = RECORD_SCHEMAS[kind].safeParse(v);
      if (!r.success) {
        const where = r.error.issues[0]?.path.join(".") || "?";
        return bad(`Enregistrement invalide (${kind}${v && typeof v === "object" && "id" in v ? ` ${String((v as { id: unknown }).id).slice(0, 40)}` : ""} : ${where}).`);
      }
    }
    for (const id of body.delete?.[kind] ?? []) if (typeof id !== "string" || !ID_RE.test(id)) return bad("Identifiant invalide.");
  }
  for (const k of body.deleteBlobs ?? []) if (typeof k !== "string" || !ID_RE.test(k)) return bad("Clé de fichier invalide.");

  const blobs = new Set<string>(body.deleteBlobs ?? []);
  transaction(() => {
    for (const kind of RECORD_KINDS)
      for (const v of body.put?.[kind] ?? []) {
        if (kind === "articles") {
          // le moteur Vinted a changé l'étape depuis la copie de ce navigateur : on garde sa version
          const cur = getRecord<Article>("articles", v.id);
          const inc = v as unknown as Article;
          if (cur?.stock?.rev && (inc.stock?.rev ?? 0) < cur.stock.rev && inc.stock) {
            const { stage, listedAt, soldAt, shippedAt, salePrice, views, favorites, rev } = cur.stock;
            inc.stock = { ...inc.stock, stage, listedAt, soldAt, shippedAt, salePrice, views, favorites, rev };
          }
        }
        putRecord(kind, v);
      }
    for (const id of body.delete?.articles ?? []) {
      // photos finales préparées pour Vinted (API officielle)
      for (const x of getRecord<Article>("articles", id)?.vinted?.pro?.photos ?? []) blobs.add(x.key);
      for (const p of photosOfArticle<Photo>(id)) {
        photoBlobKeys(p).forEach((k) => blobs.add(k));
        deleteRecord("photos", p.id);
      }
      deleteRecord("articles", id);
    }
    for (const id of body.delete?.photos ?? []) {
      const p = getRecord<Photo>("photos", id);
      if (p) photoBlobKeys(p).forEach((k) => blobs.add(k));
      deleteRecord("photos", id);
    }
    for (const id of body.delete?.presets ?? []) deleteRecord("presets", id);
    for (const id of body.delete?.scenes ?? []) {
      const s = getRecord<Scene>("scenes", id);
      if (s?.blobKey) blobs.add(s.blobKey);
      deleteRecord("scenes", id);
    }
  });
  deleteBlobFiles([...blobs]);
  return Response.json({ ok: true });
}
