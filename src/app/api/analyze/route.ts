import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import { getConfig } from "@/lib/server/config";
import { apiError, claimRequest, errorResponse, guard, releaseRequest, sniffImage, withSlot, ProviderError } from "@/lib/server/http";
import { claudeJSON } from "@/lib/server/anthropic";
import { ANALYSIS_SCHEMA, ANALYSIS_SYSTEM } from "@/lib/server/prompts";
import { ROLE_LABELS } from "@/lib/constants";
import type { AnalysisResult, PhotoRole } from "@/lib/types";
import { missingKey } from "@/lib/keys-help";

export const maxDuration = 120;

const MAX_BYTES = 4_400_000;

const Body = z.object({
  requestId: z.string().min(8).max(80),
  photos: z
    .array(
      z.object({
        index: z.number().int().min(1).max(20),
        role: z.enum(["face", "dos", "logo", "etiquette", "detail", "defaut", "autre"]),
        mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
        data: z.string().min(100).max(2_000_000),
      }),
    )
    .min(1)
    .max(10),
});

export async function POST(req: Request) {
  const cfg = getConfig();
  if (!cfg.anthropic) {
    return apiError("not_configured", missingKey("claude", "Analyse IA"), 503);
  }
  const blocked = guard(req, { bucket: "analyze", perMinute: cfg.limits.analyzePerMinute, maxBytes: MAX_BYTES });
  if (blocked) return blocked;

  let body: z.infer<typeof Body>;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BYTES) return apiError("too_large", "Photos trop lourdes pour l'analyse.", 413);
    body = Body.parse(JSON.parse(raw));
  } catch {
    return apiError("bad_request", "Requête d'analyse invalide.", 400);
  }

  for (const p of body.photos) {
    const head = Uint8Array.from(Buffer.from(p.data.slice(0, 32), "base64"));
    if (sniffImage(head) !== p.mediaType) return apiError("bad_image", `La photo ${p.index} n'est pas une image valide.`, 400);
  }

  if (!claimRequest(body.requestId)) return apiError("duplicate", "Analyse déjà en cours pour cet article.", 409);
  try {
    const anthropic = cfg.anthropic;
    const content: Anthropic.Messages.ContentBlockParam[] = [];
    for (const p of body.photos) {
      content.push({ type: "text", text: `Photo ${p.index} (rôle indiqué par le vendeur, à vérifier : ${ROLE_LABELS[p.role as PhotoRole]})` });
      content.push({ type: "image", source: { type: "base64", media_type: p.mediaType, data: p.data } });
    }
    content.push({
      type: "text",
      text: `Analyse ces ${body.photos.length} photo(s) du même article et remplis le JSON demandé. Les numéros de photo à utiliser sont ceux indiqués ci-dessus.`,
    });

    const result = await withSlot("analyze", cfg.limits.analyzeConcurrency, () =>
      claudeJSON<AnalysisResult>({
        apiKey: anthropic.apiKey,
        baseURL: anthropic.baseURL,
        model: anthropic.analysisModel,
        system: ANALYSIS_SYSTEM,
        content,
        schema: ANALYSIS_SCHEMA as unknown as Record<string, unknown>,
        maxTokens: 2000,
      }),
    );
    if (!result || typeof result !== "object" || !("type" in result)) {
      throw new ProviderError("Réponse d'analyse inattendue.", "provider_format", 502, true);
    }
    return Response.json({ result, model: anthropic.analysisModel });
  } catch (e) {
    return errorResponse(e);
  } finally {
    releaseRequest(body.requestId);
  }
}
