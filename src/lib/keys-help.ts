/**
 * Messages « clé manquante » : un seul endroit, qui dit quoi faire (et non comment c'est codé).
 * Les clés Claude et fal.ai se saisissent dans l'app ; seule Photoroom passe encore par .env.local.
 */
const KEYS_PLACE = "Réglages › IA et services";

const SERVICE = { claude: "Gemini (gratuite) ou Claude", fal: "fal.ai" } as const;

/** Ex. « Repassage IA indisponible : ajoutez une clé fal.ai dans Réglages › IA et services. » */
/** Repassage IA : la voie gratuite (Cloudflare) est proposée en premier. */
export function missingDewrinkle() {
  return `Repassage IA indisponible : reliez Cloudflare Workers AI (gratuit) ou une clé fal.ai dans ${KEYS_PLACE}.`;
}

export function missingKey(service: keyof typeof SERVICE, feature: string) {
  return `${feature} indisponible : ajoutez une clé ${SERVICE[service]} dans ${KEYS_PLACE}.`;
}
