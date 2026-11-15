import { rm } from "node:fs/promises";
import { connection } from "next/server";
import { blobPath, deleteBlobFiles, randomToken, recordBlob, store } from "@/lib/server/store/db";
import { storeGuard } from "@/lib/server/store/access";
import { MAX_UPLOAD_BYTES, writeLimited } from "@/lib/server/store/upload";

/**
 * Boîte d'envoi : les photos prises au téléphone arrivent ici, puis l'écran « Import en masse »
 * du PC les récupère et les range dans le lot en cours.
 */

const MIME_RE = /^(image\/(jpeg|png|webp|heic|heif)|application\/octet-stream)$/;
const err = (code: string, message: string, status: number) => Response.json({ error: { code, message, retryable: false } }, { status });

interface Row {
  id: string;
  blob_key: string;
  file_name: string;
  size: number;
  mime: string;
  modified_at: number | null;
  device_id: string | null;
  created_at: number;
  device_name: string | null;
}

export async function GET(req: Request) {
  await connection();
  const { who, blocked } = storeGuard(req);
  if (blocked) return blocked;
  const sql = `SELECT i.*, d.name AS device_name FROM inbox i LEFT JOIN devices d ON d.id = i.device_id ${who.kind === "device" ? "WHERE i.device_id = ?" : ""} ORDER BY i.created_at`;
  const rows = (who.kind === "device" ? store().prepare(sql).all(who.device.id) : store().prepare(sql).all()) as unknown as Row[];
  return Response.json(
    {
      items: rows.map((r) => ({
        id: r.id,
        blobKey: r.blob_key,
        fileName: r.file_name,
        size: Number(r.size),
        mime: r.mime,
        modifiedAt: r.modified_at === null ? null : Number(r.modified_at),
        createdAt: Number(r.created_at),
        from: r.device_name ?? (r.device_id ? "Appareil retiré" : "Ce PC"),
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: Request) {
  await connection();
  const { who, blocked } = storeGuard(req);
  if (blocked) return blocked;
  const mime = (req.headers.get("content-type") ?? "application/octet-stream").split(";")[0].trim().toLowerCase();
  if (!MIME_RE.test(mime)) return err("bad_type", "Seules les photos (JPEG, PNG, WebP, HEIC) sont acceptées.", 415);
  if (Number(req.headers.get("content-length") ?? "0") > MAX_UPLOAD_BYTES) return err("too_large", "Photo trop lourde (60 Mo max).", 413);
  if (!req.body) return err("bad_request", "Photo vide.", 400);
  let fileName = "photo.jpg";
  try {
    fileName = decodeURIComponent(req.headers.get("x-file-name") ?? "photo.jpg").replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 120) || "photo.jpg";
  } catch {
    // nom illisible : nom par défaut
  }
  const mod = Number(req.headers.get("x-file-modified") ?? "");
  const modifiedAt = Number.isFinite(mod) && mod > 946_684_800_000 && mod < Date.now() + 86_400_000 ? Math.round(mod) : null;
  const id = `i_${randomToken(9)}`;
  const key = `in_${randomToken(12)}`;
  const file = blobPath(key);
  const w = await writeLimited(req.body as ReadableStream<Uint8Array>, file);
  if (!w.ok) {
    if (w.reason === "too_large") return err("too_large", "Photo trop lourde (60 Mo max).", 413);
    return err("write_failed", "Écriture impossible sur le disque du PC.", 507);
  }
  const size = w.size;
  if (size === 0) {
    await rm(file, { force: true });
    return err("bad_request", "Photo vide.", 400);
  }
  recordBlob(key, mime, size);
  store()
    .prepare("INSERT INTO inbox (id, blob_key, file_name, size, mime, modified_at, device_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, key, fileName, size, mime, modifiedAt, who.kind === "device" ? who.device.id : null, Date.now());
  return Response.json({ ok: true, id });
}

/** Retire une photo de la boîte (une fois rangée dans le lot, ou annulée). ?id=…&garder=1 garde le fichier. */
export async function DELETE(req: Request) {
  await connection();
  const { who, blocked } = storeGuard(req);
  if (blocked) return blocked;
  const u = new URL(req.url);
  const id = u.searchParams.get("id") ?? "";
  const row = store().prepare("SELECT blob_key, device_id FROM inbox WHERE id = ?").get(id) as { blob_key: string; device_id: string | null } | undefined;
  if (!row) return Response.json({ ok: true, claimed: false });
  if (who.kind === "device" && row.device_id !== who.device.id) return err("forbidden", "Cette photo ne vient pas de cet appareil.", 403);
  store().prepare("DELETE FROM inbox WHERE id = ?").run(id);
  if (u.searchParams.get("garder") !== "1") deleteBlobFiles([row.blob_key]);
  return Response.json({ ok: true, claimed: true });
}
