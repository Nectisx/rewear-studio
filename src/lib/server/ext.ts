import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { peerOf } from "./store/access";
import { readSecrets, writeSecrets } from "./secrets";

/**
 * Accès de l'extension Chrome d'assistance (onglet vinted.fr du même PC).
 * Deux conditions : la requête vient de ce PC, et elle porte le jeton créé dans Réglages › Extension Chrome.
 * L'extension lit les annonces prêtes et les réponses proposées ; elle ne peut ni publier ni envoyer
 * à votre place (ces clics restent les vôtres sur vinted.fr).
 */
const deny = (code: string, message: string, status: number) => Response.json({ error: { code, message, retryable: false } }, { status });
const sha = (v: string) => createHash("sha256").update(v).digest();
export const extTokenHash = (v: string) => sha(v).toString("hex");
export const extTokenHint = (v: string) => `rwx_…${v.slice(-4)}`;

/** Empreinte du jeton en service ; un ancien jeton gardé en clair est converti au passage. */
function expectedHash(): Buffer | null {
  const s = readSecrets();
  if (s.extTokenHash) return Buffer.from(s.extTokenHash, "hex");
  if (!s.extToken) return null;
  const legacy = s.extToken;
  writeSecrets((cur) => {
    const next = { ...cur, extTokenHash: extTokenHash(legacy), extTokenHint: extTokenHint(legacy) };
    delete next.extToken;
    return next;
  });
  return sha(legacy);
}

export function extGuard(req: Request): Response | null {
  const peer = peerOf(req);
  if (!peer.managed) return deny("storage_off", "Lancez REWEAR avec « npm run start ».", 503);
  if (!peer.local) return deny("local_only", "L'extension ne fonctionne que sur le PC où tourne REWEAR.", 403);
  const expected = expectedHash();
  if (!expected) return deny("no_token", "Aucun jeton d'extension : créez-le dans REWEAR › Réglages › IA et services.", 401);
  const got = /^Bearer\s+(.{10,200})$/.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  if (!got || expected.length !== 32 || !timingSafeEqual(sha(got), expected)) return deny("bad_token", "Jeton d'extension refusé : recopiez-le depuis REWEAR.", 401);
  return null;
}

/** Version de l'échange avec l'extension : l'extension la compare à la sienne et prévient si l'une des deux est à mettre à jour. */
export const EXT_API_VERSION = 2;

/** Numéro d'annonce Vinted dans une adresse du type https://www.vinted.fr/items/1234567-short-bleu. */
export function vintedItemId(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const m = /^https:\/\/www\.vinted\.[a-z.]{2,6}\/items\/(\d{3,15})(?:[-/?#]|$)/.exec(url.trim());
  return m ? m[1] : null;
}
