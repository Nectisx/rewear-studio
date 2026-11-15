import { connection } from "next/server";
import { storeGuard } from "@/lib/server/store/access";
import { backupState, restoreBackup, runBackup, setBackupDir } from "@/lib/server/backup";

const fail = (message: string, status = 400) => Response.json({ error: { code: "backup", message, retryable: false } }, { status });

/** Sauvegardes du stock : état, sauvegarde immédiate, dossier, restauration. Uniquement depuis ce PC. */
export async function GET(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  return Response.json(backupState(), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  let b: { action?: unknown; id?: unknown; dir?: unknown };
  try {
    b = (await req.json()) as typeof b;
  } catch {
    return fail("Requête illisible.");
  }
  try {
    if (b.action === "run") {
      const r = runBackup();
      return Response.json({ ...backupState(), done: r });
    }
    if (b.action === "dir" && typeof b.dir === "string") return Response.json(setBackupDir(b.dir.slice(0, 400)));
    if (b.action === "restore" && typeof b.id === "string") {
      const r = restoreBackup(b.id);
      return Response.json({ ...backupState(), restored: r });
    }
    return fail("Action inconnue.");
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Sauvegarde impossible.", 500);
  }
}
