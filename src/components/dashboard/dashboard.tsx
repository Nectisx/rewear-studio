"use client";

import { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ArrowRight, ChevronRight, CircleAlert, FlaskConical, HandCoins, Images, Lightbulb, Link2, ListChecks, ListTodo, MessageCircle, Plus, PlusCircle, RefreshCw, Send, Truck, Upload } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useStudio } from "@/lib/client/store";
import { cleanupEmptyArticles, createDemoArticle } from "@/lib/client/actions";
import { LIFECYCLE_ORDER, lifecycleOf, type Lifecycle } from "@/lib/stock";
import { STATUSES } from "@/lib/status";
import { PAGES } from "@/lib/nav";
import { computeAlerts } from "@/lib/kpi";
import { Button } from "../ui/button";
import { Notice } from "../ui/primitives";
import { DropZone, PhotoInputs, type PhotoInputsHandle } from "../photo-inputs";
import { PageBody, vintedCounts } from "../shell/app-shell";
import { BatchCard } from "./batch-card";
import { KpiCard } from "./kpi-card";
import { useVinted } from "@/lib/client/vinted";
import { initComptaPrefs, useComptaPrefs } from "@/lib/client/compta-prefs";
import { joursOuvresRestants, shipDeadline } from "@/lib/shipping";
import { buildReview } from "@/lib/client/review";
import { ArticleCard } from "../stock/article-card";
import { reportImport as report, useStartWithFiles } from "../add/use-start";

/** Gardé pour les imports existants (fiche article). */
export const reportImport = report;

interface Todo {
  id: string;
  icon: typeof Plus;
  tone: "urgent" | "action" | "info";
  title: string;
  detail?: string;
  href: string;
  cta: string;
}

/** Salutation selon l'heure (lue au navigateur, une fois le stock chargé). */
function greeting(h = new Date().getHours()) {
  return h >= 18 || h < 5 ? "Bonsoir" : "Bonjour";
}

/** Accueil : où en est le stock, ce qu'il y a à faire maintenant, et les derniers articles. */
export function Dashboard() {
  const router = useRouter();
  const ready = useStudio((s) => s.ready);
  const storageError = useStudio((s) => s.storageError);
  const articlesMap = useStudio((s) => s.articles);
  const photosMap = useStudio((s) => s.photos);
  const storage = useStudio((s) => s.storage);
  const migrated = useStudio((s) => s.migrated);
  const migration = useStudio((s) => s.migration);
  const vinted = useVinted((s) => s.state);
  const extDays = useComptaPrefs((s) => s.extensionDaysByOrder);
  useEffect(() => initComptaPrefs(), []);
  const { start, empty } = useStartWithFiles();
  const inputs = useRef<PhotoInputsHandle>(null);

  useEffect(() => {
    if (ready) cleanupEmptyArticles();
  }, [ready]);

  // ancienne adresse de recherche (« /?q=… ») : la recherche vit maintenant dans le Stock
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) router.replace(`/stock?q=${encodeURIComponent(q)}`);
  }, [router]);

  useEffect(() => {
    if (migrated)
      toast.success(`${migrated.articles} article${migrated.articles > 1 ? "s" : ""} transféré${migrated.articles > 1 ? "s" : ""} sur le PC.`, {
        description: "Ils étaient enregistrés dans ce navigateur ; ils sont maintenant dans le stock du PC.",
        duration: 9000,
      });
  }, [migrated]);

  const all = useMemo(() => Object.values(articlesMap), [articlesMap]);
  const real = useMemo(() => all.filter((a) => !a.demo), [all]);
  // l'article d'exemple ne compte que tant qu'il n'y a pas de vrai stock
  const counted = real.length ? real : all;
  const counts = useMemo(() => {
    const c: Record<Lifecycle, number> = { brouillon: 0, a_verifier: 0, pret: 0, en_ligne: 0, vendu: 0, expedie: 0 };
    for (const a of counted) c[lifecycleOf(a)]++;
    return c;
  }, [counted]);
  const recent = useMemo(() => [...counted].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6), [counted]);
  const toReview = useMemo(() => (ready ? buildReview(all).length : 0), [ready, all]);

  const todos = useMemo<Todo[]>(() => {
    if (!ready) return [];
    const out: Todo[] = [];
    const c = vintedCounts(vinted);
    const linked = !!vinted?.settings.account.linked;
    const plural = (n: number, s: string, p = `${s}s`) => (n > 1 ? p : s);
    const alerts = computeAlerts(all, photosMap, 0);
    const ship = alerts.find((a) => a.kind === "expedier");
    if (ship) out.push({ id: "expedier", icon: Truck, tone: "urgent", title: ship.title, detail: ship.detail, href: PAGES["vinted-ventes"].href, cta: "Voir les ventes" });
    // délai d'envoi Vinted : le colis le plus pressé, prolongation comprise
    const due = (vinted?.orders ?? [])
      .filter((o) => o.status === "a_expedier")
      .map((o) => joursOuvresRestants(shipDeadline(o.at, extDays[o.id] ?? 0), vinted?.now ?? 0))
      .sort((a, b) => a - b)[0];
    if (due !== undefined && due <= 1)
      out.unshift({
        id: "delai",
        icon: CircleAlert,
        tone: "urgent",
        title: due < 0 ? "Délai d'envoi dépassé" : due === 0 ? "Un colis doit partir aujourd'hui" : "Un colis doit partir demain",
        detail: "Expédiez-le, ou demandez une prolongation à l'acheteur depuis Ventes et expéditions.",
        href: PAGES["vinted-ventes"].href,
        cta: due < 0 ? "Voir" : "Expédier ou prolonger",
      });
    const err = alerts.find((a) => a.kind === "erreurs");
    if (err) out.push({ id: "erreurs", icon: CircleAlert, tone: "urgent", title: err.title, detail: err.detail, href: "/stock?statut=a-completer", cta: "Voir" });
    if (c.offers) out.push({ id: "offres", icon: HandCoins, tone: "action", title: `${c.offers} ${plural(c.offers, "offre reçue", "offres reçues")}`, detail: "Avec un conseil selon votre prix plancher.", href: PAGES["vinted-offres"].href, cta: "Répondre" });
    if (c.messages) out.push({ id: "messages", icon: MessageCircle, tone: "action", title: `${c.messages} ${plural(c.messages, "message")} à traiter`, detail: "Réponses proposées à partir de vos fiches.", href: PAGES["vinted-messages"].href, cta: "Ouvrir" });
    if (c.tasks) out.push({ id: "taches", icon: ListTodo, tone: "action", title: `${c.tasks} ${plural(c.tasks, "tâche")} à faire sur vinted.fr`, detail: "Publications, republications et relances préparées par l'app.", href: PAGES["vinted-accueil"].href, cta: "Voir les tâches" });
    if (toReview) out.push({ id: "revue", icon: ListChecks, tone: "action", title: `${toReview} ${plural(toReview, "information")} à confirmer`, detail: "Propositions, catégories, prix et états, au clavier.", href: "/revue", cta: "Lancer la revue" });
    if (counts.a_verifier) out.push({ id: "completer", icon: ListTodo, tone: "action", title: `${counts.a_verifier} ${plural(counts.a_verifier, "article")} à compléter`, detail: "La raison est indiquée sur chaque article.", href: "/stock?statut=a-completer", cta: "Voir" });
    if (counts.brouillon) out.push({ id: "brouillons", icon: Images, tone: "action", title: `${counts.brouillon} ${plural(counts.brouillon, "brouillon")} à préparer`, detail: "Retouche des photos et rédaction en une fois, avec le traitement par lot.", href: "#lot", cta: "Préparer" });
    if (counts.pret) out.push({ id: "publier", icon: Send, tone: "info", title: `${counts.pret} ${plural(counts.pret, "article")} ${plural(counts.pret, "prêt")} à publier`, href: PAGES["vinted-poster"].href, cta: "Publier" });
    if (storage?.mode === "pc" && vinted && !linked && real.length) out.push({ id: "relier", icon: Link2, tone: "info", title: "Aucun compte Vinted relié", detail: "Reliez votre compte pour publier et suivre messages, offres et ventes.", href: PAGES["vinted-compte"].href, cta: "Relier" });
    // annonces anciennes : une republication à l'identique les fait remonter dans les résultats de Vinted
    if (linked && vinted?.settings.connector === "assiste") {
      const old = vinted.listings.filter((l) => l.status === "en_ligne" && l.url && articlesMap[l.articleId] && vinted.now - l.publishedAt >= 14 * 86_400_000).length;
      if (old)
        out.push({
          id: "republier",
          icon: RefreshCw,
          tone: "action",
          title: `${old} ${plural(old, "annonce")} en ligne depuis 2 semaines ou plus`,
          detail: "Republiez-les à l'identique pour les faire remonter dans les résultats.",
          href: `${PAGES["vinted-republier"].href}?anciennes=1`,
          cta: "Republier",
        });
    }
    for (const a of alerts.filter((x) => x.kind === "dormant" || x.kind === "sans_favori"))
      out.push({ id: a.kind, icon: Lightbulb, tone: "info", title: a.title, detail: a.detail, href: "/stock?statut=en-ligne", cta: "Voir" });
    return out.slice(0, 5);
  }, [ready, vinted, all, articlesMap, photosMap, toReview, counts, storage, real.length, extDays]);

  return (
    <PageBody>
      {storageError && (
        <Notice tone="danger" className="mb-6" title={storage?.mode === "pc" || storage?.mode === "refuse" ? "Stock du PC inaccessible" : "Stockage local indisponible"}>
          {storageError}
        </Notice>
      )}
      {migration && (
        <Notice tone="neutral" className="mb-6" title="Transfert de vos articles vers le PC…">
          <span role="status">
            {migration.done}/{migration.total} fichiers copiés. Ne fermez pas cet onglet.
          </span>
        </Notice>
      )}

      <section aria-labelledby="hero-title" className="card silver-edge holo-edge relative mb-6 overflow-hidden px-5 py-7 sm:px-8 sm:py-9" data-testid="hero">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_50%_95%_at_84%_-20%,rgb(69_230_255/0.2),transparent_70%),radial-gradient(ellipse_40%_80%_at_100%_110%,rgb(160_139_255/0.18),transparent_70%)]" aria-hidden />
        <div className="weave pointer-events-none absolute inset-y-0 right-0 w-2/3 [mask-image:radial-gradient(ellipse_70%_90%_at_80%_0%,#000,transparent_75%)]" aria-hidden />
        <StudioPlatform />
        <div className="relative max-w-2xl lg:max-w-[calc(100%-320px)]">
          <p className="text-[13px] text-fg-muted">{ready ? greeting() : "\u00a0"}</p>
          <h1 id="hero-title" className="silver-text mt-1 pb-1 text-[1.9rem] font-semibold leading-[1.08] sm:text-[2.6rem]">
            {!ready ? PAGES.dashboard.label : todos[0] ? todos[0].title : real.length ? "Tout est à jour" : "Ton atelier t'attend"}
          </h1>
          <p className="mt-2 max-w-xl text-[14px] text-fg-muted">
            {!ready ? "\u00a0" : todos[0]?.detail ?? (real.length ? "Rien d'urgent. Ajoute des articles ou relance tes annonces en ligne." : "Prends tes vêtements en photo tels qu'ils sont : l'app fait le fond, la lumière et l'annonce.")}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {ready && todos[0] && (
              <Link href={todos[0].href} className="focus-ring glow inline-flex h-10 items-center gap-2 rounded-md bg-action px-4 text-sm font-semibold text-primary-fg hover:brightness-110">
                {todos[0].cta} <ArrowRight className="size-4" aria-hidden />
              </Link>
            )}
            <Link
              href="/ajouter"
              className={clsx(
                "focus-ring inline-flex h-10 items-center gap-2 rounded-md px-4 text-sm",
                ready && todos[0] ? "border border-white/10 bg-white/[0.05] text-fg hover:bg-white/[0.09]" : "glow bg-action font-semibold text-primary-fg hover:brightness-110",
              )}
              data-testid="add-articles"
            >
              <PlusCircle className="size-4" aria-hidden /> Ajouter des articles
            </Link>
          </div>
        </div>
      </section>

      <PhotoInputs ref={inputs} onFiles={start} />

      {/* étapes du stock, chacune ouvre le Stock filtré */}
      <nav aria-label="Étapes du stock" className="mb-6">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:items-stretch lg:gap-0" data-testid="pipeline">
          {LIFECYCLE_ORDER.map((st, i) => {
            const s = STATUSES[st];
            return (
              <li key={st} className="flex min-w-0 items-center lg:flex-1">
                <Link
                  href={`/stock?statut=${s.slug}`}
                  className="focus-ring group flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg bg-white/[0.03] px-3 py-3 transition-colors hover:bg-white/[0.07]"
                  aria-label={`${s.label} : ${ready ? counts[st] : "…"} article${counts[st] > 1 ? "s" : ""}, voir dans le stock`}
                >
                  <span className={clsx("grid size-9 shrink-0 place-items-center rounded-lg", s.dot)} aria-hidden>
                    <s.icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] text-fg-muted group-hover:text-fg">{s.label}</span>
                    <span className="block text-xl font-semibold tabular-nums leading-tight text-white">{ready ? counts[st] : "–"}</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-fg-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-fg" aria-hidden />
                </Link>
                {i < LIFECYCLE_ORDER.length - 1 && <span className="hidden w-2 shrink-0 lg:block" aria-hidden />}
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <section aria-labelledby="todo-title" className="card p-5 lg:col-span-2" data-testid="todo">
          <h2 id="todo-title" className="text-[15px] font-semibold text-white">
            À faire
          </h2>
          {!ready ? (
            <div className="mt-4 h-24 animate-pulse-soft rounded-lg bg-white/[0.03]" />
          ) : todos.length <= 1 ? (
            <p className="mt-3 text-[13.5px] text-fg-muted">
              {todos.length ? "Rien d'autre pour l'instant : commencez par la tâche du bandeau." : real.length ? "Rien d'urgent : tout est à jour." : "Ajoutez vos premiers articles pour commencer."}
            </p>
          ) : (
            <ul className="mt-3 grid grid-cols-1 gap-1">
              {/* la première tâche est déjà dans le bandeau */}
              {todos.slice(1).map((t) => (
                <li key={t.id}>
                  <Link href={t.href} className="focus-ring group flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-white/[0.04]" data-testid={`todo-${t.id}`}>
                    <span
                      className={clsx(
                        "grid size-9 shrink-0 place-items-center rounded-lg",
                        t.tone === "urgent" ? "bg-amber-300/15 text-amber-200" : t.tone === "action" ? "bg-primary/15 text-primary" : "bg-white/[0.06] text-fg-muted",
                      )}
                      aria-hidden
                    >
                      <t.icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-medium text-fg">{t.title}</span>
                      {t.detail && <span className="block truncate text-[12.5px] text-fg-muted">{t.detail}</span>}
                    </span>
                    <span className="hidden shrink-0 items-center gap-1 text-[13px] text-primary sm:inline-flex">
                      {t.cta} <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <DropZone
          onFiles={start}
          label="Déposer des photos pour créer un article"
          className="card flex flex-col justify-between gap-4 p-5 transition-colors"
          activeClassName="!border-primary/60 bg-primary/[0.05]"
        >
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary" aria-hidden>
              <Upload className="size-5" />
            </span>
            <div>
              <h2 className="text-[15px] font-semibold text-white">Déposez des photos ici</h2>
              <p className="mt-1 text-[12.5px] text-fg-muted">Jusqu&apos;à 20 photos pour un article ; un dossier entier part en import en masse.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={<Images className="size-3.5" />} onClick={() => inputs.current?.openGallery()}>
              Choisir des photos
            </Button>
            <Button size="sm" variant="ghost" icon={<Plus className="size-3.5" />} onClick={empty}>
              Nouvel article
            </Button>
          </div>
        </DropZone>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-6">
        <BatchCard />
        <KpiCard />
      </div>

      <section className="mt-6" aria-labelledby="recent-title">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="recent-title" className="text-[15px] font-semibold text-white">
            Articles récents
          </h2>
          {counted.length > 0 && (
            <Link href="/stock" className="focus-ring inline-flex items-center gap-1 rounded text-[13px] text-primary hover:underline">
              Voir tout le stock ({counted.length}) <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          )}
        </div>
        {!ready ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[0, 1, 2].map((i) => (
              <div key={i} className="card aspect-[3/4] animate-pulse-soft" />
            ))}
          </div>
        ) : recent.length === 0 ? (
          <div className="card grid place-items-center px-6 py-10 text-center">
            <p className="font-medium">Aucun article pour l&apos;instant</p>
            <p className="mt-1 max-w-md text-sm text-fg-muted">Déposez des photos ci-dessus, ou découvrez le parcours avec un article d&apos;exemple.</p>
            <DemoLink />
          </div>
        ) : (
          <ul id="recent-list" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="recent-list">
            {recent.map((a, i) => (
              <ArticleCard key={a.id} article={a} index={i} />
            ))}
          </ul>
        )}
      </section>
    </PageBody>
  );
}

/** Article d'exemple : proposé seulement tant que le stock est vide. */
function DemoLink() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="focus-ring mt-4 inline-flex items-center gap-1.5 rounded text-[13px] text-primary hover:underline"
      onClick={async () => {
        try {
          const id = await createDemoArticle();
          router.push(`/studio/${id}`);
        } catch (e) {
          toast.error("Impossible de créer l'exemple.", { description: e instanceof Error ? e.message : undefined });
        }
      }}
    >
      <FlaskConical className="size-3.5" aria-hidden /> Ouvrir l&apos;exemple
    </button>
  );
}

/** Plateau de prise de vue en perspective, éclairé par un faisceau : le décor du bandeau d'accueil. */
function StudioPlatform() {
  return (
    <svg viewBox="0 0 320 220" className="pointer-events-none absolute -right-4 top-1/2 hidden h-[115%] -translate-y-1/2 lg:block" aria-hidden>
      <defs>
        <linearGradient id="sp-ring" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#45e6ff" stopOpacity="0.9" />
          <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.25" />
          <stop offset="1" stopColor="#a08bff" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id="sp-beam" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#45e6ff" stopOpacity="0" />
          <stop offset="0.55" stopColor="#7af3ff" stopOpacity="0.16" />
          <stop offset="1" stopColor="#a08bff" stopOpacity="0.32" />
        </linearGradient>
        <radialGradient id="sp-floor" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#45e6ff" stopOpacity="0.28" />
          <stop offset="1" stopColor="#45e6ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d="M130 0 L190 0 L262 168 L58 168 Z" fill="url(#sp-beam)" />
      <ellipse cx="160" cy="170" rx="120" ry="30" fill="url(#sp-floor)" />
      <ellipse cx="160" cy="170" rx="118" ry="29" fill="none" stroke="url(#sp-ring)" strokeWidth="1.2" />
      <ellipse cx="160" cy="170" rx="88" ry="21" fill="none" stroke="url(#sp-ring)" strokeOpacity="0.6" strokeWidth="1" />
      <ellipse cx="160" cy="170" rx="56" ry="13" fill="none" stroke="url(#sp-ring)" strokeOpacity="0.4" strokeWidth="1" strokeDasharray="3 5" />
      <path d="M153 44 a7 7 0 1 1 7 7 v7 L96 92 H224 L160 58" fill="none" stroke="#e6f8ff" strokeOpacity="0.6" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

