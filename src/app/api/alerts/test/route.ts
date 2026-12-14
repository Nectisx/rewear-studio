import { connection } from "next/server";
import { storeGuard } from "@/lib/server/store/access";
import { postDiscord, validWebhook } from "@/lib/server/alerts";

/** Message d'essai sur le webhook Discord saisi (depuis le PC seulement). */
export async function POST(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  let url = "";
  try {
    url = String(((await req.json()) as { url?: unknown }).url ?? "");
  } catch {
    // corps illisible
  }
  if (!validWebhook(url)) return Response.json({ ok: false, error: "Adresse de webhook Discord invalide." }, { status: 400 });
  const ok = await postDiscord(url, "✅ **REWEAR STUDIO** : les alertes de vente arriveront ici.");
  return Response.json(ok ? { ok } : { ok, error: "Discord n'a pas accepté le message : vérifiez l'adresse du webhook." }, { status: ok ? 200 : 502 });
}
