import { connection } from "next/server";
import { countRecords, dataDir, storageEnabled, usage } from "@/lib/server/store/db";
import { whoIs } from "@/lib/server/store/access";

/** État du stockage sur le PC, vu par l'appareil qui interroge. */
export async function GET(req: Request) {
  await connection();
  const headers = { "Cache-Control": "no-store" };
  if (!storageEnabled()) return Response.json({ enabled: false, reason: "disabled" }, { headers });
  const who = whoIs(req);
  if (who.kind === "unmanaged") return Response.json({ enabled: false, reason: "unmanaged" }, { headers });
  if (who.kind === "stranger") return Response.json({ enabled: true, authorized: false }, { headers });
  try {
    return Response.json(
      {
        enabled: true,
        authorized: true,
        local: who.kind === "local",
        device: who.kind === "device" ? { id: who.device.id, name: who.device.name } : null,
        counts: countRecords(),
        usage: usage(),
        dataDir: who.kind === "local" ? dataDir() : null,
      },
      { headers },
    );
  } catch (e) {
    console.error("[rewear] stockage PC indisponible", e);
    return Response.json({ enabled: false, reason: "error", message: "Base de données du PC illisible ou dossier inaccessible." }, { headers });
  }
}
