import { getConfig } from "@/lib/server/config";
import { apiError, claimRequest, errorResponse, guard, releaseRequest, sniffImage, withSlot } from "@/lib/server/http";
import { falEditSubmit } from "@/lib/server/segment/fal";
import { DEWRINKLE_PROMPT } from "@/lib/server/prompts";
import { missingKey } from "@/lib/keys-help";

export const maxDuration = 60;

const MAX_BYTES = 4_300_000;

/**
 * Repassage IA (retrait des plis). Modèle génératif : le navigateur compare ensuite
 * le résultat à l'original et l'utilisateur doit le valider avant l'export.
 * Renvoie 202 + { job } ; le suivi passe par /api/retouch/status.
 */
export async function POST(req: Request) {
  const cfg = getConfig();
  if (!cfg.fal) return apiError("not_configured", missingKey("fal", "Repassage IA"), 503);
  const blocked = guard(req, { bucket: "dewrinkle", perMinute: cfg.limits.dewrinklePerMinute, maxBytes: MAX_BYTES });
  if (blocked) return blocked;

  let image: File;
  let requestId: string | null = null;
  let ratio = 0.75;
  try {
    const form = await req.formData();
    const f = form.get("image");
    requestId = typeof form.get("requestId") === "string" ? (form.get("requestId") as string) : null;
    const r = Number(form.get("ratio"));
    if (Number.isFinite(r) && r > 0.2 && r < 5) ratio = r;
    if (!(f instanceof File)) return apiError("bad_request", "Aucune image reçue.", 400);
    image = f;
  } catch {
    return apiError("bad_request", "Requête de repassage invalide.", 400);
  }
  if (image.size > MAX_BYTES) return apiError("too_large", "Image trop lourde (max 4 Mo après préparation).", 413);
  const mime = sniffImage(new Uint8Array(await image.slice(0, 16).arrayBuffer()));
  if (!mime) return apiError("bad_image", "Format d'image non pris en charge (JPEG, PNG ou WebP).", 415);

  if (!claimRequest(requestId)) return apiError("duplicate", "Cette photo est déjà en cours de repassage.", 409);
  try {
    const fal = cfg.fal;
    const job = await withSlot("dewrinkle", cfg.limits.retouchConcurrency, () => falEditSubmit(fal, image, mime, ratio, DEWRINKLE_PROMPT));
    return Response.json({ job, provider: "fal", model: fal.editEndpoint }, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  } finally {
    releaseRequest(requestId);
  }
}
