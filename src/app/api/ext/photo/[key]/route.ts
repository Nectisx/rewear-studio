import { connection } from "next/server";
import { createReadStream, existsSync } from "node:fs";
import { Readable } from "node:stream";
import { extGuard } from "@/lib/server/ext";
import { blobInfo, blobPath, validKey } from "@/lib/server/store/db";
import { allArticles } from "@/lib/server/vinted/db";
import { mappingOf } from "@/lib/vinted/pro";

/** Photo finale préparée pour Vinted (fond, cadrage, sans métadonnées). Rien d'autre du stock n'est servi ici. */
export async function GET(req: Request, ctx: { params: Promise<{ key: string }> }) {
  await connection();
  const blocked = extGuard(req);
  if (blocked) return blocked;
  const { key } = await ctx.params;
  if (!validKey(key) || !key.startsWith("vinted-") || !allArticles().some((a) => mappingOf(a).photos.some((p) => p.key === key)))
    return new Response("Photo introuvable.", { status: 404 });
  const info = blobInfo(key);
  const file = blobPath(key);
  if (!info || !existsSync(file)) return new Response("Photo introuvable.", { status: 404 });
  return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
    headers: { "Content-Type": info.mime || "image/jpeg", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
