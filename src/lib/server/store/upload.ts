import "server-only";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { randomToken } from "./db";

/** Taille maximale d'un fichier reçu (photo d'origine, retouche, photo du téléphone). */
export const MAX_UPLOAD_BYTES = 60 * 1024 * 1024;

/**
 * Écrit le corps d'une requête dans `file`, en coupant au-delà de MAX_UPLOAD_BYTES.
 * Écrit d'abord à côté puis renomme : jamais de fichier à moitié écrit.
 */
export async function writeLimited(body: ReadableStream<Uint8Array>, file: string): Promise<{ ok: true; size: number } | { ok: false; reason: "too_large" | "write_failed"; error?: unknown }> {
  const tmp = `${file}.${randomToken(6)}.tmp`;
  await mkdir(path.dirname(file), { recursive: true });
  let size = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      size += chunk.length;
      if (size > MAX_UPLOAD_BYTES) cb(new Error("too_large"));
      else cb(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body as import("node:stream/web").ReadableStream), limit, createWriteStream(tmp));
    await rename(tmp, file);
    return { ok: true, size };
  } catch (e) {
    await rm(tmp, { force: true });
    if (e instanceof Error && e.message === "too_large") return { ok: false, reason: "too_large" };
    return { ok: false, reason: "write_failed", error: e };
  }
}
