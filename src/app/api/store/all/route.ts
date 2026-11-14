import { connection } from "next/server";
import { allRecords, wipeStore } from "@/lib/server/store/db";
import { storeGuard } from "@/lib/server/store/access";

/** Charge tout le stock (articles, photos, préréglages, décors). */
export async function GET(req: Request) {
  await connection();
  const { blocked } = storeGuard(req);
  if (blocked) return blocked;
  return Response.json(allRecords(), { headers: { "Cache-Control": "no-store" } });
}

/** « Supprimer toutes mes données » : base et fichiers du PC. Uniquement depuis le PC. */
export async function DELETE(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  wipeStore();
  return Response.json({ ok: true });
}
