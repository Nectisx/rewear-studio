import { connection } from "next/server";
import { storeGuard } from "@/lib/server/store/access";
import { imports } from "@/lib/server/vinted/db";
import { linkImport } from "@/lib/server/vinted/sync";

const bad = (message: string, status = 400) => Response.json({ error: { code: "bad_request", message, retryable: false } }, { status });

/** Annonces relevées sur vinted.fr : l'app crée ou complète les articles correspondants. */
export async function GET(req: Request) {
  await connection();
  const { blocked } = storeGuard(req);
  if (blocked) return blocked;
  return Response.json({ imports: imports.all() }, { headers: { "Cache-Control": "no-store" } });
}

/** L'app a créé (ou complété) l'article d'une annonce : { itemId, articleId, level }. */
export async function POST(req: Request) {
  await connection();
  const { blocked } = storeGuard(req);
  if (blocked) return blocked;
  let b: { itemId?: unknown; articleId?: unknown; level?: unknown };
  try {
    b = (await req.json()) as typeof b;
  } catch {
    return bad("Requête illisible.");
  }
  if (typeof b.itemId !== "string" || typeof b.articleId !== "string") return bad("Annonce ou article manquant.");
  const r = linkImport(b.itemId, b.articleId, b.level === "complet" ? "complet" : "miniature");
  if (!r) return bad("Annonce ou article introuvable.", 404);
  return Response.json({ ok: true, import: r });
}
