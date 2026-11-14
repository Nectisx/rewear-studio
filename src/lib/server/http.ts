import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getConfig } from "./config";
import { deviceOf, peerOf } from "./store/access";
import { storageEnabled } from "./store/db";

export class ProviderError extends Error {
  constructor(
    message: string,
    public code: string,
    public status = 502,
    public retryable = false,
  ) {
    super(message);
  }
}

export function apiError(code: string, message: string, status: number, retryable = false, headers?: HeadersInit) {
  return Response.json({ error: { code, message, retryable } }, { status, headers });
}

export function errorResponse(err: unknown) {
  if (err instanceof ProviderError) return apiError(err.code, err.message, err.status, err.retryable);
  console.error("[rewear] erreur inattendue", err);
  return apiError("internal", "Erreur interne du serveur. Réessayez dans un instant.", 500, true);
}

// ---------------------------------------------------------------------------
// Code d'accès (optionnel) : protège les crédits IA d'un déploiement public.
// ---------------------------------------------------------------------------

export const ACCESS_COOKIE = "rw_access";

export function accessToken(code: string, secret: string) {
  return createHmac("sha256", secret || code).update(`rewear-access:${code}`).digest("hex");
}

function readCookie(req: Request, name: string) {
  const header = req.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

export function hasAccess(req: Request) {
  const cfg = getConfig();
  if (!cfg.accessCode) return true;
  const got = readCookie(req, ACCESS_COOKIE);
  if (!got) return false;
  const expected = accessToken(cfg.accessCode, cfg.accessSecret);
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------------
// Limites de fréquence (fenêtre glissante, mémoire de l'instance)
// ---------------------------------------------------------------------------

const hits = new Map<string, number[]>();

function clientIp(req: Request) {
  const peer = req.headers.get("x-rewear-peer");
  if (peer) return peer;
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "local";
}

function rateLimited(bucket: string, req: Request, perMinute: number) {
  const key = `${bucket}:${clientIp(req)}`;
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= perMinute) {
    hits.set(key, list);
    return Math.ceil((60_000 - (now - list[0])) / 1000);
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < 60_000)) hits.delete(k);
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Concurrence par instance
// ---------------------------------------------------------------------------

const active = new Map<string, number>();
const waiters = new Map<string, (() => void)[]>();

export async function withSlot<T>(bucket: string, max: number, fn: () => Promise<T>): Promise<T> {
  const start = Date.now();
  while ((active.get(bucket) ?? 0) >= max) {
    if (Date.now() - start > 20_000) {
      throw new ProviderError("Le service est très sollicité. Réessayez dans un instant.", "busy", 503, true);
    }
    await new Promise<void>((resolve) => {
      const list = waiters.get(bucket) ?? [];
      list.push(resolve);
      waiters.set(bucket, list);
      setTimeout(resolve, 1000);
    });
  }
  active.set(bucket, (active.get(bucket) ?? 0) + 1);
  try {
    return await fn();
  } finally {
    active.set(bucket, Math.max(0, (active.get(bucket) ?? 1) - 1));
    waiters.get(bucket)?.shift()?.();
  }
}

// ---------------------------------------------------------------------------
// Anti-doublon : un même identifiant de requête ne peut pas être traité deux fois en parallèle.
// ---------------------------------------------------------------------------

const inflight = new Map<string, number>();

export function claimRequest(id: string | null | undefined): boolean {
  if (!id) return true;
  const now = Date.now();
  for (const [k, t] of inflight) if (now - t > 180_000) inflight.delete(k);
  if (inflight.has(id)) return false;
  inflight.set(id, now);
  return true;
}

export function releaseRequest(id: string | null | undefined) {
  if (id) inflight.delete(id);
}

// ---------------------------------------------------------------------------
// Garde commune à toutes les routes IA
// ---------------------------------------------------------------------------

export function guard(req: Request, opts: { bucket: string; perMinute: number; maxBytes: number }): Response | null {
  const origin = req.headers.get("origin");
  if (origin) {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    try {
      if (host && new URL(origin).host !== host) {
        return apiError("origin", "Requête refusée (origine inconnue).", 403);
      }
    } catch {
      return apiError("origin", "Requête refusée (origine invalide).", 403);
    }
  }
  if (!hasAccess(req)) {
    return apiError("access", "Code d'accès requis pour utiliser l'IA sur ce déploiement.", 401);
  }
  // sur le réseau local, seuls ce PC et les appareils appairés peuvent dépenser les crédits IA
  const peer = peerOf(req);
  if (peer.managed && !peer.local && storageEnabled() && !deviceOf(req)) {
    return apiError("pair_required", "Cet appareil n'est pas appairé. Scannez le QR code affiché sur le PC.", 401);
  }
  const length = Number(req.headers.get("content-length") ?? "0");
  if (length > opts.maxBytes) {
    return apiError("too_large", `Requête trop volumineuse (max ${(opts.maxBytes / 1024 / 1024).toFixed(1)} Mo).`, 413);
  }
  const wait = rateLimited(opts.bucket, req, opts.perMinute);
  if (wait > 0) {
    return apiError("rate_limited", `Trop de demandes. Réessayez dans ${wait} s.`, 429, true, { "Retry-After": String(wait) });
  }
  return null;
}

export function sniffImage(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  )
    return "image/webp";
  return null;
}

/** Erreurs HTTP d'un fournisseur → message clair en français. */
export function providerHttpError(provider: string, envVar: string, status: number, detail?: string): ProviderError {
  const d = detail ? ` (${detail.slice(0, 160)})` : "";
  if (status === 401 || status === 403)
    return new ProviderError(`Clé API refusée par ${provider}. Vérifiez la variable ${envVar}.`, "provider_auth", 502, false);
  if (status === 402) return new ProviderError(`Crédits ${provider} épuisés ou abonnement requis.`, "provider_credits", 502, false);
  if (status === 413) return new ProviderError(`Image trop lourde pour ${provider}.`, "provider_too_large", 502, false);
  if (status === 429) return new ProviderError(`${provider} limite le nombre de requêtes. Réessayez dans un instant.`, "provider_rate", 503, true);
  if (status >= 500) return new ProviderError(`${provider} est indisponible pour le moment.`, "provider_down", 503, true);
  return new ProviderError(`${provider} a refusé l'image${d}.`, "provider_rejected", 502, false);
}

export async function fetchWithTimeout(url: string, init: RequestInit, ms: number, provider: string) {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new ProviderError(
      timeout ? `${provider} n'a pas répondu à temps.` : `${provider} est injoignable.`,
      timeout ? "provider_timeout" : "provider_unreachable",
      503,
      true,
    );
  }
}
