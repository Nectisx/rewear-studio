"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Popover } from "radix-ui";
import { CalendarClock, ChevronRight, Download, Euro, ImageUp, LayoutGrid, List, ListChecks, MapPin, PlusCircle, Search, ShieldCheck, Tags, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { articlePhotos, useStudio } from "@/lib/client/store";
import { prepareVintedPhotos } from "@/lib/client/vinted-pro";
import { setStage, updateStock } from "@/lib/client/stock-actions";
import { setAskingPrice } from "@/lib/client/vinted-info";
import { deleteWithUndo, usePendingDeletes } from "@/lib/client/undo-delete";
import { updateArticle } from "@/lib/client/store";
import { floorOf } from "@/lib/vinted/rules";
import { DEFAULT_SETTINGS } from "@/lib/vinted/types";
import { roundPrice } from "@/lib/listing/price";
import { CONDITIONS } from "@/lib/constants";
import { stockCsv } from "@/lib/csv";
import { useVinted, vintedAction } from "@/lib/client/vinted";
import { ageInfo, euros, foldText, LIFECYCLE_ORDER, lifecycleOf, parseEuros, splitLot, stockOf, type Lifecycle } from "@/lib/stock";
import { STATUSES, statusFromSlug } from "@/lib/status";
import { PAGES } from "@/lib/nav";
import type { Article } from "@/lib/types";
import { Button } from "../ui/button";
import { LifecycleBadge } from "../ui/badges";
import { ConfirmDialog } from "../ui/primitives";
import { DeleteOnVintedDialog, useOnVinted } from "../vinted/retire-delete";
import { FinalThumb } from "../final-thumb";
import { PageBody, PageHeader } from "../shell/app-shell";
import { buildReview } from "@/lib/client/review";
import { ArticleCard, articleTitle, reasonsOf } from "./article-card";

type Sort = "recent" | "ancien" | "prix-haut" | "prix-bas" | "ref";
const SORTS: { value: Sort; label: string }[] = [
  { value: "recent", label: "Modifiés récemment" },
  { value: "ancien", label: "Plus anciens en stock" },
  { value: "prix-haut", label: "Prix décroissant" },
  { value: "prix-bas", label: "Prix croissant" },
  { value: "ref", label: "Référence" },
];
const VIEW_KEY = "rewear-stock-view";
/** Ordre de la liste affichée, repris par la fiche article (précédent / suivant). */
const NAV_ORDER_KEY = "rewear-nav-order";
/** Articles affichés d'un coup : au-delà, « Voir plus ». La page reste rapide avec un gros stock. */
const PAGE_SIZE = 60;

function readParams() {
  const p = new URLSearchParams(typeof window === "undefined" ? "" : window.location.search);
  const sort = p.get("tri") as Sort | null;
  return { statut: statusFromSlug(p.get("statut")), q: p.get("q") ?? "", tri: SORTS.some((s) => s.value === sort) ? (sort as Sort) : "recent" };
}

export function StockPage() {
  const ready = useStudio((s) => s.ready);
  const articlesMap = useStudio((s) => s.articles);
  const photosMap = useStudio((s) => s.photos);
  const storage = useStudio((s) => s.storage);
  const vinted = useVinted((s) => s.state);
  const [statut, setStatut] = useState<Lifecycle | null>(null);
  const [q, setQ] = useState("");
  const [tri, setTri] = useState<Sort>("recent");
  const [view, setView] = useState<"grille" | "liste">("grille");
  const [sel, setSel] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Article | null>(null);
  const [deleteMany, setDeleteMany] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const deleting = usePendingDeletes();
  const loaded = useRef(false);

  // filtre, recherche et tri lus dans l'adresse (lien partageable, retour arrière)
  useEffect(() => {
    const p = readParams();
    /* eslint-disable react-hooks/set-state-in-effect -- adresse lue une fois après l'hydratation */
    setStatut(p.statut);
    setQ(p.q);
    setTri(p.tri);
    try {
      if (localStorage.getItem(VIEW_KEY) === "liste") setView("liste");
    } catch {
      // vue grille par défaut
    }
    /* eslint-enable react-hooks/set-state-in-effect */
    loaded.current = true;
    const onSearch = (e: Event) => {
      setQ(String((e as CustomEvent<string>).detail ?? ""));
      setStatut(null);
    };
    window.addEventListener("rewear:search", onSearch);
    return () => window.removeEventListener("rewear:search", onSearch);
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    const p = new URLSearchParams();
    if (statut) p.set("statut", STATUSES[statut].slug);
    if (q.trim()) p.set("q", q.trim());
    if (tri !== "recent") p.set("tri", tri);
    const qs = p.toString();
    const url = `/stock${qs ? `?${qs}` : ""}`;
    if (url !== window.location.pathname + window.location.search) window.history.replaceState(null, "", url);
  }, [statut, q, tri]);

  const all = useMemo(() => {
    // les articles dont la suppression peut encore être annulée sont déjà masqués
    const list = Object.values(articlesMap).filter((a) => !deleting.has(a.id));
    const real = list.some((a) => !a.demo);
    return real ? list.filter((a) => !a.demo) : list;
  }, [articlesMap, deleting]);
  const toReview = useMemo(() => buildReview(all).length, [all]);
  const counts = useMemo(() => {
    const c: Record<Lifecycle, number> = { brouillon: 0, a_verifier: 0, pret: 0, en_ligne: 0, vendu: 0, expedie: 0 };
    for (const a of all) c[lifecycleOf(a)]++;
    return c;
  }, [all]);
  const visible = useMemo(() => {
    const words = q.split(/\s+/).map(foldText).filter(Boolean);
    const price = (a: Article) => a.pricing?.askingPrice ?? null;
    const list = all.filter((a) => {
      if (statut && lifecycleOf(a) !== statut) return false;
      if (!words.length) return true;
      const st = stockOf(a);
      const p = price(a);
      const hay = foldText(`${a.listing.title} ${a.fields.type.value} ${a.fields.marque.value} ${a.fields.couleur.value} ${a.fields.taille.value} ${st.ref} ${st.location} ${p ?? ""}`);
      return words.every((w) => hay.includes(w));
    });
    const by: Record<Sort, (x: Article, y: Article) => number> = {
      recent: (x, y) => y.updatedAt - x.updatedAt,
      ancien: (x, y) => ageInfo(y).days - ageInfo(x).days || x.createdAt - y.createdAt,
      "prix-haut": (x, y) => (price(y) ?? -1) - (price(x) ?? -1),
      "prix-bas": (x, y) => (price(x) ?? Infinity) - (price(y) ?? Infinity),
      ref: (x, y) => stockOf(x).ref.localeCompare(stockOf(y).ref, "fr", { numeric: true }),
    };
    return list.sort(by[tri]);
  }, [all, statut, q, tri]);
  // nouveau filtre, nouvelle recherche ou nouveau tri : on repart du premier paquet
  /* eslint-disable react-hooks/set-state-in-effect -- remise à zéro du nombre de cartes affichées */
  useEffect(() => setLimit(PAGE_SIZE), [statut, q, tri]);
  /* eslint-enable react-hooks/set-state-in-effect */
  const shown = visible.length > limit ? visible.slice(0, limit) : visible;

  // ordre gardé pour « article précédent / suivant » dans la fiche
  useEffect(() => {
    try {
      sessionStorage.setItem(NAV_ORDER_KEY, JSON.stringify({ ids: visible.map((a) => a.id), back: window.location.pathname + window.location.search, label: statut ? STATUSES[statut].label : "Stock" }));
    } catch {
      // ordre non gardé : la fiche suit l'ordre des références
    }
  }, [visible, statut]);

  const selected = visible.filter((a) => sel.has(a.id));
  const toRemove = useMemo(() => (deleteMany ? selected : toDelete ? [toDelete] : []), [deleteMany, selected, toDelete]);
  const deletingOnVinted = useOnVinted(toRemove);
  const toggle = (id: string, v: boolean) =>
    setSel((s) => {
      const n = new Set(s);
      if (v) n.add(id);
      else n.delete(id);
      return n;
    });
  const linked = !!vinted?.settings.account.linked;
  const canPrepare = storage?.mode === "pc" && linked && vinted?.settings.connector !== "simulateur";
  const canPlan = storage?.mode === "pc" && linked;

  async function prepareAll() {
    const list = selected.filter((a) => stockOf(a).stage === "atelier" && articlePhotos(a, photosMap).some((p) => p.includeInExport));
    if (!list.length) return toast.message("Rien à préparer", { description: "Seuls les articles à l'atelier, avec des photos, ont des photos à préparer pour Vinted." });
    let done = 0;
    for (const a of list) {
      setBusy(`Photos ${done + 1}/${list.length}…`);
      try {
        await prepareVintedPhotos(a.id);
        done++;
      } catch (e) {
        toast.error(`${stockOf(a).ref} : ${e instanceof Error ? e.message : "préparation impossible"}`);
      }
    }
    setBusy(null);
    if (done) toast.success(`Photos prêtes pour ${done} article${done > 1 ? "s" : ""}.`);
  }

  async function planAll(at: number) {
    const list = selected.filter((a) => lifecycleOf(a) === "pret" && a.pricing?.askingPrice != null);
    const skipped = selected.length - list.length;
    let done = 0;
    for (const [i, a] of list.entries()) {
      setBusy(`Programmation ${i + 1}/${list.length}…`);
      try {
        // un article toutes les 15 minutes à partir de l'heure choisie
        await vintedAction("plan_publish", { articleId: a.id, at: at + i * 15 * 60_000 });
        done++;
      } catch (e) {
        toast.error(`${stockOf(a).ref} : ${e instanceof Error ? e.message : "programmation impossible"}`);
      }
    }
    setBusy(null);
    if (done) toast.success(`${done} publication${done > 1 ? "s" : ""} programmée${done > 1 ? "s" : ""}, à 15 min d'intervalle.`);
    if (skipped) toast.message(`${skipped} article${skipped > 1 ? "s" : ""} ignoré${skipped > 1 ? "s" : ""}`, { description: "Seuls les articles « Prêt » avec un prix peuvent être programmés." });
  }

  function priceAll(mode: "pct" | "eur", value: number) {
    const s = vinted?.settings ?? DEFAULT_SETTINGS;
    let changed = 0;
    let floored = 0;
    let skipped = 0;
    for (const a of selected) {
      const cur = a.pricing?.askingPrice ?? null;
      if (cur === null) {
        skipped++;
        continue;
      }
      let next = roundPrice(mode === "pct" ? cur * (1 + value / 100) : cur + value);
      // jamais sous le plancher (prix d'achat + marge minimale, ou 70 % du prix demandé sans prix d'achat)
      const floor = floorOf(a, s);
      if (floor !== null && next < floor) {
        next = floor < 10 ? Math.ceil(floor * 2) / 2 : Math.ceil(floor);
        floored++;
      }
      next = Math.max(1, next);
      if (next !== cur) {
        setAskingPrice(a.id, next);
        changed++;
      }
    }
    const online = selected.filter((a) => stockOf(a).stage === "en_ligne").length;
    toast.success(`Prix modifié pour ${changed} article${changed > 1 ? "s" : ""}.`, {
      description: [floored && `${floored} arrêté${floored > 1 ? "s" : ""} au prix plancher`, skipped && `${skipped} sans prix ignoré${skipped > 1 ? "s" : ""}`, online && "pour les annonces déjà en ligne, changez aussi le prix sur Vinted"]
        .filter(Boolean)
        .join(" ; ") || undefined,
    });
  }

  function conditionAll(value: string | "proposition") {
    let done = 0;
    for (const a of selected) {
      const f = a.fields.etat;
      const v = value === "proposition" ? (f.status === "suggested" ? CONDITIONS.find((c) => c.toLowerCase() === f.value.trim().toLowerCase()) : undefined) : value;
      if (!v || (f.status === "confirmed" && f.value === v)) continue;
      updateArticle(a.id, (d) => {
        d.fields.etat = { ...d.fields.etat, value: v, status: "confirmed", source: v === f.value ? d.fields.etat.source : "utilisateur" };
      });
      done++;
    }
    if (done) toast.success(`État confirmé pour ${done} article${done > 1 ? "s" : ""}.`);
    else toast.message("Rien à changer", { description: value === "proposition" ? "Aucun état proposé à confirmer dans la sélection." : "L'état était déjà celui-ci." });
  }

  function stageAll(stage: "en_ligne" | "vendu" | "expedie" | "atelier") {
    for (const a of selected) setStage(a.id, stage, stage === "vendu" && stockOf(a).salePrice === null ? { salePrice: a.pricing?.askingPrice ?? null } : {});
    const many = selected.length > 1;
    const label = { en_ligne: "en ligne", vendu: many ? "vendus (au prix demandé)" : "vendu (au prix demandé)", expedie: many ? "expédiés" : "expédié", atelier: "remis à l'atelier" }[stage];
    toast.success(`${selected.length} article${many ? "s" : ""} ${label}.`);
  }

  function exportCsv() {
    const list = selected.length ? selected : visible;
    const blob = new Blob([stockCsv(list)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rewear-stock-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast.success(`${list.length} article${list.length > 1 ? "s" : ""} exporté${list.length > 1 ? "s" : ""}.`, { description: "Fichier CSV pour Excel ou LibreOffice (séparateur point-virgule)." });
  }

  /** Lot acheté d'un coup : prix réparti à parts égales (au centime), date d'achat commune. */
  function lotAll(total: number, date: number | null) {
    const shares = splitLot(total, selected.length);
    selected.forEach((a, i) => updateStock(a.id, { purchasePrice: shares[i], ...(date ? { purchasedAt: date } : {}) }));
    toast.success(`Lot de ${euros(total)} réparti sur ${selected.length} article${selected.length > 1 ? "s" : ""}.`, { description: `${euros(shares[0])} par article.` });
  }

  function moveAll(location: string) {
    for (const a of selected) updateStock(a.id, { location });
    toast.success(`Emplacement « ${location || "aucun"} » appliqué à ${selected.length} article${selected.length > 1 ? "s" : ""}.`);
  }

  return (
    <PageBody>
      <PageHeader
        title={PAGES.stock.label}
        actions={
          <>
            {toReview > 0 && (
              <Link href="/revue" className="focus-ring inline-flex h-10 items-center gap-2 rounded-md border border-amber-200/20 bg-amber-200/[0.07] px-4 text-sm text-amber-50 hover:bg-amber-200/[0.12]" data-testid="stock-review">
                <ListChecks className="size-4" aria-hidden /> Finir les fiches ({toReview})
              </Link>
            )}
            <Button variant="secondary" icon={<Download className="size-4" />} disabledReason={visible.length ? null : "Aucun article à exporter."} onClick={exportCsv} data-testid="stock-export" title="Tableau CSV : référence, prix d'achat, dates, prix de vente, marge. La sélection si vous en avez une, sinon la liste affichée.">
              Exporter (CSV)
            </Button>
            <Link href="/ajouter" className="focus-ring inline-flex h-10 items-center gap-2 rounded-md glow bg-action px-4 text-sm font-semibold text-primary-fg hover:brightness-110">
              <PlusCircle className="size-4" aria-hidden /> Ajouter des articles
            </Link>
          </>
        }
      >
        {PAGES.stock.subtitle}
      </PageHeader>

      <div role="group" aria-label="Filtrer par statut" className="mb-4 flex flex-wrap gap-2" data-testid="status-chips">
        <Chip on={statut === null} onClick={() => setStatut(null)} label="Tous" count={all.length} />
        {LIFECYCLE_ORDER.map((st) => (
          <Chip key={st} on={statut === st} onClick={() => setStatut(statut === st ? null : st)} label={STATUSES[st].label} count={counts[st]} icon={STATUSES[st].icon} tone={STATUSES[st].dot} slug={STATUSES[st].slug} />
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-[220px] flex-1">
          <span className="sr-only">Rechercher par référence, titre, emplacement ou prix</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-subtle" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Référence, titre, marque, emplacement, prix…"
            className="focus-ring h-10 w-full rounded-md border border-white/10 bg-white/[0.03] pl-9 pr-3 text-sm placeholder:text-fg-subtle"
            data-testid="stock-search"
          />
        </label>
        <label className="flex items-center gap-2 text-[13px] text-fg-muted">
          <span>Trier</span>
          <select value={tri} onChange={(e) => setTri(e.target.value as Sort)} className="focus-ring h-10 rounded-md border border-white/10 bg-ink-850 px-2.5 text-[13px] text-fg" data-testid="stock-sort">
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <div role="group" aria-label="Affichage" className="inline-flex rounded-md bg-white/[0.04] p-1">
          {(
            [
              ["grille", LayoutGrid, "Grille"],
              ["liste", List, "Liste"],
            ] as const
          ).map(([v, Icon, label]) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              aria-label={`Affichage en ${label.toLowerCase()}`}
              onClick={() => {
                setView(v);
                try {
                  localStorage.setItem(VIEW_KEY, v);
                } catch {
                  // choix gardé pour cette page
                }
              }}
              className={clsx("focus-ring grid h-8 w-9 place-items-center rounded", view === v ? "bg-ink-700 text-white" : "text-fg-muted hover:text-fg")}
            >
              <Icon className="size-4" aria-hidden />
            </button>
          ))}
        </div>
      </div>

      {selected.length > 0 && (
        <div className="sticky top-16 z-30 mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-ink-800/95 px-3 py-2.5 shadow-xl backdrop-blur" data-testid="bulk-bar" role="region" aria-label="Actions sur la sélection">
          <p className="mr-2 text-[13px]">
            <strong className="tabular-nums">{selected.length}</strong> sélectionné{selected.length > 1 ? "s" : ""}
          </p>
          {busy ? (
            <span className="text-[13px] text-fg-muted" aria-live="polite">
              {busy}
            </span>
          ) : (
            <>
              <Button size="sm" icon={<ImageUp className="size-3.5" />} disabledReason={canPrepare ? null : "Reliez un compte Vinted (mode assisté ou API officielle) avec le stock sur le PC."} onClick={() => void prepareAll()}>
                Préparer les photos
              </Button>
              <PlanButton disabled={!canPlan} onPlan={(at) => void planAll(at)} />
              <MoveButton onMove={moveAll} />
              <LotButton count={selected.length} onApply={lotAll} />
              <PriceButton onApply={priceAll} />
              <ConditionButton onApply={conditionAll} />
              <StageButton onApply={stageAll} />
              <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} onClick={() => setDeleteMany(true)}>
                Supprimer
              </Button>
            </>
          )}
          <Button size="sm" variant="ghost" className="ml-auto" icon={<X className="size-3.5" />} onClick={() => setSel(new Set())}>
            Tout désélectionner
          </Button>
        </div>
      )}

      {!ready ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="card aspect-[3/4] animate-pulse-soft" />
          ))}
        </div>
      ) : all.length === 0 ? (
        <div className="card grid place-items-center px-6 py-14 text-center">
          <p className="font-medium">Aucun article pour l&apos;instant</p>
          <p className="mt-1 max-w-sm text-sm text-fg-muted">Ajoutez vos premières photos : un article, ou tout un dossier d&apos;un coup.</p>
          <Link href="/ajouter" className="focus-ring mt-5 inline-flex h-10 items-center gap-2 rounded-md glow bg-action px-4 text-sm font-semibold text-primary-fg hover:brightness-110">
            <PlusCircle className="size-4" aria-hidden /> Ajouter des articles
          </Link>
        </div>
      ) : visible.length === 0 ? (
        <div className="card px-6 py-10 text-center text-sm text-fg-muted">
          Aucun article {statut ? `« ${STATUSES[statut].label} »` : ""} {q ? `pour « ${q} »` : ""}.{" "}
          <button
            type="button"
            className="focus-ring rounded text-primary hover:underline"
            onClick={() => {
              setStatut(null);
              setQ("");
            }}
          >
            Tout afficher
          </button>
        </div>
      ) : (
        <>
          <div className="mb-2 flex items-center justify-between text-[12.5px] text-fg-muted">
            <span>
              {visible.length} article{visible.length > 1 ? "s" : ""}
              {statut ? ` · ${STATUSES[statut].hint}` : ""}
            </span>
            <button
              type="button"
              className="focus-ring rounded text-primary hover:underline"
              onClick={() => setSel(selected.length === visible.length ? new Set() : new Set(visible.map((a) => a.id)))}
            >
              {selected.length === visible.length ? "Tout désélectionner" : `Tout sélectionner (${visible.length})`}
            </button>
          </div>
          {view === "grille" ? (
            <ul id="stock-list" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" data-testid="stock-grid">
              {shown.map((a, i) => (
                <ArticleCard key={a.id} article={a} index={i} selected={sel.has(a.id)} onSelect={(v) => toggle(a.id, v)} />
              ))}
            </ul>
          ) : (
            <ul id="stock-list" className="card divide-y divide-white/[0.05] overflow-hidden" data-testid="stock-list-rows">
              {shown.map((a) => (
                <StockRow key={a.id} article={a} selected={sel.has(a.id)} onSelect={(v) => toggle(a.id, v)} onDelete={() => setToDelete(a)} />
              ))}
            </ul>
          )}
          {shown.length < visible.length && (
            <div className="mt-4 flex flex-col items-center gap-1.5">
              <Button variant="secondary" onClick={() => setLimit((n) => n + PAGE_SIZE)} data-testid="stock-more">
                Voir plus ({Math.min(PAGE_SIZE, visible.length - shown.length)} de plus)
              </Button>
              <p className="text-[12px] text-fg-subtle">
                {shown.length} sur {visible.length} affichés
              </p>
            </div>
          )}
        </>
      )}

      <DeleteOnVintedDialog
        open={deletingOnVinted.length > 0}
        onOpenChange={(v) => {
          if (v) return;
          setDeleteMany(false);
          setToDelete(null);
        }}
        articles={toRemove}
        onlineOnVinted={deletingOnVinted}
        onDeleteStockOnly={(ids) => {
          setSel(new Set());
          deleteWithUndo(ids, `${ids.length} article${ids.length > 1 ? "s" : ""} supprimé${ids.length > 1 ? "s" : ""} du stock.`);
        }}
      />
      <ConfirmDialog
        open={deleteMany && !deletingOnVinted.length}
        onOpenChange={setDeleteMany}
        title={`Supprimer ${selected.length} article${selected.length > 1 ? "s" : ""} ?`}
        description={`${selected.length > 12 ? `${selected.slice(0, 12).map((a) => stockOf(a).ref).join(", ")} et ${selected.length - 12} autres` : selected.map((a) => stockOf(a).ref).join(", ")} : photos (originaux et retouches) et textes seront effacés${storage?.mode === "pc" ? " du PC" : " de cet appareil"}. Vous aurez 10 secondes pour annuler.`}
        confirmLabel="Supprimer"
        danger
        onConfirm={() => {
          const list = selected;
          setDeleteMany(false);
          setSel(new Set());
          deleteWithUndo(
            list.map((a) => a.id),
            `${list.length} article${list.length > 1 ? "s" : ""} supprimé${list.length > 1 ? "s" : ""}.`,
          );
        }}
      />
      <ConfirmDialog
        open={!!toDelete && !deletingOnVinted.length}
        onOpenChange={(v) => !v && setToDelete(null)}
        title="Supprimer cet article ?"
        description={toDelete ? `« ${articleTitle(toDelete)} » et ses ${toDelete.photoIds.length} photo(s) seront effacés${storage?.mode === "pc" ? " du PC" : " de cet appareil"}. Vous aurez 10 secondes pour annuler.` : ""}
        confirmLabel="Supprimer"
        danger
        onConfirm={() => {
          const a = toDelete;
          setToDelete(null);
          if (a) deleteWithUndo([a.id], "Article supprimé.");
        }}
      />
    </PageBody>
  );
}

function Chip({ on, onClick, label, count, icon: Icon, tone, slug }: { on: boolean; onClick: () => void; label: string; count: number; icon?: typeof Search; tone?: string; slug?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      data-slug={slug ?? "tous"}
      className={clsx(
        "focus-ring inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border pl-2 pr-3 text-[13px] transition-colors",
        on ? "border-primary/70 bg-primary/15 text-white" : "border-white/10 bg-white/[0.03] text-fg-muted hover:border-white/25 hover:text-fg",
      )}
    >
      {Icon ? (
        <span className={clsx("grid size-6 place-items-center rounded-full", tone)} aria-hidden>
          <Icon className="size-3.5" />
        </span>
      ) : (
        <span className="w-1" aria-hidden />
      )}
      {label}
      <span className="tabular-nums text-fg-subtle">{count}</span>
    </button>
  );
}

function StockRow({ article: a, selected, onSelect, onDelete }: { article: Article; selected: boolean; onSelect: (v: boolean) => void; onDelete: () => void }) {
  const photosMap = useStudio((s) => s.photos);
  const photos = articlePhotos(a, photosMap);
  const st = stockOf(a);
  const reasons = reasonsOf(a, photosMap);
  const price = a.pricing?.askingPrice ?? null;
  return (
    <li className={clsx("group flex items-center gap-3 px-3 py-2.5 hover:bg-white/[0.03]", selected && "bg-primary/[0.06]")} data-testid="stock-row">
      <input type="checkbox" checked={selected} onChange={(e) => onSelect(e.target.checked)} className="size-4 shrink-0 accent-[var(--color-primary)]" aria-label={`Sélectionner ${st.ref}`} />
      <Link href={`/studio/${a.id}`} className="focus-ring flex min-w-0 flex-1 items-center gap-3 rounded">
        <span className="size-12 shrink-0 overflow-hidden rounded-md bg-ink-800">
          {photos[0] ? <FinalThumb photo={photos[0]} article={a} alt="" className="h-full w-full" maxEdge={160} /> : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-[13px] font-medium text-fg">{st.ref}</span>
            <span className="truncate text-[13.5px]">{articleTitle(a)}</span>
          </span>
          <span className="mt-0.5 block truncate text-[12px] text-fg-muted">
            {ageInfo(a).label}
            {st.location ? ` · ${st.location}` : ""}
            {reasons.length ? <span className="text-amber-100/90"> · {reasons.join(" · ")}</span> : null}
          </span>
        </span>
        <LifecycleBadge value={lifecycleOf(a)} busy={a.status === "traitement"} className="hidden shrink-0 sm:inline-flex" />
        <span className="w-16 shrink-0 text-right text-[13.5px] font-medium tabular-nums">{price !== null ? euros(price) : <span className="text-fg-subtle">—</span>}</span>
        <ChevronRight className="size-4 shrink-0 text-fg-subtle group-hover:text-fg" aria-hidden />
      </Link>
      <button type="button" onClick={onDelete} className="focus-ring sr-only rounded px-2 text-[12px] text-red-200 focus:not-sr-only" aria-label={`Supprimer ${st.ref}`}>
        Supprimer
      </button>
    </li>
  );
}

function PlanButton({ disabled, onPlan }: { disabled: boolean; onPlan: (at: number) => void }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  if (disabled)
    return (
      <Button size="sm" icon={<CalendarClock className="size-3.5" />} disabledReason="Reliez un compte Vinted (Réglages › Compte Vinted) pour programmer des publications.">
        Programmer
      </Button>
    );
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button size="sm" icon={<CalendarClock className="size-3.5" />}>
          Programmer
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content sideOffset={6} className="z-[60] w-72 rounded-lg border border-white/10 bg-ink-850 p-3 shadow-2xl">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const at = new Date(value).getTime();
              if (!Number.isFinite(at)) return;
              setOpen(false);
              onPlan(at);
            }}
          >
            <label className="grid gap-1.5 text-[13px]">
              Première publication
              <input type="datetime-local" required value={value} onChange={(e) => setValue(e.target.value)} className="focus-ring h-10 rounded-md border border-white/10 bg-black/30 px-2.5 text-sm" />
            </label>
            <p className="mt-2 text-[12px] text-fg-muted">Les suivantes partent toutes les 15 minutes. En mode assisté, chaque créneau devient une tâche à faire sur vinted.fr.</p>
            <Button type="submit" size="sm" variant="primary" className="mt-3 w-full">
              Programmer la sélection
            </Button>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function MoveButton({ onMove }: { onMove: (loc: string) => void }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button size="sm" icon={<MapPin className="size-3.5" />}>
          Emplacement
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content sideOffset={6} className="z-[60] w-72 rounded-lg border border-white/10 bg-ink-850 p-3 shadow-2xl">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setOpen(false);
              onMove(value.trim().slice(0, 60));
            }}
          >
            <label className="grid gap-1.5 text-[13px]">
              Nouvel emplacement
              <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder="Bac A3, étagère 2…" className="focus-ring h-10 rounded-md border border-white/10 bg-black/30 px-2.5 text-sm" data-testid="move-input" />
            </label>
            <Button type="submit" size="sm" variant="primary" className="mt-3 w-full">
              Appliquer
            </Button>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function LotButton({ count, onApply }: { count: number; onApply: (total: number, date: number | null) => void }) {
  const [value, setValue] = useState("");
  const [date, setDate] = useState("");
  const total = parseEuros(value);
  return (
    <BulkPopover icon={<Tags className="size-3.5" />} label="Prix du lot" testId="bulk-lot">
      {(close) => (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (total === null || Number.isNaN(total) || total <= 0) return;
            const [y, m, d] = date.split("-").map(Number);
            onApply(total, y && m && d ? new Date(y, m - 1, d, 12).getTime() : null);
            close();
          }}
        >
          <p className="text-[12.5px] text-fg-muted">Prix payé pour ces {count} articles achetés ensemble : il est réparti à parts égales en prix d&apos;achat.</p>
          <label className="mt-2 grid gap-1.5 text-[13px]">
            Prix total du lot (€)
            <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" placeholder="ex. 45" className="focus-ring h-10 rounded-md border border-white/10 bg-black/30 px-2.5 text-sm tabular-nums" data-testid="bulk-lot-value" />
          </label>
          <label className="mt-2 grid gap-1.5 text-[13px]">
            Acheté le (facultatif)
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="focus-ring h-10 rounded-md border border-white/10 bg-black/30 px-2.5 text-sm" />
          </label>
          {total !== null && !Number.isNaN(total) && total > 0 && <p className="mt-2 text-[12px] text-fg-subtle">Environ {euros(total / Math.max(1, count))} par article.</p>}
          <Button type="submit" size="sm" variant="primary" className="mt-3 w-full">
            Répartir
          </Button>
        </form>
      )}
    </BulkPopover>
  );
}

/** Petit formulaire dans une bulle, pour les actions groupées. */
function BulkPopover({ icon, label, testId, children }: { icon: React.ReactNode; label: string; testId: string; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button size="sm" icon={icon} data-testid={testId}>
          {label}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content sideOffset={6} className="z-[60] w-72 rounded-lg border border-white/10 bg-ink-850 p-3 shadow-2xl">
          {children(() => setOpen(false))}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function PriceButton({ onApply }: { onApply: (mode: "pct" | "eur", value: number) => void }) {
  const [mode, setMode] = useState<"pct" | "eur">("pct");
  const [value, setValue] = useState("-10");
  return (
    <BulkPopover icon={<Euro className="size-3.5" />} label="Prix" testId="bulk-price">
      {(close) => (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(value.replace(",", ".").replace(/\s|%|€/g, ""));
            if (!Number.isFinite(n) || n === 0 || (mode === "pct" && (n <= -90 || n > 300))) return;
            close();
            onApply(mode, n);
          }}
        >
          <div className="flex gap-2">
            <label className="grid flex-1 gap-1.5 text-[13px]">
              Changer le prix de
              <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" className="focus-ring h-10 rounded-md border border-white/10 bg-black/30 px-2.5 text-sm tabular-nums" data-testid="bulk-price-value" />
            </label>
            <label className="grid gap-1.5 text-[13px]">
              <span className="sr-only">Unité</span>
              <span aria-hidden>&nbsp;</span>
              <select value={mode} onChange={(e) => setMode(e.target.value as "pct" | "eur")} className="focus-ring h-10 rounded-md border border-white/10 bg-ink-850 px-2 text-sm" data-testid="bulk-price-mode">
                <option value="pct">%</option>
                <option value="eur">€</option>
              </select>
            </label>
          </div>
          <p className="mt-2 text-[12px] text-fg-muted">Ex. « -10 % » ou « +2 € ». Jamais sous le prix plancher (prix d&apos;achat + marge minimale). Les prix sont arrondis.</p>
          <Button type="submit" size="sm" variant="primary" className="mt-3 w-full">
            Appliquer à la sélection
          </Button>
        </form>
      )}
    </BulkPopover>
  );
}

function ConditionButton({ onApply }: { onApply: (value: string | "proposition") => void }) {
  const [value, setValue] = useState<string>("proposition");
  return (
    <BulkPopover icon={<ShieldCheck className="size-3.5" />} label="État" testId="bulk-condition">
      {(close) => (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            close();
            onApply(value);
          }}
        >
          <label className="grid gap-1.5 text-[13px]">
            État à confirmer
            <select value={value} onChange={(e) => setValue(e.target.value)} className="focus-ring h-10 rounded-md border border-white/10 bg-ink-850 px-2 text-sm" data-testid="bulk-condition-value">
              <option value="proposition">Confirmer l&apos;état proposé de chaque article</option>
              {CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {c} (pour tous)
                </option>
              ))}
            </select>
          </label>
          <p className="mt-2 text-[12px] text-fg-muted">Vérifiez les articles avant : l&apos;état confirmé apparaît dans l&apos;annonce.</p>
          <Button type="submit" size="sm" variant="primary" className="mt-3 w-full">
            Confirmer
          </Button>
        </form>
      )}
    </BulkPopover>
  );
}

function StageButton({ onApply }: { onApply: (stage: "en_ligne" | "vendu" | "expedie" | "atelier") => void }) {
  const [value, setValue] = useState<"en_ligne" | "vendu" | "expedie" | "atelier">("vendu");
  return (
    <BulkPopover icon={<Tags className="size-3.5" />} label="Étape" testId="bulk-stage">
      {(close) => (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            close();
            onApply(value);
          }}
        >
          <label className="grid gap-1.5 text-[13px]">
            Nouvelle étape
            <select value={value} onChange={(e) => setValue(e.target.value as typeof value)} className="focus-ring h-10 rounded-md border border-white/10 bg-ink-850 px-2 text-sm" data-testid="bulk-stage-value">
              <option value="en_ligne">En ligne</option>
              <option value="vendu">Vendu (au prix demandé)</option>
              <option value="expedie">Expédié</option>
              <option value="atelier">À l&apos;atelier (retiré de la vente)</option>
            </select>
          </label>
          <p className="mt-2 text-[12px] text-fg-muted">Pour un prix de vente différent, ouvrez la fiche de l&apos;article. Rien n&apos;est changé sur Vinted.</p>
          <Button type="submit" size="sm" variant="primary" className="mt-3 w-full">
            Appliquer
          </Button>
        </form>
      )}
    </BulkPopover>
  );
}
