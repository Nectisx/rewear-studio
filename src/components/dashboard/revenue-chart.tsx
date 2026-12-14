"use client";

import { useId, useMemo, useState } from "react";
import { revenueSeries, type SalePoint } from "@/lib/revenue-series";
import { euros } from "@/lib/stock";

const W = 1000;
const H = 230;
const PAD = { l: 52, r: 14, t: 12, b: 28 };

/** Arrondi « joli » au-dessus du maximum, pour les graduations. */
function niceMax(v: number) {
  if (v <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

/** Courbe lissée (Catmull-Rom → Bézier), sans dépassement sous zéro. */
function smooth(pts: [number, number][]) {
  if (pts.length < 2) return pts.length ? `M${pts[0][0]},${pts[0][1]}` : "";
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[Math.max(0, i - 1)];
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const [x3, y3] = pts[Math.min(pts.length - 1, i + 2)];
    const floor = H - PAD.b;
    const c1y = Math.min(floor, y1 + (y2 - y0) / 6);
    const c2y = Math.min(floor, y2 - (y3 - y1) / 6);
    d += ` C${x1 + (x2 - x0) / 6},${c1y} ${x2 - (x3 - x1) / 6},${c2y} ${x2},${y2}`;
  }
  return d;
}

/** Chiffre d'affaires sur la période : un point par jour, semaine ou mois ; la période en cours en pointillé. */
export function RevenueChart({ sales, from, to }: { sales: SalePoint[]; from: number; to: number }) {
  const id = useId();
  const points = useMemo(() => revenueSeries(sales, from, to), [sales, from, to]);
  const [hover, setHover] = useState<number | null>(null);
  if (points.length < 2) return null;

  const max = niceMax(Math.max(...points.map((p) => p.value)));
  const x = (i: number) => PAD.l + (i / (points.length - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  const xy = points.map((p, i): [number, number] => [x(i), y(p.value)]);
  const lastFull = points[points.length - 1].partial ? points.length - 2 : points.length - 1;
  const solid = xy.slice(0, lastFull + 1);
  const dashed = xy.slice(lastFull);
  const area = `${smooth(xy)} L${x(points.length - 1)},${H - PAD.b} L${x(0)},${H - PAD.b} Z`;
  const ticks = [0, max / 2, max];
  const every = Math.ceil(points.length / 6);
  const total = points.reduce((t, p) => t + p.value, 0);
  const h = hover !== null ? points[hover] : null;

  return (
    <figure className="relative mt-4" data-testid="revenue-chart">
      <figcaption className="mb-1 flex items-baseline justify-between text-xs text-fg-muted">
        <span>Chiffre d&apos;affaires</span>
        <span className="tabular-nums text-fg-subtle">{h ? `${h.label} : ${euros(h.value)}` : `total ${euros(total)}`}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full text-primary"
        role="img"
        aria-label={`Chiffre d'affaires de ${points[0].label} à ${points[points.length - 1].label} : ${euros(total)} au total, maximum ${euros(Math.max(...points.map((p) => p.value)))}.`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          const i = Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * (points.length - 1));
          setHover(Math.max(0, Math.min(points.length - 1, i)));
        }}
      >
        <defs>
          <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="white" strokeOpacity={t === 0 ? 0.12 : 0.06} strokeDasharray={t === 0 ? undefined : "3 4"} />
            <text x={PAD.l - 8} y={y(t) + 4} textAnchor="end" className="fill-fg-subtle text-[11px] tabular-nums">
              {Math.round(t).toLocaleString("fr-FR")} €
            </text>
          </g>
        ))}
        {points.map((p, i) =>
          i % every === 0 || i === points.length - 1 ? (
            <text key={p.start} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} className="fill-fg-subtle text-[11px]">
              {p.label}
            </text>
          ) : null,
        )}
        <path d={area} fill={`url(#${id}-fill)`} />
        <path d={smooth(solid)} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" />
        {dashed.length > 1 && <path d={smooth(dashed)} fill="none" stroke="currentColor" strokeWidth={2} strokeDasharray="4 5" strokeLinecap="round" />}
        {h && hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} stroke="white" strokeOpacity={0.15} />
            <circle cx={x(hover)} cy={y(h.value)} r={4} fill="var(--color-ink-900, #0b0f14)" stroke="currentColor" strokeWidth={2} />
          </g>
        )}
      </svg>
    </figure>
  );
}
