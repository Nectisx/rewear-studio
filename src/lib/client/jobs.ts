"use client";


export class StepError extends Error {
  constructor(
    message: string,
    public retryable = true,
    /** Code d'erreur du serveur (ex. provider_rate) : décide si un nouvel essai automatique est sans risque de double facturation. */
    public code?: string,
  ) {
    super(message);
  }
}

/** Attente interrompue immédiatement si le traitement est annulé. */
export function abortableSleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason ?? new DOMException("Annulé", "AbortError"));
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(signal?.reason ?? new DOMException("Annulé", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function readError(res: Response, fallback = "Service indisponible"): Promise<StepError> {
  try {
    const j = (await res.json()) as { error?: { message?: string; retryable?: boolean; code?: string } };
    if (j.error?.message) return new StepError(j.error.message, j.error.retryable ?? res.status >= 500, j.error.code);
  } catch {
    /* non JSON */
  }
  if (res.status === 413) return new StepError("Image trop lourde pour le serveur.", false);
  return new StepError(`${fallback} (erreur ${res.status}).`, true);
}

/**
 * Suit une tâche asynchrone fal.ai (détourage, repassage ou scène) jusqu'à obtenir l'image.
 * Requêtes courtes et espacées : aucune connexion ne reste ouverte pendant le traitement.
 */
export async function pollJob(
  job: string,
  onStatus?: (s: { running: boolean; position: number | null }) => void,
  maxMs = 5 * 60_000,
  signal?: AbortSignal,
): Promise<Blob> {
  const deadline = Date.now() + maxMs;
  let delay = 1200;
  while (Date.now() < deadline) {
    await abortableSleep(delay, signal);
    delay = Math.min(4000, delay * 1.3);
    let res: Response;
    try {
      res = await fetch(`/api/retouch/status?job=${encodeURIComponent(job)}`, { cache: "no-store", signal });
    } catch {
      if (signal?.aborted) throw signal.reason ?? new DOMException("Annulé", "AbortError");
      continue; // réseau instable : on réessaie
    }
    if (res.status === 200 && (res.headers.get("content-type") ?? "").includes("image/")) return res.blob();
    if (res.ok) {
      const s = (await res.json()) as { status: string; position: number | null };
      onStatus?.({ running: s.status === "running", position: s.position });
      continue;
    }
    throw await readError(res, "Suivi de la tâche impossible");
  }
  throw new StepError("Le traitement prend trop de temps. Relancez-le.", true);
}
