import type { Article, Photo } from "../types";

/**
 * Score d'annonce sur 100, sans IA : ce qui fait vendre sur Vinted (photos complètes, informations confirmées,
 * mesures, titre clair, description, prix). Chaque critère manquant devient un conseil, triés par points gagnés.
 */
export interface ListingTip {
  points: number;
  text: string;
}

export interface ListingScore {
  score: number;
  tips: ListingTip[];
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const CLOSEUPS = ["logo", "etiquette", "detail", "defaut"];

export function scoreListing(a: Article, photos: Photo[]): ListingScore {
  const tips: ListingTip[] = [];
  let score = 0;
  const crit = (ok: boolean, points: number, tip: string) => {
    if (ok) score += points;
    else tips.push({ points, text: tip });
  };
  const kept = photos.filter((p) => p.includeInExport);
  const confirmed = (k: keyof Article["fields"]) => a.fields[k].status === "confirmed" && !!a.fields[k].value.trim();

  if (kept.length >= 5) score += 15;
  else if (kept.length >= 3) {
    score += 8;
    tips.push({ points: 7, text: `Ajoutez ${5 - kept.length} photo${5 - kept.length > 1 ? "s" : ""} (5 au moins : face, dos, étiquette, détail)` });
  } else tips.push({ points: 15, text: "Ajoutez des photos : 5 au moins (face, dos, étiquette, détail)" });
  crit(kept.some((p) => p.role === "etiquette"), 10, "Ajoutez une photo de l'étiquette (taille, composition)");
  crit(!!kept[0] && !CLOSEUPS.includes(kept[0].role), 10, "Mettez une vue d'ensemble en photo principale");

  crit(confirmed("marque"), 8, "Confirmez la marque");
  crit(confirmed("taille"), 8, "Confirmez la taille");
  crit(confirmed("etat"), 8, "Indiquez l'état");
  crit(confirmed("couleur"), 4, "Confirmez la couleur");
  crit(confirmed("matiere"), 4, "Indiquez la matière");
  crit(a.measurements.filter((m) => m.value.trim()).length >= 2, 10, "Ajoutez 2 mesures (ex. largeur aisselles, longueur)");

  const title = fold(a.listing.title);
  const has = (k: keyof Article["fields"]) => {
    const v = fold(a.fields[k].value.trim());
    return !!v && title.includes(v.split(/\s+/)[0]);
  };
  crit(!!title && has("type") && (has("marque") || !confirmed("marque")) && (has("taille") || !confirmed("taille")), 10, "Titre : type + marque + taille");
  crit(!!(a.listing.courte || a.listing.standard || a.listing.detaillee).trim(), 8, "Rédigez la description");
  crit(a.pricing?.askingPrice != null, 5, "Fixez un prix");

  tips.sort((x, y) => y.points - x.points);
  return { score: Math.max(0, Math.min(100, score)), tips };
}
