import { connection } from "next/server";
import { randomBytes } from "node:crypto";
import { storeGuard } from "@/lib/server/store/access";
import path from "node:path";
import { existsSync } from "node:fs";
import { maskKey, readSecrets, writeSecrets } from "@/lib/server/secrets";

/** Dossier de l'extension à charger dans Chrome (« Charger l'extension non empaquetée »). */
function folder() {
  const dir = path.join(/* turbopackIgnore: true */ process.cwd(), "extension");
  return existsSync(path.join(dir, "manifest.json")) ? dir : null;
}

/** Jeton de l'extension Chrome (depuis le PC uniquement). Il n'est montré en clair qu'une fois, à sa création. */
export async function GET(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  const t = readSecrets().extToken;
  return Response.json({ configured: !!t, masked: t ? maskKey(t) : null, folder: folder() });
}

export async function POST(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  const token = `rwx_${randomBytes(24).toString("base64url")}`;
  writeSecrets((cur) => ({ ...cur, extToken: token }));
  return Response.json({ configured: true, masked: maskKey(token), token, folder: folder() });
}

export async function DELETE(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  writeSecrets((cur) => {
    const next = { ...cur };
    delete next.extToken;
    return next;
  });
  return Response.json({ configured: false, masked: null, folder: folder() });
}
