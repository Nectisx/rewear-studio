import "server-only";
import { fetchWithTimeout, ProviderError, providerHttpError, sniffImage } from "../http";

/**
 * fal.ai — BiRefNet v2 via la file d'attente (queue API).
 * Soumission → identifiant de tâche persisté côté navigateur → suivi du statut → récupération du masque.
 * Aucune requête HTTP ne reste ouverte pendant le traitement.
 * Doc : https://fal.ai/models/fal-ai/birefnet/v2/api et https://fal.ai/docs/documentation/model-apis/inference/queue
 */

type FalCfg = {
  apiKey: string;
  queueUrl: string;
  endpoint: string;
  variant: string;
  resolution: string;
  editEndpoint: string;
  editResolution: string;
  sceneEndpoint: string;
  sceneResolution: string;
};

const ASPECTS = ["21:9", "16:9", "3:2", "4:3", "5:4", "1:1", "4:5", "3:4", "2:3", "9:16"] as const;

/** Rapport d'aspect pris en charge le plus proche (les modèles d'image n'acceptent qu'une liste fixe). */
export function closestAspect(ratio: number): (typeof ASPECTS)[number] {
  let best: (typeof ASPECTS)[number] = "3:4";
  let bestD = Infinity;
  for (const a of ASPECTS) {
    const [w, h] = a.split(":").map(Number);
    const d = Math.abs(Math.log(w / h) - Math.log(ratio));
    if (d < bestD) {
      bestD = d;
      best = a;
    }
  }
  return best;
}

interface JobToken {
  s: string; // status_url
  r: string; // response_url
}

function encodeToken(t: JobToken) {
  return Buffer.from(JSON.stringify(t)).toString("base64url");
}

export function decodeToken(token: string, cfg: FalCfg): JobToken {
  let t: JobToken;
  try {
    t = JSON.parse(Buffer.from(token, "base64url").toString("utf8"));
  } catch {
    throw new ProviderError("Identifiant de tâche invalide.", "bad_job", 400);
  }
  // Protection SSRF : seules les URL de la file fal configurée sont acceptées.
  const base = new URL(cfg.queueUrl);
  for (const u of [t.s, t.r]) {
    let parsed: URL;
    try {
      parsed = new URL(u);
    } catch {
      throw new ProviderError("Identifiant de tâche invalide.", "bad_job", 400);
    }
    if (parsed.origin !== base.origin) throw new ProviderError("Identifiant de tâche refusé.", "bad_job", 400);
  }
  return t;
}

async function falSubmitRaw(cfg: FalCfg, endpoint: string, payload: Record<string, unknown>): Promise<string> {
  const res = await fetchWithTimeout(
    `${cfg.queueUrl}/${endpoint}`,
    {
      method: "POST",
      headers: {
        Authorization: `Key ${cfg.apiKey}`,
        "Content-Type": "application/json",
        // Rétention minimale : pas d'historique des requêtes chez fal, fichiers résultats effacés après 1 h
        // (l'app les télécharge dès la fin du traitement). https://fal.ai/docs/documentation/model-apis/media-expiration
        "X-Fal-Store-IO": "0",
        "X-Fal-Object-Lifecycle-Preference": JSON.stringify({ expiration_duration_seconds: 3600 }),
      },
      body: JSON.stringify(payload),
    },
    30_000,
    "fal.ai",
  );
  if (!res.ok) throw providerHttpError("fal.ai", "FAL_KEY", res.status, await safeText(res));
  const j = (await res.json()) as { request_id?: string; status_url?: string; response_url?: string };
  if (!j.status_url || !j.response_url) throw new ProviderError("Réponse fal.ai inattendue.", "provider_format", 502, true);
  return encodeToken({ s: j.status_url, r: j.response_url });
}

async function dataUri(image: Blob, mime: string) {
  return `data:${mime};base64,${Buffer.from(await image.arrayBuffer()).toString("base64")}`;
}

/** Détourage (masque seul). */
export async function falSubmit(cfg: FalCfg, image: Blob, mime: string): Promise<string> {
  return falSubmitRaw(cfg, cfg.endpoint, {
    image_url: await dataUri(image, mime),
    model: cfg.variant,
    operating_resolution: cfg.resolution,
    output_format: "png",
    mask_only: true,
    refine_foreground: false,
  });
}

/** Repassage IA (édition générative de l'image entière). */
export async function falEditSubmit(cfg: FalCfg, image: Blob, mime: string, ratio: number, prompt: string): Promise<string> {
  return falSubmitRaw(cfg, cfg.editEndpoint, {
    prompt,
    image_urls: [await dataUri(image, mime)],
    num_images: 1,
    aspect_ratio: closestAspect(ratio),
    resolution: cfg.editResolution,
    output_format: "png",
  });
}

/** Scène réaliste (texte vers image), fond seul. */
export async function falSceneSubmit(cfg: FalCfg, prompt: string, ratio: number): Promise<string> {
  return falSubmitRaw(cfg, cfg.sceneEndpoint, {
    prompt,
    num_images: 1,
    aspect_ratio: closestAspect(ratio),
    resolution: cfg.sceneResolution,
    output_format: "jpeg",
  });
}

export type FalPoll =
  | { state: "pending"; position: number | null; running: boolean }
  | { state: "done"; mask: Uint8Array; contentType: string };

export async function falPoll(cfg: FalCfg, token: string): Promise<FalPoll> {
  const job = decodeToken(token, cfg);
  const headers = { Authorization: `Key ${cfg.apiKey}` };
  const st = await fetchWithTimeout(job.s, { headers }, 15_000, "fal.ai");
  if (st.status === 404) throw new ProviderError("Tâche fal.ai introuvable ou expirée. Relancez la photo.", "job_expired", 410, true);
  if (!st.ok) throw providerHttpError("fal.ai", "FAL_KEY", st.status, await safeText(st));
  const s = (await st.json()) as { status?: string; queue_position?: number; error?: string; error_type?: string };

  if (s.status === "IN_QUEUE" || s.status === "IN_PROGRESS") {
    return { state: "pending", position: s.queue_position ?? null, running: s.status === "IN_PROGRESS" };
  }
  if (s.status !== "COMPLETED") throw new ProviderError("Statut fal.ai inconnu.", "provider_format", 502, true);
  if (s.error) throw new ProviderError(`fal.ai n'a pas pu traiter l'image (${s.error_type ?? s.error}).`, "provider_failed", 502, true);

  const out = await fetchWithTimeout(job.r, { headers }, 20_000, "fal.ai");
  if (!out.ok) throw providerHttpError("fal.ai", "FAL_KEY", out.status, await safeText(out));
  const body = (await out.json()) as { image?: { url?: string }; images?: { url?: string }[]; mask_image?: { url?: string }; has_nsfw_concepts?: boolean[] };
  if (body.has_nsfw_concepts?.some(Boolean)) throw new ProviderError("Image refusée par le filtre de sécurité de fal.ai.", "provider_safety", 502, false);
  const url = body.image?.url ?? body.images?.[0]?.url ?? body.mask_image?.url;
  if (!url) throw new ProviderError("fal.ai n'a renvoyé aucune image.", "provider_format", 502, true);
  const mask = await downloadMask(url, cfg);
  const type = sniffImage(mask) ?? "image/png";
  return { state: "done", mask, contentType: type };
}

async function downloadMask(url: string, cfg: FalCfg): Promise<Uint8Array> {
  if (url.startsWith("data:")) {
    const bytes = Uint8Array.from(Buffer.from(url.slice(url.indexOf(",") + 1), "base64"));
    if (!sniffImage(bytes)) throw new ProviderError("Masque fal.ai illisible.", "provider_format", 502, true);
    return bytes;
  }
  const u = new URL(url);
  const allowed =
    u.protocol === "https:" &&
    (u.hostname === "fal.media" || u.hostname.endsWith(".fal.media") || u.hostname.endsWith(".fal.run") || u.hostname.endsWith(".fal.ai"));
  const isConfiguredHost = u.origin === new URL(cfg.queueUrl).origin;
  if (!allowed && !isConfiguredHost) throw new ProviderError("Adresse du masque refusée.", "provider_format", 502, false);
  const res = await fetchWithTimeout(url, {}, 20_000, "fal.ai");
  if (!res.ok) throw providerHttpError("fal.ai", "FAL_KEY", res.status);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!sniffImage(bytes)) throw new ProviderError("Masque fal.ai illisible.", "provider_format", 502, true);
  return bytes;
}

async function safeText(res: Response) {
  try {
    return (await res.text()).slice(0, 200);
  } catch {
    return undefined;
  }
}
