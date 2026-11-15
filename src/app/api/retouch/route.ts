import { getConfig } from "@/lib/server/config";
import { apiError, claimRequest, errorResponse, guard, releaseRequest, sniffImage, withSlot } from "@/lib/server/http";
import { photoroomMask } from "@/lib/server/segment/photoroom";
import { falSubmit } from "@/lib/server/segment/fal";
import { localMask } from "@/lib/server/segment/local";

export const maxDuration = 90;

const MAX_BYTES = 4_300_000;

/**
 * Détourage d'une photo. Renvoie :
 * - 200 + PNG (masque en niveaux de gris) pour un fournisseur synchrone (Photoroom) ;
 * - 202 + { job } pour un fournisseur asynchrone (fal.ai) : le navigateur suit ensuite /api/retouch/status.
 */
export async function POST(req: Request) {
  const cfg = getConfig();
  if (!cfg.retouchProvider) {
    return apiError("not_configured", "Détourage indisponible : installez le modèle local gratuit (npm run model), ou ajoutez une clé fal.ai dans Réglages › IA et services.", 503);
  }
  const blocked = guard(req, { bucket: "retouch", perMinute: cfg.limits.retouchPerMinute, maxBytes: MAX_BYTES });
  if (blocked) return blocked;

  let image: File;
  let requestId: string | null = null;
  try {
    const form = await req.formData();
    const f = form.get("image");
    requestId = typeof form.get("requestId") === "string" ? (form.get("requestId") as string) : null;
    if (!(f instanceof File)) return apiError("bad_request", "Aucune image reçue.", 400);
    image = f;
  } catch {
    return apiError("bad_request", "Requête de détourage invalide.", 400);
  }
  if (image.size > MAX_BYTES) return apiError("too_large", "Image trop lourde (max 4 Mo après préparation).", 413);
  const head = new Uint8Array(await image.slice(0, 16).arrayBuffer());
  const mime = sniffImage(head);
  if (!mime) return apiError("bad_image", "Format d'image non pris en charge (JPEG, PNG ou WebP).", 415);

  if (!claimRequest(requestId)) return apiError("duplicate", "Cette photo est déjà en cours de traitement.", 409);
  try {
    if (cfg.retouchProvider === "local" && cfg.local) {
      const spec = cfg.local;
      // une inférence à la fois : le modèle occupe environ 1 Go de mémoire pendant le calcul
      const { png, ms } = await withSlot("local-segment", cfg.limits.localConcurrency, () => localMask(spec, image));
      return new Response(Buffer.from(png), {
        status: 200,
        headers: { "Content-Type": "image/png", "X-Provider": "local", "X-Model": spec.id, "X-Inference-Ms": String(ms), "Cache-Control": "no-store" },
      });
    }
    if (cfg.retouchProvider === "photoroom" && cfg.photoroom) {
      const pr = cfg.photoroom;
      const mask = await withSlot("retouch", cfg.limits.retouchConcurrency, () => photoroomMask(pr, image));
      return new Response(Buffer.from(mask), {
        status: 200,
        headers: { "Content-Type": "image/png", "X-Provider": "photoroom", "Cache-Control": "no-store" },
      });
    }
    if (cfg.retouchProvider === "fal" && cfg.fal) {
      const fal = cfg.fal;
      const job = await withSlot("retouch", cfg.limits.retouchConcurrency, () => falSubmit(fal, image, mime));
      return Response.json({ job, provider: "fal" }, { status: 202, headers: { "Cache-Control": "no-store" } });
    }
    return apiError("not_configured", "Aucun fournisseur de détourage disponible.", 503);
  } catch (e) {
    return errorResponse(e);
  } finally {
    releaseRequest(requestId);
  }
}
