import "server-only";
import { networkInterfaces } from "node:os";
import { hashToken, randomToken, store } from "./db";

/**
 * Qui parle au serveur ?
 * - ce PC (adresse locale) : accès complet ;
 * - un appareil appairé par QR code (cookie d'appareil) : accès à ses photos et au stock ;
 * - tout autre appareil du réseau : refusé.
 * L'adresse vient de server.mjs (en-tête réécrit à chaque requête, impossible à falsifier par le client).
 * Sans server.mjs (ex. « next start »), l'origine est inconnue : le stockage sur le PC est désactivé
 * et l'app garde ses données dans le navigateur.
 */

export const DEVICE_COOKIE = "rw_device";
const LOCAL = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

export type Peer = { managed: false } | { managed: true; address: string; local: boolean };

export function peerOf(req: Request): Peer {
  const h = req.headers.get("x-rewear-peer");
  if (h === null) {
    // serveur de développement : on fait confiance au poste du développeur
    if (process.env.NODE_ENV === "development") return { managed: true, address: "dev", local: true };
    return { managed: false };
  }
  return { managed: true, address: h, local: LOCAL.has(h) };
}

function readCookie(req: Request, name: string) {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

export interface Device {
  id: string;
  name: string;
  createdAt: number;
  lastSeen: number;
}

export function deviceOf(req: Request): Device | null {
  const token = readCookie(req, DEVICE_COOKIE);
  if (!token || token.length > 200) return null;
  const db = store();
  const row = db.prepare("SELECT id, name, created_at, last_seen FROM devices WHERE token_hash = ?").get(hashToken(token)) as
    | { id: string; name: string; created_at: number; last_seen: number }
    | undefined;
  if (!row) return null;
  const now = Date.now();
  if (now - Number(row.last_seen) > 60_000) db.prepare("UPDATE devices SET last_seen = ? WHERE id = ?").run(now, row.id);
  return { id: row.id, name: row.name, createdAt: Number(row.created_at), lastSeen: now };
}

export type Who = { kind: "local" } | { kind: "device"; device: Device } | { kind: "unmanaged" } | { kind: "stranger" };

export function whoIs(req: Request): Who {
  const p = peerOf(req);
  if (!p.managed) return { kind: "unmanaged" };
  if (p.local) return { kind: "local" };
  const device = deviceOf(req);
  return device ? { kind: "device", device } : { kind: "stranger" };
}

function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}

const deny = (code: string, message: string, status: number) => Response.json({ error: { code, message, retryable: false } }, { status });

/** Garde des routes de stockage. « localOnly » : réservé à ce PC (appairage, suppression totale…). */
export function storeGuard(req: Request, opts: { localOnly?: boolean } = {}): { who: Who; blocked: Response | null } {
  const who = whoIs(req);
  if (!sameOrigin(req)) return { who, blocked: deny("origin", "Requête refusée (origine inconnue).", 403) };
  if (who.kind === "unmanaged")
    return { who, blocked: deny("storage_off", "Stockage sur le PC indisponible : lancez l'app avec « npm run start ».", 503) };
  if (who.kind === "stranger")
    return { who, blocked: deny("pair_required", "Cet appareil n'est pas appairé. Scannez le QR code affiché sur le PC.", 401) };
  if (opts.localOnly && who.kind !== "local")
    return { who, blocked: deny("local_only", "Action possible uniquement depuis le PC où tourne l'app.", 403) };
  return { who, blocked: null };
}

// ---------------------------------------------------------------------------
// Appairage par QR code
// ---------------------------------------------------------------------------

const PAIR_TTL = 10 * 60_000;
const g = globalThis as unknown as { __rewearPair?: Map<string, number> };
const codes = (g.__rewearPair ??= new Map<string, number>());

export function newPairCode() {
  const now = Date.now();
  for (const [c, exp] of codes) if (exp < now) codes.delete(c);
  const code = randomToken(18);
  codes.set(code, now + PAIR_TTL);
  return { code, expiresAt: now + PAIR_TTL };
}

/** Consomme un code (usage unique) et enregistre l'appareil. Renvoie le jeton à mettre en cookie. */
export function claimPairCode(code: string, userAgent: string): { token: string; device: Device } | null {
  const exp = codes.get(code);
  if (!exp || exp < Date.now()) {
    codes.delete(code);
    return null;
  }
  codes.delete(code);
  const token = randomToken(32);
  const now = Date.now();
  const device: Device = { id: `d_${randomToken(9)}`, name: deviceName(userAgent), createdAt: now, lastSeen: now };
  store()
    .prepare("INSERT INTO devices (id, name, token_hash, created_at, last_seen) VALUES (?, ?, ?, ?, ?)")
    .run(device.id, device.name, hashToken(token), now, now);
  return { token, device };
}

function deviceName(ua: string) {
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? "Téléphone Android" : "Tablette Android";
  if (/Windows/i.test(ua)) return "PC Windows";
  if (/Macintosh/i.test(ua)) return "Mac";
  return "Appareil";
}

export function listDevices(): Device[] {
  return (store().prepare("SELECT id, name, created_at, last_seen FROM devices ORDER BY created_at DESC").all() as {
    id: string;
    name: string;
    created_at: number;
    last_seen: number;
  }[]).map((r) => ({ id: r.id, name: r.name, createdAt: Number(r.created_at), lastSeen: Number(r.last_seen) }));
}

export function revokeDevice(id: string) {
  store().prepare("DELETE FROM devices WHERE id = ?").run(id);
}

/** Adresses du PC sur le réseau local (pour le QR code). Les réseaux privés passent en premier. */
export function lanAddresses(): string[] {
  const all = Object.values(networkInterfaces())
    .flat()
    .filter((n): n is NonNullable<typeof n> => !!n && n.family === "IPv4" && !n.internal)
    .map((n) => n.address);
  const priv = (a: string) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a);
  return [...all.filter(priv), ...all.filter((a) => !priv(a))];
}
