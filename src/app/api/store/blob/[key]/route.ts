import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { connection } from "next/server";
import { blobInfo, blobPath, deleteBlobFiles, randomToken, recordBlob, validKey } from "@/lib/server/store/db";
import { storeGuard } from "@/lib/server/store/access";

const MAX_BYTES = 60 * 1024 * 1024;
const MIME_RE = /^(image\/(jpeg|png|webp|heic|heif|avif)|application\/octet-stream)$/;

const err = (code: string, message: string, status: number) => Response.json({ error: { code, message, retryable: false } }, { status });

type Ctx = { params: Promise<{ key: string }> };

/** Lit un fichier (photo, retouche, masque, miniature). Les clés ne sont jamais réutilisées : cache permanent. */
export async function GET(req: Request, ctx: Ctx) {
  await connection();
  const { blocked } = storeGuard(req);
  if (blocked) return blocked;
  const { key } = await ctx.params;
  if (!validKey(key)) return err("bad_request", "Clé invalide.", 400);
  const info = blobInfo(key);
  if (!info) return err("not_found", "Fichier introuvable.", 404);
  const file = blobPath(key);
  try {
    const s = await stat(file);
    const body = Readable.toWeb(createReadStream(file)) as ReadableStream;
    return new Response(body, {
      headers: {
        "Content-Type": info.mime,
        "Content-Length": String(s.size),
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return err("not_found", "Fichier manquant sur le disque.", 404);
  }
}

/** Enregistre un fichier, écrit d'abord à côté puis renommé : jamais de fichier à moitié écrit. */
export async function PUT(req: Request, ctx: Ctx) {
  await connection();
  const { blocked } = storeGuard(req);
  if (blocked) return blocked;
  const { key } = await ctx.params;
  if (!validKey(key)) return err("bad_request", "Clé invalide.", 400);
  const mime = (req.headers.get("content-type") ?? "application/octet-stream").split(";")[0].trim().toLowerCase();
  if (!MIME_RE.test(mime)) return err("bad_type", "Type de fichier refusé.", 415);
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BYTES) return err("too_large", "Fichier trop lourd (60 Mo max).", 413);
  if (!req.body) return err("bad_request", "Fichier vide.", 400);
  const file = blobPath(key);
  const tmp = `${file}.${randomToken(6)}.tmp`;
  await mkdir(path.dirname(file), { recursive: true });
  let size = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      size += chunk.length;
      if (size > MAX_BYTES) cb(new Error("too_large"));
      else cb(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(req.body as import("node:stream/web").ReadableStream), limit, createWriteStream(tmp));
    await rename(tmp, file);
  } catch (e) {
    await rm(tmp, { force: true });
    if (e instanceof Error && e.message === "too_large") return err("too_large", "Fichier trop lourd (60 Mo max).", 413);
    console.error("[rewear] écriture de fichier impossible", e);
    return err("write_failed", "Écriture impossible sur le disque du PC (plein ou protégé ?).", 507);
  }
  recordBlob(key, mime, size);
  return Response.json({ ok: true, size });
}

export async function DELETE(req: Request, ctx: Ctx) {
  await connection();
  const { blocked } = storeGuard(req);
  if (blocked) return blocked;
  const { key } = await ctx.params;
  if (!validKey(key)) return err("bad_request", "Clé invalide.", 400);
  deleteBlobFiles([key]);
  return Response.json({ ok: true });
}
