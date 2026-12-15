import "server-only";
import { localModel } from "./segment/local";
import { readSecrets } from "./secrets";

function int(v: string | undefined, fallback: number) {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

const clean = (v: string | undefined) => {
  const t = v?.trim();
  return t ? t : undefined;
};

export function getConfig() {
  const env = process.env;
  // une clé saisie dans l'app (Réglages › IA) passe avant celle de .env.local
  const saved = readSecrets();
  const anthropicKey = clean(saved.anthropicKey) ?? clean(env.ANTHROPIC_API_KEY);
  const geminiKey = clean(saved.geminiKey) ?? clean(env.GEMINI_API_KEY);
  const photoroomKey = clean(env.PHOTOROOM_API_KEY);
  const falKey = clean(saved.falKey) ?? clean(env.FAL_KEY);
  // Cloudflare : les deux valeurs viennent ensemble, de l'app ou de .env.local
  const cfApp = clean(saved.cfAccountId) && clean(saved.cfToken);
  const cfAccountId = cfApp ? clean(saved.cfAccountId) : clean(env.CLOUDFLARE_ACCOUNT_ID);
  const cfToken = cfApp ? clean(saved.cfToken) : clean(env.CLOUDFLARE_API_TOKEN);
  const keySource = {
    anthropic: clean(saved.anthropicKey) ? ("app" as const) : clean(env.ANTHROPIC_API_KEY) ? ("env" as const) : null,
    gemini: clean(saved.geminiKey) ? ("app" as const) : clean(env.GEMINI_API_KEY) ? ("env" as const) : null,
    fal: clean(saved.falKey) ? ("app" as const) : clean(env.FAL_KEY) ? ("env" as const) : null,
    cloudflare: cfApp ? ("app" as const) : cfAccountId && cfToken ? ("env" as const) : null,
  };
  const preferred = clean(env.SEGMENTATION_PROVIDER);

  // Le détourage local (gratuit, rien ne quitte la machine) passe en premier.
  // Un service payant n'est utilisé que s'il est demandé explicitement, ou s'il n'y a pas de modèle local.
  const local = localModel();
  let retouchProvider: "local" | "photoroom" | "fal" | null = null;
  if (preferred === "fal" && falKey) retouchProvider = "fal";
  else if (preferred === "photoroom" && photoroomKey) retouchProvider = "photoroom";
  else if (local) retouchProvider = "local";
  else if (photoroomKey) retouchProvider = "photoroom";
  else if (falKey) retouchProvider = "fal";

  const cloudflare = cfAccountId && cfToken ? { accountId: cfAccountId, token: cfToken, editModel: clean(env.CLOUDFLARE_EDIT_MODEL) ?? "@cf/black-forest-labs/flux-2-klein-4b" } : null;
  // Repassage IA : Cloudflare (gratuit) d'abord ; fal.ai seulement s'il est demandé (DEWRINKLE_PROVIDER=fal) ou seul configuré
  const dewrinkleProvider: "cloudflare" | "fal" | null =
    clean(env.DEWRINKLE_PROVIDER) === "fal" && falKey ? "fal" : cloudflare ? "cloudflare" : falKey ? "fal" : null;

  return {
    anthropic: anthropicKey
      ? {
          apiKey: anthropicKey,
          baseURL: clean(env.ANTHROPIC_BASE_URL),
          analysisModel: clean(env.ANTHROPIC_ANALYSIS_MODEL) ?? "claude-sonnet-5-5",
          writingModel: clean(env.ANTHROPIC_WRITING_MODEL) ?? "claude-haiku-5-5",
          // recherche des mesures sur internet (recherche web Claude, 0,01 $ par recherche)
          measureModel: clean(env.ANTHROPIC_MEASURE_MODEL) ?? clean(env.ANTHROPIC_WRITING_MODEL) ?? "claude-haiku-5-5",
        }
      : null,
    // Gemini (Google AI Studio) : gratuit, utilisé quand aucune clé Claude n'est enregistrée
    // gemini-3.5-flash-lite : gratuit, rapide, lit les photos (2.5 n'est plus ouvert aux nouveaux comptes)
    gemini: geminiKey
      ? {
          apiKey: geminiKey,
          model: clean(env.GEMINI_MODEL) ?? "gemini-3.5-flash-lite",
          analysisModel: clean(env.GEMINI_ANALYSIS_MODEL) ?? clean(env.GEMINI_MODEL) ?? "gemini-3.5-flash-lite",
        }
      : null,
    photoroom: photoroomKey
      ? {
          apiKey: photoroomKey,
          url: clean(env.PHOTOROOM_API_URL) ?? "https://sdk.photoroom.com/v1/segment",
          sandbox: photoroomKey.startsWith("sandbox_"),
        }
      : null,
    fal: falKey
      ? {
          apiKey: falKey,
          queueUrl: (clean(env.FAL_QUEUE_URL) ?? "https://queue.fal.run").replace(/\/$/, ""),
          endpoint: clean(env.FAL_BIREFNET_ENDPOINT) ?? "fal-ai/birefnet/v2",
          variant: clean(env.FAL_BIREFNET_MODEL) ?? "General Use (Light)",
          resolution: clean(env.FAL_BIREFNET_RESOLUTION) ?? "1024x1024",
          editEndpoint: clean(env.FAL_EDIT_ENDPOINT) ?? "fal-ai/nano-banana-2/edit",
          editResolution: clean(env.FAL_EDIT_RESOLUTION) ?? "2K",
          sceneEndpoint: clean(env.FAL_SCENE_ENDPOINT) ?? "fal-ai/nano-banana-2",
          sceneResolution: clean(env.FAL_SCENE_RESOLUTION) ?? "2K",
        }
      : null,
    cloudflare,
    dewrinkleProvider,
    retouchProvider,
    local,
    keySource,
    accessCode: clean(env.APP_ACCESS_CODE) ?? null,
    accessSecret: clean(env.APP_SECRET) ?? clean(env.APP_ACCESS_CODE) ?? "",
    limits: {
      analyzePerMinute: int(env.RATE_LIMIT_ANALYZE_PER_MIN, 8),
      writePerMinute: int(env.RATE_LIMIT_WRITE_PER_MIN, 20),
      retouchPerMinute: int(env.RATE_LIMIT_RETOUCH_PER_MIN, 40),
      analyzeConcurrency: int(env.CONCURRENCY_ANALYZE, 2),
      writeConcurrency: int(env.CONCURRENCY_WRITE, 4),
      retouchConcurrency: int(env.CONCURRENCY_RETOUCH, 4),
      localConcurrency: int(env.CONCURRENCY_LOCAL_SEGMENT, 1),
      dewrinklePerMinute: int(env.RATE_LIMIT_DEWRINKLE_PER_MIN, 20),
      scenePerMinute: int(env.RATE_LIMIT_SCENE_PER_MIN, 6),
    },
  };
}

export type AppConfig = ReturnType<typeof getConfig>;

export function missingVariables(cfg: AppConfig): string[] {
  const missing: string[] = [];
  if (!cfg.anthropic && !cfg.gemini) missing.push("ANTHROPIC_API_KEY ou GEMINI_API_KEY");
  if (!cfg.retouchProvider) missing.push("modèle local (npm run model), PHOTOROOM_API_KEY ou FAL_KEY");
  return missing;
}
