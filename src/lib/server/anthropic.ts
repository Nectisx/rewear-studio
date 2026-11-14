import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { ProviderError } from "./http";

let client: Anthropic | null = null;
let clientKey = "";

function getClient(apiKey: string, baseURL?: string) {
  const k = `${apiKey}|${baseURL ?? ""}`;
  if (!client || clientKey !== k) {
    client = new Anthropic({ apiKey, baseURL, timeout: 90_000, maxRetries: 1 });
    clientKey = k;
  }
  return client;
}

type Content = Anthropic.Messages.ContentBlockParam[];

/**
 * Appel Claude avec sortie JSON contrainte par schéma (output_config.format).
 * Doc : https://platform.claude.com/docs/en/build-with-claude/structured-outputs
 */
export async function claudeJSON<T>(opts: {
  apiKey: string;
  baseURL?: string;
  model: string;
  system: string;
  content: Content;
  schema: Record<string, unknown>;
  maxTokens: number;
}): Promise<T> {
  const anthropic = getClient(opts.apiKey, opts.baseURL);
  let msg: Anthropic.Messages.Message;
  try {
    msg = await anthropic.messages.create({
      model: opts.model,
      max_tokens: opts.maxTokens,
      system: opts.system,
      messages: [{ role: "user", content: opts.content }],
      output_config: { format: { type: "json_schema", schema: opts.schema } },
    });
  } catch (e) {
    throw mapAnthropicError(e);
  }

  if (msg.stop_reason === "refusal") {
    throw new ProviderError("Claude a refusé de traiter ces photos.", "provider_refusal", 502, false);
  }
  if (msg.stop_reason === "max_tokens") {
    throw new ProviderError("Réponse de Claude incomplète. Réessayez.", "provider_truncated", 502, true);
  }
  const block = msg.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") throw new ProviderError("Réponse de Claude vide.", "provider_format", 502, true);
  try {
    return JSON.parse(block.text) as T;
  } catch {
    throw new ProviderError("Réponse de Claude illisible.", "provider_format", 502, true);
  }
}

function mapAnthropicError(e: unknown): ProviderError {
  if (e instanceof Anthropic.APIConnectionTimeoutError) {
    return new ProviderError("Claude n'a pas répondu à temps.", "provider_timeout", 503, true);
  }
  if (e instanceof Anthropic.APIConnectionError) {
    return new ProviderError("Claude est injoignable.", "provider_unreachable", 503, true);
  }
  if (e instanceof Anthropic.APIError) {
    const s = e.status ?? 0;
    if (s === 401 || s === 403) return new ProviderError("Clé Anthropic refusée. Vérifiez ANTHROPIC_API_KEY.", "provider_auth", 502, false);
    if (s === 404) return new ProviderError("Modèle Claude introuvable. Vérifiez ANTHROPIC_ANALYSIS_MODEL / ANTHROPIC_WRITING_MODEL.", "provider_model", 502, false);
    if (s === 429) return new ProviderError("Limite Anthropic atteinte. Réessayez dans un instant.", "provider_rate", 503, true);
    if (s === 529 || s >= 500) return new ProviderError("Claude est surchargé ou indisponible. Réessayez.", "provider_down", 503, true);
    if (s === 413) return new ProviderError("Photos trop lourdes pour l'analyse.", "provider_too_large", 502, false);
    return new ProviderError(`Requête refusée par Claude (${e.message.slice(0, 160)}).`, "provider_rejected", 502, false);
  }
  return new ProviderError("Erreur inattendue avec Claude.", "provider_unknown", 502, true);
}
