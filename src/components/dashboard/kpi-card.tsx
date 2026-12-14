"use client";

import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { computeKpis, PERIOD_LABELS, type Period } from "@/lib/kpi";
import { euros, stockOf } from "@/lib/stock";
import { useStudio } from "@/lib/client/store";
import type { Article } from "@/lib/types";
import { RevenueChart } from "./revenue-chart";
import { initComptaPrefs, useComptaPrefs } from "@/lib/client/compta-prefs";
import { tauxCotisations, totalDepenses } from "@/lib/compta";

const pct = (n: number | null) => (n === null ? "—" : `${Math.round(n * 100)} %`);

/** Ventes du stock et bornes de la courbe pour la période (appelé une fois le stock chargé, donc au navigateur). */
function chartData(list: Article[], period: Period, now = Date.now()) {
  const sales = list.flatMap((a) => {
    const s = stockOf(a);
    return !a.demo && (s.stage === "vendu" || s.stage === "expedie") && s.soldAt && s.salePrice !== null ? [{ date: s.soldAt, amount: s.salePrice }] : [];
  });
  const first = sales.reduce((m, s) => Math.min(m, s.date), now);
  // mêmes bornes que les chiffres clés, pour que le total de la courbe soit celui de la tuile
  const from = period === "7j" ? now - 7 * 86_400_000 : period === "30j" ? now - 30 * 86_400_000 : Math.min(first, now - 30 * 86_400_000);
  const sum = (a: number, b: number) => Math.round(sales.filter((s) => s.date >= a && s.date < b).reduce((t, s) => t + s.amount, 0) * 100) / 100;
  // période précédente de même longueur (sans objet pour « depuis le début »)
  const len = now - from;
  const previous = period === "tout" ? null : sum(from - len, from);
  const d = new Date(now);
  const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  return { sales, from, to: now, previous, month: sum(monthStart, now + 1), monthName: d.toLocaleDateString("fr-FR", { month: "long" }) };
}

/** Chiffres clés : ventes, marge, délai, marques. */
export function KpiCard() {
  const ready = useStudio((s) => s.ready);
  const articles = useStudio((s) => s.articles);
  const [period, setPeriod] = useState<Period>("30j");
  const list = useMemo(() => Object.values(articles), [articles]);
  // calculés seulement une fois le stock chargé (jamais pendant le rendu serveur : ils lisent l'heure)
  const k = useMemo(() => (ready ? computeKpis(list, period) : null), [ready, list, period]);
  const chart = useMemo(() => (ready ? chartData(list, period) : null), [ready, list, period]);
  useEffect(() => initComptaPrefs(), []);
  const { depenses, objectifMensuel, compta } = useComptaPrefs();
  const active = list.some((a) => !a.demo && a.stock && a.stock.stage !== "atelier");
  // les alertes et notifications vivent dans « À faire » et sous la cloche ; ici, seulement les chiffres
  if (!ready || !k || !active) return null;

  const dep = chart ? totalDepenses(depenses, chart.from, chart.to + 1) : 0;
  const cotis = chart ? Math.round(k.revenue * tauxCotisations(compta, chart.to).total * 100) / 100 : 0;
  const net = Math.round((k.margin - dep - cotis) * 100) / 100;
  const delta = chart?.previous ? Math.round(((k.revenue - chart.previous) / chart.previous) * 100) : null;
  const tiles: { label: string; value: string; hint?: string; testId?: string }[] = [
    {
      label: "Chiffre d'affaires",
      value: euros(k.revenue),
      hint: `${k.sales} vente${k.sales > 1 ? "s" : ""}${delta !== null ? ` · ${delta >= 0 ? "+" : ""}${delta} % vs période précédente` : ""}`,
      testId: "kpi-revenue",
    },
    { label: "Marge brute", value: euros(k.margin), hint: k.marginKnown < k.sales ? `${k.marginKnown}/${k.sales} ventes avec prix d'achat` : k.revenue ? `${Math.round((k.margin / k.revenue) * 100)} % du CA` : undefined, testId: "kpi-margin" },
    { label: "Bénéfice réel", value: euros(net), hint: `après dépenses et cotisations · ${euros(cotis)} à mettre de côté`, testId: "kpi-net" },
    { label: "Taux de vente", value: pct(k.sellThrough), hint: "vendus / (vendus + en ligne)", testId: "kpi-sellthrough" },
    { label: "Délai moyen avant vente", value: k.avgDaysToSell === null ? "—" : `${String(k.avgDaysToSell).replace(".", ",")} j`, hint: "de la mise en ligne à la vente", testId: "kpi-days" },
    { label: "En ligne", value: String(k.online), hint: k.onlineValue ? `${euros(k.onlineValue)} affichés` : undefined },
    { label: "Stock immobilisé", value: euros(k.tiedUp), hint: "prix d'achat des invendus" },
  ];

  return (
    <section aria-labelledby="kpi-title" className="card p-5 md:col-span-6" data-testid="kpi-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="kpi-title" className="text-[14px] font-semibold text-white">
          Chiffres clés
        </h2>
        <div role="radiogroup" aria-label="Période" className="flex gap-1">
          {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={period === p}
              onClick={() => setPeriod(p)}
              className={clsx("focus-ring h-8 rounded-full px-3 text-[12px]", period === p ? "bg-primary text-primary-fg" : "text-fg-muted hover:bg-white/[0.06] hover:text-fg")}
            >
              {PERIOD_LABELS[p]}
            </button>
          ))}
        </div>
      </div>

      {objectifMensuel && chart && (
        <div className="mt-4" data-testid="kpi-objectif">
          <div className="flex justify-between text-[12px] text-fg-muted">
            <span>Objectif de {chart.monthName}</span>
            <span className="tabular-nums">
              {euros(chart.month)} / {euros(objectifMensuel)}
              {chart.month >= objectifMensuel && " · atteint"}
            </span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={objectifMensuel} aria-valuenow={chart.month} aria-label={`Objectif de ${chart.monthName}`}>
            <div className="h-full rounded-full bg-primary shadow-[0_0_10px_rgb(52_224_189/0.6)]" style={{ width: `${Math.min(100, (chart.month / objectifMensuel) * 100)}%` }} />
          </div>
        </div>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
            <dt className="text-[11px] text-fg-subtle">{t.label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums tracking-tight" data-testid={t.testId}>
              {t.value}
            </dd>
            {t.hint && <dd className="mt-0.5 text-[10.5px] leading-tight text-fg-subtle">{t.hint}</dd>}
          </div>
        ))}
      </dl>

      {chart && <RevenueChart sales={chart.sales} from={chart.from} to={chart.to} />}

      <div className="mt-5">
        <div>
          <h3 className="text-xs font-medium text-fg-muted">Marques qui se vendent le mieux</h3>
          {k.topBrands.length ? (
            <ol className="mt-2 grid gap-1.5" data-testid="top-brands">
              {k.topBrands.map((b, i) => (
                <li key={b.brand} className="flex items-center justify-between gap-3 text-[13px]">
                  <span className="min-w-0 truncate">
                    <span className="mr-2 text-fg-subtle tabular-nums">{i + 1}.</span>
                    {b.brand}
                  </span>
                  <span className="shrink-0 tabular-nums text-fg-muted">
                    {b.sales} vente{b.sales > 1 ? "s" : ""} · {euros(b.revenue)}
                    {b.avgDays !== null && ` · ${String(b.avgDays).replace(".", ",")} j`}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-2 text-[13px] text-fg-subtle">Pas encore de vente sur la période.</p>
          )}
        </div>

      </div>
    </section>
  );
}
