import type { Article } from "@/lib/types";
import type { VintedImport } from "@/lib/vinted/types";

type Hints = { categorie: string; marque: string; taille: string; etat: string; couleur: string; matiere: string };

/**
 * Republication à l'identique : ce que l'annonce d'origine affichait sur Vinted (relevé sur son dressing ou sa page)
 * complète la fiche. Ces libellés sont ceux des listes de Vinted, donc retrouvés tels quels. Une valeur confirmée
 * dans REWEAR reste prioritaire ; à défaut, la valeur de la fiche même non confirmée (elle était déjà en ligne).
 */
export function mergeRepublishHints<H extends Hints>(h: H, a: Pick<Article, "fields" | "vinted">, imp: VintedImport | null): H {
  const path = (imp?.category ?? []).filter((x) => !/^(accueil|home)$/i.test(x.trim()));
  const pick = (confirmed: string, fromVinted: string | undefined, raw: string) => confirmed || (fromVinted ?? "").trim() || raw.trim();
  return {
    ...h,
    categorie: a.vinted?.category ?? (path.length ? path.join(" › ") : h.categorie),
    marque: pick(h.marque, imp?.brand, a.fields.marque.value),
    taille: pick(h.taille, imp?.size, a.fields.taille.value),
    etat: pick(h.etat, imp?.etat, a.fields.etat.value),
    couleur: pick(h.couleur, imp?.couleur, a.fields.couleur.value),
    matiere: pick(h.matiere, imp?.matiere, a.fields.matiere.value),
  };
}
