import { connection } from "next/server";
import { extGuard } from "@/lib/server/ext";
import { clock, getArticle, getSettings, journal, listings, patchStock, tasks, vid } from "@/lib/server/vinted/db";
import { confirmTask } from "@/lib/server/vinted/engine";
import { proTitle } from "@/lib/vinted/pro";

const bad = (message: string, status = 400) => Response.json({ error: { code: "bad_request", message, retryable: false } }, { status });

/** Vous venez de publier l'annonce vous-même sur vinted.fr : l'article passe « En ligne » dans REWEAR. */
export async function POST(req: Request) {
  await connection();
  const blocked = extGuard(req);
  if (blocked) return blocked;
  let b: { articleId?: unknown; url?: unknown };
  try {
    b = (await req.json()) as typeof b;
  } catch {
    return bad("Requête illisible.");
  }
  const s = getSettings();
  // avec le compte de démonstration, de faux acheteurs réagiraient à une vraie annonce
  if (!s.account.linked || s.connector !== "assiste")
    return bad("Dans REWEAR, reliez d'abord votre compte en « mode assisté » (Vinted › Compte) pour suivre vos vraies annonces.", 409);
  const a = typeof b.articleId === "string" ? getArticle(b.articleId) : null;
  if (!a) return bad("Article introuvable.", 404);
  if (listings.ofArticle(a.id).some((l) => l.status === "en_ligne")) return Response.json({ ok: true, already: true });
  const now = clock();
  const url = typeof b.url === "string" && /^https:\/\/www\.vinted\.[a-z.]{2,6}\/items\/\d+/.test(b.url) ? b.url.slice(0, 300) : null;
  const task = tasks.all().find((t) => t.articleId === a.id && t.kind === "publier" && t.status === "a_faire");
  if (task) confirmTask(task, now);
  else {
    listings.put({
      id: vid("man"),
      articleId: a.id,
      status: "en_ligne",
      title: proTitle(a),
      price: a.pricing?.askingPrice ?? 0,
      photoOrder: [...a.photoIds],
      publishedAt: now,
      endedAt: null,
      views: 0,
      favorites: 0,
      republishOf: null,
      manual: true,
    });
    patchStock(a.id, { stage: "en_ligne", listedAt: a.stock?.listedAt ?? now }, now);
  }
  journal(now, "vous", "Publié sur Vinted", a.id, `${a.stock?.ref ?? "Article"} : publié par vous sur vinted.fr, formulaire rempli par l'extension${url ? ` (${url})` : ""}.`);
  return Response.json({ ok: true });
}
