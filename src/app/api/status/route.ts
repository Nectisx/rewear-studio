import { connection } from "next/server";
import { getConfig, missingVariables } from "@/lib/server/config";
import { aiFor } from "@/lib/server/ai";
import { hasAccess } from "@/lib/server/http";
import { MAX_PHOTOS_PER_ARTICLE } from "@/lib/constants";
import type { Capabilities } from "@/lib/types";

export async function GET(req: Request) {
  await connection(); // toujours évalué à la requête : la configuration peut changer sans rebuild
  const cfg = getConfig();
  const ai = aiFor(cfg);
  const analysis = !!ai;
  const retouch = !!cfg.retouchProvider;
  const caps: Capabilities = {
    mode: analysis && retouch ? "complet" : analysis || retouch ? "partiel" : "demo",
    analysis: { available: analysis, provider: ai?.name ?? null, model: ai?.analysisModel ?? null },
    writing: { available: analysis, provider: ai?.name ?? null, model: ai?.writingModel ?? null },
    retouch: {
      available: retouch,
      provider: cfg.retouchProvider,
      sandbox: cfg.retouchProvider === "photoroom" && !!cfg.photoroom?.sandbox,
      local: cfg.local ? { model: cfg.local.label, license: cfg.local.license } : null,
      paid: cfg.retouchProvider === "photoroom" || cfg.retouchProvider === "fal",
    },
    dewrinkle: {
      available: !!cfg.dewrinkleProvider,
      provider: cfg.dewrinkleProvider,
      model: cfg.dewrinkleProvider === "cloudflare" ? (cfg.cloudflare?.editModel ?? null) : (cfg.fal?.editEndpoint ?? null),
      paid: cfg.dewrinkleProvider === "fal",
    },
    scenes: { available: !!cfg.fal, model: cfg.fal?.sceneEndpoint ?? null },
    access: { required: !!cfg.accessCode, granted: hasAccess(req) },
    limits: { maxUploadBytes: 4 * 1024 * 1024, maxPhotos: MAX_PHOTOS_PER_ARTICLE },
    missing: missingVariables(cfg),
  };
  return Response.json(caps, { headers: { "Cache-Control": "no-store" } });
}
