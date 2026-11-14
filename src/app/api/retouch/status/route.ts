import { connection } from "next/server";
import { getConfig } from "@/lib/server/config";
import { apiError, errorResponse, guard } from "@/lib/server/http";
import { falPoll } from "@/lib/server/segment/fal";

export const maxDuration = 60;

/** Suivi d'une tâche asynchrone fal.ai : détourage, repassage ou scène. Renvoie l'image une fois prête. */
export async function GET(req: Request) {
  await connection();
  const cfg = getConfig();
  if (!cfg.fal) return apiError("not_configured", "Fournisseur asynchrone non configuré (FAL_KEY).", 503);
  const blocked = guard(req, { bucket: "retouch-status", perMinute: 240, maxBytes: 1024 });
  if (blocked) return blocked;

  const token = new URL(req.url).searchParams.get("job");
  if (!token || token.length > 2000) return apiError("bad_request", "Identifiant de tâche manquant.", 400);

  try {
    const r = await falPoll(cfg.fal, token);
    if (r.state === "pending") {
      return Response.json({ status: r.running ? "running" : "queued", position: r.position }, { headers: { "Cache-Control": "no-store" } });
    }
    return new Response(Buffer.from(r.mask), {
      status: 200,
      headers: { "Content-Type": r.contentType, "X-Provider": "fal", "Cache-Control": "no-store" },
    });
  } catch (e) {
    return errorResponse(e);
  }
}
