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
  // le service gratuit renvoie parfois « surchargé » (503) : deux nouvelles tentatives espacées
  for (let attempt = 0; ; attempt++) {
    try {
      return await callOnce(apiKey, model, body, timeoutMs);
    } catch (e) {
      if (!(e instanceof ProviderError) || e.code !== "provider_down" || attempt >= 2) throw e;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
}

async function callOnce(apiKey: string, model: string, body: Record<string, unknown>, timeoutMs: number): Promise<GeminiResponse> {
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
    if (s >= 500) throw new ProviderError(`Gemini est surchargé ou indisponible (${msg.slice(0, 100) || s}). Réessayez.`, "provider_down", 503, true);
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
  // marge pour la réflexion interne des modèles Gemini 3, comptée dans les jetons de sortie
  const gen = { maxOutputTokens: Math.max(opts.maxTokens * 3, 8192), temperature: 0.3, responseMimeType: "application/json" };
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

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/** Recherche web gratuite (DuckDuckGo, version HTML) : adresses des premiers résultats. */
async function webSearch(query: string): Promise<string[]> {
  try {
    const r = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, { headers: { "User-Agent": UA, "Accept-Language": "fr-FR,fr" }, signal: AbortSignal.timeout(12_000) });
    if (!r.ok) return [];
    const html = await r.text();
    return [...html.matchAll(/class="result__a" href="([^"]+)"/g)]
      .map((m) => {
        try {
          const u = new URL(m[1].replace(/&amp;/g, "&"), "https://duckduckgo.com");
          return u.searchParams.get("uddg") ?? u.href;
        } catch {
          return "";
        }
      })
      .filter((u) => /^https?:\/\//.test(u) && !/duckduckgo\.com\/y\.js|\/aclick/.test(u));
  } catch {
    return [];
  }
}

/** Texte lisible d'une page (tableaux gardés ligne par ligne), 20 000 caractères au plus. */
async function pageText(url: string): Promise<string> {
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "fr-FR,fr" }, signal: AbortSignal.timeout(12_000), redirect: "follow" });
    if (!r.ok || !/text\/html/.test(r.headers.get("content-type") ?? "")) return "";
    const html = (await r.text()).slice(0, 800_000);
    return html
      .replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/(tr|p|div|li|h\d|table|br)>|<br\s*\/?>/gi, "\n")
      .replace(/<\/(td|th)>/gi, " | ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&#39;|&rsquo;/g, "'")
      .replace(/[ \t]+/g, " ")
      .replace(/\n\s*\n+/g, "\n")
      .trim()
      .slice(0, 20_000);
  } catch {
    return "";
  }
}

const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/**
 * Mesures en ligne, gratuitement : recherche DuckDuckGo (site de la marque en priorité), lecture des pages,
 * puis Gemini en extrait les mesures de la bonne taille. Rien n'est inventé : sans page utile, « aucune ».
 */
export async function geminiMeasure(opts: { apiKey: string; model: string; system: string; ask: string; q: { marque: string; type: string; taille: string; rayon?: string } }): Promise<{ answer: MeasureAnswer; searches: number }> {
  const { marque, type, rayon } = opts.q;
  const queries = [`${marque} guide des tailles ${type} ${rayon ?? ""}`.trim(), `${marque} ${type} mesures taille ${opts.q.taille}`];
  const brand = slug(marque);
  const seen = new Set<string>();
  const urls: string[] = [];
  let searches = 0;
  for (const query of queries) {
    const found = await webSearch(query);
    searches++;
    // site de la marque d'abord, puis les autres (sans réseaux sociaux ni places de marché)
    const ranked = found
      .filter((u) => !/(facebook|instagram|pinterest|tiktok|youtube|vinted|leboncoin|ebay|amazon)\./i.test(u))
      .sort((a, b) => Number(slug(new URL(b).hostname).includes(brand)) - Number(slug(new URL(a).hostname).includes(brand)));
    for (const u of ranked) {
      if (seen.has(u)) continue;
      seen.add(u);
      urls.push(u);
    }
    if (urls.some((u) => slug(new URL(u).hostname).includes(brand))) break;
  }
  const pages: { url: string; text: string }[] = [];
  for (const u of urls.slice(0, 5)) {
    const text = await pageText(u);
    if (text.length > 300 && /\d{2}/.test(text)) pages.push({ url: u, text });
    if (pages.length === 3) break;
  }
  if (!pages.length) return { answer: { kind: "aucune", source_url: null, source_name: null, size: null, rows: [] }, searches };
  const content: AiPart[] = [
    { type: "text", text: `${opts.ask}\n\nPages trouvées sur internet (utilise UNIQUEMENT ces pages, cite l'adresse de celle que tu utilises) :` },
    ...pages.map((p, i) => ({ type: "text" as const, text: `--- Page ${i + 1} : ${p.url}\n${p.text}` })),
  ];
  const schema = {
    type: "object",
    properties: {
      kind: { type: "string", enum: ["produit", "guide", "aucune"] },
      source_url: { anyOf: [{ type: "string" }, { type: "null" }] },
      source_name: { anyOf: [{ type: "string" }, { type: "null" }] },
      size: { anyOf: [{ type: "string" }, { type: "null" }] },
      rows: { type: "array", items: { type: "object", properties: { label: { type: "string" }, value: { type: "string" } }, required: ["label", "value"], additionalProperties: false } },
    },
    required: ["kind", "source_url", "source_name", "size", "rows"],
    additionalProperties: false,
  };
  const raw = await geminiJSON<unknown>({ apiKey: opts.apiKey, model: opts.model, system: opts.system, content, schema, maxTokens: 1500 });
  const answer = parseMeasureAnswer(JSON.stringify(raw));
  if (!answer) throw new ProviderError("Réponse de recherche illisible.", "provider_format", 502, true);
  // la source doit être l'une des pages lues
  if (answer.source_url && !pages.some((p) => p.url === answer.source_url)) answer.source_url = pages[0].url;
  return { answer, searches };
}
