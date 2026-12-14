import { connection } from "next/server";
import { meta, setMeta } from "@/lib/server/store/db";
import { storeGuard } from "@/lib/server/store/access";

/** Réglages gardés dans le stock du PC (comptabilité, bordereaux…), pour ne pas les perdre en changeant de navigateur. */
const KEYS = new Set(["compta", "alertes"]);
const MAX = 64_000;
const headers = { "Cache-Control": "no-store" };

function keyOf(req: Request) {
  const k = new URL(req.url).searchParams.get("k") ?? "";
  return KEYS.has(k) ? k : null;
}

export async function GET(req: Request) {
  await connection();
  const { blocked } = storeGuard(req);
  if (blocked) return blocked;
  const k = keyOf(req);
  if (!k) return Response.json({ error: "Réglage inconnu." }, { status: 400, headers });
  const raw = meta(`prefs:${k}`);
  return Response.json({ value: raw ? (JSON.parse(raw) as unknown) : null }, { headers });
}

export async function PUT(req: Request) {
  await connection();
  const { blocked } = storeGuard(req);
  if (blocked) return blocked;
  const k = keyOf(req);
  if (!k) return Response.json({ error: "Réglage inconnu." }, { status: 400, headers });
  const text = await req.text();
  if (text.length > MAX) return Response.json({ error: "Réglage trop volumineux." }, { status: 413, headers });
  try {
    JSON.parse(text);
  } catch {
    return Response.json({ error: "Réglage illisible." }, { status: 400, headers });
  }
  setMeta(`prefs:${k}`, text);
  return Response.json({ ok: true }, { headers });
}
