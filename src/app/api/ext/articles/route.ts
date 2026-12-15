import { connection } from "next/server";
import { EXT_API_VERSION, extGuard } from "@/lib/server/ext";
import { allArticles, getSettings, listings, tasks } from "@/lib/server/vinted/db";
import { proDescription, proTitle } from "@/lib/vinted/pro";
import { republishHints, preparedPhotos } from "@/lib/server/vinted/ext-article";
import { brandSuggestion } from "@/lib/listing/brands";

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
        hints: republishHints(a, null),
        photos: keys,
        photosStale: stale,
        issues,
      };
    });
  // republication assistée : les tâches « republier » ouvertes, avec le titre retouché et les photos dans le nouvel ordre
  const republish = tasks
    .all()
    .filter((t) => t.status === "a_faire" && t.kind === "republier" && t.articleId && !t.payload.run)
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
          hints: republishHints(a, null),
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
