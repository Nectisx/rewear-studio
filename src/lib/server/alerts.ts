import "server-only";
import { meta } from "./store/db";

/**
 * Alertes sur le téléphone par un webhook Discord : une adresse à coller, gratuit, envoyé depuis le PC.
 * Seules les adresses de webhook Discord sont acceptées (pas d'envoi vers une adresse quelconque).
 */
export interface AlertPrefs {
  discordUrl: string;
  ventes: boolean;
  offres: boolean;
  messages: boolean;
}

const WEBHOOK = /^https:\/\/(?:discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\/\d{5,30}\/[\w-]{20,120}$/;

export function validWebhook(url: string) {
  return WEBHOOK.test(url.trim());
}

function prefs(): AlertPrefs | null {
  try {
    const raw = meta("prefs:alertes");
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<AlertPrefs>;
    if (typeof p.discordUrl !== "string" || !validWebhook(p.discordUrl)) return null;
    return { discordUrl: p.discordUrl.trim(), ventes: p.ventes !== false, offres: !!p.offres, messages: !!p.messages };
  } catch {
    return null;
  }
}

export async function postDiscord(url: string, content: string): Promise<boolean> {
  if (!validWebhook(url)) return false;
  try {
    const r = await fetch(url.trim(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "REWEAR STUDIO", content: content.slice(0, 1900), allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    return r.ok;
  } catch {
    return false;
  }
}

/** Envoie l'alerte si elle est activée pour ce type d'évènement. Jamais bloquant, jamais d'erreur remontée. */
export function sendAlert(kind: "vente" | "offre" | "message" | string, title: string, detail: string) {
  const p = prefs();
  if (!p) return;
  if ((kind === "vente" && !p.ventes) || (kind === "offre" && !p.offres) || (kind === "message" && !p.messages) || !["vente", "offre", "message"].includes(kind)) return;
  const icon = kind === "vente" ? "🛍️" : kind === "offre" ? "💬" : "✉️";
  void postDiscord(p.discordUrl, `${icon} **${title}**\n${detail}`);
}
