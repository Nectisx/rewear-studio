import { connection } from "next/server";
import { claimPairCode, DEVICE_COOKIE, peerOf } from "@/lib/server/store/access";
import { storageEnabled } from "@/lib/server/store/db";

const tries = new Map<string, number[]>();

function redirect(req: Request, to: string, cookie?: string) {
  const headers = new Headers({ Location: new URL(to, req.url).pathname + new URL(to, req.url).search, "Cache-Control": "no-store" });
  if (cookie) headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 303, headers });
}

/** Ouvert par le téléphone après le scan du QR code : enregistre l'appareil et pose son cookie. */
export async function GET(req: Request) {
  await connection();
  const peer = peerOf(req);
  if (!peer.managed || !storageEnabled()) return redirect(req, "/connexion?erreur=serveur");
  if (peer.local) return redirect(req, "/");
  const now = Date.now();
  const list = (tries.get(peer.address) ?? []).filter((t) => now - t < 10 * 60_000);
  if (list.length >= 20) return redirect(req, "/connexion?erreur=essais");
  list.push(now);
  tries.set(peer.address, list);

  const code = new URL(req.url).searchParams.get("c") ?? "";
  const claimed = code.length <= 64 ? claimPairCode(code, req.headers.get("user-agent") ?? "") : null;
  if (!claimed) return redirect(req, "/connexion?erreur=code");
  const cookie = `${DEVICE_COOKIE}=${claimed.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 365}`;
  return redirect(req, "/envoi", cookie);
}
