import { connection } from "next/server";
import { createReadStream, existsSync } from "node:fs";
import { Readable } from "node:stream";
import { blobInfo, blobPath, validKey } from "@/lib/server/store/db";
import { readPhotoLinkToken } from "@/lib/server/vinted/official";

/**
 * Photo d'annonce téléchargée par Vinted (API officielle). Le lien est signé et expire : seule une photo
 * préparée pour Vinted est servie, rien d'autre du stock n'est accessible par ce chemin.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await ctx.params;
  const key = readPhotoLinkToken(token);
  if (!key || !validKey(key) || !key.startsWith("vinted-")) return new Response("Lien invalide ou expiré.", { status: 404 });
  const info = blobInfo(key);
  const file = blobPath(key);
  if (!info || !existsSync(file)) return new Response("Photo introuvable.", { status: 404 });
  return new Response(Readable.toWeb(createReadStream(file)) as ReadableStream, {
    headers: { "Content-Type": info.mime || "image/jpeg", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff" },
  });
}
