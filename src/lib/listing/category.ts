/**
 * Catégorie Vinted proposée à partir du type d'article et du rayon.
 * Libellés relevés sur vinted.fr le 11 novembre 2026 (Hommes › Vêtements, Femmes › Vêtements).
 * C'est une proposition : l'utilisateur la confirme ou la corrige, Vinted reste la référence.
 */

export type Rayon = "Femmes" | "Hommes" | "Enfants";
export const RAYONS: Rayon[] = ["Femmes", "Hommes", "Enfants"];

export const VINTED_CATEGORIES: Record<Exclude<Rayon, "Enfants">, string[]> = {
  Hommes: [
    "Hauts et t-shirts",
    "Sweats et pulls",
    "Manteaux et vestes",
    "Manteaux et vestes › Vestes",
    "Manteaux et vestes › Manteaux",
    "Manteaux et vestes › Vestes sans manches",
    "Vêtements de sport et accessoires",
    "Pantalons",
    "Jeans",
    "Costumes et blazers",
    "Shorts",
    "Shorts › Shorts en jean",
    "Shorts › Shorts chino",
    "Shorts › Shorts cargo",
    "Shorts › Autres shorts",
    "Sous-vêtements et chaussettes",
    "Maillots de bain",
    "Pyjamas",
    "Autres",
  ],
  Femmes: [
    "Hauts et t-shirts",
    "Robes",
    "Sweats et sweats à capuche",
    "Manteaux et vestes",
    "Pantalons et leggings",
    "Jeans",
    "Jupes",
    "Blazers et tailleurs",
    "Vêtements de sport",
    "Lingerie et pyjamas",
    "Shorts",
    "Combinaisons et combishorts",
    "Maillots de bain",
    "Jupes-shorts",
    "Autres",
  ],
};

export function normalizeText(s: string) {
  return ` ${s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
}

const has = (t: string, ...words: string[]) => words.some((w) => t.includes(` ${w} `) || t.includes(` ${w}s `));

/** Rubrique (sous « Vêtements ») pour un type donné, ou null si le type ne dit rien de clair. */
export function categoryFor(type: string, rayon: Rayon | null, extra = ""): string | null {
  const t = normalizeText(type);
  const x = normalizeText(`${type} ${extra}`);
  if (!t.trim()) return null;
  const femmes = rayon === "Femmes";
  if (has(t, "jupe short", "jupe culotte")) return femmes ? "Jupes-shorts" : null;
  if (has(t, "short", "bermuda")) {
    if (has(t, "short de bain", "maillot")) return "Maillots de bain";
    if (femmes) return "Shorts";
    if (has(x, "jean", "denim", "jort")) return "Shorts › Shorts en jean";
    if (has(x, "chino")) return "Shorts › Shorts chino";
    if (has(x, "cargo")) return "Shorts › Shorts cargo";
    return "Shorts › Autres shorts";
  }
  if (has(t, "robe")) return femmes ? "Robes" : null;
  if (has(t, "jupe")) return femmes ? "Jupes" : null;
  if (has(t, "combinaison", "combishort", "salopette")) return femmes ? "Combinaisons et combishorts" : "Autres";
  if (has(t, "maillot de bain", "bikini")) return "Maillots de bain";
  if (has(t, "pyjama")) return femmes ? "Lingerie et pyjamas" : "Pyjamas";
  if (has(t, "soutien gorge", "lingerie", "culotte", "nuisette")) return femmes ? "Lingerie et pyjamas" : null;
  if (has(t, "calecon", "boxer", "slip", "chaussette")) return femmes ? "Lingerie et pyjamas" : "Sous-vêtements et chaussettes";
  if (has(t, "survetement", "brassiere", "maillot")) return femmes ? "Vêtements de sport" : "Vêtements de sport et accessoires";
  if (has(t, "blazer", "costume", "tailleur")) return femmes ? "Blazers et tailleurs" : "Costumes et blazers";
  if (has(t, "manteau", "parka", "trench", "caban")) return femmes ? "Manteaux et vestes" : "Manteaux et vestes › Manteaux";
  if (has(t, "doudoune sans manche", "gilet sans manche", "veste sans manche")) return femmes ? "Manteaux et vestes" : "Manteaux et vestes › Vestes sans manches";
  if (has(t, "veste", "blouson", "doudoune", "bomber", "coupe vent", "perfecto", "polaire", "anorak", "teddy"))
    return femmes ? "Manteaux et vestes" : "Manteaux et vestes › Vestes";
  if (has(t, "jean")) return "Jeans";
  if (has(t, "pantalon", "chino", "jogging", "jogger", "legging", "cargo")) return femmes ? "Pantalons et leggings" : "Pantalons";
  if (has(t, "sweat", "hoodie", "pull", "cardigan", "gilet", "col roule", "maille", "sweatshirt")) return femmes ? "Sweats et sweats à capuche" : "Sweats et pulls";
  if (has(t, "t shirt", "tee shirt", "tshirt", "tee", "polo", "chemise", "chemisier", "blouse", "debardeur", "top", "haut", "body", "crop top", "marcel"))
    return "Hauts et t-shirts";
  return null;
}

/** Chemin complet tel qu'on le retrouve dans le menu de Vinted. */
export function categoryPath(rayon: Rayon | null, rubrique: string | null): string | null {
  if (!rayon || !rubrique) return null;
  if (rayon === "Enfants") return null; // arborescence par âge et par sexe : à choisir dans Vinted
  return `${rayon} › Vêtements › ${rubrique}`;
}

export function suggestCategory(type: string, rayon: Rayon | null, extra = ""): string | null {
  return categoryPath(rayon, categoryFor(type, rayon, extra));
}

/** Toutes les catégories connues, pour les suggestions de saisie. */
export function knownCategoryPaths(): string[] {
  return (Object.keys(VINTED_CATEGORIES) as (keyof typeof VINTED_CATEGORIES)[]).flatMap((r) => VINTED_CATEGORIES[r].map((c) => `${r} › Vêtements › ${c}`));
}
