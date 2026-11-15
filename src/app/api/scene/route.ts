import { z } from "zod";
import { getConfig } from "@/lib/server/config";
import { apiError, claimRequest, errorResponse, guard, releaseRequest, withSlot } from "@/lib/server/http";
import { falSceneSubmit } from "@/lib/server/segment/fal";
import { scenePrompt } from "@/lib/server/prompts";
import { SCENE_CATALOG } from "@/lib/constants";
import { missingKey } from "@/lib/keys-help";

export const maxDuration = 60;

const Body = z.object({
  requestId: z.string().min(8).max(80),
  catalogId: z.string().max(40).optional(),
  description: z.string().max(300).optional(),
  ratio: z.number().min(0.2).max(5).optional(),
});

/** Génère une scène réaliste (fond seul, sans vêtement). Renvoie 202 + { job }. */
export async function POST(req: Request) {
  const cfg = getConfig();
  if (!cfg.fal) return apiError("not_configured", missingKey("fal", "Scènes IA"), 503);
  const blocked = guard(req, { bucket: "scene", perMinute: cfg.limits.scenePerMinute, maxBytes: 8_000 });
  if (blocked) return blocked;

  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch {
    return apiError("bad_request", "Requête de scène invalide.", 400);
  }

  let description: string;
  if (body.catalogId && body.catalogId !== "perso") {
    const item = SCENE_CATALOG.find((s) => s.id === body.catalogId);
    if (!item) return apiError("bad_request", "Scène inconnue.", 400);
    description = item.prompt;
  } else {
    // Description libre de l'utilisateur, nettoyée puis insérée dans un gabarit qui impose « fond seul ».
    description = (body.description ?? "").replace(/[\u0000-\u001f<>{}]/g, " ").replace(/\s+/g, " ").trim();
    if (description.length < 3) return apiError("bad_request", "Décrivez la scène en quelques mots.", 400);
  }

  if (!claimRequest(body.requestId)) return apiError("duplicate", "Scène déjà en cours de génération.", 409);
  try {
    const fal = cfg.fal;
    const job = await withSlot("scene", 2, () => falSceneSubmit(fal, scenePrompt(description), body.ratio ?? 0.75));
    return Response.json({ job, provider: "fal", model: fal.sceneEndpoint }, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  } finally {
    releaseRequest(body.requestId);
  }
}
