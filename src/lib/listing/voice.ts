import { CONDITIONS } from "../constants";

/**
 * Lecture d'une phrase dictée (« Levi's, taille 32, très bon état, petite tache au genou ») :
 * marque, taille, état et défauts reconnus ; le reste va dans les détails. Sans IA, par règles simples.
 */
export interface Dictation {
  type?: string;
  marque?: string;
  taille?: string;
  etat?: (typeof CONDITIONS)[number];
  defects: string[];
  details: string[];
}

const TYPES = [
  "t-shirt", "tee-shirt", "pull", "sweat", "hoodie", "veste", "blouson", "manteau", "doudoune", "parka", "gilet", "chemise", "polo", "debardeur", "top", "blazer",
  "jean", "pantalon", "jogging", "legging", "short", "jupe", "robe", "combinaison", "baskets", "chaussures", "bottes", "sac", "casquette", "echarpe", "maillot",
];
const TYPE_RE = new RegExp(`^(${TYPES.join("|")})s?\\b`, "i");

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const ETATS: [RegExp, (typeof CONDITIONS)[number]][] = [
  [/neuf avec (l')?etiquette/, "Neuf avec étiquette"],
  [/neuf sans (l')?etiquette/, "Neuf sans étiquette"],
  [/tres bon etat/, "Très bon état"],
  [/(?<!tres )bon etat/, "Bon état"],
  [/(etat )?satisfaisant/, "Satisfaisant"],
];
const DEFECT = /\b(tache|taches|trou|trous|accroc|dechir|decolor|bouloch|peluch|usure|use |usee|defaut|fil tire|bouton manquant|fermeture cassee|jauni)/;
const SIZE = /\btaille\s+((?:xxs|xs|s|m|l|xl|xxl|xxxl|3xl|4xl|unique|\d{1,3}(?:[.,]\d)?(?:\s?ans)?|\d{2}\/\d{2}))\b/i;

export function parseDictation(text: string): Dictation {
  const out: Dictation = { defects: [], details: [] };
  const parts = text
    .split(/[,;.\n]|\bet puis\b/i)
    .map((s) => s.trim())
    .filter(Boolean);
  parts.forEach((part, i) => {
    let rest = part;
    const f = fold(part);
    const size = rest.match(SIZE);
    if (size && !out.taille) {
      out.taille = size[1].replace(/\s?ans$/i, " ans").toUpperCase().replace(" ANS", " ans");
      rest = rest.replace(size[0], "").trim();
    }
    const etat = ETATS.find(([re]) => re.test(f));
    if (etat && !out.etat) {
      out.etat = etat[1];
      rest = fold(rest).replace(etat[0], "").trim() ? rest.replace(/(neuf (avec|sans) (l')?[ée]tiquette|tr[èe]s bon [ée]tat|bon [ée]tat|([ée]tat )?satisfaisant)/i, "").trim() : "";
    }
    const type = fold(rest).match(TYPE_RE);
    if (type && !out.type) {
      out.type = rest.slice(0, type[0].length);
      out.type = out.type[0].toUpperCase() + out.type.slice(1).toLowerCase();
      rest = rest.slice(type[0].length).trim();
      // « pull Zara » : la suite courte est la marque
      if (rest && !out.marque && rest.split(/\s+/).length <= 3 && !/\d/.test(rest) && !DEFECT.test(fold(rest))) {
        out.marque = rest;
        return;
      }
    }
    const brand = rest.match(/^marque\s+(.+)$/i);
    if (brand) {
      out.marque = brand[1].trim();
      return;
    }
    if (!rest) return;
    if (DEFECT.test(fold(rest))) {
      out.defects.push(rest[0].toUpperCase() + rest.slice(1));
      return;
    }
    // premier morceau court, sans autre sens reconnu : c'est la marque (« Levi's, taille 32… »)
    if (i === 0 && !out.marque && rest.split(/\s+/).length <= 3 && !/\d/.test(rest)) {
      out.marque = rest;
      return;
    }
    out.details.push(rest);
  });
  return out;
}
