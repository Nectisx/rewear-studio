"use client";

import { scoreListing } from "@/lib/listing/listing-score";
import Link from "next/link";
import clsx from "clsx";
import { Check, Clock3, Eye, FlaskConical, Heart, Images, MapPin, Trash2 } from "lucide-react";
import { articlePhotos, missingReasons, useStudio } from "@/lib/client/store";
import type { Article } from "@/lib/types";
import { ageInfo, euros, lifecycleOf, stockOf } from "@/lib/stock";
import { LifecycleBadge } from "../ui/badges";
import { FinalThumb } from "../final-thumb";

export function articleTitle(a: Article) {
  return a.listing.title || [a.fields.type.value, a.fields.couleur.value].filter(Boolean).join(" ") || "Article sans titre";
}

/** Ce qui empêche l'article d'être « Prêt » ou publié, en mots courts. */
export function reasonsOf(a: Article, photosMap: ReturnType<typeof useStudio.getState>["photos"]) {
  const lc = lifecycleOf(a);
  if (lc !== "a_verifier" && lc !== "pret" && lc !== "brouillon") return [];
  const out = lc === "a_verifier" ? missingReasons(a, articlePhotos(a, photosMap)) : lc === "brouillon" ? [articlePhotos(a, photosMap).length ? "photos à traiter" : "aucune photo"] : [];
  if (a.pricing?.askingPrice == null) out.push("prix à fixer");
  return out;
}

/** Carte d'article (grille du Stock et articles récents de l'accueil). */
export function ArticleCard({
  article,
  index = 0,
  onDelete,
  selected,
  onSelect,
}: {
  article: Article;
  index?: number;
  onDelete?: () => void;
  selected?: boolean;
  onSelect?: (v: boolean) => void;
}) {
  const photosMap = useStudio((s) => s.photos);
  const photos = articlePhotos(article, photosMap);
  const main = photos[0];
  const stock = stockOf(article);
  const title = articleTitle(article);
  const price = article.pricing?.askingPrice ?? null;
  const reasons = reasonsOf(article, photosMap);
  const ls = scoreListing(article, photos);
  return (
    <li
      className={clsx("card group relative overflow-hidden animate-fade-up transition-shadow hover:shadow-lg hover:shadow-black/30", selected && "ring-2 ring-primary/70")}
      style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}
      data-testid="article-card"
    >
      <Link href={`/studio/${article.id}`} className="focus-ring block rounded-lg" aria-label={`Ouvrir ${stock.ref} · ${title}`}>
        <div className="relative aspect-[3/4] overflow-hidden">
          {main ? (
            <FinalThumb photo={main} article={article} alt={`Photo de ${stock.ref}`} className="h-full w-full" imgClassName="transition-transform duration-500 group-hover:scale-[1.03]" />
          ) : (
            <div className="grid h-full w-full place-items-center bg-ink-800 text-fg-subtle">
              <Images className="size-6" aria-hidden />
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/70 to-transparent" aria-hidden />
          <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
            <LifecycleBadge value={lifecycleOf(article)} busy={article.status === "traitement"} className="!bg-black/70 backdrop-blur" />
            {article.demo && (
              <span className="inline-flex h-6 items-center gap-1 rounded-full border border-sky-200/25 bg-black/60 px-2 text-[11px] text-sky-100 backdrop-blur">
                <FlaskConical className="size-3" aria-hidden /> Exemple
              </span>
            )}
          </div>
          <span className="absolute bottom-2.5 left-3 text-[11px] text-white/85">
            {photos.length} photo{photos.length > 1 ? "s" : ""}
          </span>
          {price !== null && <span className="absolute bottom-2 right-3 text-[15px] font-semibold tabular-nums text-white">{euros(price)}</span>}
        </div>
        <div className="px-3.5 pb-3.5 pt-3">
          <p className="line-clamp-2 min-h-[2.5rem] text-sm font-medium leading-snug">{title}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-fg-muted">
            <span className="font-medium text-fg">{stock.ref}</span>
            {stock.location && (
              <span className="inline-flex min-w-0 items-center gap-0.5">
                <MapPin className="size-3 shrink-0" aria-hidden />
                <span className="truncate">{stock.location}</span>
              </span>
            )}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-fg-muted">
            <span className="inline-flex items-center gap-1">
              <Clock3 className="size-3" aria-hidden /> {ageInfo(article).label}
            </span>
            {stock.stage === "en_ligne" && stock.views !== null && (
              <span className="inline-flex items-center gap-0.5" title="Vues">
                <Eye className="size-3" aria-label="Vues" /> {stock.views}
              </span>
            )}
            {stock.stage === "en_ligne" && stock.favorites !== null && (
              <span className="inline-flex items-center gap-0.5" title="Favoris">
                <Heart className="size-3" aria-label="Favoris" /> {stock.favorites}
              </span>
            )}
          </p>
          {!article.demo && stock.stage !== "vendu" && stock.stage !== "expedie" && (
            <p className="mt-1.5 flex items-center gap-1.5 text-[11.5px]" data-testid="card-listing-score" title={ls.tips.length ? `Pour gagner des points : ${ls.tips.slice(0, 2).map((t) => `${t.text} (+${t.points})`).join(" ; ")}` : "Annonce complète"}>
              <span className={clsx("rounded-full px-1.5 py-0.5 font-medium tabular-nums", ls.score >= 80 ? "bg-primary/15 text-primary" : ls.score >= 50 ? "bg-amber-200/10 text-amber-100" : "bg-red-400/10 text-red-200")}>
                {ls.score}/100
              </span>
              <span className="min-w-0 truncate text-fg-subtle">{ls.tips[0] ? `${ls.tips[0].text} (+${ls.tips[0].points})` : "Annonce complète"}</span>
            </p>
          )}
          {reasons.length > 0 && (
            <p className="mt-1.5 line-clamp-2 text-[11.5px] text-amber-100/90" data-testid="card-reasons">
              {reasons.join(" · ")}
            </p>
          )}
        </div>
      </Link>
      {onSelect && (
        <label
          className={clsx(
            "absolute right-2.5 top-2.5 grid size-9 cursor-pointer place-items-center rounded-full border bg-black/60 backdrop-blur transition",
            selected ? "border-primary bg-primary text-primary-fg" : "border-white/15 text-transparent hover:text-primary-fg/70 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100",
          )}
          title="Sélectionner"
        >
          <input type="checkbox" className="sr-only" checked={!!selected} onChange={(e) => onSelect(e.target.checked)} aria-label={`Sélectionner ${stock.ref}`} />
          <Check className="size-4" aria-hidden />
        </label>
      )}
      {onDelete && !onSelect && (
        <button
          type="button"
          onClick={onDelete}
          className="focus-ring absolute right-2.5 top-2.5 grid size-9 place-items-center rounded-full border border-white/10 bg-black/60 text-fg-muted opacity-100 backdrop-blur transition hover:text-red-200 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
          aria-label={`Supprimer ${title}`}
        >
          <Trash2 className="size-4" />
        </button>
      )}
    </li>
  );
}
