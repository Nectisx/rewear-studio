import { connection } from "next/server";
import { extGuard, vintedItemId } from "@/lib/server/ext";
import { clock, getArticle, getSettings, journal, listings, patchStock, tasks, vid } from "@/lib/server/vinted/db";
import { confirmTask } from "@/lib/server/vinted/engine";
import { proTitle } from "@/lib/vinted/pro";

const bad = (message: string, status = 400) => Response.json({ error: { code: "bad_request", message, retryable: false } }, { status });

/**
 * Vous venez de publier (ou de republier) l'annonce vous-même sur vinted.fr : l'article passe « En ligne » dans REWEAR.
 * L'adresse de l'annonce est notée : elle sert ensuite à retrouver le bon article depuis une conversation.
 */
export async function POST(req: Request) {
  await connection();
  const blocked = extGuard(req);
  if (blocked) return blocked;
  let b: { articleId?: unknown; url?: unknown; taskId?: unknown };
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
  const now = clock();
  const itemId = vintedItemId(b.url);
  const url = itemId ? String(b.url).split(/[?#]/)[0].slice(0, 300) : null;
  const noteUrl = () => {
    if (!url) return;
    const l = listings.ofArticle(a.id).find((x) => x.status === "en_ligne");
    if (l) listings.put({ ...l, url });
  };
  const ref = a.stock?.ref ?? "Article";

  // republication assistée : la tâche « republier » en cours pour cet article
  if (typeof b.taskId === "string") {
    const task = tasks.all().find((t) => t.id === b.taskId && t.articleId === a.id && t.kind === "republier");
    if (!task) return bad("Republication introuvable : elle a peut-être déjà été notée dans REWEAR.", 404);
    if (task.status !== "a_faire") return Response.json({ ok: true, already: true });
    confirmTask(task, now);
    noteUrl();
    if (url) journal(now, "vous", "Adresse de l'annonce", a.id, `${ref} : ${url}`);
    return Response.json({ ok: true, republished: true });
  }

  if (listings.ofArticle(a.id).some((l) => l.status === "en_ligne")) {
    // déjà « En ligne » : on complète seulement l'adresse si elle manquait
    const l = listings.ofArticle(a.id).find((x) => x.status === "en_ligne");
    if (l && url && !l.url) listings.put({ ...l, url });
    return Response.json({ ok: true, already: true });
  }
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
  noteUrl();
  journal(now, "vous", "Publié sur Vinted", a.id, `${ref} : publié par vous sur vinted.fr, formulaire rempli par l'extension${url ? ` (${url})` : ""}.`);
  return Response.json({ ok: true });
}
