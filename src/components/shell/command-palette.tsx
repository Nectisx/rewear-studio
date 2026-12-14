"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Article } from "@/lib/types";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Dialog } from "radix-ui";
import { ArrowRight, CornerDownLeft, FileText, Search, Zap } from "lucide-react";
import { useStudio } from "@/lib/client/store";
import { foldText, lifecycleOf, stockOf } from "@/lib/stock";
import { STATUSES } from "@/lib/status";
import { PAGES, type NavKey } from "@/lib/nav";

interface Entry {
  id: string;
  group: "Articles" | "Pages" | "Actions";
  label: string;
  hint?: string;
  href: string;
  hay: string;
}

const PAGE_KEYS: NavKey[] = [
  "dashboard",
  "ajouter",
  "stock",
  "revue",
  "vinted-poster",
  "vinted-republier",
  "vinted-messages",
  "vinted-offres",
  "vinted-ventes",
  "comptabilite",
  "vinted-planning",
  "vinted-accueil",
  "vinted-notifications",
  "vinted-journal",
  "reglages",
  "vinted-compte",
  "vinted-reglages",
  "reglages-annonces",
];

const ACTIONS: { label: string; href: string; words: string }[] = [
  { label: "Ajouter des articles", href: "/ajouter", words: "nouvel article photos créer importer" },
  { label: "Import en masse (un dossier)", href: "/ajouter/lot", words: "lot dossier séance plusieurs" },
  { label: "Lancer la revue", href: "/revue", words: "revue rapide confirmer vérifier compléter" },
  { label: "Voir les articles à compléter", href: `/stock?statut=${STATUSES.a_verifier.slug}`, words: "à compléter manque incomplet" },
  { label: "Voir les articles prêts à publier", href: `/stock?statut=${STATUSES.pret.slug}`, words: "prêt publier vinted" },
  { label: "Colis à expédier", href: "/vinted/ventes", words: "expédier bordereau colis vente" },
  { label: "Activer l'IA (clés des services)", href: "/reglages", words: "ia clé claude photoroom fal" },
];

const NO_ARTICLES: Record<string, Article> = {};

/** Palette Ctrl/Cmd+K : articles (référence, titre, emplacement), pages et actions. */
export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // palette fermée : elle ne suit pas les articles, donc une saisie dans une fiche ne la recalcule pas
  const articles = useStudio((s) => (open ? s.articles : NO_ARTICLES));
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const entries = useMemo<Entry[]>(() => {
    const arts: Entry[] = Object.values(articles)
      .filter((a) => !a.demo)
      .map((a) => {
        const st = stockOf(a);
        const title = a.listing.title || a.fields.type.value || "Article sans titre";
        return {
          id: `a:${a.id}`,
          group: "Articles" as const,
          label: `${st.ref} · ${title}`,
          hint: [STATUSES[lifecycleOf(a)].label, st.location].filter(Boolean).join(" · "),
          href: `/studio/${a.id}`,
          hay: foldText(`${st.ref} ${title} ${a.fields.marque.value} ${a.fields.couleur.value} ${a.fields.taille.value} ${st.location}`),
        };
      })
      .sort((x, y) => x.label.localeCompare(y.label, "fr", { numeric: true }));
    const pages: Entry[] = PAGE_KEYS.map((k) => ({ id: `p:${k}`, group: "Pages", label: PAGES[k].label, hint: PAGES[k].subtitle, href: PAGES[k].href, hay: foldText(`${PAGES[k].label} ${PAGES[k].subtitle ?? ""}`) }));
    const acts: Entry[] = ACTIONS.map((a, i) => ({ id: `x:${i}`, group: "Actions", label: a.label, href: a.href, hay: foldText(`${a.label} ${a.words}`) }));
    return [...arts, ...pages, ...acts];
  }, [articles]);

  const results = useMemo(() => {
    const words = q.split(/\s+/).map(foldText).filter(Boolean);
    const hit = (e: Entry) => words.every((w) => e.hay.includes(w));
    if (!words.length) return [...entries.filter((e) => e.group === "Actions").slice(0, 4), ...entries.filter((e) => e.group === "Pages").slice(0, 6)];
    return [...entries.filter((e) => e.group === "Articles" && hit(e)).slice(0, 8), ...entries.filter((e) => e.group === "Pages" && hit(e)).slice(0, 5), ...entries.filter((e) => e.group === "Actions" && hit(e)).slice(0, 4)];
  }, [entries, q]);

  const go = (href: string) => {
    setOpen(false);
    setQ("");
    router.push(href);
  };
  const choose = () => {
    const r = results[sel];
    if (r) go(r.href);
    else if (q.trim()) go(`/stock?q=${encodeURIComponent(q.trim())}`);
  };

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="focus-ring hidden h-9 w-56 items-center gap-2 rounded-md border border-white/[0.08] bg-white/[0.04] px-3 text-[13px] text-fg-subtle hover:border-white/15 hover:text-fg-muted md:flex xl:w-72"
        aria-label="Rechercher un article, une page ou une action (Ctrl+K)"
        data-testid="palette-open"
      >
        <Search className="size-3.5 shrink-0" aria-hidden />
        <span className="flex-1 truncate text-left">Rechercher…</span>
        <kbd className="rounded border border-white/10 bg-black/30 px-1.5 font-mono text-[10.5px] text-fg-muted">Ctrl K</kbd>
      </button>
      <button type="button" onClick={() => setOpen(true)} className="focus-ring grid size-9 place-items-center rounded-md text-fg-muted hover:bg-white/[0.06] hover:text-fg md:hidden" aria-label="Rechercher">
        <Search className="size-[18px]" />
      </button>
      <Dialog.Root
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (!v) setQ("");
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-sm data-[state=open]:animate-fade-in" />
          <Dialog.Content className="fixed left-1/2 top-[12vh] z-[81] w-[min(94vw,620px)] -translate-x-1/2 overflow-hidden rounded-lg border border-white/10 bg-ink-850 shadow-2xl focus:outline-none data-[state=open]:animate-fade-up" data-testid="palette">
            <Dialog.Title className="sr-only">Rechercher</Dialog.Title>
            <Dialog.Description className="sr-only">Articles, pages et actions. Flèches pour choisir, Entrée pour ouvrir.</Dialog.Description>
            <div className="flex items-center gap-2 border-b border-white/[0.07] px-4">
              <Search className="size-4 shrink-0 text-fg-subtle" aria-hidden />
              <input
                id="shell-search"
                autoFocus
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setSel(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSel((i) => Math.min(results.length - 1, i + 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSel((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    choose();
                  }
                }}
                placeholder="Référence, titre, emplacement, page ou action…"
                role="combobox"
                aria-expanded
                aria-controls="palette-results"
                aria-activedescendant={results[sel] ? `palette-${results[sel].id}` : undefined}
                className="h-12 min-w-0 flex-1 bg-transparent text-[14.5px] text-fg outline-none placeholder:text-fg-subtle"
              />
              <kbd className="rounded border border-white/10 px-1.5 font-mono text-[10.5px] text-fg-muted">Échap</kbd>
            </div>
            <ul ref={listRef} id="palette-results" role="listbox" aria-label="Résultats" className="scrollbar-thin max-h-[56vh] overflow-y-auto p-1.5">
              {results.map((r, i) => (
                <li key={r.id}>
                  {(i === 0 || results[i - 1].group !== r.group) && <p className="px-2.5 pb-1 pt-2 text-[11px] font-medium text-fg-subtle">{r.group}</p>}
                  <button
                    type="button"
                    id={`palette-${r.id}`}
                    role="option"
                    aria-selected={i === sel}
                    data-index={i}
                    onMouseMove={() => setSel(i)}
                    onClick={() => go(r.href)}
                    className={clsx("flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-left", i === sel ? "bg-primary/15 text-white" : "text-fg")}
                  >
                    {r.group === "Articles" ? <FileText className="size-4 shrink-0 text-fg-subtle" aria-hidden /> : r.group === "Actions" ? <Zap className="size-4 shrink-0 text-primary" aria-hidden /> : <ArrowRight className="size-4 shrink-0 text-fg-subtle" aria-hidden />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px]">{r.label}</span>
                      {r.hint && <span className="block truncate text-[12px] text-fg-muted">{r.hint}</span>}
                    </span>
                    {i === sel && <CornerDownLeft className="size-3.5 shrink-0 text-fg-muted" aria-hidden />}
                  </button>
                </li>
              ))}
              {!results.length && (
                <li className="px-3 py-6 text-center text-[13px] text-fg-muted">
                  Rien ne correspond. <span className="text-fg">Entrée</span> cherche « {q} » dans le stock.
                </li>
              )}
            </ul>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
