import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { peerOf } from "./store/access";
import { readSecrets } from "./secrets";

/**
 * Accès de l'extension Chrome d'assistance (onglet vinted.fr du même PC).
 * Deux conditions : la requête vient de ce PC, et elle porte le jeton créé dans Réglages › Extension Chrome.
 * L'extension lit les annonces prêtes et les réponses proposées ; elle ne peut ni publier ni envoyer
 * à votre place (ces clics restent les vôtres sur vinted.fr).
 */
const deny = (code: string, message: string, status: number) => Response.json({ error: { code, message, retryable: false } }, { status });
const sha = (v: string) => createHash("sha256").update(v).digest();

export function extGuard(req: Request): Response | null {
  const peer = peerOf(req);
  if (!peer.managed) return deny("storage_off", "Lancez REWEAR avec « npm run start ».", 503);
  if (!peer.local) return deny("local_only", "L'extension ne fonctionne que sur le PC où tourne REWEAR.", 403);
  const expected = readSecrets().extToken;
  if (!expected) return deny("no_token", "Aucun jeton d'extension : créez-le dans REWEAR › Réglages › IA et services.", 401);
  const got = /^Bearer\s+(.{10,200})$/.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  if (!got || !timingSafeEqual(sha(got), sha(expected))) return deny("bad_token", "Jeton d'extension refusé : recopiez-le depuis REWEAR.", 401);
  return null;
}
