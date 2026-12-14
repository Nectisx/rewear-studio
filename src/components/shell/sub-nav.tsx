"use client";

import Link from "next/link";
import clsx from "clsx";
import { PAGES, SETTINGS_PAGES, type NavKey } from "@/lib/nav";

/**
 * Navigation locale d'une page qui regroupe plusieurs vues (Messages · Offres, sous-pages de Réglages).
 * Ces vues ne sont pas dans la barre latérale : ce n'est pas un doublon.
 */
export function SubNav({ items, active, label }: { items: { key: NavKey; label: string; count?: number }[]; active: NavKey; label: string }) {
  return (
    <nav aria-label={label} className="mb-5 flex flex-wrap gap-1 rounded-lg bg-white/[0.03] p-1" data-testid="sub-nav">
      {items.map((it) => {
        const on = it.key === active;
        return (
          <Link
            key={it.key}
            href={PAGES[it.key].href}
            aria-current={on ? "page" : undefined}
            className={clsx(
              "focus-ring inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] transition-colors",
              on ? "bg-ink-700 font-medium text-white shadow-sm" : "text-fg-muted hover:bg-white/[0.05] hover:text-fg",
            )}
          >
            {it.label}
            {!!it.count && <span className="rounded-full bg-primary px-1.5 text-[10.5px] font-medium tabular-nums text-primary-fg">{it.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

export function SettingsNav({ active }: { active: NavKey }) {
  return <SubNav label="Réglages" active={active} items={SETTINGS_PAGES.map((k) => ({ key: k, label: PAGES[k].label }))} />;
}
