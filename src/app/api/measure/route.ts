import { z } from "zod";
import { getConfig } from "@/lib/server/config";
import { apiError, claimRequest, errorResponse, guard, releaseRequest, withSlot } from "@/lib/server/http";
import { searchMeasures } from "@/lib/server/measure";
import { missingKey } from "@/lib/keys-help";

export const maxDuration = 180;

const s = (max: number) => z.string().max(max).optional();
const Body = z.object({
  requestId: z.string().min(8).max(80),
  q: z.object({ type: z.string().min(1).max(80), marque: z.string().min(1).max(80), taille: z.string().min(1).max(40), couleur: s(60), coupe: s(60), rayon: s(20), details: s(300), titre: s(120) }),
});

/** Mesures du vêtement trouvées en ligne (fiche du modèle, sinon guide des tailles de la marque). */
export async function POST(req: Request) {
  const cfg = getConfig();
  if (!cfg.anthropic) return apiError("not_configured", missingKey("claude", "Recherche des mesures"), 503);
  const blocked = guard(req, { bucket: "measure", perMinute: cfg.limits.analyzePerMinute, maxBytes: 8_000 });
  if (blocked) return blocked;
  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch {
    return apiError("bad_request", "Requête de mesures invalide.", 400);
  }
  if (!claimRequest(body.requestId)) return apiError("duplicate", "Recherche déjà en cours.", 409);
  try {
    const a = cfg.anthropic;
    const r = await withSlot("measure", 2, () => searchMeasures({ apiKey: a.apiKey, baseURL: a.baseURL, model: a.measureModel, q: body.q }));
    return Response.json({ result: r.answer, searches: r.searches, model: a.measureModel });
  } catch (e) {
    return errorResponse(e);
  } finally {
    releaseRequest(body.requestId);
  }
}
