"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useStudio } from "@/lib/client/store";
import { stockOf } from "@/lib/stock";

const NAV_ORDER_KEY = "rewear-nav-order";

interface NavOrder {
  ids: string[];
  back: string;
  label: string;
}

/** Article précédent / suivant, dans l'ordre de la liste du Stock d'où l'on vient (sinon par référence). */
export function useArticleNav(id: string) {
  const articles = useStudio((s) => s.articles);
  const [order, setOrder] = useState<NavOrder | null>(null);
  useEffect(() => {
    try {
      const o = JSON.parse(sessionStorage.getItem(NAV_ORDER_KEY) ?? "null") as NavOrder | null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- ordre lu après l'hydratation
      setOrder(o && Array.isArray(o.ids) && o.ids.includes(id) ? o : null);
    } catch {
      setOrder(null);
    }
  }, [id]);
  const byRef = useMemo(
    () =>
      Object.values(articles)
        .filter((a) => !a.demo || articles[id]?.demo)
        .sort((x, y) => stockOf(x).ref.localeCompare(stockOf(y).ref, "fr", { numeric: true }))
        .map((a) => a.id),
    [articles, id],
  );
  const ids = order ? order.ids.filter((x) => articles[x]) : byRef;
  const i = ids.indexOf(id);
  return {
    prev: i > 0 ? ids[i - 1] : null,
    next: i >= 0 && i < ids.length - 1 ? ids[i + 1] : null,
    pos: i + 1,
    total: ids.length,
    back: order?.back ?? "/stock",
    backLabel: order && order.label !== "Stock" ? order.label : null,
  };
}

const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
};

/** Flèches ‹ › et raccourcis J/K ou ←/→ (hors saisie et hors fenêtre ouverte). */
export function ArticlePager({ nav }: { nav: ReturnType<typeof useArticleNav> }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target) || document.querySelector("[role=dialog],[role=alertdialog]")) return;
      const k = e.key.toLowerCase();
      const to = k === "j" || e.key === "ArrowRight" ? nav.next : k === "k" || e.key === "ArrowLeft" ? nav.prev : undefined;
      if (to === undefined) return;
      e.preventDefault();
      if (to) router.push(`/studio/${to}`);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nav.next, nav.prev, router]);
  if (nav.total < 2) return null;
  const btn = "focus-ring grid size-9 place-items-center rounded-md text-fg-muted hover:bg-white/[0.06] hover:text-fg disabled:pointer-events-none disabled:opacity-35";
  return (
    <div className="flex shrink-0 items-center gap-0.5" data-testid="article-pager">
      <button type="button" className={btn} disabled={!nav.prev} onClick={() => nav.prev && router.push(`/studio/${nav.prev}`)} aria-label="Article précédent (K ou ←)" title="Article précédent (K ou ←)">
        <ChevronLeft className="size-5" />
      </button>
      <span className="min-w-12 text-center text-[12px] tabular-nums text-fg-muted" aria-live="polite">
        {nav.pos} / {nav.total}
      </span>
      <button type="button" className={btn} disabled={!nav.next} onClick={() => nav.next && router.push(`/studio/${nav.next}`)} aria-label="Article suivant (J ou →)" title="Article suivant (J ou →)">
        <ChevronRight className="size-5" />
      </button>
    </div>
  );
}
