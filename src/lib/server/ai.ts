import "server-only";
import { claudeJSON } from "./anthropic";
import type { getConfig } from "./config";
import { geminiJSON, geminiMeasure, type AiPart } from "./gemini";
import { MEASURE_SYSTEM, measureAsk, searchMeasures, type MeasureQuery } from "./measure";

/**
 * L'IA utilisée pour l'analyse, la rédaction et les mesures : Claude si une clé Anthropic est enregistrée,
 * sinon Gemini (clé Google AI Studio gratuite). Les deux reçoivent les mêmes consignes et schémas.
 */
export function aiFor(cfg: ReturnType<typeof getConfig>) {
  const c = cfg.anthropic;
  if (c)
    return {
      name: "Claude (Anthropic)",
      free: false,
      analysisModel: c.analysisModel,
      writingModel: c.writingModel,
      json: <T>(o: { kind: "analysis" | "writing"; system: string; content: AiPart[]; schema: Record<string, unknown>; maxTokens: number }) =>
        claudeJSON<T>({
          apiKey: c.apiKey,
          baseURL: c.baseURL,
          model: o.kind === "analysis" ? c.analysisModel : c.writingModel,
          system: o.system,
          content: o.content.map((p) =>
            p.type === "text" ? { type: "text" as const, text: p.text } : { type: "image" as const, source: { type: "base64" as const, media_type: p.mediaType as "image/jpeg", data: p.data } },
          ),
          schema: o.schema,
          maxTokens: o.maxTokens,
        }),
      measure: (q: MeasureQuery) => searchMeasures({ apiKey: c.apiKey, baseURL: c.baseURL, model: c.measureModel, q }),
    };
  const g = cfg.gemini;
  if (g)
    return {
      name: "Gemini (Google)",
      free: true,
      analysisModel: g.analysisModel,
      writingModel: g.model,
      json: <T>(o: { kind: "analysis" | "writing"; system: string; content: AiPart[]; schema: Record<string, unknown>; maxTokens: number }) =>
        geminiJSON<T>({ apiKey: g.apiKey, model: o.kind === "analysis" ? g.analysisModel : g.model, system: o.system, content: o.content, schema: o.schema, maxTokens: o.maxTokens }),
      measure: (q: MeasureQuery) => geminiMeasure({ apiKey: g.apiKey, model: g.model, system: MEASURE_SYSTEM, ask: measureAsk(q), q }),
    };
  return null;
}
