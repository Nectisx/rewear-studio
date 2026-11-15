import { connection } from "next/server";
import { extGuard } from "@/lib/server/ext";
import { allArticles, getSettings, listings } from "@/lib/server/vinted/db";
import { draftReply } from "@/lib/server/vinted/engine";
import { normalizeText } from "@/lib/listing/category";
import { proTitle } from "@/lib/vinted/pro";
import type { Article } from "@/lib/types";

const bad = (message: string, status = 400) => Response.json({ error: { code: "bad_request", message, retryable: false } }, { status });
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : "");

/** L'article dont l'annonce, notée au moment de « C'est publié », porte ce numéro Vinted. */
function byItemId(itemId: string): Article | null {
  const want = `/items/${itemId}`;
  for (const a of allArticles()) {
    if (a.demo) continue;
    if (listings.ofArticle(a.id).some((l) => l.url && (l.url.includes(`${want}-`) || l.url.endsWith(want)))) return a;
  }
  return null;
}

/**
 * En secours, l'article dont le titre (en ligne ou actuel) correspond à celui de la conversation Vinted.
 * Seulement s'il est seul à correspondre : avec plusieurs « Short Nike noir – Taille M », on ne devine pas.
 */
function byTitle(title: string): { article: Article | null; ambiguous: boolean } {
  const want = normalizeText(title).trim();
  if (!want) return { article: null, ambiguous: false };
  const A = new Set(want.split(" "));
  const scores = new Map<string, { a: Article; score: number }>();
  for (const a of allArticles()) {
    if (a.demo) continue;
    const titles = [proTitle(a), ...listings.ofArticle(a.id).map((l) => l.title)].map((t) => normalizeText(t).trim()).filter(Boolean);
    for (const t of titles) {
      const B = new Set(t.split(" "));
      const common = [...A].filter((w) => B.has(w)).length;
      const score = t === want ? 2 : common / Math.max(A.size, B.size);
      if (score >= 0.6 && score > (scores.get(a.id)?.score ?? 0)) scores.set(a.id, { a, score });
    }
  }
  const ranked = [...scores.values()].sort((x, y) => y.score - x.score);
  if (!ranked.length) return { article: null, ambiguous: false };
  if (ranked.length > 1 && ranked[1].score >= ranked[0].score) return { article: null, ambiguous: true };
  return { article: ranked[0].a, ambiguous: false };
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
  let b: { title?: unknown; text?: unknown; itemId?: unknown };
  try {
    b = (await req.json()) as typeof b;
  } catch {
    return bad("Requête illisible.");
  }
  const title = str(b.title, 200);
  const text = str(b.text, 1500);
  if (!text) return bad("Aucun message d'acheteur à lire dans cette conversation.");
  const itemId = typeof b.itemId === "string" && /^\d{3,15}$/.test(b.itemId) ? b.itemId : null;
  const fromItem = itemId ? byItemId(itemId) : null;
  const fallback = fromItem ? null : byTitle(title);
  const a = fromItem ?? fallback?.article ?? null;
  if (!a) return Response.json({ found: false, ambiguous: !!fallback?.ambiguous, ref: null, reply: null });
  const { reply, origin } = await draftReply(a, text, getSettings());
  // « matched » : comment l'article a été retrouvé, affiché dans le panneau pour que vous puissiez vérifier
  return Response.json({ found: true, ref: a.stock?.ref ?? "", title: proTitle(a), matched: fromItem ? "numero" : "titre", reply, origin });
}
