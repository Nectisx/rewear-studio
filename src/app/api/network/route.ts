import { connection } from "next/server";
import { storeGuard } from "@/lib/server/store/access";
import { networkStatus, setLanAccess } from "@/lib/server/network";

/** Accès depuis le Wi-Fi : état (et bascule) réservés à ce PC. */
export async function GET(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  return Response.json({ status: networkStatus() }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  let on: unknown;
  try {
    on = ((await req.json()) as { lan?: unknown }).lan;
  } catch {
    on = undefined;
  }
  if (typeof on !== "boolean") return Response.json({ error: { code: "bad_request", message: "Réglage invalide.", retryable: false } }, { status: 400 });
  return Response.json({ status: setLanAccess(on) });
}
