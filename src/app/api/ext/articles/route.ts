import { connection } from "next/server";
import { EXT_API_VERSION, extGuard } from "@/lib/server/ext";
import { allArticles, getSettings, listings, tasks } from "@/lib/server/vinted/db";
import { mappingOf, photosSignature, proDescription, proTitle } from "@/lib/vinted/pro";
import { photosOfArticle } from "@/lib/server/store/db";
import type { Article, Photo } from "@/lib/types";
import { suggestCategory } from "@/lib/listing/category";
import { brandSuggestion } from "@/lib/listing/brands";

const conf = (f: { status: string; value: string }) => (f.status === "confirmed" ? f.value.trim() : "");

/** Ce qui se choisit dans les listes de Vinted : le panneau le choisit (mode remplissage) ou le rappelle avec un bouton « Copier ». */
function hintsOf(a: Article) {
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
function preparedPhotos(a: Article, order?: string[]) {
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

/** Articles à poster, pour l'extension : textes, prix, rappels à choisir sur Vinted, photos préparées. */
export async function GET(req: Request) {
  await connection();
  const blocked = extGuard(req);
  if (blocked) return blocked;
  const s = getSettings();
  const pending = new Set(tasks.all().filter((t) => t.status === "a_faire" && t.kind === "publier").map((t) => t.articleId));
  const mine = allArticles().filter((a) => !a.demo);
  // ce qui manque pour qu'un article de l'atelier soit proposé : l'extension le dit au lieu d'un panneau vide
  const lacks = (a: (typeof mine)[number]) => [!proTitle(a) && "titre", a.pricing?.askingPrice == null && "prix"].filter((x): x is string => !!x);
  const waiting = mine
    .filter((a) => a.stock?.stage === "atelier" && lacks(a).length > 0)
    .sort((x, y) => (x.stock?.ref ?? "").localeCompare(y.stock?.ref ?? "", "fr", { numeric: true }))
    .slice(0, 50)
    .map((a) => ({ id: a.id, ref: a.stock?.ref ?? "", title: proTitle(a), missing: lacks(a) }));
  const online = mine.filter((a) => a.stock?.stage === "en_ligne").length;
  const articles = mine
    .filter((a) => a.stock?.stage === "atelier" && lacks(a).length === 0)
    .filter((a) => !listings.ofArticle(a.id).some((l) => l.status === "en_ligne"))
    .sort((x, y) => Number(y.status === "pret") - Number(x.status === "pret") || (x.stock?.ref ?? "").localeCompare(y.stock?.ref ?? "", "fr", { numeric: true }))
    .slice(0, 200)
    .map((a) => {
      const { kept, stale, keys } = preparedPhotos(a);
      const issues: string[] = [];
      if (a.status !== "pret") issues.push("article encore « À compléter » dans REWEAR");
      if (kept[0] && ["etiquette", "detail", "defaut", "logo"].includes(kept[0].role)) issues.push("la photo principale est un gros plan : mettez une vue d'ensemble en premier");
      if (kept.length > 0 && kept.every((p) => p.versions.length === 0 && !p.keepOriginalBackground)) issues.push("photos non retouchées (fond d'origine)");
      // faute de frappe sur la marque : elle partirait telle quelle dans le titre et la description de Vinted
      const brand = a.fields.marque.value.trim();
      const known = brand ? brandSuggestion(brand) : null;
      if (known) issues.push(`marque « ${brand} » : vouliez-vous dire « ${known} » ? Corrigez-la dans la fiche, puis régénérez le texte`);
      return {
        id: a.id,
        ref: a.stock?.ref ?? "",
        ready: a.status === "pret",
        todo: pending.has(a.id),
        title: proTitle(a),
        description: proDescription(a),
        price: a.pricing!.askingPrice,
        // choisi par le panneau dans les listes de Vinted (valeurs confirmées seulement), sinon rappelé
        hints: hintsOf(a),
        photos: keys,
        photosStale: stale,
        issues,
      };
    });
  // republication assistée : les tâches « republier » ouvertes, avec le titre retouché et les photos dans le nouvel ordre
  const republish = tasks
    .all()
    .filter((t) => t.status === "a_faire" && t.kind === "republier" && t.articleId)
    .slice(0, 50)
    .flatMap((t) => {
      const a = mine.find((x) => x.id === t.articleId);
      if (!a) return [];
      const p = t.payload as { title?: string; price?: number; photoOrder?: string[]; republishOf?: string | null };
      const old = p.republishOf ? listings.get(p.republishOf) : null;
      const { stale, keys } = preparedPhotos(a, p.photoOrder);
      return [
        {
          taskId: t.id,
          id: a.id,
          ref: a.stock?.ref ?? "",
          title: p.title || proTitle(a),
          description: proDescription(a),
          price: typeof p.price === "number" ? p.price : a.pricing?.askingPrice ?? 0,
          hints: hintsOf(a),
          photos: keys,
          photosStale: stale,
          // l'annonce actuelle, à supprimer vous-même sur Vinted avant de remettre l'article
          oldUrl: old?.url ?? null,
          oldTitle: old?.title ?? null,
        },
      ];
    });
  return Response.json({ apiVersion: EXT_API_VERSION, mode: s.account.linked ? s.connector : null, articles, waiting, online, republish });
}
