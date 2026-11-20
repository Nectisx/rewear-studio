import { connection } from "next/server";
import { storeGuard } from "@/lib/server/store/access";
import { fetchWithTimeout, errorResponse, sniffImage } from "@/lib/server/http";
import { VINTED_IMAGE } from "@/lib/server/vinted/sync";

const MAX_BYTES = 8_000_000;

/**
 * Photo d'une de vos annonces, téléchargée par le PC depuis les serveurs d'images de Vinted (adresse relevée
 * par l'extension). Seules les adresses images*.vinted.net sont acceptées.
 */
export async function GET(req: Request) {
  await connection();
  const { blocked } = storeGuard(req);
  if (blocked) return blocked;
  const u = new URL(req.url).searchParams.get("u") ?? "";
  if (!VINTED_IMAGE.test(u)) return Response.json({ error: { code: "bad_request", message: "Adresse de photo refusée.", retryable: false } }, { status: 400 });
  try {
    const res = await fetchWithTimeout(u, { headers: { Accept: "image/webp,image/jpeg,image/png", Referer: "https://www.vinted.fr/" }, redirect: "error" }, 20_000, "Vinted");
    if (!res.ok) return Response.json({ error: { code: "upstream", message: `Vinted répond ${res.status} pour cette photo.`, retryable: res.status >= 500 } }, { status: 502 });
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_BYTES) return Response.json({ error: { code: "too_large", message: "Photo trop lourde.", retryable: false } }, { status: 413 });
    const mime = sniffImage(bytes);
    if (!mime) return Response.json({ error: { code: "bad_image", message: "Format de photo inattendu.", retryable: false } }, { status: 415 });
    return new Response(Buffer.from(bytes), { headers: { "Content-Type": mime, "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}
