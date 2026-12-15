import type { ListingFacts, ListingTexts } from "../types";

export interface RuleViolation {
  rule: string;
  message: string;
  where: keyof ListingTexts;
}

function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, "'");
}

function containsValue(text: string, value: string) {
  const v = normalize(value).trim();
  if (v.length < 2) return false;
  const escaped = v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(normalize(text));
}

const CONDITION_PATTERN = /(neuf avec etiquette|neuf sans etiquette|tres bon etat|bon etat|etat satisfaisant|satisfaisant|excellent etat|etat correct|parfait etat|comme neuf)/;

/**
 * Vérifie qu'un texte d'annonce respecte les règles de fiabilité.
 * Utilisé côté serveur (après la rédaction IA) et côté navigateur (texte modifié à la main).
 */
/**
 * Texte vérifié sans ce que le vendeur a écrit lui-même : vos blocs (« Envoi rapide et soigné sous 24h »…)
 * et la ligne de mots-clés ajoutée par le format Vinted.
 */
function ownTextRemoved(raw: string, allowed: string[]) {
  let out = raw;
  for (const t of allowed) if (t.trim()) out = out.split(t.trim()).join("");
  return out
    .split("\n")
    .filter((l) => !/^\s*(#[\p{L}\d_]+\s*)+$/u.test(l))
    .join("\n");
}

export function checkListing(texts: ListingTexts, facts: ListingFacts, opts?: { allowed?: string[] }): RuleViolation[] {
  const out: RuleViolation[] = [];
  const confirmedEtat = normalize(facts.confirmed.etat ?? "");
  const infos = normalize(facts.confirmed.infos ?? "");

  (Object.keys(texts) as (keyof ListingTexts)[]).forEach((where) => {
    const raw = ownTextRemoved(texts[where] ?? "", opts?.allowed ?? []);
    const t = normalize(raw);
    const push = (rule: string, message: string) => out.push({ rule, message, where });

    if (/#[\p{L}\d_]+/u.test(raw)) push("hashtag", "Pas de hashtags.");
    if (/\p{Extended_Pictographic}/u.test(raw)) push("emoji", "Pas d'emojis.");
    if (t.includes("a confirmer")) push("a-confirmer", "« À confirmer » ne doit pas apparaître dans l'annonce.");

    if (/\bneu(f|ve|fs|ves)\b/.test(t) && !confirmedEtat.startsWith("neuf")) {
      push("neuf", "« Neuf » n'est autorisé que si l'état « Neuf » est confirmé.");
    }
    if (/(authentique|authenticite|100 ?% original|\boriginal(e)?\b|veritable|certifie)/.test(t) && !/(authentique|original|certifi)/.test(infos)) {
      push("authentique", "Pas d'affirmation d'authenticité.");
    }
    if (/((aucun|sans|zero|pas de|pas un) (defaut|tache|trou|signe d'usure))|parfait etat|comme neuf|impeccable/.test(t)) {
      const allowed = facts.noDefectConfirmed && !/parfait etat|comme neuf|impeccable/.test(t);
      if (!allowed) push("aucun-defaut", "« Aucun défaut » n'est autorisé que si l'absence de défaut est confirmée.");
    }
    if (/(envoi|expedition|livraison|expedie|envoye)\s+(rapide|soigne|express|immediat|le jour meme|dans la journee|sous \d+ ?h)/.test(t) && !/(envoi|expedi|livraison)/.test(infos)) {
      push("envoi", "Pas de promesse d'envoi non renseignée.");
    }
    if (/(algorithme|visibilite|booste?r?\b|mise en avant|referencement)/.test(t)) {
      push("algorithme", "Pas de promesse de visibilité Vinted.");
    }

    // Marque d'exemple des consignes : ne doit jamais fuiter dans une annonce
    if (t.includes("ralph lauren") && !normalize(facts.confirmed.marque ?? "").includes("ralph lauren")) {
      push("marque", "La marque n'est pas confirmée.");
    }
    // Informations sensibles non confirmées
    if (!facts.confirmed.marque && facts.unconfirmedSensitive.marque && containsValue(raw, facts.unconfirmedSensitive.marque)) {
      push("marque", "La marque n'est pas confirmée.");
    }
    if (!facts.confirmed.taille && /\btaille\s*:?\s*(xxs|xs|s|m|l|xl|xxl|xxxl|unique|\d{1,2}(\s?ans)?|t\d|w\d{2})\b(?!')/.test(t)) {
      push("taille", "La taille n'est pas confirmée.");
    }
    if (!facts.confirmed.matiere) {
      if (facts.unconfirmedSensitive.matiere && containsValue(raw, facts.unconfirmedSensitive.matiere)) {
        push("matiere", "La matière n'est pas confirmée.");
      } else if (/\d{1,3}\s?%\s?(coton|laine|lin|soie|polyester|cachemire|viscose|elasthanne|nylon|polyamide|acrylique|cuir)/.test(t)) {
        push("matiere", "La matière n'est pas confirmée.");
      }
    }
    if (!facts.measurements.length && !facts.sizeGuide?.rows.length && /\d+([.,]\d+)?\s?cm\b/.test(t) && !/\d+([.,]\d+)?\s?cm\b/.test(infos)) {
      push("mesures", "Aucune mesure n'a été renseignée.");
    }
    if (!facts.confirmed.etat && CONDITION_PATTERN.test(t)) {
      push("etat", "L'état n'est pas confirmé.");
    }
  });
  return out;
}

/** Nettoyage léger : espaces, lignes vides multiples, tirets décoratifs. */
export function tidyText(s: string): string {
  return s
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}
