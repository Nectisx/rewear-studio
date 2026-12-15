import "server-only";
import { ProviderError } from "./http";
import { parseMeasureAnswer, type MeasureAnswer } from "../measure-parse";

/**
 * Gemini (Google AI Studio) : clé gratuite, photos comprises, et recherche Google pour les mesures
 * (« grounding », gratuite jusqu'à 500 requêtes par jour sur gemini-2.5-flash). API REST, sans dépendance.
 * Doc : https://ai.google.dev/gemini-api/docs
 */

export type AiPart = { type: "text"; text: string } | { type: "image"; mediaType: string; data: string };

const BASE = "https://generativelanguage.googleapis.com/v1beta";

type GeminiResponse = {
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] };
    finishReason?: string;
    groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[] };
  }[];
  promptFeedback?: { blockReason?: string };
  error?: { code?: number; message?: string; status?: string };
};

/**
 * Requête authentifiée par la clé : en-tête x-goog-api-key, puis paramètre ?key= si Google refuse l'en-tête
 * (certaines clés au nouveau format « AQ. »).
 */
export async function geminiFetch(apiKey: string, url: string, init: RequestInit): Promise<Response> {
  const res = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), "x-goog-api-key": apiKey } });
  if (res.status !== 401) return res;
  const u = new URL(url);
  u.searchParams.set("key", apiKey);
  return fetch(u, { ...init, signal: init.signal ? AbortSignal.timeout(120_000) : undefined });
}

async function call(apiKey: string, model: string, body: Record<string, unknown>, timeoutMs: number): Promise<GeminiResponse> {
  let res: Response;
  try {
    res = await geminiFetch(apiKey, `${BASE}/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    if (e instanceof Error && e.name === "TimeoutError") throw new ProviderError("Gemini n'a pas répondu à temps.", "provider_timeout", 503, true);
    throw new ProviderError("Gemini est injoignable.", "provider_unreachable", 503, true);
  }
  const j = (await res.json().catch(() => ({}))) as GeminiResponse;
  if (!res.ok) {
    const msg = j.error?.message ?? "";
    const s = res.status;
    if (s === 400 && /api key not valid|API_KEY_INVALID/i.test(msg)) throw new ProviderError("Clé Gemini refusée. Vérifiez-la dans Réglages › IA et services.", "provider_auth", 502, false);
    if (s === 401 || s === 403)
      throw new ProviderError(`Clé Gemini refusée par Google (${msg.slice(0, 120) || s}). Recréez la clé dans Google AI Studio, dans un nouveau projet.`, "provider_auth", 502, false);
    if (s === 404) throw new ProviderError(`Modèle Gemini introuvable (${model}). Vérifiez GEMINI_MODEL.`, "provider_model", 502, false);
    if (s === 429) throw new ProviderError("Quota gratuit Gemini atteint pour le moment. Réessayez dans une minute (ou demain si la limite du jour est atteinte).", "provider_rate", 503, true);
    if (s >= 500) throw new ProviderError("Gemini est surchargé ou indisponible. Réessayez.", "provider_down", 503, true);
    throw new ProviderError(`Requête refusée par Gemini (${msg.slice(0, 160)}).`, "provider_rejected", 502, false);
  }
  if (j.promptFeedback?.blockReason) throw new ProviderError("Gemini a refusé de traiter ces photos.", "provider_refusal", 502, false);
  return j;
}

const textOf = (j: GeminiResponse) =>
  (j.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => p.text && !p.thought)
    .map((p) => p.text)
    .join("");

const partsOf = (content: AiPart[]) => content.map((p) => (p.type === "text" ? { text: p.text } : { inlineData: { mimeType: p.mediaType, data: p.data } }));

/** Réponse JSON contrainte par un schéma (JSON Schema). Sans schéma accepté, la consigne suffit. */
export async function geminiJSON<T>(opts: { apiKey: string; model: string; system: string; content: AiPart[]; schema: Record<string, unknown>; maxTokens: number }): Promise<T> {
  const base = {
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: [{ role: "user", parts: partsOf(opts.content) }],
  };
  const gen = { maxOutputTokens: Math.max(opts.maxTokens, 2048), temperature: 0.3, responseMimeType: "application/json", thinkingConfig: { thinkingBudget: 0 } };
  let j: GeminiResponse;
  try {
    j = await call(opts.apiKey, opts.model, { ...base, generationConfig: { ...gen, responseJsonSchema: opts.schema } }, 90_000);
  } catch (e) {
    // schéma refusé par ce modèle : même demande, en décrivant les champs attendus dans la consigne
    if (!(e instanceof ProviderError) || e.code !== "provider_rejected") throw e;
    j = await call(
      opts.apiKey,
      opts.model,
      { ...base, systemInstruction: { parts: [{ text: `${opts.system}\n\nRéponds uniquement avec un objet JSON conforme à ce schéma :\n${JSON.stringify(opts.schema)}` }] }, generationConfig: gen },
      90_000,
    );
  }
  const reason = j.candidates?.[0]?.finishReason;
  if (reason === "SAFETY" || reason === "PROHIBITED_CONTENT") throw new ProviderError("Gemini a refusé de traiter ces photos.", "provider_refusal", 502, false);
  if (reason === "MAX_TOKENS") throw new ProviderError("Réponse de Gemini incomplète. Réessayez.", "provider_truncated", 502, true);
  const text = textOf(j).trim();
  if (!text) throw new ProviderError("Réponse de Gemini vide.", "provider_format", 502, true);
  try {
    return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, "")) as T;
  } catch {
    throw new ProviderError("Réponse de Gemini illisible.", "provider_format", 502, true);
  }
}

/** Mesures cherchées avec la recherche Google de Gemini. */
export async function geminiMeasure(opts: { apiKey: string; model: string; system: string; ask: string }): Promise<{ answer: MeasureAnswer; searches: number }> {
  const j = await call(
    opts.apiKey,
    opts.model,
    {
      systemInstruction: { parts: [{ text: opts.system }] },
      contents: [{ role: "user", parts: [{ text: opts.ask }] }],
      tools: [{ google_search: {} }],
      generationConfig: { maxOutputTokens: 4096, temperature: 0.2 },
    },
    120_000,
  );
  const answer = parseMeasureAnswer(textOf(j));
  if (!answer) throw new ProviderError("Réponse de recherche illisible.", "provider_format", 502, true);
  // adresse de la source : celle citée par la recherche Google si le modèle n'en donne pas
  const chunk = j.candidates?.[0]?.groundingMetadata?.groundingChunks?.find((c) => c.web?.uri)?.web;
  if (answer.kind !== "aucune" && !answer.source_url && chunk?.uri) {
    answer.source_url = chunk.uri;
    answer.source_name = answer.source_name ?? chunk.title ?? null;
  }
  return { answer, searches: j.candidates?.[0]?.groundingMetadata ? 1 : 0 };
}
