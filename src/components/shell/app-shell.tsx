"use client";

import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Popover, Tooltip } from "radix-ui";
import { create } from "zustand";
import {
  Bell,
  Boxes,
  Calculator,
  ChevronRight,
  Home,
  LayoutDashboard,
  Menu,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  RefreshCw,
  ScrollText,
  Send,
  Settings2,
  Truck,
  X,
} from "lucide-react";
import { PAGES, SECTION_LABELS, SETTINGS_PAGES, type Crumb, type NavKey } from "@/lib/nav";
import { useStudio } from "@/lib/client/store";
import { useVinted, vintedAction } from "@/lib/client/vinted";
import { buildReview } from "@/lib/client/review";
import { lifecycleOf } from "@/lib/stock";
import type { VintedState } from "@/lib/vinted/types";
import { DemoBanner, Logo, ModeBadge } from "../services";
import { CommandPalette } from "./command-palette";
import { ShortcutsDialog } from "./shortcuts-dialog";

/**
 * Cadre de l'app, repris du tableau de bord Gentelella (MIT, Colorlib) : barre latérale sombre avec
 * sections, barre du haut (fil d'Ariane, recherche, notifications, état de l'IA), contenu sur fond uni.
 * La barre latérale se replie en rail d'icônes ; sur mobile, elle s'ouvre en tiroir.
 */

export type { NavKey } from "@/lib/nav";

/** Fil d'Ariane posé par une page cliente (la fiche article y met sa référence et son titre). */
export const useShellCrumbs = create<{ crumbs: Crumb[] | null }>(() => ({ crumbs: null }));

interface NavItem {
  key: NavKey;
  href: string;
  label: string;
  icon: typeof Home;
  count?: number;
  tone?: "warn";
}

// v2 : la barre est dépliée par défaut partout, fiche article comprise (l'ancien choix forcé du studio est oublié)
const RAIL_KEY = "rewear-rail-v2";

export function vintedCounts(state: VintedState | null) {
  if (!state) return { unread: 0, messages: 0, offers: 0, tasks: 0, toShip: 0 };
  return {
    unread: state.notifications.filter((n) => !n.read).length,
    messages: state.conversations.filter((c) => c.messages.some((m) => m.status === "a_valider" || m.status === "transmis")).length,
    offers: state.offers.filter((o) => o.status === "en_attente").length,
    // les étapes d'un lot (republier / retirer) se suivent sur la page Republier, pas dans les tâches
    tasks: state.tasks.filter((t) => t.status === "a_faire" && !t.payload.run).length,
    toShip: state.orders.filter((o) => o.status === "a_expedier").length,
  };
}

export const ACCOUNT_LABELS = {
  simulateur: "Compte de démonstration",
  assiste: "Vinted · mode assisté",
  officiel: "Vinted Pro · API officielle",
} as const;

export function AppShell({
  active,
  crumbs = [],
  fill,
  aiBanner,
  children,
}: {
  active: NavKey;
  /** Fil d'Ariane (le dernier élément est la page courante). */
  crumbs?: (string | Crumb)[];
  /** Sur grand écran, le contenu occupe exactement la hauteur restante (studio en trois colonnes). */
  fill?: boolean;
  /** Bandeau « IA partielle » sous la barre du haut (seulement là où l'IA change quelque chose). */
  aiBanner?: boolean;
  children: ReactNode;
}) {
  const [drawer, setDrawer] = useState(false);
  const [railPref, setRailPref] = useState<boolean | null>(null);
  const rail = railPref ?? false;

  useEffect(() => {
    try {
      const v = localStorage.getItem(RAIL_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- préférence lue après l'hydratation
      if (v !== null) setRailPref(v === "1");
    } catch {
      // stockage indisponible : barre dépliée
    }
  }, []);

  useEffect(() => {
    document.documentElement.style.setProperty("--shell-left", rail ? "var(--sidebar-rail)" : "var(--sidebar-w)");
  }, [rail]);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  function toggleRail() {
    const next = !rail;
    setRailPref(next);
    try {
      localStorage.setItem(RAIL_KEY, next ? "1" : "0");
    } catch {
      // ignoré
    }
  }

  return (
    <div className="min-h-dvh">
      <a href="#contenu" className="focus-ring fixed left-2 top-2 z-[100] -translate-y-24 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-fg transition-transform focus:translate-y-0">
        Aller au contenu
      </a>
      {drawer && <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden" onClick={() => setDrawer(false)} aria-hidden />}
      <Sidebar active={active} rail={rail} drawer={drawer} onNavigate={() => setDrawer(false)} onClose={() => setDrawer(false)} />
      <div
        className={clsx(
          "flex min-h-dvh flex-col transition-[padding] duration-200",
          rail ? "lg:pl-[var(--sidebar-rail)]" : "lg:pl-[var(--sidebar-w)]",
          fill && "lg:h-dvh lg:overflow-hidden",
        )}
      >
        <TopBar crumbs={crumbs.map((c) => (typeof c === "string" ? { label: c } : c))} rail={rail} onMenu={() => setDrawer(true)} onToggleRail={toggleRail} />
        <DemoBanner aiInfo={aiBanner} />
        <div id="contenu" className={clsx("flex min-w-0 flex-1 flex-col", fill && "lg:min-h-0 lg:overflow-hidden")}>
          {children}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Barre latérale
// ---------------------------------------------------------------------------

function Sidebar({ active, rail, drawer, onNavigate, onClose }: { active: NavKey; rail: boolean; drawer: boolean; onNavigate: () => void; onClose: () => void }) {
  const ready = useStudio((s) => s.ready);
  // compteurs recalculés en arrière-plan : taper dans une fiche n'attend pas la barre latérale (gros stock)
  const articles = useDeferredValue(useStudio((s) => s.articles));
  const storage = useStudio((s) => s.storage);
  const vinted = useVinted((s) => s.state);
  const toReview = useMemo(() => (ready ? buildReview(Object.values(articles)).length : 0), [ready, articles]);
  const readyToPost = useMemo(() => Object.values(articles).filter((a) => lifecycleOf(a) === "pret").length, [articles]);
  const c = vintedCounts(vinted);
  const linked = !!vinted?.settings.account.linked;
  const lit = PAGES[active].navAs ?? (SETTINGS_PAGES.includes(active) ? "reglages" : active);

  const item = (key: NavKey, icon: typeof Home, count?: number, tone?: "warn"): NavItem => ({ key, href: PAGES[key].href, label: PAGES[key].label, icon, count, tone });
  const sections: { title: string | null; items: NavItem[] }[] = [
    { title: null, items: [item("dashboard", LayoutDashboard)] },
    {
      title: SECTION_LABELS.preparer,
      // la Revue rapide s'ouvre depuis le Stock (« Finir les fiches ») : son compteur s'affiche sur le Stock
      items: [item("ajouter", PlusCircle), item("stock", Boxes, toReview, "warn")],
    },
    {
      title: SECTION_LABELS.vendre,
      items: [
        item("vinted-poster", Send, linked ? readyToPost : 0),
        item("vinted-republier", RefreshCw),
        item("vinted-messages", MessageCircle, c.messages + c.offers),
        item("vinted-ventes", Truck, c.toShip, "warn"),
        item("comptabilite", Calculator),
      ],
    },
  ];
  const bottom: NavItem[] = [{ ...item("reglages", Settings2), label: "Réglages" }, item("vinted-journal", ScrollText)];

  // nom laissé par le compte de démonstration après un changement de compte : on ne l'affiche plus
  const stored = vinted?.settings.account.name ?? "";
  const name = !vinted ? "" : linked && stored && !(stored === "Boutique de démonstration" && vinted.settings.connector !== "simulateur") ? stored : linked ? "Mon compte Vinted" : "Mon stock";
  return (
    <aside
      className={clsx(
        "fixed inset-y-0 left-0 z-50 flex w-[var(--sidebar-w)] flex-col border-r border-[rgb(160_175_255/0.09)] bg-sidebar/80 backdrop-blur-xl after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:w-px after:bg-[linear-gradient(180deg,transparent,rgb(69_230_255/0.35)_30%,rgb(160_139_255/0.35)_70%,transparent)] transition-[transform,width] duration-200",
        drawer ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        rail && "lg:w-[var(--sidebar-rail)]",
      )}
      aria-label="Navigation principale"
    >
      <div className={clsx("flex h-14 shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] px-4", rail && "lg:justify-center lg:px-0")}>
        <span className={clsx(rail && "lg:hidden")}>
          <Logo />
        </span>
        <span className={clsx("hidden", rail && "lg:inline-flex")}>
          <Logo compact />
        </span>
        <button type="button" onClick={onClose} className="focus-ring grid size-9 place-items-center rounded-md text-fg-subtle hover:bg-white/[0.06] hover:text-fg lg:hidden" aria-label="Fermer le menu">
          <X className="size-4" />
        </button>
      </div>

      <div className={clsx("flex items-center gap-3 border-b border-white/[0.06] px-4 py-3.5", rail && "lg:justify-center lg:px-0")}>
        <span className="relative grid size-9 shrink-0 place-items-center rounded-full bg-primary/15 text-sm font-semibold text-primary" aria-hidden>
          {(name || "R").slice(0, 1).toUpperCase()}
          <span className={clsx("absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-sidebar", linked ? "bg-primary" : "bg-fg-subtle")} />
        </span>
        <div className={clsx("min-w-0", rail && "lg:hidden")}>
          {/* tant que l'état du compte charge, rien d'affiché : pas de « Mon stock » qui clignote */}
          <p className="truncate text-[13px] font-medium text-white" aria-busy={!vinted}>{name || "\u00a0"}</p>
          <p className="truncate text-[11.5px] text-fg-subtle" data-testid="shell-account">
            {!vinted && storage?.mode !== "navigateur" ? "\u00a0" : linked && vinted ? ACCOUNT_LABELS[vinted.settings.connector] : storage?.mode === "pc" ? "Aucun compte Vinted relié" : "Stock dans ce navigateur"}
          </p>
        </div>
      </div>

      <Tooltip.Provider delayDuration={150}>
        <nav className="scrollbar-thin min-h-0 flex-1 overflow-y-auto py-3" aria-label="Sections">
          {sections.map((sec, i) => (
            <div key={sec.title ?? i} className="mb-3">
              {sec.title && <p className={clsx("px-5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-subtle", rail && "lg:sr-only")}>{sec.title}</p>}
              <ul className="grid gap-0.5 px-2">
                {sec.items.map((it) => (
                  <NavLink key={it.key} it={it} on={it.key === lit} current={it.key === active} rail={rail} onNavigate={onNavigate} />
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <ul className="grid gap-0.5 border-t border-white/[0.06] px-2 py-2" aria-label="Réglages et historique">
          {bottom.map((it) => (
            <NavLink key={it.key} it={it} on={it.key === lit} current={it.key === active} rail={rail} onNavigate={onNavigate} />
          ))}
        </ul>
      </Tooltip.Provider>

      <div className={clsx("border-t border-white/[0.06] p-3", rail && "lg:hidden")}>
        <p className="text-[11px] leading-relaxed text-fg-subtle">
          {storage?.mode === "pc" ? (storage.local ? "Stock enregistré sur ce PC." : "Stock enregistré sur votre PC.") : "Stock enregistré dans ce navigateur."}
        </p>
      </div>
    </aside>
  );
}

function NavLink({ it, on, current, rail, onNavigate }: { it: NavItem; on: boolean; current: boolean; rail: boolean; onNavigate: () => void }) {
  const link = (
    <Link
      href={it.href}
      onClick={onNavigate}
      aria-current={current ? "page" : on ? "true" : undefined}
      aria-label={rail ? `${it.label}${it.count ? ` (${it.count})` : ""}` : undefined}
      className={clsx(
        "focus-ring group relative flex h-9 items-center gap-3 rounded-md px-3 text-[13.5px] transition-colors",
        on ? "bg-gradient-to-r from-primary/[0.15] via-accent/[0.07] to-transparent text-white shadow-[inset_0_0_0_1px_rgb(69_230_255/0.16)]" : "text-[#aab2d0] hover:bg-white/[0.05] hover:text-white",
        rail && "lg:justify-center lg:px-0",
      )}
    >
      {on && <span className="absolute inset-y-2 left-0 w-[3px] rounded-r bg-[linear-gradient(180deg,var(--color-primary),var(--color-accent))] shadow-[0_0_14px_rgb(69_230_255/0.85)]" aria-hidden />}
      <it.icon className={clsx("size-4 shrink-0", on ? "text-primary" : "text-fg-subtle group-hover:text-fg-muted")} aria-hidden />
      <span className={clsx("min-w-0 flex-1 truncate", rail && "lg:sr-only")}>{it.label}</span>
      {!!it.count && (
        <span
          className={clsx(
            "rounded-full px-1.5 text-[10.5px] font-medium tabular-nums",
            it.tone === "warn" ? "bg-amber-300/15 text-amber-100" : "bg-primary text-primary-fg",
            rail && "lg:absolute lg:right-1 lg:top-0.5 lg:px-1 lg:text-[9.5px]",
          )}
          aria-hidden={rail}
        >
          {it.count}
        </span>
      )}
    </Link>
  );
  return (
    <li>
      {rail ? (
        <Tooltip.Root>
          <Tooltip.Trigger asChild>{link}</Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content side="right" sideOffset={8} className="z-[70] hidden rounded-md border border-white/10 bg-ink-750 px-2.5 py-1.5 text-[12.5px] text-fg shadow-xl lg:block">
              {it.label}
              {it.count ? ` · ${it.count}` : ""}
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>
      ) : (
        link
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Barre du haut
// ---------------------------------------------------------------------------

function TopBar({ crumbs: given, rail, onMenu, onToggleRail }: { crumbs: Crumb[]; rail: boolean; onMenu: () => void; onToggleRail: () => void }) {
  const override = useShellCrumbs((s) => s.crumbs);
  const crumbs = override ?? given;
  return (
    <div role="banner" className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b border-white/[0.06] bg-ink-950/55 px-3 backdrop-blur-xl sm:px-4">
      <button type="button" onClick={onMenu} className="focus-ring grid size-9 place-items-center rounded-md text-fg-muted hover:bg-white/[0.06] hover:text-fg lg:hidden" aria-label="Ouvrir le menu">
        <Menu className="size-5" />
      </button>
      <button
        type="button"
        onClick={onToggleRail}
        className="focus-ring hidden size-9 place-items-center rounded-md text-fg-muted hover:bg-white/[0.06] hover:text-fg lg:grid"
        aria-label={rail ? "Déplier la barre latérale" : "Replier la barre latérale"}
      >
        {rail ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
      </button>
      <nav aria-label="Fil d'Ariane" className="min-w-0 flex-1">
        <ol className="flex min-w-0 items-center gap-1 text-[13px]">
          {crumbs.map((cr, i) => {
            const last = i === crumbs.length - 1;
            return (
              <li key={`${cr.label}-${i}`} className={clsx("flex min-w-0 items-center gap-1", !last && "hidden sm:flex")}>
                {i > 0 && <ChevronRight className="hidden size-3.5 shrink-0 text-fg-subtle sm:block" aria-hidden />}
                {cr.href && !last ? (
                  <Link href={cr.href} className="focus-ring truncate rounded text-fg-muted hover:text-fg hover:underline">
                    {cr.label}
                  </Link>
                ) : (
                  <span className={clsx("truncate", last ? "font-medium text-fg" : "text-fg-muted")} aria-current={last ? "page" : undefined}>
                    {cr.label}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
      <CommandPalette />
      <ShortcutsDialog />
      <NotificationsMenu />
      <ModeBadge />
    </div>
  );
}

const when = (t: number, now: number) => {
  const m = Math.round((now - t) / 60_000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  if (m < 24 * 60) return `il y a ${Math.round(m / 60)} h`;
  return new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
};

function NotificationsMenu() {
  const vinted = useVinted((s) => s.state);
  const unread = vinted?.notifications.filter((n) => !n.read).length ?? 0;
  const list = vinted?.notifications.slice(0, 8) ?? [];
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="focus-ring relative grid size-9 shrink-0 place-items-center rounded-md text-fg-muted hover:bg-white/[0.06] hover:text-fg"
          aria-label={`Notifications${unread ? `, ${unread} non lue${unread > 1 ? "s" : ""}` : ""}`}
        >
          <Bell className="size-[18px]" />
          {unread > 0 && (
            <span className="absolute right-0.5 top-0.5 min-w-4 rounded-full bg-primary px-1 text-center text-[9.5px] font-semibold leading-4 text-primary-fg tabular-nums" data-testid="unread-count">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="z-[60] w-[min(92vw,360px)] rounded-lg border border-white/10 bg-ink-850 shadow-2xl data-[state=open]:animate-fade-in">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
            <p className="text-sm font-semibold">Notifications</p>
            {unread > 0 && (
              <button type="button" onClick={() => void vintedAction("notifications_read")} className="focus-ring rounded text-[12px] text-primary hover:underline">
                Tout marquer comme lu
              </button>
            )}
          </div>
          <ul className="max-h-[60vh] overflow-y-auto py-1">
            {list.map((n) => (
              <li key={n.id} className={clsx("px-4 py-2.5 text-[13px]", !n.read && "bg-primary/[0.06]")}>
                <p className={clsx("leading-snug", n.read ? "text-fg-muted" : "font-medium text-fg")}>{n.title}</p>
                <p className="mt-0.5 line-clamp-2 text-[12px] text-fg-subtle">{n.detail}</p>
                <p className="mt-0.5 text-[11px] text-fg-subtle">{vinted ? when(n.at, vinted.now) : ""}</p>
              </li>
            ))}
            {!list.length && <li className="px-4 py-6 text-center text-[13px] text-fg-subtle">Aucune notification.</li>}
          </ul>
          <Popover.Close asChild>
            <Link href="/vinted/notifications" className="focus-ring block border-t border-white/[0.06] px-4 py-2.5 text-center text-[13px] text-primary hover:bg-white/[0.03]">
              Voir toutes les notifications
            </Link>
          </Popover.Close>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

// ---------------------------------------------------------------------------
// En-tête de page (titre, sur-titre, actions) et conteneur
// ---------------------------------------------------------------------------

/** En-tête commun : titre, sous-titre d'une ligne, actions à droite (le fil d'Ariane du haut situe la page, pas de sur-titre). */
export function PageHeader({ title, actions, children, id }: { title: ReactNode; actions?: ReactNode; children?: ReactNode; id?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 id={id} className="silver-text pb-0.5 text-[1.6rem] font-semibold leading-tight sm:text-[2.1rem]">
          {title}
        </h1>
        {children ? <div className="mt-1 text-[13.5px] text-fg-muted">{children}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function PageBody({ children, className, wide }: { children: ReactNode; className?: string; wide?: boolean }) {
  return <main className={clsx("mx-auto w-full flex-1 px-4 pb-16 pt-5 sm:px-6 lg:pt-6", wide ? "max-w-[1600px]" : "max-w-[1400px]", className)}>{children}</main>;
}

/** Carte à en-tête (titre, sous-titre, options), comme les panneaux de Gentelella. */
export function Panel({
  title,
  subtitle,
  options,
  children,
  className,
  bodyClassName,
  id,
  testId,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  options?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
  testId?: string;
}) {
  return (
    <section className={clsx("card overflow-hidden", className)} aria-labelledby={id} data-testid={testId}>
      {title ? (
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
          <div className="min-w-0">
            <h2 id={id} className="truncate text-[14px] font-semibold text-white">
              {title}
            </h2>
            {subtitle ? <p className="mt-0.5 truncate text-[12px] text-fg-subtle">{subtitle}</p> : null}
          </div>
          {options ? <div className="flex shrink-0 items-center gap-1.5">{options}</div> : null}
        </div>
      ) : null}
      <div className={clsx("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Tuile de chiffre (icône teintée, libellé, valeur, précision), comme les « stat cards » de Gentelella. */
export function StatTile({
  icon: Icon,
  tone = "teal",
  label,
  value,
  sub,
  onClick,
  pressed,
  testId,
}: {
  icon: typeof Home;
  tone?: "teal" | "blue" | "amber" | "violet" | "green" | "rose" | "slate";
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  onClick?: () => void;
  pressed?: boolean;
  testId?: string;
}) {
  const tones = {
    teal: "bg-primary/15 text-primary",
    blue: "bg-sky-400/15 text-sky-300",
    amber: "bg-amber-300/15 text-amber-200",
    violet: "bg-violet-400/15 text-violet-300",
    green: "bg-emerald-400/15 text-emerald-300",
    rose: "bg-rose-400/15 text-rose-300",
    slate: "bg-white/[0.06] text-fg-muted",
  } as const;
  const inner = (
    <>
      <span className={clsx("grid size-10 shrink-0 place-items-center rounded-lg", tones[tone])} aria-hidden>
        <Icon className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-[12px] text-fg-subtle">{label}</span>
        <span className="mt-0.5 block text-[1.35rem] font-semibold leading-tight tracking-tight text-white tabular-nums">{value}</span>
        {sub ? <span className="mt-0.5 block truncate text-[11.5px] text-fg-subtle">{sub}</span> : null}
      </span>
      {onClick ? <ChevronRight className="size-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-fg" aria-hidden /> : null}
    </>
  );
  const cls = clsx("card flex items-center gap-3 p-4", onClick && "focus-ring group cursor-pointer transition-colors hover:border-white/15 hover:bg-ink-800", pressed && "!border-primary/60 bg-primary/[0.06]");
  return onClick ? (
    <button type="button" onClick={onClick} aria-pressed={pressed} className={cls} data-testid={testId}>
      {inner}
    </button>
  ) : (
    <div className={cls} data-testid={testId}>
      {inner}
    </div>
  );
}
