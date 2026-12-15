import "server-only";
import { mappingOf, photosSignature } from "@/lib/vinted/pro";
import { photosOfArticle } from "@/lib/server/store/db";
import type { Article, Photo } from "@/lib/types";
import { suggestCategory } from "@/lib/listing/category";
import type { VintedImport } from "@/lib/vinted/types";
import { mergeRepublishHints } from "@/lib/vinted/republish-hints";

/** Données d'un article pour le panneau de l'extension : rappels des listes de Vinted et photos préparées. */

const conf = (f: { status: string; value: string }) => (f.status === "confirmed" ? f.value.trim() : "");

/** Ce qui se choisit dans les listes de Vinted : le panneau le choisit (mode remplissage) ou le rappelle avec un bouton « Copier ». */
export function hintsOf(a: Article) {
  const own = a.vinted?.category ?? null;
  return {
    // chemin complet tel qu'il apparaît dans le menu de Vinted (Hommes › Vêtements › Shorts › Shorts en jean)
    categorie: own ?? suggestCategory(a.fields.type.value, a.vinted?.rayon ?? null, a.fields.details.value) ?? "",
    categorieConfirmee: !!own && !!a.vinted?.categoryConfirmed,
    // mot tapé dans « Trouver une catégorie » de Vinted pour retrouver le dernier niveau
    type: a.fields.type.value.trim(),
    marque: conf(a.fields.marque),
    taille: conf(a.fields.taille),
    etat: conf(a.fields.etat),
    couleur: conf(a.fields.couleur),
    matiere: conf(a.fields.matiere),
  };
}

/** Photos préparées (clés), dans l'ordre demandé ; vide si elles ont changé depuis leur préparation. */
export function preparedPhotos(a: Article, order?: string[]) {
  const m = mappingOf(a);
  const byId = new Map(photosOfArticle<Photo>(a.id).map((p) => [p.id, p]));
  const kept = a.photoIds.map((id) => byId.get(id)).filter((p): p is Photo => !!p && p.includeInExport);
  // photos préparées avant une retouche, un changement de fond ou d'ordre : elles ne sont plus proposées
  const stale = m.photos.length > 0 && !!m.photosSig && m.photosSig !== photosSignature(a, kept);
  let photos = m.photos;
  if (order?.length) {
    const rank = (id: string) => (order.indexOf(id) < 0 ? 999 : order.indexOf(id));
    photos = [...photos].sort((x, y) => rank(x.photoId) - rank(y.photoId));
  }
  return { kept, stale, keys: stale ? [] : photos.map((p) => p.key) };
}

/** Republication à l'identique : la fiche complétée par ce que l'annonce d'origine affichait sur Vinted. */
export function republishHints(a: Article, imp: VintedImport | null) {
  return mergeRepublishHints(hintsOf(a), a, imp);
}
