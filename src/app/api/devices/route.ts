import { connection } from "next/server";
import { DEVICE_COOKIE, listDevices, revokeDevice, storeGuard } from "@/lib/server/store/access";

/** Appareils appairés (liste visible depuis le PC). */
export async function GET(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  return Response.json({ devices: listDevices() }, { headers: { "Cache-Control": "no-store" } });
}

/** Retire un appareil. Le PC peut retirer n'importe lequel ; un appareil peut se retirer lui-même. */
export async function DELETE(req: Request) {
  await connection();
  const { who, blocked } = storeGuard(req);
  if (blocked) return blocked;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (who.kind === "device" && who.device.id !== id)
    return Response.json({ error: { code: "local_only", message: "Seul le PC peut retirer un autre appareil.", retryable: false } }, { status: 403 });
  revokeDevice(id);
  const res = Response.json({ ok: true });
  if (who.kind === "device") res.headers.append("Set-Cookie", `${DEVICE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  return res;
}
