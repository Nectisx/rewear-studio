import { connection } from "next/server";
import { extGuard } from "@/lib/server/ext";
import { getArticle, imports } from "@/lib/server/vinted/db";
import { proDescription } from "@/lib/vinted/pro";
import { preparedPhotos, republishHints } from "@/lib/server/vinted/ext-article";
import { advanceRun, currentRun, RunError } from "@/lib/server/vinted/runs";

const bad = (message: string, status = 400) => Response.json({ error: { code: "bad_request", message, retryable: false } }, { status });
const STEPS = ["start", "suppression", "supprimee", "remplissage", "a_ajouter", "fait", "erreur"] as const;

/** Lot en cours (republier / retirer), avec ce qu'il faut pour remplir chaque nouvelle annonce. */
export async function GET(req: Request) {
  await connection();
  const blocked = extGuard(req);
  if (blocked) return blocked;
  const run = currentRun();
  if (!run) return Response.json({ run: null }, { headers: { "Cache-Control": "no-store" } });
  const items = run.items.map((i) => {
    const a = run.kind === "republier" ? getArticle(i.articleId) : null;
    if (!a) return i;
    const { keys, stale, kept } = preparedPhotos(a);
    // seulement la miniature du dressing : l'extension relève d'abord les photos en grand sur l'annonce
    const oldId = /\/items\/(\d+)/.exec(i.oldUrl ?? "")?.[1] ?? null;
    const hints = republishHints(a, oldId ? imports.get(oldId) : null);
    const small = kept.length > 0 && kept.every((p) => Math.max(p.width, p.height) <= 500);
    return {
      ...i,
      article: { id: a.id, ref: i.ref, title: i.title, description: proDescription(a), price: a.pricing?.askingPrice ?? 0, hints, photos: small ? [] : keys, photosStale: stale, photosSmall: small, issues: [] },
    };
  });
  return Response.json({ run: { ...run, items } }, { headers: { "Cache-Control": "no-store" } });
}

/** L'extension signale l'étape atteinte pour un article : { articleId, step, url?, error? }. */
export async function POST(req: Request) {
  await connection();
  const blocked = extGuard(req);
  if (blocked) return blocked;
  let b: { articleId?: unknown; step?: unknown; url?: unknown; error?: unknown; manual?: unknown };
  try {
    b = (await req.json()) as typeof b;
  } catch {
    return bad("Requête illisible.");
  }
  const step = STEPS.find((s) => s === b.step);
  if (!step) return bad("Étape inconnue.");
  try {
    const run = advanceRun(typeof b.articleId === "string" ? b.articleId : "", step, {
      url: typeof b.url === "string" ? b.url.slice(0, 300) : undefined,
      error: typeof b.error === "string" ? b.error : undefined,
      // « C'est publié » cliqué dans le panneau : adresse de la nouvelle annonce facultative
      manual: b.manual === true,
    });
    return Response.json({ ok: true, status: run.status });
  } catch (e) {
    if (e instanceof RunError) return bad(e.message, 409);
    throw e;
  }
}
