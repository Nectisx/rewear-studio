import { z } from "zod";

/**
 * Forme minimale des enregistrements que le navigateur envoie au PC. Le serveur refuse un article
 * ou une photo mal formés (bug, onglet d'une vieille version) au lieu de les garder, ce qui ferait
 * planter l'affichage au chargement suivant. Volontairement souple : seuls les champs dont l'app a
 * besoin pour s'afficher sont exigés, le reste passe tel quel.
 */
const id = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);

export const RECORD_SCHEMAS = {
  articles: z.looseObject({
    id,
    photoIds: z.array(z.string()),
    fields: z.record(z.string(), z.looseObject({ value: z.string(), status: z.string() })),
    listing: z.looseObject({}),
  }),
  photos: z.looseObject({ id, articleId: id, role: z.string() }),
  presets: z.looseObject({ id }),
  scenes: z.looseObject({ id }),
} as const;
