import { tidyText } from "./rules";

/**
 * Bio de profil Vinted rédigée par règles, sans IA et sans rien inventer :
 * seules les informations saisies et les engagements cochés par le vendeur apparaissent.
 */
export type BioCategory = "femme" | "homme" | "enfant" | "chaussures" | "accessoires" | "maison";
export type ShipDelay = "" | "24h" | "48h" | "72h" | "semaine";

export interface BioInput {
  name: string;
  sells: BioCategory[];
  sizes: string;
  styles: string;
  /** Engagements : n'apparaissent que s'ils sont cochés, car ce sont des promesses faites aux acheteurs. */
  shipDelay: ShipDelay;
  bundles: boolean;
  offers: boolean;
  washed: boolean;
  smokeFree: boolean;
  petFree: boolean;
  questions: boolean;
  tone: "sobre" | "chaleureux";
  extra: string;
}

export const EMPTY_BIO: BioInput = {
  name: "",
  sells: [],
  sizes: "",
  styles: "",
  shipDelay: "",
  bundles: false,
  offers: false,
  washed: false,
  smokeFree: false,
  petFree: false,
  questions: true,
  tone: "sobre",
  extra: "",
};

export const BIO_CATEGORIES: { value: BioCategory; label: string; phrase: string }[] = [
  { value: "femme", label: "Femme", phrase: "des vêtements femme" },
  { value: "homme", label: "Homme", phrase: "des vêtements homme" },
  { value: "enfant", label: "Enfant", phrase: "des vêtements enfant" },
  { value: "chaussures", label: "Chaussures", phrase: "des chaussures" },
  { value: "accessoires", label: "Accessoires", phrase: "des accessoires" },
  { value: "maison", label: "Maison", phrase: "des articles pour la maison" },
];

export const SHIP_LABELS: Record<Exclude<ShipDelay, "">, string> = {
  "24h": "sous 24 h",
  "48h": "sous 48 h",
  "72h": "sous 3 jours",
  semaine: "dans la semaine",
};

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const endDot = (s: string) => (/[.!?…]$/.test(s) ? s : `${s}.`);

function joinFr(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} et ${items[items.length - 1]}`;
}

export function composeBio(i: BioInput): string {
  const warm = i.tone === "chaleureux";
  const lines: string[] = [];
  const name = clean(i.name);
  const open = warm ? (name ? `Bienvenue dans mon dressing, moi c'est ${name} !` : "Bienvenue dans mon dressing !") : name ? `Bonjour, je suis ${name}.` : "Bonjour !";
  lines.push(open);

  const sells = BIO_CATEGORIES.filter((c) => i.sells.includes(c.value)).map((c) => c.phrase);
  const styles = clean(i.styles);
  if (sells.length) lines.push(endDot(`Je vends ${joinFr(sells)}${styles ? `, plutôt ${styles}` : ""}`));
  else if (styles) lines.push(endDot(`Style : ${styles}`));
  const sizes = clean(i.sizes);
  if (sizes) lines.push(endDot(`Tailles : ${sizes}`));

  const home: string[] = [];
  if (i.smokeFree) home.push("non-fumeur");
  if (i.petFree) home.push("sans animaux");
  const commitments: string[] = [];
  if (home.length) commitments.push(`Maison ${joinFr(home)}.`);
  if (i.washed) commitments.push("Les vêtements sont lavés avant l'envoi.");
  if (i.shipDelay) commitments.push(`J'envoie ${SHIP_LABELS[i.shipDelay]} après la vente.`);
  if (i.bundles) commitments.push(warm ? "Les achats en lot sont les bienvenus." : "Achats en lot possibles.");
  if (i.offers) commitments.push("Les offres raisonnables sont étudiées.");
  if (i.questions) commitments.push("Une question ? Écrivez-moi par la messagerie Vinted avant d'acheter.");
  if (commitments.length) lines.push("", ...commitments);

  const extra = tidyText(i.extra);
  if (extra) lines.push("", extra);
  lines.push("", warm ? "Bon shopping !" : "Merci de votre visite.");
  return tidyText(lines.join("\n"));
}

export interface BioWarning {
  rule: string;
  message: string;
}

function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, "'");
}

/** Vérifie un texte (composé ou modifié à la main) : pas de contact hors Vinted, pas de promesse non cochée. */
export function checkBio(text: string, i: BioInput): BioWarning[] {
  const out: BioWarning[] = [];
  const t = normalize(text);
  const push = (rule: string, message: string) => out.some((w) => w.rule === rule) || out.push({ rule, message });

  if (/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(text)) push("contact", "Pas d'adresse e-mail : les échanges et paiements doivent rester sur Vinted.");
  if (/(\+33|\b0)[1-9]([\s.-]?\d{2}){4}\b/.test(text)) push("contact", "Pas de numéro de téléphone : les échanges et paiements doivent rester sur Vinted.");
  if (/(https?:\/\/|www\.|\.(com|fr|net|io|shop)\b|instagram|insta\b|tiktok|snap(chat)?|whatsapp|telegram|facebook)/.test(t))
    push("lien", "Pas de lien ni de réseau social : Vinted demande de rester sur la plateforme.");
  if (/(paypal|virement|lydia|wero|paylib|especes|main propre|hors vinted|en dehors de vinted)/.test(t))
    push("paiement", "Pas de paiement ni de remise hors Vinted : l'acheteur perdrait sa protection.");
  if (/(envoi|expedi|envoie|poste|livr)\w*\s+(rapide|soigne|express|immediat|le jour meme|dans la journee|sous \d+|en \d+)/.test(t) && !i.shipDelay)
    push("envoi", "Délai d'envoi annoncé sans être coché dans les engagements.");
  if (/lave/.test(t) && !i.washed) push("lave", "« Lavé » annoncé sans être coché dans les engagements.");
  if (/non[- ]?fumeur/.test(t) && !i.smokeFree) push("fumeur", "« Non-fumeur » annoncé sans être coché.");
  if (/(sans animaux|pas d'animaux)/.test(t) && !i.petFree) push("animaux", "« Sans animaux » annoncé sans être coché.");
  if (/(reduction|remise|-\s?\d+ ?%|\d+ ?% de)/.test(t) && !i.bundles) push("remise", "Remise annoncée : vérifiez qu'elle est bien réglée dans votre compte Vinted.");
  if (/(authentique|100 ?% original|certifie|garanti)/.test(t)) push("garantie", "Pas de garantie générale d'authenticité ou de qualité : précisez-la article par article.");
  if (/(satisfait ou rembourse|rembourse|retour accepte|retours acceptes)/.test(t)) push("retour", "Pas de promesse de remboursement : les litiges suivent la procédure Vinted.");
  if (/(boost|algorithme|visibilite)/.test(t)) push("algorithme", "Pas de mention de visibilité ou d'algorithme.");
  return out;
}
