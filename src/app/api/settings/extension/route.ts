import { connection } from "next/server";
import { randomBytes } from "node:crypto";
import { storeGuard } from "@/lib/server/store/access";
import path from "node:path";
import { existsSync } from "node:fs";
import { readSecrets, writeSecrets } from "@/lib/server/secrets";
import { extTokenHash, extTokenHint } from "@/lib/server/ext";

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
  const s = readSecrets();
  const masked = s.extTokenHint ?? (s.extToken ? extTokenHint(s.extToken) : null);
  return Response.json({ configured: !!(s.extTokenHash || s.extToken), masked, folder: folder() });
}

export async function POST(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  const token = `rwx_${randomBytes(24).toString("base64url")}`;
  // seule l'empreinte est gardée : le jeton en clair n'est montré qu'une fois, ici
  writeSecrets((cur) => {
    const next = { ...cur, extTokenHash: extTokenHash(token), extTokenHint: extTokenHint(token) };
    delete next.extToken;
    return next;
  });
  return Response.json({ configured: true, masked: extTokenHint(token), token, folder: folder() });
}

export async function DELETE(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  writeSecrets((cur) => {
    const next = { ...cur };
    delete next.extToken;
    delete next.extTokenHash;
    delete next.extTokenHint;
    return next;
  });
  return Response.json({ configured: false, masked: null, folder: folder() });
}
