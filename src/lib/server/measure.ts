import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { ProviderError } from "./http";
import { parseMeasureAnswer, type MeasureAnswer } from "../measure-parse";

export interface MeasureQuery {
  type: string;
  marque: string;
  taille: string;
  couleur?: string;
  coupe?: string;
  rayon?: string;
  details?: string;
  titre?: string;
}

export const MEASURE_SYSTEM = `Tu aides un vendeur Vinted à donner les mesures d'un vêtement d'occasion. Tu cherches sur internet, de préférence sur le site officiel de la marque.

Ordre de recherche :
1. La fiche du modèle exact (même marque, même type, mêmes détails), avec ses mesures pour la taille indiquée. kind = « produit ».
2. Sinon, le guide des tailles officiel de la marque pour ce type de vêtement et ce rayon (femme, homme, enfant), à la ligne de la taille indiquée. kind = « guide ».
3. Sinon, kind = « aucune » et rows vide.

Règles :
- Valeurs en centimètres, telles que la source les donne (une plage « 96-100 cm » reste une plage). Jamais d'invention, jamais de conversion approximative.
- Noms de mesures courts en français, tels qu'un acheteur les comprend : « Tour de poitrine », « Tour de taille », « Tour de hanches », « Tour de cuisse », « Longueur », « Longueur de manche », « Entrejambe »… 6 lignes au plus, les plus utiles.
- Ne donne JAMAIS la stature (taille de la personne en cm) ni le poids : ce ne sont pas des mesures du vêtement.
- size : la taille de la source à laquelle correspondent les mesures (ex. « M », « W32 », « 12 ans »).
- source_name : le nom court de la source (ex. « Levi's », « Zalando »). source_url : l'adresse de la page.
- Si la taille demandée n'existe pas dans la source, ou si tu doutes que ce soit la même marque ou le même type, réponds « aucune ».

Réponds UNIQUEMENT avec un objet JSON, sans texte autour :
{"kind":"produit|guide|aucune","source_url":"…|null","source_name":"…|null","size":"…|null","rows":[{"label":"…","value":"… cm"}]}`;

/**
 * Cherche les mesures en ligne avec la recherche web de Claude (et la lecture de page), en quelques recherches au plus.
 * Doc : https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool
 */
export async function searchMeasures(opts: { apiKey: string; baseURL?: string; model: string; q: MeasureQuery }): Promise<{ answer: MeasureAnswer; searches: number }> {
  const client = new Anthropic({ apiKey: opts.apiKey, baseURL: opts.baseURL, timeout: 120_000, maxRetries: 1 });
  const ask = measureAsk(opts.q);
  const messages: Anthropic.Messages.MessageParam[] = [{ role: "user", content: ask }];
  const tools: Anthropic.Messages.ToolUnion[] = [
    { type: "web_search_20250305", name: "web_search", max_uses: 3 },
    { type: "web_fetch_20250910", name: "web_fetch", max_uses: 2 },
  ];
  let searches = 0;
  try {
    for (let turn = 0; turn < 4; turn++) {
      const msg = await client.messages.create({ model: opts.model, max_tokens: 1500, system: MEASURE_SYSTEM, messages, tools });
      searches += msg.usage.server_tool_use?.web_search_requests ?? 0;
      if (msg.stop_reason === "pause_turn") {
        // longue recherche côté serveur : on relance pour la laisser finir
        messages.push({ role: "assistant", content: msg.content });
        continue;
      }
      const text = msg.content
        .filter((b): b is Anthropic.Messages.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n");
      const answer = parseMeasureAnswer(text);
      if (!answer) throw new ProviderError("Réponse de recherche illisible.", "provider_format", 502, true);
      return { answer, searches };
    }
    throw new ProviderError("Recherche des mesures trop longue. Réessayez.", "provider_timeout", 503, true);
  } catch (e) {
    if (e instanceof ProviderError) throw e;
    if (e instanceof Anthropic.APIError) {
      const s = e.status ?? 0;
      if (s === 401 || s === 403) throw new ProviderError("Clé Anthropic refusée.", "provider_auth", 502, false);
      if (s === 429) throw new ProviderError("Limite Anthropic atteinte. Réessayez dans un instant.", "provider_rate", 503, true);
      if (s === 400 && /web_search|web_fetch|tool/i.test(e.message))
        throw new ProviderError("La recherche web n'est pas activée pour cette clé (Console Anthropic › Settings › Privacy/Web search) ou ce modèle.", "provider_rejected", 502, false);
      if (s >= 500) throw new ProviderError("Claude est indisponible. Réessayez.", "provider_down", 503, true);
      throw new ProviderError(`Recherche refusée par Claude (${e.message.slice(0, 160)}).`, "provider_rejected", 502, false);
    }
    throw new ProviderError("Recherche des mesures impossible.", "provider_unknown", 502, true);
  }
}

/** La demande envoyée à l'IA, la même pour Claude et Gemini. */
export function measureAsk(q: MeasureQuery) {
  const lines = [
    `Vêtement : ${q.type}`,
    `Marque : ${q.marque}`,
    `Taille indiquée sur l'étiquette : ${q.taille}`,
    q.rayon ? `Rayon : ${q.rayon}` : "",
    q.couleur ? `Couleur : ${q.couleur}` : "",
    q.coupe ? `Coupe : ${q.coupe}` : "",
    q.details ? `Détails visibles : ${q.details}` : "",
    q.titre ? `Titre prévu : ${q.titre}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  return `${lines}\n\nTrouve les mesures de ce vêtement pour cette taille.`;
}
