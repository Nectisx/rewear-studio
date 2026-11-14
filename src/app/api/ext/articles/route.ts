import { connection } from "next/server";
import { extGuard } from "@/lib/server/ext";
import { allArticles, getSettings, listings, tasks } from "@/lib/server/vinted/db";
import { mappingOf, photosSignature, proDescription, proTitle } from "@/lib/vinted/pro";
import { photosOfArticle } from "@/lib/server/store/db";
import type { Photo } from "@/lib/types";
import { categoryFor } from "@/lib/listing/category";

/** Articles à poster, pour l'extension : textes, prix, rappels à choisir sur Vinted, photos préparées. */
export async function GET(req: Request) {
  await connection();
  const blocked = extGuard(req);
  if (blocked) return blocked;
  const s = getSettings();
  const conf = (f: { status: string; value: string }) => (f.status === "confirmed" ? f.value.trim() : "");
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
      const m = mappingOf(a);
      const byId = new Map(photosOfArticle<Photo>(a.id).map((p) => [p.id, p]));
      const kept = a.photoIds.map((id) => byId.get(id)).filter((p): p is Photo => !!p && p.includeInExport);
      // photos préparées avant une retouche, un changement de fond ou d'ordre : elles ne sont plus proposées
      const stale = m.photos.length > 0 && !!m.photosSig && m.photosSig !== photosSignature(a, kept);
      const issues: string[] = [];
      if (a.status !== "pret") issues.push("article encore « À compléter » dans REWEAR");
      if (kept[0] && ["etiquette", "detail", "defaut", "logo"].includes(kept[0].role)) issues.push("la photo principale est un gros plan : mettez une vue d'ensemble en premier");
      if (kept.length > 0 && kept.every((p) => p.versions.length === 0 && !p.keepOriginalBackground)) issues.push("photos non retouchées (fond d'origine)");
      return {
        id: a.id,
        ref: a.stock?.ref ?? "",
        ready: a.status === "pret",
        todo: pending.has(a.id),
        title: proTitle(a),
        description: proDescription(a),
        price: a.pricing!.askingPrice,
        // à choisir vous-même dans les listes de Vinted
        hints: {
          categorie: a.vinted?.category ?? categoryFor(a.fields.type.value, a.vinted?.rayon ?? null) ?? "",
          marque: conf(a.fields.marque),
          taille: conf(a.fields.taille),
          etat: conf(a.fields.etat),
          couleur: conf(a.fields.couleur),
          matiere: conf(a.fields.matiere),
        },
        photos: stale ? [] : m.photos.map((p) => p.key),
        photosStale: stale,
        issues,
      };
    });
  return Response.json({ mode: s.account.linked ? s.connector : null, articles, waiting, online });
}
