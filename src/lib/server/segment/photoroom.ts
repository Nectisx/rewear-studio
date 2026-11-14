import "server-only";
import { fetchWithTimeout, ProviderError, providerHttpError, sniffImage } from "../http";

/**
 * Photoroom — Remove Background API (POST /v1/segment).
 * On demande uniquement le masque (channels=alpha) : l'application compose ensuite elle-même
 * les pixels d'origine de l'article sur le nouveau fond, sans aucune régénération.
 * Doc : https://docs.photoroom.com/remove-background-api-basic-plan
 */
export async function photoroomMask(
  cfg: { apiKey: string; url: string },
  image: Blob,
): Promise<Uint8Array> {
  const form = new FormData();
  form.append("image_file", image, "photo.jpg");
  form.append("channels", "alpha");
  form.append("format", "png");
  form.append("size", "full");

  const res = await fetchWithTimeout(
    cfg.url,
    { method: "POST", headers: { "x-api-key": cfg.apiKey, Accept: "image/png, application/json" }, body: form },
    60_000,
    "Photoroom",
  );

  if (!res.ok) {
    let detail: string | undefined;
    try {
      const j = (await res.json()) as { detail?: string; message?: string };
      detail = j.detail ?? j.message;
    } catch {
      /* corps non JSON */
    }
    throw providerHttpError("Photoroom", "PHOTOROOM_API_KEY", res.status, detail);
  }

  const type = res.headers.get("content-type") ?? "";
  let bytes: Uint8Array;
  if (type.includes("application/json")) {
    const j = (await res.json()) as { base64img?: string };
    if (!j.base64img) throw new ProviderError("Réponse Photoroom inattendue.", "provider_format", 502, true);
    bytes = Uint8Array.from(Buffer.from(j.base64img.replace(/^data:[^,]+,/, ""), "base64"));
  } else {
    bytes = new Uint8Array(await res.arrayBuffer());
  }
  if (!sniffImage(bytes)) throw new ProviderError("Masque Photoroom illisible.", "provider_format", 502, true);
  return bytes;
}
