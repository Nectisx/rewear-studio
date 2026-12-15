import "server-only";
import { chmodSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";

/**
 * Clés saisies dans l'app (page Réglages › IA, compte Vinted Pro). Elles restent sur le PC, dans
 * data/cles.json (droits restreints), ne sont jamais renvoyées au navigateur (seulement masquées) et
 * passent avant celles de .env.local.
 */

export interface Secrets {
  anthropicKey?: string;
  /** Google AI Studio (Gemini), gratuit. */
  geminiKey?: string;
  falKey?: string;
  /** Cloudflare Workers AI (repassage gratuit) : identifiant de compte et jeton d'API « Workers AI ». */
  cfAccountId?: string;
  cfToken?: string;
  /** Jetons Vinted Pro Integrations (« clé d'accès,clé de signature »), par environnement. */
  vpi?: { production?: string; sandbox?: string };
  /**
   * Jeton de l'extension Chrome d'assistance (créé dans Réglages, collé dans l'extension) : seule son
   * empreinte SHA-256 est gardée, avec ses 4 derniers caractères pour le reconnaître. `extToken` (en clair)
   * vient d'une version précédente : il est converti en empreinte à la première utilisation.
   */
  extTokenHash?: string;
  extTokenHint?: string;
  extToken?: string;
  /** Signe les liens publics temporaires des photos envoyées à Vinted. */
  linkSecret?: string;
}

function dir() {
  const fromEnv = process.env.REWEAR_DATA_DIR?.trim();
  return path.resolve(fromEnv || path.join(/* turbopackIgnore: true */ process.cwd(), "data"));
}
const file = () => path.join(dir(), "cles.json");

let cache: { path: string; mtime: number; value: Secrets } | null = null;

export function readSecrets(): Secrets {
  const p = file();
  try {
    const st = statSync(p);
    if (cache && cache.path === p && cache.mtime === st.mtimeMs) return cache.value;
    const value = JSON.parse(readFileSync(p, "utf8")) as Secrets;
    cache = { path: p, mtime: st.mtimeMs, value };
    return value;
  } catch {
    return {};
  }
}

export function writeSecrets(update: (s: Secrets) => Secrets): Secrets {
  const next = update({ ...readSecrets() });
  mkdirSync(dir(), { recursive: true });
  const p = file();
  const tmp = `${p}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2), { mode: 0o600 });
  renameSync(tmp, p);
  try {
    chmodSync(p, 0o600);
  } catch {
    // Windows : les droits suivent ceux du dossier de l'utilisateur
  }
  cache = null;
  return next;
}

/** « sk-a…9f3c » : assez pour reconnaître une clé, jamais assez pour l'utiliser. */
export function maskKey(k: string | undefined | null) {
  if (!k) return null;
  const t = k.trim();
  return t.length <= 10 ? "••••" : `${t.slice(0, 4)}…${t.slice(-4)}`;
}

export function linkSecret(): string {
  const s = readSecrets();
  if (s.linkSecret) return s.linkSecret;
  const v = randomBytes(32).toString("base64url");
  writeSecrets((x) => ({ ...x, linkSecret: x.linkSecret ?? v }));
  return readSecrets().linkSecret ?? v;
}

/** Une clé plausible : sans espace, ni trop courte ni trop longue. */
export function plausibleKey(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (t.length < 8 || t.length > 400 || /\s/.test(t)) return null;
  return t;
}
