import { z } from "zod";
import { getConfig } from "@/lib/server/config";
import { apiError, claimRequest, errorResponse, guard, releaseRequest, withSlot } from "@/lib/server/http";
import { claudeJSON } from "@/lib/server/anthropic";
import { LISTING_SCHEMA, LISTING_SCHEMA_VINTED, LISTING_SYSTEM, LISTING_SYSTEM_VINTED } from "@/lib/server/prompts";
import { fallbackKeywords, formatVinted, rulesIntro } from "@/lib/listing/vinted-format";
import { checkListing, tidyText } from "@/lib/listing/rules";
import { composeListing } from "@/lib/listing/compose";
import type { ListingFacts, ListingTexts, WriteResult } from "@/lib/types";
import { missingKey } from "@/lib/keys-help";

export const maxDuration = 90;

const str = z.string().max(600);
const fieldMap = z.record(z.string(), str);

const Body = z.object({
  requestId: z.string().min(8).max(80),
  facts: z.object({
    confirmed: fieldMap,
    visibleUnconfirmed: fieldMap,
    unconfirmedSensitive: fieldMap,
    defects: z.array(z.object({ text: str, photo: z.number().int().nullable() })).max(20),
    unconfirmedDefects: z.number().int().min(0).max(50),
    noDefectConfirmed: z.boolean(),
    measurements: z.array(z.object({ label: z.string().max(60), value: z.string().max(30) })).max(12),
    sizeGuide: z
      .object({
        kind: z.enum(["produit", "guide"]),
        sourceName: z.string().max(60).nullable(),
        size: z.string().max(30).nullable(),
        rows: z.array(z.object({ label: z.string().max(60), value: z.string().max(40) })).max(10),
      })
      .nullable()
      .optional(),
    photoCount: z.number().int().min(0).max(20),
    photos: z.array(z.object({ index: z.number().int(), role: z.string().max(20) })).max(20),
  }),
  style: z.enum(["vinted", "classique"]).optional(),
});

export async function POST(req: Request) {
  const cfg = getConfig();
  if (!cfg.anthropic) {
    return apiError("not_configured", missingKey("claude", "Rédaction IA"), 503);
  }
  const blocked = guard(req, { bucket: "write", perMinute: cfg.limits.writePerMinute, maxBytes: 64_000 });
  if (blocked) return blocked;

  let body: z.infer<typeof Body>;
  try {
    body = Body.parse(await req.json());
  } catch {
    return apiError("bad_request", "Requête de rédaction invalide.", 400);
  }
  const facts = body.facts as unknown as ListingFacts;
  if (!claimRequest(body.requestId)) return apiError("duplicate", "Rédaction déjà en cours.", 409);

  try {
    const anthropic = cfg.anthropic;
    const vinted = body.style !== "classique";
    let keywords: string[] = [];
    const ask = (extra?: string) =>
      withSlot("write", cfg.limits.writeConcurrency, () =>
        claudeJSON<ListingTexts & { mots_cles?: string[] }>({
          apiKey: anthropic.apiKey,
          baseURL: anthropic.baseURL,
          model: anthropic.writingModel,
          system: vinted ? LISTING_SYSTEM_VINTED : LISTING_SYSTEM,
          content: [
            {
              type: "text",
              text: `Faits de l'article (JSON) :\n${JSON.stringify(
                {
                  confirmed: facts.confirmed,
                  visibleUnconfirmed: facts.visibleUnconfirmed,
                  defects: facts.defects,
                  noDefectConfirmed: facts.noDefectConfirmed,
                  measurements: facts.measurements,
                  photoCount: facts.photoCount,
                },
                null,
                2,
              )}${extra ? `\n\n${extra}` : ""}`,
            },
          ],
          schema: (vinted ? LISTING_SCHEMA_VINTED : LISTING_SCHEMA) as unknown as Record<string, unknown>,
          maxTokens: 1500,
        }),
      );

    const clean = (t: ListingTexts & { mots_cles?: string[] }): ListingTexts => {
      if (Array.isArray(t.mots_cles)) keywords = t.mots_cles.slice(0, 8);
      return tidyAll(t);
    };
    const tidyAll = (t: ListingTexts): ListingTexts => ({
      title: tidyText(t.title).replace(/\s*\n+\s*/g, " "),
      courte: tidyText(t.courte),
      standard: tidyText(t.standard),
      detaillee: tidyText(t.detaillee),
    });

    let texts = clean(await ask());
    let violations = checkListing(texts, facts);
    const warnings: string[] = [];

    if (violations.length) {
      // Une seule nouvelle tentative, avec la liste précise des problèmes.
      const list = [...new Set(violations.map((v) => `- ${v.message}`))].join("\n");
      texts = clean(await ask(`Ta version précédente ne respectait pas ces règles :\n${list}\nRéécris en les respectant strictement.`));
      violations = checkListing(texts, facts);
    }

    let generator: WriteResult["generator"] = "ia";
    if (violations.length) {
      // Secours sûr : rédaction par règles à partir des seuls faits.
      texts = vinted ? rulesIntro(facts, composeListing(facts).title) : composeListing(facts);
      keywords = fallbackKeywords(facts);
      generator = "regles";
      warnings.push("Le texte de l'IA ne respectait pas les règles de fiabilité : une rédaction par règles a été utilisée.");
    }
    // format Vinted : présentation + mots-clés, puis taille et mesures (assemblés ici, jamais par l'IA)
    if (vinted) texts = formatVinted(texts, facts, keywords.length ? keywords : fallbackKeywords(facts));
    const result: WriteResult = { ...texts, generator, warnings };
    return Response.json({ result, model: anthropic.writingModel });
  } catch (e) {
    return errorResponse(e);
  } finally {
    releaseRequest(body.requestId);
  }
}
