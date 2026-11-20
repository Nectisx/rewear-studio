import "server-only";
import { fetchWithTimeout, ProviderError, sniffImage } from "../http";

/**
 * Cloudflare Workers AI : repassage IA gratuit (allocation de 10 000 « neurones » par jour, sans carte bancaire).
 * Modèle d'édition d'image FLUX.2 [klein] 4B (Black Forest Labs), appelé par l'API REST du compte.
 * Doc : https://developers.cloudflare.com/workers-ai/models/flux-2-klein-4b/
 * Tarif relevé le 20 novembre 2026 : 5,37 neurones par tuile 512×512 en entrée, 26,05 par tuile en sortie.
 * Une photo 3:4 (entrée ≤ 512 px, sortie 768×1024) coûte environ 110 neurones : ~90 photos par jour gratuites.
 * Au-delà, Cloudflare refuse la requête (pas de facture sur l'offre gratuite) jusqu'à minuit UTC.
 * Essai du 20 novembre 2026 : une face avec un grand logo (Reebok) est refusée par le filtre (code 3030) ;
 * le dos du même t-shirt passe, mais le modèle peut ternir la couleur : le navigateur la recale ensuite (color-match.ts).
 */

type CfCfg = { accountId: string; token: string; editModel: string };

const PROVIDER = "Cloudflare Workers AI";
/** Les images d'entrée doivent faire moins de 512×512. */
const INPUT_MAX = 496;
/** Plus grand côté de l'image rendue : au-delà, le modèle n'a pas plus de détails à rendre (entrée ≤ 512 px). */
const OUTPUT_LONG = 1024;

/** Dimensions de sortie au rapport de la photo, multiples de 16, dans les bornes du modèle (256 à 1920). */
function outputSize(ratio: number) {
  const r = Number.isFinite(ratio) && ratio > 0 ? ratio : 0.75;
  const w = r >= 1 ? OUTPUT_LONG : OUTPUT_LONG * r;
  const h = r >= 1 ? OUTPUT_LONG / r : OUTPUT_LONG;
  const snap = (v: number) => Math.min(1920, Math.max(256, Math.round(v / 16) * 16));
  return { width: snap(w), height: snap(h) };
}

function cfError(status: number, body: unknown): ProviderError {
  const errors = (body as { errors?: { code?: number; message?: string }[] } | null)?.errors ?? [];
  const text = errors.map((e) => `${e.code ?? ""} ${e.message ?? ""}`).join(" ").toLowerCase();
  if (status === 401 || status === 403 || /authentication|unauthori[sz]ed|invalid api token/.test(text))
    return new ProviderError("Jeton Cloudflare refusé : vérifiez l'identifiant de compte et le jeton (droit « Workers AI ») dans Réglages › IA et services.", "provider_auth", 502, false);
  // allocation gratuite du jour épuisée : rien n'est facturé, elle revient à minuit UTC (1 h, heure de Paris en hiver)
  if (status === 429 || /neuron|daily|free allocation|quota|capacity/.test(text))
    return new ProviderError("Quota gratuit Cloudflare du jour atteint (environ 90 photos). Il revient à minuit UTC : réessayez demain, rien n'est facturé.", "provider_quota", 503, false);
  // filtre automatique de Cloudflare (code 3030) : il bloque presque toujours les logos et marques bien visibles
  if (errors.some((e) => e.code === 3030) || /flagged/.test(text))
    return new ProviderError(
      "Cloudflare a bloqué ce repassage : son filtre automatique refuse les photos où un logo ou une marque est bien visible. Repassez plutôt le dos ou une photo sans logo ; pour celle-ci, gardez la photo d'origine (ou fal.ai, payant).",
      "provider_flagged",
      502,
      false,
    );
  if (status >= 500) return new ProviderError(`${PROVIDER} est indisponible pour le moment.`, "provider_down", 503, true);
  const detail = errors[0]?.message ? ` (${errors[0].message.slice(0, 160)})` : "";
  return new ProviderError(`${PROVIDER} a refusé l'image${detail}.`, "provider_rejected", 502, false);
}

/** Envoie la photo (réduite sous 512 px) et la consigne ; renvoie l'image repassée (PNG ou JPEG). */
export async function cfEdit(cfg: CfCfg, image: Blob, ratio: number, prompt: string): Promise<{ bytes: Uint8Array; contentType: string }> {
  const sharp = (await import("sharp")).default;
  const input = await sharp(Buffer.from(await image.arrayBuffer()))
    .rotate()
    .resize(INPUT_MAX, INPUT_MAX, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 92 })
    .toBuffer();
  const { width, height } = outputSize(ratio);
  const form = new FormData();
  form.append("prompt", prompt);
  form.append("input_image_0", new Blob([new Uint8Array(input)], { type: "image/jpeg" }), "photo.jpg");
  form.append("width", String(width));
  form.append("height", String(height));
  // graine fixe : un même essai redonne le même résultat
  form.append("seed", "42");

  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfg.accountId)}/ai/run/${cfg.editModel}`;
  const res = await fetchWithTimeout(url, { method: "POST", headers: { Authorization: `Bearer ${cfg.token}` }, body: form }, 90_000, PROVIDER);
  const type = res.headers.get("content-type") ?? "";
  // certains modèles renvoient l'image brute, d'autres un JSON { result: { image: base64 } }
  if (res.ok && type.startsWith("image/")) {
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { bytes, contentType: sniffImage(bytes) ?? type };
  }
  const body = (await res.json().catch(() => null)) as { success?: boolean; result?: { image?: string } } | null;
  if (!res.ok || body?.success === false) throw cfError(res.status, body);
  const b64 = body?.result?.image;
  if (!b64) throw new ProviderError(`${PROVIDER} n'a renvoyé aucune image.`, "provider_empty", 502, true);
  const bytes = new Uint8Array(Buffer.from(b64.replace(/^data:image\/\w+;base64,/, ""), "base64"));
  const mime = sniffImage(bytes);
  if (!mime) throw new ProviderError(`${PROVIDER} a renvoyé une image illisible.`, "provider_bad_image", 502, true);
  return { bytes, contentType: mime };
}

/** Vérifie gratuitement l'identifiant de compte et le jeton (liste d'un modèle, aucune image générée). */
export async function cfCheck(cfg: CfCfg): Promise<{ ok: boolean; message: string }> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfg.accountId)}/ai/models/search?search=flux-2-klein&per_page=5`;
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${cfg.token}` }, signal: AbortSignal.timeout(15_000), cache: "no-store" });
    const body = (await res.json().catch(() => null)) as { success?: boolean; result?: { name?: string }[] } | null;
    if ([400, 401, 403, 404].includes(res.status))
      return { ok: false, message: "Refusé par Cloudflare : vérifiez l'Account ID (32 caractères, page Workers AI › Use REST API) et que le jeton a le droit « Workers AI »." };
    if (!res.ok || body?.success === false) return { ok: false, message: `Cloudflare répond ${res.status}. Réessayez dans un instant.` };
    const names = (body?.result ?? []).map((m) => m.name ?? "");
    if (!names.some((n) => n === cfg.editModel)) return { ok: true, message: `Jeton valide, mais le modèle ${cfg.editModel} n'apparaît pas pour ce compte.` };
    return { ok: true, message: "Jeton valide : le repassage IA gratuit est prêt (environ 90 photos par jour)." };
  } catch {
    return { ok: false, message: "Cloudflare injoignable depuis ce PC (connexion Internet ?)." };
  }
}
