"use client";

import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { ArchiveRestore, CheckCircle2, CircleDashed, ExternalLink, LoaderCircle, MousePointerClick, RefreshCw, Square, Trash2, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { articlePhotos, useStudio } from "@/lib/client/store";
import { useVinted, useVintedPolling, vintedAction } from "@/lib/client/vinted";
import { prepareVintedPhotos } from "@/lib/client/vinted-pro";
import { dropTab, reserveTab, sendTab, vintedRunUrl } from "@/lib/client/open-vinted";
import { stockOf } from "@/lib/stock";
import type { Run, RunStep, VintedImport } from "@/lib/vinted/types";
import { Button } from "../ui/button";
import { Notice } from "../ui/primitives";
import { PageBody, PageHeader } from "../shell/app-shell";
import { FinalThumb } from "../final-thumb";

/**
 * Republier ou retirer, en trois gestes : cocher, choisir, lancer. Republication à l'identique (mêmes photos,
 * même prix, même texte). L'extension exécute le lot dans votre onglet vinted.fr ; vous cliquez « Ajouter ».
 */

const STEP: Record<RunStep, { label: string; tone: "wait" | "run" | "you" | "ok" | "ko" }> = {
  attente: { label: "En attente", tone: "wait" },
  suppression: { label: "Suppression de l'ancienne annonce…", tone: "run" },
  remplissage: { label: "Remplissage du formulaire…", tone: "run" },
  a_ajouter: { label: "Ajout sur Vinted (automatique si tout est rempli, sinon à vous)", tone: "you" },
  fait: { label: "Fait", tone: "ok" },
  erreur: { label: "Erreur", tone: "ko" },
  annule: { label: "Annulé", tone: "wait" },
};

/** Article bloqué : « C'est publié » (vous avez cliqué « Ajouter », la nouvelle annonce n'a pas été reconnue) ou « Passer ». */
async function itemAction(articleId: string, step: "fait" | "passer") {
  try {
    await vintedAction("run_item", { articleId, step });
    toast.success(step === "fait" ? "Noté : republié. La nouvelle annonce sera reliée à la prochaine ouverture du dressing." : "Article passé.");
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Action impossible.");
  }
}

type SortKey = "anciennes" | "recentes" | "vues" | "prix";

const days = (t: number | null, now: number) => (t && now ? Math.max(0, Math.floor((now - t) / 86_400_000)) : null);

function ProgressCard({ run, onClose, now }: { run: Run; onClose: () => void; now: number }) {
  const done = run.items.filter((i) => i.step === "fait" || i.step === "erreur" || i.step === "annule").length;
  const total = run.items.length;
  const pct = Math.round((done / Math.max(1, total)) * 100);
  const current = run.items.find((i) => !["fait", "erreur", "annule", "attente"].includes(i.step)) ?? run.items.find((i) => i.step === "attente");
  const active = run.status === "en_cours";
  const failed = run.items.filter((i) => i.step === "erreur").length;
  const ok = run.items.filter((i) => i.step === "fait").length;
  const cancelled = run.items.filter((i) => i.step === "annule").length;
  return (
    <section className="card mb-5 p-4" aria-live="polite" data-testid="run-progress">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-white">
            {run.kind === "republier" ? "Republication" : "Retrait"} {active ? "en cours" : run.status === "annule" ? "arrêtée" : "terminée"} · {done}/{total}
          </h2>
          <p className="mt-0.5 text-[12.5px] text-fg-muted">
            {active
              ? run.startedAt
                ? current
                  ? `${current.ref} · ${STEP[current.step].label}`
                  : "Dernière étape…"
                : "Vinted s'ouvre dans un nouvel onglet et le lot démarre tout seul. Onglet fermé ? « Ouvrir Vinted »."
              : `${ok} fait${ok > 1 ? "s" : ""}${failed ? `, ${failed} en erreur` : ""}${cancelled ? `, ${cancelled} annulé${cancelled > 1 ? "s" : ""}` : ""}.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {active && current && (
            // rouvre Vinted là où en est le lot ; l'extension reprend seule
            <a
              href={vintedRunUrl(current.step === "remplissage" || current.step === "a_ajouter" ? "https://www.vinted.fr/items/new" : current.oldUrl, run.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="focus-ring inline-flex h-9 items-center gap-2 rounded-md glow bg-action px-3 text-sm font-semibold text-primary-fg hover:brightness-110"
              data-testid="run-open-vinted"
            >
              <ExternalLink className="size-4" aria-hidden /> {run.startedAt ? "Reprendre sur Vinted" : "Ouvrir Vinted"}
            </a>
          )}
          {!active && (
            <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={onClose}>
              Fermer
            </Button>
          )}
          {active && (
            <Button size="sm" variant="ghost" icon={<Square className="size-3.5" />} onClick={() => void vintedAction("run_cancel").then(() => toast.message("Lot arrêté."))}>
              Arrêter
            </Button>
          )}
        </div>
      </div>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/[0.07]" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="Progression du lot">
        <div className={clsx("h-full rounded-full transition-[width] duration-500", failed ? "bg-amber-300" : "bg-action shadow-[0_0_10px_rgb(69_230_255/0.5)]")} style={{ width: `${pct}%` }} />
      </div>
      <ol className="mt-3 grid gap-1">
        {run.items.map((i) => {
          const s = STEP[i.step];
          return (
            <li key={i.articleId} className="flex items-start gap-2 text-[13px]">
              <span className="mt-0.5 shrink-0" aria-hidden>
                {s.tone === "ok" ? (
                  <CheckCircle2 className="size-4 text-primary" />
                ) : s.tone === "ko" ? (
                  <TriangleAlert className="size-4 text-amber-200" />
                ) : s.tone === "run" ? (
                  <LoaderCircle className="size-4 animate-spin text-fg" />
                ) : s.tone === "you" ? (
                  <MousePointerClick className="size-4 text-sky-200" />
                ) : (
                  <CircleDashed className="size-4 text-fg-subtle" />
                )}
              </span>
              <span className="min-w-0">
                <span className="font-medium">{i.ref}</span> <span className="text-fg-muted">· {i.title}</span>
                <span className={clsx("block text-[12px]", s.tone === "you" ? "text-sky-100" : s.tone === "ko" ? "text-amber-100" : "text-fg-subtle")} data-testid={`run-step-${i.ref}`}>
                  {s.label}
                  {i.error ? ` : ${i.error}` : ""}
                  {i.newUrl && (
                    <>
                      {" · "}
                      <a href={i.newUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-2 hover:underline">
                        nouvelle annonce
                      </a>
                    </>
                  )}
                </span>
                {active && run.kind === "republier" && (i.step === "a_ajouter" || i.step === "remplissage") && (
                  <span className="mt-1 flex flex-wrap gap-1.5">
                    <Button size="sm" variant="ghost" icon={<CheckCircle2 className="size-3.5" />} onClick={() => void itemAction(i.articleId, "fait")}>
                      C&apos;est publié
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void itemAction(i.articleId, "passer")}>
                      Passer
                    </Button>
                  </span>
                )}
                {active && (i.step === "attente" || i.step === "suppression") && run.startedAt && now - i.at > 120_000 && (
                  <span className="mt-1 flex flex-wrap gap-1.5">
                    <Button size="sm" variant="ghost" onClick={() => void itemAction(i.articleId, "passer")}>
                      Passer
                    </Button>
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function RepublishPage() {
  const state = useVinted((s) => s.state);
  const articles = useStudio((s) => s.articles);
  const photos = useStudio((s) => s.photos);
  const ready = useStudio((s) => s.ready && s.storage?.mode === "pc");
  const run = state?.run ?? null;
  const active = run?.status === "en_cours";
  // pendant un lot, la progression se met à jour toutes les 3 secondes
  useVintedPolling(ready && active, 3_000);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  // arrivée depuis Publier ou Stock : l'article est déjà coché
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("sel");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sélection lue dans l'adresse après l'hydratation
    if (id) setSel(new Set([id]));
  }, []);
  // arrivée depuis l'accueil (« en ligne depuis 2 semaines ») : les anciennes sont cochées
  const [askedOld, setAskedOld] = useState(false);
  const now = state?.now ?? 0;
  const [sort, setSort] = useState<SortKey>("anciennes");

  const online = useMemo(() => {
    if (!state) return [];
    const list = state.listings.filter((l) => l.status === "en_ligne" && articles[l.articleId] && !articles[l.articleId].demo).map((l) => ({ l, a: articles[l.articleId] }));
    const views = (x: (typeof list)[number]) => stockOf(x.a).views ?? Number.MAX_SAFE_INTEGER;
    return list.sort((x, y) =>
      sort === "vues" ? views(x) - views(y) || x.l.publishedAt - y.l.publishedAt : sort === "prix" ? y.l.price - x.l.price : sort === "recentes" ? y.l.publishedAt - x.l.publishedAt : x.l.publishedAt - y.l.publishedAt,
    );
  }, [state, articles, sort]);
  // sélections rapides : les annonces qui ont le plus besoin de remonter dans les résultats
  const quick = useMemo(() => {
    const old = online.filter((x) => x.l.url && (days(x.l.publishedAt, now) ?? 0) >= 14).map((x) => x.a.id);
    const cold = online.filter((x) => x.l.url && stockOf(x.a).views !== null && (stockOf(x.a).views ?? 0) < 10 && (days(x.l.publishedAt, now) ?? 0) >= 3).map((x) => x.a.id);
    return { old, cold };
  }, [online, now]);
  useEffect(() => {
    if (askedOld || !quick.old.length || new URLSearchParams(window.location.search).get("anciennes") !== "1") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sélection demandée par l'adresse, une fois les annonces chargées
    setAskedOld(true);
    setSel(new Set(quick.old));
  }, [askedOld, quick.old]);

  const assisted = !!state?.settings.account.linked && state.settings.connector === "assiste";
  const chosen = online.filter((x) => sel.has(x.a.id));
  const allOn = online.length > 0 && chosen.length === online.length;

  // annonce relevée seulement depuis le dressing : REWEAR n'a que la miniature, trop petite pour republier
  const thumbOnly = (id: string) => {
    const ps = articlePhotos(articles[id], photos);
    return ps.length > 0 && ps.every((p) => Math.max(p.width, p.height) <= 500);
  };

  async function launch(kind: "republier" | "retirer") {
    const ids = chosen.filter((x) => x.l.url).map((x) => x.a.id);
    if (!ids.length) return;
    // onglet réservé dès le clic : Vinted s'y ouvre quand le lot est prêt, et l'extension le démarre seule
    const tab = reserveTab();
    try {
      if (kind === "republier") {
        // les photos finales (fond, cadrage, sans métadonnées) que l'extension déposera dans le formulaire
        // miniature seulement : l'extension relèvera les photos en grand sur l'annonce, avant de la supprimer
        const full = ids.filter((id) => !thumbOnly(id));
        for (const [n, id] of full.entries()) {
          setBusy(`Préparation des photos ${n + 1}/${full.length}…`);
          await prepareVintedPhotos(id);
        }
      }
      setBusy("Création du lot…");
      const r = (await vintedAction("run_start", { kind, articleIds: ids })) as { skipped?: string[]; run?: Run | null } | undefined;
      setSel(new Set());
      const first = r?.run?.items[0];
      const opened = !!(r?.run && first && sendTab(tab, vintedRunUrl(first.oldUrl, r.run.id)));
      if (!opened) dropTab(tab);
      toast.success(`C'est parti : ${ids.length} article${ids.length > 1 ? "s" : ""}.`, {
        description: opened
          ? kind === "republier"
            ? "Vinted s'est ouvert : l'extension supprime, remplit et ajoute chaque annonce, avec une pause entre deux."
            : "Vinted s'est ouvert : l'extension supprime les annonces une à une."
          : "Le navigateur a bloqué l'onglet : cliquez « Ouvrir Vinted » ci-dessus.",
      });
      if (r?.skipped?.length) toast.message("Certains articles ont été laissés de côté", { description: r.skipped.join(" ; ") });
    } catch (e) {
      dropTab(tab);
      toast.error(e instanceof Error ? e.message : "Lancement impossible.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <PageBody>
      <PageHeader title="Republier">Cochez vos annonces, puis « Republier » (mêmes photos, même prix, même description) ou « Retirer ».</PageHeader>
      {!assisted && state && (
        <Notice tone="warn" className="mb-4" title="Compte Vinted en mode assisté requis">
          Reliez votre compte en « mode assisté » dans Réglages › Compte Vinted.
        </Notice>
      )}
      {/* un lot terminé reste affiché une heure, ou jusqu'à « Fermer » */}
      {run && (active || (closed !== run.id && !!run.endedAt && now - run.endedAt < 3_600_000)) && <ProgressCard run={run} now={now} onClose={() => setClosed(run.id)} />}

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3">
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" className="size-4 accent-[var(--color-primary)]" checked={allOn} onChange={(e) => setSel(e.target.checked ? new Set(online.map((x) => x.a.id)) : new Set())} disabled={!online.length || active} />
            {online.length} annonce{online.length > 1 ? "s" : ""} en ligne
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {busy && <span className="text-[12.5px] text-fg-muted">{busy}</span>}
            <Button
              variant="primary"
              icon={<RefreshCw className="size-4" />}
              loading={!!busy}
              disabledReason={
                active
                  ? "Un lot est en cours."
                  : !chosen.length
                    ? "Cochez au moins une annonce."
                    : !assisted
                      ? "Compte en mode assisté requis."
                      : null
              }
              onClick={() => void launch("republier")}
            >
              Republier{chosen.length ? ` (${chosen.length})` : ""}
            </Button>
            <Button
              variant="ghost"
              icon={<Trash2 className="size-4" />}
              disabledReason={active ? "Un lot est en cours." : !chosen.length ? "Cochez au moins une annonce." : !assisted ? "Compte en mode assisté requis." : null}
              onClick={() => void launch("retirer")}
            >
              Retirer{chosen.length ? ` (${chosen.length})` : ""}
            </Button>
            {sel.size > 0 && (
              <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} aria-label="Tout décocher" onClick={() => setSel(new Set())} />
            )}
          </div>
        </div>
        {online.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] px-4 py-2.5 text-[12.5px]">
            <span className="text-fg-subtle">Cocher :</span>
            <button type="button" className="focus-ring rounded-full border border-white/10 px-2.5 py-1 hover:border-primary/40 disabled:opacity-40" disabled={!quick.old.length || active} onClick={() => setSel(new Set(quick.old))} data-testid="sel-old">
              En ligne depuis 14 j et plus ({quick.old.length})
            </button>
            <button type="button" className="focus-ring rounded-full border border-white/10 px-2.5 py-1 hover:border-primary/40 disabled:opacity-40" disabled={!quick.cold.length || active} onClick={() => setSel(new Set(quick.cold))} data-testid="sel-cold">
              Moins de 10 vues ({quick.cold.length})
            </button>
            <label className="ml-auto flex items-center gap-2 text-fg-subtle">
              Trier
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="focus-ring rounded-md border border-white/10 bg-ink-850 px-2 py-1 text-fg" data-testid="rp-sort">
                <option value="anciennes">Les plus anciennes</option>
                <option value="recentes">Les plus récentes</option>
                <option value="vues">Les moins vues</option>
                <option value="prix">Prix décroissant</option>
              </select>
            </label>
          </div>
        )}
        {online.length === 0 ? (
          <p className="px-4 py-8 text-center text-[13px] text-fg-muted">Aucune annonce en ligne. Ouvrez votre dressing sur vinted.fr pour les retrouver ici.</p>
        ) : (
          <ul className="divide-y divide-white/[0.05]">
            {online.map(({ l, a }) => {
              const p = articlePhotos(a, photos)[0];
              const st = stockOf(a);
              const d = days(l.publishedAt, now);
              const noUrl = !l.url;
              return (
                <li key={l.id}>
                  <label className={clsx("flex items-center gap-3 px-4 py-2.5", noUrl || active ? "opacity-60" : "cursor-pointer hover:bg-white/[0.03]")}>
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-[var(--color-primary)]"
                      checked={sel.has(a.id)}
                      disabled={noUrl || active}
                      onChange={(e) =>
                        setSel((s) => {
                          const n = new Set(s);
                          if (e.target.checked) n.add(a.id);
                          else n.delete(a.id);
                          return n;
                        })
                      }
                    />
                    <span className="size-11 shrink-0 overflow-hidden rounded-md bg-white/[0.04]">{p ? <FinalThumb photo={p} article={a} alt="" className="h-full w-full" maxEdge={120} /> : null}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium">
                        {st.ref} · {l.title}
                      </span>
                      <span className="block text-[12px] text-fg-subtle">
                        {l.price.toLocaleString("fr-FR")} € · en ligne {d === null ? "" : d === 0 ? "depuis aujourd'hui" : `depuis ${d} j`}
                        {st.views !== null ? ` · ${st.views} vue${(st.views ?? 0) > 1 ? "s" : ""}` : ""}
                        {st.favorites !== null ? ` · ${st.favorites} favori${(st.favorites ?? 0) > 1 ? "s" : ""}` : ""}
                        {noUrl ? " · adresse inconnue : ouvrez l'annonce une fois sur vinted.fr" : ""}
                        {!noUrl && thumbOnly(a.id) ? " · photos en grand récupérées sur Vinted pendant le lot" : ""}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <p className="mt-3 text-[12px] text-fg-subtle">
        Un clic suffit : Vinted s&apos;ouvre, l&apos;extension supprime l&apos;ancienne annonce, remplit la nouvelle à l&apos;identique (photos, texte, prix, catégorie, marque, taille, état,
        couleur, matière, colis Petit), clique « Ajouter » après 5 s (vous pouvez l&apos;arrêter) et passe seule à la suivante. Si la catégorie ou l&apos;état manque, elle s&apos;arrête et vous laisse
        finir. Vinted interdit les robots : gardez un rythme raisonnable.
      </p>
      <ReimportCard />
    </PageBody>
  );
}

/**
 * Annonces toujours en ligne sur Vinted dont l'article a été supprimé du stock : elles ne reviennent plus seules.
 * « Réimporter » les remet dans le stock (photos, texte et informations relevés sur Vinted).
 */
function ReimportCard() {
  const articles = useStudio((s) => s.articles);
  const ready = useStudio((s) => s.ready && s.storage?.mode === "pc");
  const [list, setList] = useState<VintedImport[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    void fetch("/api/vinted/imports", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { imports: [] }))
      .then((d: { imports: VintedImport[] }) => alive && setList(d.imports))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [ready, tick]);
  const gone = list.filter((r) => r.status === "en_ligne" && r.articleId && !articles[r.articleId]);
  if (!gone.length) return null;
  async function reimport(ids: string[]) {
    setBusy(ids.length > 1 ? "all" : ids[0]);
    try {
      for (const itemId of ids) {
        const r = await fetch("/api/vinted/imports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId, reimport: true }) });
        if (!r.ok) throw new Error(`refus (${r.status})`);
      }
      toast.success(`${ids.length} annonce${ids.length > 1 ? "s" : ""} à réimporter`, { description: "Elles reviennent dans Stock, à l'étape « En ligne », d'ici quelques secondes." });
      setTick((t) => t + 1);
    } catch (e) {
      toast.error("Réimportation impossible", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="card mt-6 p-4" data-testid="reimport">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-white">Encore sur Vinted, supprimées du stock</h2>
          <p className="mt-0.5 text-[12.5px] text-fg-muted">Ces annonces sont toujours en ligne mais n&apos;ont plus d&apos;article dans REWEAR. Réimportez-les pour pouvoir les republier.</p>
        </div>
        {gone.length > 1 && (
          <Button size="sm" variant="ghost" icon={<ArchiveRestore className="size-3.5" />} loading={busy === "all"} onClick={() => void reimport(gone.map((r) => r.itemId))}>
            Tout réimporter ({gone.length})
          </Button>
        )}
      </div>
      <ul className="mt-3 divide-y divide-white/[0.05]">
        {gone.map((r) => (
          <li key={r.itemId} className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-medium">{r.title}</span>
              <span className="block text-[12px] text-fg-subtle">
                {r.price.toLocaleString("fr-FR")} €{r.brand ? ` · ${r.brand}` : ""}
                {r.size ? ` · ${r.size}` : ""}
              </span>
            </span>
            <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-[12.5px] text-primary hover:underline">
              Voir
            </a>
            <Button size="sm" variant="ghost" icon={<ArchiveRestore className="size-3.5" />} loading={busy === r.itemId} onClick={() => void reimport([r.itemId])}>
              Réimporter
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

