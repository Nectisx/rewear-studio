import { connection } from "next/server";
import { extGuard } from "@/lib/server/ext";
import { getSettings } from "@/lib/server/vinted/db";
import { syncCloset, syncConversation, syncItem } from "@/lib/server/vinted/sync";

const bad = (message: string, status = 400) => Response.json({ error: { code: "bad_request", message, retryable: false } }, { status });

/**
 * Relevé envoyé par l'extension quand vous ouvrez votre dressing, une de vos annonces ou une conversation sur vinted.fr.
 * kind = closet | item | conversation. Rien n'est demandé à Vinted : seulement ce que la page affichait.
 */
export async function POST(req: Request) {
  await connection();
  const blocked = extGuard(req);
  if (blocked) return blocked;
  const s = getSettings();
  // avec le compte de démonstration, de faux acheteurs se mêleraient à vos vraies annonces
  if (!s.account.linked || s.connector !== "assiste")
    return bad("Dans REWEAR, reliez d'abord votre compte en « mode assisté » (Vinted › Compte) pour retrouver vos annonces et conversations.", 409);
  let b: { kind?: unknown; items?: unknown; item?: unknown; conversation?: unknown; username?: unknown };
  try {
    b = (await req.json()) as typeof b;
  } catch {
    return bad("Relevé illisible.");
  }
  if (b.kind === "closet" && Array.isArray(b.items)) return Response.json({ ok: true, ...syncCloset(b.items, b.username) });
  if (b.kind === "item") return Response.json({ ok: true, ...syncItem(b.item) });
  if (b.kind === "conversation") {
    const r = syncConversation(b.conversation);
    if (!r) return bad("Conversation illisible.");
    return Response.json({ ok: true, ...r });
  }
  return bad("Relevé inconnu.");
}
