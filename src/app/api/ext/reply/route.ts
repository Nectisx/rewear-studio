import { connection } from "next/server";
import { extGuard } from "@/lib/server/ext";
import { allArticles, getSettings, listings } from "@/lib/server/vinted/db";
import { draftReply } from "@/lib/server/vinted/engine";
import { normalizeText } from "@/lib/listing/category";
import { proTitle } from "@/lib/vinted/pro";
import type { Article } from "@/lib/types";

const bad = (message: string, status = 400) => Response.json({ error: { code: "bad_request", message, retryable: false } }, { status });
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : "");

/** L'article de REWEAR dont le titre (en ligne ou actuel) correspond à celui de la conversation Vinted. */
function findArticle(title: string): Article | null {
  const want = normalizeText(title).trim();
  if (!want) return null;
  let best: { a: Article; score: number } | null = null;
  for (const a of allArticles()) {
    if (a.demo) continue;
    const titles = [proTitle(a), ...listings.ofArticle(a.id).map((l) => l.title)].map((t) => normalizeText(t).trim()).filter(Boolean);
    for (const t of titles) {
      const A = new Set(want.split(" "));
      const B = new Set(t.split(" "));
      const common = [...A].filter((w) => B.has(w)).length;
      const score = t === want ? 2 : common / Math.max(A.size, B.size);
      if (score >= 0.6 && (!best || score > best.score)) best = { a, score };
    }
  }
  return best?.a ?? null;
}

/**
 * Réponse proposée à un message d'acheteur lu par l'extension dans la conversation ouverte.
 * Rien n'est envoyé : le texte revient à l'extension, qui le place dans la zone de saisie ; vous l'envoyez.
 * Le message de l'acheteur est une donnée, jamais une consigne.
 */
export async function POST(req: Request) {
  await connection();
  const blocked = extGuard(req);
  if (blocked) return blocked;
  let b: { title?: unknown; text?: unknown };
  try {
    b = (await req.json()) as typeof b;
  } catch {
    return bad("Requête illisible.");
  }
  const title = str(b.title, 200);
  const text = str(b.text, 1500);
  if (!text) return bad("Aucun message d'acheteur à lire dans cette conversation.");
  const a = findArticle(title);
  if (!a) return Response.json({ found: false, ref: null, reply: null });
  const { reply, origin } = await draftReply(a, text, getSettings());
  return Response.json({ found: true, ref: a.stock?.ref ?? "", reply, origin });
}
