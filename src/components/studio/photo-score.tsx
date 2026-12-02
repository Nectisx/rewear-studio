"use client";

import clsx from "clsx";
import { CheckCircle2, Crop, Focus, Gauge, SunMedium, Wallpaper } from "lucide-react";
import type { Article, Photo } from "@/lib/types";
import { scoreArticle, scorePhoto, scoreTone, type ScoreAxis } from "@/lib/photo-score";

const AXIS_ICON: Record<ScoreAxis, typeof Wallpaper> = {
  fond: Wallpaper,
  lumiere: SunMedium,
  cadrage: Crop,
  nettete: Focus,
};

const TONE_TEXT = {
  good: "text-emerald-300",
  fair: "text-amber-200",
  poor: "text-red-300",
} as const;

const TONE_BAR = {
  good: "bg-emerald-400",
  fair: "bg-amber-300",
  poor: "bg-red-400",
} as const;

function fr(n: number) {
  return String(n).replace(".", ",");
}

/** Pastille « 8/10 » posée sur l'aperçu. */
export function ScoreBadge({ photo, article }: { photo: Photo; article: Article }) {
  const s = scorePhoto(photo, article.style);
  const tone = scoreTone(s.score);
  return (
    <span
      className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur"
      data-testid="photo-score-badge"
      title={s.provisional ? "Note provisoire : photo pas encore retouchée" : "Note de la photo"}
    >
      <Gauge className={clsx("size-3", TONE_TEXT[tone])} aria-hidden />
      {s.score}/10{s.provisional ? " · provisoire" : ""}
    </span>
  );
}

/** Note sur 10 de la photo affichée, avec le détail fond / lumière / cadrage / netteté et la correction à faire. */
export function PhotoScoreCard({ photo, article, photos }: { photo: Photo; article: Article; photos: Photo[] }) {
  const s = scorePhoto(photo, article.style);
  const tone = scoreTone(s.score);
  const avg = scoreArticle(photos, article.style);
  const fixes = s.items.filter((i) => !i.ok);
  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3" aria-labelledby="photo-score-title" data-testid="photo-score">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 id="photo-score-title" className="flex items-baseline gap-2 text-sm font-medium text-fg">
          Note de la photo
          <span className={clsx("text-lg font-semibold tabular-nums", TONE_TEXT[tone])}>{s.score}/10</span>
          {s.provisional && <span className="text-[12px] font-normal text-fg-subtle">provisoire, avant retouche</span>}
        </h3>
        {avg !== null && photos.length > 1 && (
          <span className="text-[12px] text-fg-muted">
            Moyenne de l&apos;article : <strong className="font-medium tabular-nums text-fg">{fr(avg)}/10</strong>
          </span>
        )}
      </div>
      <ul className="mt-2.5 grid gap-2 sm:grid-cols-2">
        {s.items.map((i) => {
          const Icon = AXIS_ICON[i.axis];
          const t = scoreTone((i.points / i.max) * 10);
          return (
            <li key={i.axis} className="flex gap-2.5 text-[12.5px]">
              <Icon className={clsx("mt-0.5 size-3.5 shrink-0", i.ok ? "text-fg-subtle" : TONE_TEXT[t])} aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-fg">{i.label}</span>
                  <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/10" aria-hidden>
                    <span className={clsx("block h-full rounded-full", TONE_BAR[t])} style={{ width: `${(i.points / i.max) * 100}%` }} />
                  </span>
                  <span className="tabular-nums text-fg-muted">
                    {i.points}/{i.max}
                  </span>
                </div>
                <p className={clsx("mt-0.5 leading-snug", i.ok ? "text-fg-subtle" : "text-fg-muted")}>{i.advice}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {fixes.length === 0 && (
        <p className="mt-2.5 inline-flex items-center gap-1.5 text-[12.5px] text-emerald-300">
          <CheckCircle2 className="size-3.5" aria-hidden /> Prête pour Vinted.
        </p>
      )}
    </section>
  );
}
