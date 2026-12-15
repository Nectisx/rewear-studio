import { connection } from "next/server";
import { storeGuard } from "@/lib/server/store/access";
import { getConfig } from "@/lib/server/config";
import { maskKey, plausibleKey, readSecrets, writeSecrets } from "@/lib/server/secrets";
import type { AiSettingsInfo } from "@/lib/types";

const bad = (message: string, status = 400) => Response.json({ error: { code: "bad_request", message, retryable: false } }, { status });

function info(): AiSettingsInfo {
  const cfg = getConfig();
  const saved = readSecrets();
  return {
    anthropic: {
      configured: !!cfg.anthropic,
      source: cfg.keySource.anthropic,
      masked: maskKey(cfg.anthropic?.apiKey),
      analysisModel: cfg.anthropic?.analysisModel ?? null,
      writingModel: cfg.anthropic?.writingModel ?? null,
      savedInApp: !!saved.anthropicKey,
    },
    gemini: {
      configured: !!cfg.gemini,
      source: cfg.keySource.gemini,
      masked: maskKey(cfg.gemini?.apiKey),
      model: cfg.gemini?.model ?? null,
      savedInApp: !!saved.geminiKey,
      // Gemini sert quand aucune clé Claude n'est enregistrée
      active: !!cfg.gemini && !cfg.anthropic,
    },
    fal: {
      configured: !!cfg.fal,
      source: cfg.keySource.fal,
      masked: maskKey(cfg.fal?.apiKey),
      editModel: cfg.fal?.editEndpoint ?? null,
      savedInApp: !!saved.falKey,
    },
    cloudflare: {
      configured: !!cfg.cloudflare,
      source: cfg.keySource.cloudflare,
      masked: maskKey(cfg.cloudflare?.token),
      account: cfg.cloudflare ? `${cfg.cloudflare.accountId.slice(0, 4)}…${cfg.cloudflare.accountId.slice(-4)}` : null,
      editModel: cfg.cloudflare?.editModel ?? null,
      savedInApp: !!(saved.cfAccountId && saved.cfToken),
      active: cfg.dewrinkleProvider === "cloudflare",
    },
    local: cfg.local ? { model: cfg.local.label, license: cfg.local.license } : null,
    retouchProvider: cfg.retouchProvider,
  };
}

/** État de l'IA (clés masquées). Depuis le PC uniquement. */
export async function GET(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  return Response.json(info(), { headers: { "Cache-Control": "no-store" } });
}

/**
 * Enregistre ou efface une clé (anthropicKey, falKey, cloudflare = { accountId, token }). null efface la clé
 * enregistrée dans l'app (celle de .env.local, s'il y en a une, reprend alors la main). Depuis le PC uniquement.
 */
export async function PUT(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  let b: { anthropicKey?: string | null; geminiKey?: string | null; falKey?: string | null; cloudflare?: { accountId?: string; token?: string } | null };
  try {
    b = (await req.json()) as typeof b;
  } catch {
    return bad("Requête illisible.");
  }
  const patch: { anthropicKey?: string | undefined; geminiKey?: string | undefined; falKey?: string | undefined } = {};
  for (const k of ["anthropicKey", "geminiKey", "falKey"] as const) {
    if (!(k in b)) continue;
    if (b[k] === null) patch[k] = undefined;
    else {
      const v = plausibleKey(b[k]);
      if (!v) return bad("Clé invalide : collez-la telle quelle, sans espace.");
      if (k === "anthropicKey" && !v.startsWith("sk-ant-")) return bad("Ce n'est pas une clé Claude (elle commence par « sk-ant- »).");
      // Google AI Studio crée désormais des clés « AQ. » (nouveau format) ; les anciennes commencent par « AIza »
      if (k === "geminiKey" && !/^(AIza|AQ\.)/.test(v)) return bad("Ce n'est pas une clé Gemini : elle commence par « AQ. » (ou « AIza » pour les anciennes), créée sur aistudio.google.com.");
      patch[k] = v;
    }
  }
  // Cloudflare : identifiant de compte (32 caractères hexadécimaux) et jeton d'API, enregistrés ensemble
  let cf: { cfAccountId: string; cfToken: string } | null | undefined;
  if ("cloudflare" in b) {
    if (b.cloudflare === null) cf = null;
    else {
      const id = typeof b.cloudflare?.accountId === "string" ? b.cloudflare.accountId.trim() : "";
      const token = plausibleKey(b.cloudflare?.token);
      if (!/^[0-9a-f]{32}$/i.test(id)) return bad("Identifiant de compte Cloudflare invalide : 32 caractères (chiffres et lettres a à f), visible dans le tableau de bord.");
      if (!token) return bad("Jeton Cloudflare invalide : collez-le tel quel, sans espace.");
      cf = { cfAccountId: id, cfToken: token };
    }
  }
  writeSecrets((s) => {
    const next = { ...s };
    if (cf === null) {
      delete next.cfAccountId;
      delete next.cfToken;
    } else if (cf) Object.assign(next, cf);
    for (const [k, v] of Object.entries(patch) as ["anthropicKey" | "geminiKey" | "falKey", string | undefined][]) {
      if (v === undefined) delete next[k];
      else next[k] = v;
    }
    return next;
  });
  return Response.json(info());
}
