"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import {
  BadgeEuro,
  Bell,
  CalendarClock,
  Check,
  CheckCircle2,
  CircleAlert,
  Copy,
  Download,
  Eye,
  FastForward,
  FlaskConical,
  Globe,
  HandCoins,
  Heart,
  Home,
  ImageUp,
  KeyRound,
  Link2,
  Link2Off,
  ListChecks,
  MessageCircle,
  MoreHorizontal,
  PenLine,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Store,
  Trash2,
  Printer,
  Truck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { Article } from "@/lib/types";
import type { ConnectorKind, Conversation, Listing, Offer, Task, VintedSettings, VintedState } from "@/lib/vinted/types";
import { euros, lifecycleOf, parseEuros, stockOf } from "@/lib/stock";
import { setAskingPrice } from "@/lib/client/vinted-info";
import { useStudio } from "@/lib/client/store";
import { copyText } from "@/lib/client/util";
import { dropTab, reserveTab, sendTab, vintedFillUrl } from "@/lib/client/open-vinted";
import { saveVintedSettings, useVinted, useVintedPolling, vintedAccount, vintedAction, VintedActionError } from "@/lib/client/vinted";
import { loadOntology, prepareVintedPhotos, photosSignature, setProMapping, suggestMapping, useOntology } from "@/lib/client/vinted-pro";
import { articlePhotos, missingReasons } from "@/lib/client/store";
import { FinalThumb } from "../final-thumb";
import { cropAllLabels, cropOrderLabel, ExtendButton, LabelTools } from "./shipping-tools";
import { useComptaPrefs } from "@/lib/client/compta-prefs";
import { joursOuvresRestants, shipDeadline } from "@/lib/shipping";
import { mappingOf, packageOptions, proBrand, proProblems, sizeOptions } from "@/lib/vinted/pro";
import { Button } from "../ui/button";
import { ConfirmDialog, Notice, Toggle } from "../ui/primitives";
import { LifecycleBadge } from "../ui/badges";
import { CommitField } from "../ui/commit-field";
import { ACCOUNT_LABELS, PageBody, PageHeader, Panel, StatTile, vintedCounts } from "../shell/app-shell";
import { SettingsNav, SubNav } from "../shell/sub-nav";
import { PAGES, type NavKey } from "@/lib/nav";
import { DropdownMenu, Popover } from "radix-ui";

export type VintedTab = "accueil" | "poster" | "messages" | "notifications" | "offres" | "ventes" | "planning" | "journal" | "reglages" | "compte";

const TAB_KEYS: Record<VintedTab, NavKey> = {
  accueil: "vinted-accueil",
  poster: "vinted-poster",
  messages: "vinted-messages",
  notifications: "vinted-notifications",
  offres: "vinted-offres",
  ventes: "vinted-ventes",
  planning: "vinted-planning",
  journal: "vinted-journal",
  reglages: "vinted-reglages",
  compte: "vinted-compte",
};

const when = (t: number, now: number) => {
  const m = Math.round((now - t) / 60_000);
  if (Math.abs(m) < 1) return "à l'instant";
  if (m > 0 && m < 60) return `il y a ${m} min`;
  if (m < 0 && m > -60) return `dans ${-m} min`;
  return new Date(t).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

/**
 * Publier en mode assisté, en un clic : l'onglet Vinted est réservé tout de suite, les photos finales sont préparées
 * si besoin, la publication est notée, puis Vinted › Vendre s'ouvre et l'extension remplit le formulaire.
 */
async function openFilled(a: Article, photosReady: boolean, create = false) {
  const tab = reserveTab();
  try {
    if (!photosReady) await prepareVintedPhotos(a.id);
    if (create) await vintedAction("publish", { articleId: a.id });
  } catch (e) {
    dropTab(tab);
    toast.error(e instanceof Error ? e.message : "Action impossible.");
    return;
  }
  if (sendTab(tab, vintedFillUrl(a.id))) toast.success(`${stockOf(a).ref} : Vinted s'ouvre et l'annonce se publie.`, { description: "L'extension remplit le formulaire puis clique « Ajouter » après 5 s (annulable). Si un champ obligatoire manque, elle s'arrête et vous finissez." });
  else toast.error("Le navigateur a bloqué l'onglet Vinted.", { description: "Autorisez les fenêtres pour REWEAR, puis cliquez « Ouvrir sur Vinted »." });
}

async function run(type: string, payload: Record<string, unknown> = {}, ok?: string) {
  try {
    await vintedAction(type, payload);
    if (ok) toast.success(ok);
    return true;
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Action impossible.");
    return false;
  }
}


export function VintedSpace({ tab }: { tab: VintedTab }) {
  const ready = useStudio((s) => s.ready);
  const storage = useStudio((s) => s.storage);
  const articles = useStudio((s) => s.articles);
  const { state, error, busy } = useVinted();
  const onPc = storage?.mode === "pc";
  useVintedPolling(ready && onPc, 5000);
  const key = TAB_KEYS[tab];
  const label = PAGES[key].label;
  const subtitle = PAGES[key].subtitle;

  if (ready && !onPc)
    return (
      <PageBody>
        <PageHeader title={label} />
        <Notice tone="warn" title="Disponible avec le stock sur le PC">
          L&apos;espace Vinted fonctionne quand l&apos;app tourne sur votre PC avec « npm run start ».
        </Notice>
      </PageBody>
    );
  if (!state)
    return (
      <PageBody>
        <PageHeader title={label} />
        {error ? <Notice tone="warn" title={error} /> : <div className="card h-64 animate-pulse-soft" />}
      </PageBody>
    );

  const linked = state.settings.account.linked;
  if (!linked || tab === "compte")
    return (
      <PageBody>
        <PageHeader title={linked ? "Compte Vinted" : "Relier votre compte Vinted"}>
          {linked ? PAGES["vinted-compte"].subtitle : "Choisissez comment l'app parle à Vinted. Rien n'est publié tant que vous ne l'avez pas décidé."}
        </PageHeader>
        {tab === "compte" && <SettingsNav active="vinted-compte" />}
        {linked && <AccountBanner state={state} />}
        <AccountTab state={state} />
      </PageBody>
    );

  const sim = state.settings.connector === "simulateur";
  const c = vintedCounts(state);
  return (
    <PageBody>
      <PageHeader title={label} actions={<ModeInfo state={state} />}>
        {subtitle}
      </PageHeader>
      {tab === "reglages" && <SettingsNav active="vinted-reglages" />}
      {(tab === "messages" || tab === "offres") && (
        <SubNav
          label="Messages et offres"
          active={key}
          items={[
            { key: "vinted-messages", label: "Messages", count: c.messages },
            { key: "vinted-offres", label: "Offres", count: c.offers },
          ]}
        />
      )}
      {tab === "accueil" && <AccountBanner state={state} />}
      {sim ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-violet-300/[0.06] px-4 py-2.5 text-[13px]">
          <p className="max-w-2xl text-violet-50/90">
            <strong>Simulateur.</strong> Acheteurs et ventes fictifs ; l&apos;étape de vos articles change pour de vrai.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon={<FastForward className="size-3.5" />} loading={busy} onClick={() => void run("advance", { hours: 1 })}>
              +1 h
            </Button>
            <Button size="sm" variant="secondary" icon={<FastForward className="size-3.5" />} loading={busy} onClick={() => void run("advance", { hours: 24 })}>
              +24 h
            </Button>
            <ResetSimulation />
          </div>
        </div>
      ) : state.settings.connector === "assiste" ? (
        <AssistedNotice />
      ) : (
        <OfficialStatusBar state={state} />
      )}

      {tab === "accueil" && <HomeTab state={state} articles={articles} />}
      {tab === "poster" && <PosterTab state={state} articles={articles} />}
      {tab === "messages" && <MessagesTab state={state} articles={articles} />}
      {tab === "notifications" && <NotificationsTab state={state} articles={articles} />}
      {tab === "offres" && <OffersTab state={state} articles={articles} />}
      {tab === "ventes" && <SalesTab state={state} articles={articles} />}
      {tab === "planning" && <PlanningTab state={state} articles={articles} />}
      {tab === "journal" && <JournalTab state={state} articles={articles} />}
      {tab === "reglages" && <SettingsTab settings={state.settings} claude={state.claude} />}
    </PageBody>
  );
}

const ASSIST_TEXT =
  "Les conditions d'utilisation de Vinted interdisent les robots sur un compte classique. Chaque publication, republication ou réponse devient une tâche à faire vous-même sur vinted.fr ; collez ici les messages et offres reçus pour obtenir une réponse et un conseil.";

/** Explication du mode assisté : affichée en entier une seule fois, ensuite seulement le badge ⓘ (choix gardé dans ce navigateur). */
function AssistedNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem("rewear-assist-notice") === "masque";
      localStorage.setItem("rewear-assist-notice", "masque");
    } catch {
      // stockage indisponible : l'encart s'affiche à chaque page
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- préférence lue une fois après l'hydratation
    setShow(!seen);
  }, []);
  if (!show) return null;
  return (
    <Notice
      tone="neutral"
      className="mb-4"
      title="Mode assisté : rien n'est fait à votre place sur Vinted"
      action={
        <Button size="sm" variant="ghost" onClick={() => setShow(false)} data-testid="assist-notice-hide">
          Compris
        </Button>
      }
    >
      {ASSIST_TEXT} Ce rappel ne s&apos;affichera plus : retrouvez-le dans le badge « ⓘ Mode assisté » en haut de chaque page Vinted.
    </Notice>
  );
}

/** Badge du type de compte, à droite du titre ; en mode assisté, il rappelle l'explication. */
function ModeInfo({ state }: { state: VintedState }) {
  const k = state.settings.connector;
  if (k !== "assiste")
    return k === "simulateur" ? (
      <span className="rounded-md bg-violet-300/10 px-2.5 py-1 text-[12px] text-violet-100" data-testid="vinted-mode">
        Simulateur
      </span>
    ) : null;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" className="focus-ring inline-flex items-center gap-1.5 rounded-md bg-sky-300/10 px-2.5 py-1 text-[12px] text-sky-100 hover:bg-sky-300/15" data-testid="vinted-mode">
          <span aria-hidden>ⓘ</span> Mode assisté
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="z-[60] w-[min(92vw,340px)] rounded-lg border border-white/10 bg-ink-850 p-4 text-[13px] leading-relaxed text-fg-muted shadow-2xl" data-testid="assist-popover">
          <p className="mb-1 font-medium text-fg">Rien n&apos;est fait à votre place sur Vinted</p>
          {ASSIST_TEXT}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** Bandeau du compte relié : nom, type, chiffres du moment. */
function AccountBanner({ state }: { state: VintedState }) {
  const a = state.settings.account;
  const online = state.listings.filter((l) => l.status === "en_ligne").length;
  const month = state.orders.filter((o) => state.now - o.at < 30 * 86_400_000);
  const views = state.listings.filter((l) => l.status === "en_ligne").reduce((n, l) => n + l.views, 0);
  const c = state.settings.connector;
  // le nom de la boutique de démonstration ne suit pas un vrai compte (comme dans la barre latérale)
  const accountName = a.name && !(a.name === "Boutique de démonstration" && c !== "simulateur") ? a.name : "Mon compte Vinted";
  return (
    <section className="card mb-4 overflow-hidden" aria-label="Compte Vinted relié" data-testid="account-banner">
      <div className="h-16 bg-gradient-to-r from-primary/30 via-primary/10 to-transparent" aria-hidden />
      <div className="-mt-8 flex flex-wrap items-end justify-between gap-4 px-4 pb-4">
        <div className="flex min-w-0 items-end gap-3">
          <span className="grid size-16 shrink-0 place-items-center rounded-full border-4 border-ink-850 bg-primary text-2xl font-semibold text-primary-fg" aria-hidden>
            {accountName.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 pb-1">
            <p className="truncate text-base font-semibold text-white">{accountName}</p>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-fg-subtle">
              <span className="inline-flex items-center gap-1">
                {c === "simulateur" ? <FlaskConical className="size-3.5" aria-hidden /> : c === "officiel" ? <ShieldCheck className="size-3.5 text-primary" aria-hidden /> : <Store className="size-3.5" aria-hidden />}
                {ACCOUNT_LABELS[c]}
              </span>
              {c === "officiel" && <span className="rounded bg-white/[0.06] px-1.5 text-[11px]">{a.environment === "sandbox" ? "environnement de test" : "production"}</span>}
              {c === "simulateur" && <span className="rounded bg-violet-300/15 px-1.5 text-[11px] text-violet-100">données fictives</span>}
            </p>
          </div>
        </div>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-center">
          {[
            ["Annonces en ligne", online],
            ["Vues", views],
            ["Ventes (30 j)", month.length],
            ["CA (30 j)", euros(month.reduce((n, o) => n + o.price, 0))],
          ].map(([l, v]) => (
            <div key={String(l)}>
              <dd className="text-lg font-semibold tabular-nums text-white">{v}</dd>
              <dt className="text-[11px] text-fg-subtle">{l}</dt>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}


// ---------------------------------------------------------------------------
// Accueil
// ---------------------------------------------------------------------------

function HomeTab({ state, articles }: { state: VintedState; articles: Record<string, Article> }) {
  const online = state.listings.filter((l) => l.status === "en_ligne");
  const toShip = state.orders.filter((o) => o.status === "a_expedier");
  const month = state.orders.filter((o) => state.now - o.at < 30 * 86_400_000);
  const next = [...state.planning].filter((p) => p.status === "prevu").sort((x, y) => x.dueAt - y.dueAt).slice(0, 5);
  const unread = state.notifications.filter((n) => !n.read).length;
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatTile icon={Globe} tone="blue" label="En ligne" value={online.length} />
        <StatTile icon={Eye} tone="teal" label="Vues" value={online.reduce((n, l) => n + l.views, 0)} />
        <StatTile icon={Heart} tone="rose" label="Favoris" value={online.reduce((n, l) => n + l.favorites, 0)} />
        <StatTile icon={BadgeEuro} tone="green" label="Ventes (30 j)" value={month.length} sub={euros(month.reduce((n, o) => n + o.price, 0))} />
        <StatTile icon={Truck} tone="amber" label="À expédier" value={toShip.length} />
      </div>
      <TodoTab state={state} articles={articles} unread={unread} />
      {next.length > 0 && (
        <Panel title="Prochaines actions" subtitle="Publications et republications planifiées, espacées dans le temps" options={<Link href="/vinted/planning" className="text-[12px] text-primary hover:underline">Planning</Link>}>
          <ul className="grid gap-1.5 text-[13px]">
            {next.map((p) => (
              <li key={p.id} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">
                  {p.kind === "publier" ? "Publication" : "Republication"} · {refName(articles, p.articleId)}
                </span>
                <span className="shrink-0 text-fg-subtle">{when(p.dueAt, state.now)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

function NotificationsTab({ state, articles }: { state: VintedState; articles: Record<string, Article> }) {
  const unread = state.notifications.filter((n) => !n.read).length;
  const icons = { vente: BadgeEuro, message: MessageCircle, offre: HandCoins, expedition: Truck, tache: ListChecks, info: Bell } as const;
  return (
    <Panel
      title="Notifications"
      subtitle={unread ? `${unread} non lue${unread > 1 ? "s" : ""}` : "Tout est lu"}
      options={
        unread > 0 ? (
          <Button size="sm" variant="ghost" icon={<Check className="size-3.5" />} onClick={() => void run("notifications_read")}>
            Tout marquer comme lu
          </Button>
        ) : undefined
      }
      bodyClassName="p-0"
    >
      <ul className="divide-y divide-white/[0.05]" data-testid="notifications-list">
        {state.notifications.map((n) => {
          const Icon = icons[n.kind] ?? Bell;
          return (
            <li key={n.id} className={clsx("flex gap-3 px-4 py-3 text-[13px]", !n.read && "bg-primary/[0.05]")}>
              <span className={clsx("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg", n.read ? "bg-white/[0.05] text-fg-subtle" : "bg-primary/15 text-primary")}>
                <Icon className="size-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className={clsx(n.read ? "text-fg-muted" : "font-medium text-white")}>{n.title}</p>
                <p className="mt-0.5 text-[12.5px] text-fg-subtle">{n.detail}</p>
                <p className="mt-0.5 text-[11px] text-fg-subtle">
                  {when(n.at, state.now)}
                  {n.articleId && articles[n.articleId] && (
                    <>
                      {" · "}
                      <Link href={`/studio/${n.articleId}`} className="text-primary hover:underline">
                        {stockOf(articles[n.articleId]).ref}
                      </Link>
                    </>
                  )}
                </p>
              </div>
            </li>
          );
        })}
        {!state.notifications.length && <li className="px-4 py-10 text-center text-[13px] text-fg-subtle">Aucune notification.</li>}
      </ul>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Compte : relier, gérer, délier
// ---------------------------------------------------------------------------

function AccountTab({ state }: { state: VintedState }) {
  const s = state.settings;
  const a = s.account;
  const [choice, setChoice] = useState<ConnectorKind>(a.linked ? s.connector : "officiel");
  const [name, setName] = useState(a.name);
  const [env, setEnv] = useState(a.environment);
  const [token, setToken] = useState("");
  const [publicUrl, setPublicUrl] = useState(a.publicUrl);
  const [asDraft, setAsDraft] = useState(a.asDraft);
  const [unlinkOpen, setUnlinkOpen] = useState(false);
  const busy = useVinted((x) => x.busy);
  const official = state.official;

  async function go(action: string, payload: Record<string, unknown>, ok: string) {
    try {
      await vintedAccount(action, payload);
      toast.success(ok);
      setToken("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action impossible.", { duration: 9000 });
    }
  }

  const options: { id: ConnectorKind; title: string; text: string; icon: typeof Home; badge?: string }[] = [
    {
      id: "officiel",
      title: "Vinted Pro · API officielle",
      text: "Pour un compte Vinted Pro autorisé par Vinted (Vinted Pro Integrations). Les annonces partent vraiment sur Vinted, les ventes et les bordereaux remontent ici.",
      icon: ShieldCheck,
      badge: "Recommandé pour un pro",
    },
    {
      id: "assiste",
      title: "Compte Vinted classique · mode assisté",
      text: "Aucune action automatique sur vinted.fr (les robots y sont interdits) : l'app prépare tout, vous publiez et répondez vous-même.",
      icon: Store,
    },
    {
      id: "simulateur",
      title: "Compte de démonstration",
      text: "Acheteurs, messages, offres et ventes fictifs pour découvrir l'espace Vinted et régler vos règles sans risque.",
      icon: FlaskConical,
    },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="grid content-start gap-4">
        <div role="radiogroup" aria-label="Type de compte" className="grid gap-3 md:grid-cols-3">
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={choice === o.id}
              aria-labelledby={`acc-${o.id}-t`}
              aria-describedby={`acc-${o.id}-d`}
              onClick={() => setChoice(o.id)}
              className={clsx("focus-ring card flex flex-col gap-2 p-4 text-left transition-colors", choice === o.id ? "!border-primary/70 bg-primary/[0.06]" : "hover:border-white/15")}
            >
              <span className="flex items-center justify-between gap-2">
                <span className={clsx("grid size-9 place-items-center rounded-lg", choice === o.id ? "bg-primary text-primary-fg" : "bg-white/[0.06] text-fg-muted")}>
                  <o.icon className="size-4" aria-hidden />
                </span>
                {a.linked && s.connector === o.id ? (
                  <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10.5px] font-medium text-primary">Relié</span>
                ) : o.badge ? (
                  <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-[10.5px] text-fg-muted">{o.badge}</span>
                ) : null}
              </span>
              <span id={`acc-${o.id}-t`} className="text-[14px] font-semibold text-white">
                {o.title}
              </span>
              <span id={`acc-${o.id}-d`} className="text-[12.5px] leading-relaxed text-fg-muted">
                {o.text}
              </span>
            </button>
          ))}
        </div>

        <Panel title={choice === "officiel" ? "Connexion à Vinted Pro Integrations" : choice === "assiste" ? "Mode assisté" : "Compte de démonstration"}>
          <div className="grid gap-3">
            <label className="grid gap-1 text-[13px]">
              <span className="text-xs text-fg-muted">Nom affiché (boutique ou pseudo)</span>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="focus-ring h-10 rounded-md border border-white/10 bg-white/[0.03] px-3 text-sm" placeholder={choice === "simulateur" ? "Boutique de démonstration" : "Ma boutique"} />
            </label>

            {choice === "officiel" && (
              <>
                <fieldset className="grid gap-1.5">
                  <legend className="mb-1 text-xs text-fg-muted">Environnement</legend>
                  <div role="radiogroup" aria-label="Environnement" className="flex flex-wrap gap-2">
                    {(
                      [
                        ["sandbox", "Test (sandbox)"],
                        ["production", "Production (vraies annonces)"],
                      ] as const
                    ).map(([v, l]) => (
                      <button key={v} type="button" role="radio" aria-checked={env === v} onClick={() => setEnv(v)} className={clsx("focus-ring h-9 rounded-md border px-3 text-[13px]", env === v ? "border-primary bg-primary text-primary-fg" : "border-white/10 text-fg-muted hover:text-fg")}>
                        {l}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <label className="grid gap-1 text-[13px]">
                  <span className="flex items-center gap-1.5 text-xs text-fg-muted">
                    <KeyRound className="size-3.5" aria-hidden /> Jeton du portail Vinted Pro (clé d&apos;accès,clé de signature)
                  </span>
                  <input
                    type="password"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    autoComplete="off"
                    spellCheck={false}
                    data-testid="vpi-token"
                    placeholder={official.configured && official.environment === env ? "Jeton déjà enregistré : laissez vide pour le garder" : "Collez le jeton ici"}
                    className="focus-ring h-10 rounded-md border border-white/10 bg-white/[0.03] px-3 font-mono text-[13px]"
                  />
                  <span className="text-[11.5px] text-fg-subtle">Enregistré sur ce PC uniquement (data/cles.json), jamais affiché ni envoyé ailleurs qu&apos;à Vinted.</span>
                </label>
                <label className="grid gap-1 text-[13px]">
                  <span className="text-xs text-fg-muted">Adresse publique des photos (https)</span>
                  <input
                    value={publicUrl}
                    onChange={(e) => setPublicUrl(e.target.value)}
                    inputMode="url"
                    spellCheck={false}
                    data-testid="vpi-public-url"
                    placeholder="https://photos.ma-boutique.fr"
                    className="focus-ring h-10 rounded-md border border-white/10 bg-white/[0.03] px-3 font-mono text-[13px]"
                  />
                  <span className="text-[11.5px] text-fg-subtle">
                    Vinted télécharge les photos depuis Internet : cette adresse doit mener à ce PC (tunnel ou nom de domaine que vous configurez). Seules les
                    photos préparées pour Vinted y sont servies, par des liens signés qui expirent au bout de 7 jours.
                  </span>
                </label>
                <Toggle checked={asDraft} onChange={setAsDraft} label="Créer les annonces en brouillon sur Vinted" hint="Vous les publiez ensuite vous-même depuis Vinted." />
              </>
            )}
            {choice === "assiste" && (
              <p className="text-[13px] leading-relaxed text-fg-muted">
                Les publications et réponses deviennent des tâches « à faire sur vinted.fr » ; vous collez les messages et offres reçus pour obtenir une réponse
                tirée de la fiche et un conseil de prix.
              </p>
            )}
            {choice === "simulateur" && (
              <p className="text-[13px] leading-relaxed text-fg-muted">
                Rien ne part sur Vinted. Avancez le temps (+1 h, +24 h) pour voir arriver vues, messages, offres et ventes ; « Effacer la simulation » remet tout comme
                avant.
              </p>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              {choice === "officiel" ? (
                <>
                  <Button
                    variant="primary"
                    icon={<Link2 className="size-4" />}
                    loading={busy}
                    onClick={() => void go("link_official", { environment: env, token, name, publicUrl }, "Compte Vinted Pro relié : référentiel chargé.")}
                  >
                    {a.linked && s.connector === "officiel" ? "Mettre à jour la connexion" : "Tester et relier"}
                  </Button>
                  {a.linked && s.connector === "officiel" && (
                    <Button icon={<RefreshCw className="size-4" />} loading={busy} onClick={() => void go("update", { name, publicUrl, asDraft }, "Options enregistrées.")}>
                      Enregistrer les options
                    </Button>
                  )}
                </>
              ) : (
                <Button
                  variant="primary"
                  icon={<Link2 className="size-4" />}
                  loading={busy}
                  onClick={() => void go(choice === "simulateur" ? "link_demo" : "link_assisted", { name }, choice === "simulateur" ? "Compte de démonstration relié." : "Compte relié en mode assisté.")}
                >
                  {a.linked && s.connector === choice ? "Enregistrer" : choice === "simulateur" ? "Utiliser le compte de démonstration" : "Relier en mode assisté"}
                </Button>
              )}
              {a.linked && (
                <Button variant="ghost" icon={<Link2Off className="size-4" />} onClick={() => setUnlinkOpen(true)}>
                  Délier
                </Button>
              )}
            </div>
          </div>
        </Panel>
      </div>

      <aside className="grid content-start gap-4">
        {(choice === "officiel" || s.connector === "officiel") && <OfficialHelp state={state} />}
        <Panel title="Ce que l'app ne fait jamais">
          <ul className="grid gap-2 text-[12.5px] leading-relaxed text-fg-muted">
            <li>Se connecter à vinted.fr avec votre mot de passe, ni contourner leurs protections.</li>
            <li>Envoyer un message ou accepter une offre sur un compte classique : c&apos;est vous qui le faites.</li>
            <li>Publier sans votre accord : la publication automatique reste désactivée tant que vous ne l&apos;activez pas.</li>
          </ul>
        </Panel>
      </aside>

      <ConfirmDialog
        open={unlinkOpen}
        onOpenChange={setUnlinkOpen}
        title="Délier le compte Vinted ?"
        description="L'espace Vinted repassera sur l'écran de connexion. Annonces, ventes et journal sont conservés ; le jeton Vinted Pro est effacé de ce PC."
        confirmLabel="Délier"
        danger
        onConfirm={() => void go("unlink", { forgetToken: true }, "Compte délié.")}
      />
    </div>
  );
}

function OfficialHelp({ state }: { state: VintedState }) {
  const o = state.official;
  const linked = state.settings.account.linked && state.settings.connector === "officiel";
  return (
    <Panel title="Vinted Pro Integrations" subtitle={linked ? (o.lastError ? "Problème de connexion" : "Connecté") : "Comment obtenir l'accès"}>
      {linked ? (
        <ul className="grid gap-1.5 text-[12.5px] text-fg-muted" data-testid="official-status">
          <li className="flex items-center gap-1.5">
            {o.configured ? <CheckCircle2 className="size-3.5 text-primary" aria-hidden /> : <CircleAlert className="size-3.5 text-amber-200" aria-hidden />}
            Jeton {o.configured ? "enregistré" : "manquant"} ({o.environment === "sandbox" ? "test" : "production"})
          </li>
          <li className="flex items-center gap-1.5">
            {o.ontology.loaded ? <CheckCircle2 className="size-3.5 text-primary" aria-hidden /> : <CircleAlert className="size-3.5 text-amber-200" aria-hidden />}
            Référentiel : {o.ontology.loaded ? `${o.ontology.categories} catégories (${o.ontology.source})` : "non chargé"}
          </li>
          <li>Dernière synchronisation : {o.lastSync ? when(o.lastSync, state.now) : "jamais"}</li>
          {o.lastError && <li className="text-amber-100">{o.lastError}</li>}
          <li className="pt-1">
            <Button size="sm" variant="secondary" icon={<RefreshCw className="size-3.5" />} onClick={() => void vintedAccount("refresh_ontology").then(() => toast.success("Référentiel rechargé."), (e: Error) => toast.error(e.message))}>
              Recharger le référentiel
            </Button>
          </li>
        </ul>
      ) : (
        <ol className="grid list-decimal gap-1.5 pl-4 text-[12.5px] leading-relaxed text-fg-muted">
          <li>Ouvrez un compte Vinted Pro (il faut une entreprise immatriculée).</li>
          <li>Demandez l&apos;accès à Vinted Pro Integrations : l&apos;accès est accordé par Vinted, au cas par cas.</li>
          <li>Sur le portail Vinted Pro Integrations, générez un jeton (commencez par l&apos;environnement de test).</li>
          <li>Collez-le ici avec l&apos;adresse publique des photos, puis « Tester et relier ».</li>
        </ol>
      )}
      <p className="mt-3 text-[11.5px] leading-relaxed text-fg-subtle">
        L&apos;API officielle gère annonces, commandes et bordereaux. Elle ne donne pas accès aux messages ni aux offres : ceux-là restent en mode assisté
        (vous collez, l&apos;app propose une réponse).
      </p>
    </Panel>
  );
}

function OfficialStatusBar({ state }: { state: VintedState }) {
  const o = state.official;
  const queued = state.listings.filter((l) => l.remote?.pending).length;
  return (
    <div className={clsx("mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 text-[13px]", o.lastError ? "border-amber-200/20 bg-amber-200/[0.06] text-amber-50/90" : "border-primary/25 bg-primary/[0.06] text-fg-muted")} data-testid="official-bar">
      <p className="min-w-0">
        <strong className="text-white">API officielle Vinted Pro.</strong>{" "}
        {o.lastError ? o.lastError : `Synchronisée ${o.lastSync ? when(o.lastSync, state.now) : "bientôt"}${queued ? ` · ${queued} envoi(s) en attente` : ""}. Messages et offres : mode assisté.`}
      </p>
      <Button size="sm" variant="secondary" icon={<RefreshCw className="size-3.5" />} onClick={() => void vintedAccount("sync").then(() => toast.success("Synchronisé."), (e: Error) => toast.error(e.message))}>
        Synchroniser
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Poster : articles prêts, préparation pour l'API officielle, annonces en ligne
// ---------------------------------------------------------------------------

function PosterTab({ state, articles }: { state: VintedState; articles: Record<string, Article> }) {
  const official = state.settings.connector === "officiel";
  const ontology = useOntology((x) => x.ontology);
  const loaded = useOntology((x) => x.loaded);
  useEffect(() => {
    if (official) void loadOntology();
  }, [official, state.official.ontology.fetchedAt]);
  // articles à l'atelier dont le prix est fixé (l'intention de vendre) ; les « Prêt » d'abord
  const atelier = Object.values(articles).filter((a) => !a.demo && stockOf(a).stage === "atelier");
  const toPost = atelier
    .filter((a) => a.pricing?.askingPrice != null)
    .sort((x, y) => Number(lifecycleOf(y) === "pret") - Number(lifecycleOf(x) === "pret") || stockOf(x).ref.localeCompare(stockOf(y).ref, "fr", { numeric: true }));
  const noPrice = atelier.length - toPost.length;
  return (
    <div className="grid gap-4">
      {official && (
        <Panel
          title="À envoyer sur Vinted"
          subtitle="Catégorie, taille, état et colis du référentiel Vinted, puis photos finales : l'annonce part par l'API officielle."
          testId="pro-queue"
        >
          {!loaded ? (
            <div className="h-24 animate-pulse-soft rounded-md bg-white/[0.03]" />
          ) : !ontology ? (
            <Notice tone="warn" title="Référentiel Vinted non chargé">
              Rechargez-le depuis l&apos;onglet Compte.
            </Notice>
          ) : toPost.length ? (
            <>
              <ul className="grid gap-3">
                {toPost.map((a) => (
                  <ProEditor key={a.id} article={a} state={state} />
                ))}
              </ul>
              {noPrice > 0 && <p className="mt-3 text-[12px] text-fg-subtle">{noPrice} autre(s) article(s) à l&apos;atelier sans prix demandé : fixez le prix pour les préparer.</p>}
            </>
          ) : (
            <p className="text-[13px] text-fg-subtle">Aucun article à l&apos;atelier avec un prix demandé : terminez une annonce (photos, texte, prix) pour l&apos;envoyer.</p>
          )}
        </Panel>
      )}
      <ListingsTab state={state} articles={articles} />
    </div>
  );
}

const REMOTE_LABELS: Record<string, string> = {
  EN_ATTENTE: "en file d'envoi",
  IN_PROGRESS: "validation par Vinted",
  ACTIVE: "en ligne sur Vinted",
  SOLD: "vendue sur Vinted",
  DELETED: "supprimée sur Vinted",
  REFUSEE: "refusée par Vinted",
};

function RemoteBadge({ l }: { l: Listing }) {
  const r = l.remote;
  if (!r) return null;
  const bad = /ERROR|REFUSEE/.test(r.status);
  return (
    <span className={clsx("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px]", bad ? "bg-red-400/10 text-red-100" : r.status === "ACTIVE" ? "bg-primary/15 text-primary" : "bg-white/[0.06] text-fg-muted")} data-testid="remote-status">
      {REMOTE_LABELS[r.status] ?? r.status.toLowerCase()}
      {r.pending === "delete" && " · retrait en cours"}
    </span>
  );
}

function ProEditor({ article: a, state }: { article: Article; state: VintedState }) {
  const ontology = useOntology((x) => x.ontology)!;
  const photosMap = useStudio((x) => x.photos);
  const m = mappingOf(a);
  const [query, setQuery] = useState("");
  const [preparing, setPreparing] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const planned = state.planning.some((p) => p.articleId === a.id && p.status === "prevu");

  // propositions pour les champs vides, une fois
  useEffect(() => {
    const sug = suggestMapping(a, ontology);
    if (Object.keys(sug).length) setProMapping(a.id, sug);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.id, ontology.fetchedAt]);

  const leaves = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? ontology.leaves.filter((l) => l.path.join(" › ").toLowerCase().includes(q)) : ontology.leaves;
    const cur = ontology.leaves.find((l) => l.id === m.catalogId);
    return [...(cur && !list.includes(cur) ? [cur] : []), ...list].slice(0, 300);
  }, [ontology, query, m.catalogId]);
  const sizes = sizeOptions(ontology, m.catalogId);
  const packages = packageOptions(ontology, m.catalogId);
  const photos = articlePhotos(a, photosMap).filter((p) => p.includeInExport);
  const stale = m.photos.length > 0 && m.photosSig !== photosSignature(a, photos);
  const problems = proProblems(a, ontology, state.settings.account);
  const sel = "focus-ring h-9 w-full rounded-md border border-white/10 bg-ink-900 px-2.5 text-[13px]";

  async function prepare() {
    setPreparing("0");
    try {
      const n = await prepareVintedPhotos(a.id, (d, t) => setPreparing(`${d}/${t}`));
      toast.success(`${n} photo${n > 1 ? "s" : ""} prête${n > 1 ? "s" : ""} pour Vinted.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Préparation impossible.");
    } finally {
      setPreparing(null);
    }
  }

  return (
    <li className="rounded-lg border border-white/[0.08] bg-white/[0.02] p-4" data-testid="pro-item">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
            <LifecycleBadge value={lifecycleOf(a)} className="h-5 px-2 text-[10.5px]" />
            <Link href={`/studio/${a.id}`} className="focus-ring truncate rounded hover:underline">
              {refName({ [a.id]: a }, a.id)}
            </Link>
            <span className="text-fg-subtle">{a.pricing?.askingPrice != null ? euros(a.pricing.askingPrice) : "prix à fixer"}</span>
          </p>
          <p className="mt-0.5 text-[12px] text-fg-subtle">Marque envoyée : {proBrand(a) || "à indiquer"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" icon={<ImageUp className="size-3.5" />} loading={preparing !== null} onClick={() => void prepare()} disabledReason={photos.length ? null : "Aucune photo à envoyer."}>
            {preparing ? `Photos ${preparing}` : m.photos.length && !stale ? "Refaire les photos" : "Préparer les photos"}
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={<Send className="size-3.5" />}
            loading={sending}
            disabledReason={problems.length ? problems[0] : planned ? "Publication déjà planifiée." : null}
            onClick={async () => {
              setSending(true);
              await run("publish", { articleId: a.id }, "Annonce mise en file : envoi à Vinted au prochain passage.");
              setSending(false);
            }}
          >
            Envoyer à Vinted
          </Button>
        </div>
      </div>

      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <label className="grid gap-1 text-[12px] xl:col-span-2">
          <span className="text-fg-muted">Catégorie Vinted</span>
          <span className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filtrer…" aria-label="Filtrer les catégories" className="focus-ring h-9 rounded-md border border-white/10 bg-white/[0.03] px-2.5 text-[13px]" />
            <select value={m.catalogId ?? ""} onChange={(e) => {
                const id = e.target.value ? Number(e.target.value) : null;
                // taille et colis gardés s'ils existent aussi dans la nouvelle catégorie
                setProMapping(a.id, {
                  catalogId: id,
                  sizeId: sizeOptions(ontology, id).some((x) => x.id === m.sizeId) ? m.sizeId : null,
                  packageSizeId: packageOptions(ontology, id).some((x) => x.id === m.packageSizeId) ? m.packageSizeId : null,
                });
              }} className={sel} aria-label="Catégorie Vinted" data-testid="pro-catalog">
              <option value="">Choisir…</option>
              {leaves.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.path.join(" › ")}
                </option>
              ))}
            </select>
          </span>
        </label>
        <label className="grid gap-1 text-[12px]">
          <span className="text-fg-muted">Taille</span>
          <select value={m.sizeId ?? ""} onChange={(e) => setProMapping(a.id, { sizeId: e.target.value ? Number(e.target.value) : null })} disabled={!sizes.length} className={sel} aria-label="Taille Vinted" data-testid="pro-size">
            <option value="">{sizes.length ? "Choisir…" : "Sans taille"}</option>
            {sizes.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
                {x.group ? ` (${x.group})` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-[12px]">
          <span className="text-fg-muted">État</span>
          <select value={m.conditionId ?? ""} onChange={(e) => setProMapping(a.id, { conditionId: e.target.value ? Number(e.target.value) : null })} className={sel} aria-label="État Vinted" data-testid="pro-condition">
            <option value="">Choisir…</option>
            {ontology.conditions.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-[12px]">
          <span className="text-fg-muted">Format de colis</span>
          <select value={m.packageSizeId ?? ""} onChange={(e) => setProMapping(a.id, { packageSizeId: e.target.value ? Number(e.target.value) : null })} className={sel} aria-label="Format de colis" data-testid="pro-package">
            <option value="">Choisir…</option>
            {packages.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
                {x.detail ? ` · ${x.detail}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-[12px]">
          <span className="text-fg-muted">Marque (texte libre)</span>
          <input
            defaultValue={m.brand || proBrand(a)}
            onBlur={(e) => setProMapping(a.id, { brand: e.target.value.trim().slice(0, 60) })}
            placeholder="Sans marque"
            aria-label="Marque envoyée à Vinted"
            data-testid="pro-brand"
            className="focus-ring h-9 rounded-md border border-white/10 bg-white/[0.03] px-2.5 text-[13px]"
          />
        </label>
        <div className="grid gap-1 text-[12px] md:col-span-2 xl:col-span-3">
          <span className="text-fg-muted">Photos</span>
          <p className={clsx("flex h-9 items-center gap-1.5 text-[13px]", stale ? "text-amber-100" : m.photos.length ? "text-fg-muted" : "text-fg-subtle")} data-testid="pro-photos">
            {m.photos.length ? (
              <>
                <Check className="size-3.5 text-primary" aria-hidden /> {m.photos.length} photo{m.photos.length > 1 ? "s" : ""} prête{m.photos.length > 1 ? "s" : ""}
                {stale && " · retouchées depuis : refaites-les"}
              </>
            ) : (
              "Pas encore préparées (fond, cadrage et lumière appliqués, sans métadonnées)."
            )}
          </p>
        </div>
      </div>
      {problems.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="À compléter">
          {problems.map((p) => (
            <li key={p} className="rounded bg-amber-200/[0.08] px-2 py-0.5 text-[11.5px] text-amber-100">
              {p}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

const refName = (articles: Record<string, Article>, id: string | null) => {
  const a = id ? articles[id] : null;
  return a ? `${stockOf(a).ref} · ${a.listing.title || a.fields.type.value || "Article sans titre"}` : "Article supprimé";
};

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="card px-5 py-10 text-center text-sm text-fg-subtle">{children}</p>;
}

// ---------------------------------------------------------------------------

function TodoTab({ state, articles, unread }: { state: VintedState; articles: Record<string, Article>; unread: number }) {
  // les colis à envoyer d'abord (délai Vinted), puis les plus anciennes
  const tasks = state.tasks.filter((t) => t.status === "a_faire" && !t.payload.run).sort((x, y) => Number(y.kind === "expedier") - Number(x.kind === "expedier") || x.at - y.at);
  const pendingMsgs = state.conversations.filter((c) => c.messages.some((m) => m.status === "a_valider" || m.status === "transmis"));
  const pendingOffers = state.offers.filter((o) => o.status === "en_attente");
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="grid content-start gap-4">
        {state.run?.status === "en_cours" && (
          <Link href="/vinted/republier" className="card flex items-center justify-between gap-3 p-4 hover:bg-white/[0.03]" data-testid="run-link">
            <span className="text-[13.5px]">
              <strong className="font-medium">{state.run.kind === "republier" ? "Republication" : "Retrait"} en cours</strong>
              <span className="text-fg-muted">
                {" "}
                · {state.run.items.filter((i) => i.step === "fait").length}/{state.run.items.length} · suivez-le sur la page Republier
              </span>
            </span>
            <RotateCcw className="size-4 text-primary" aria-hidden />
          </Link>
        )}
        {!tasks.length && !pendingMsgs.length && !pendingOffers.length && state.run?.status !== "en_cours" && <Empty>Rien à faire pour le moment.</Empty>}
        {tasks.filter((t) => t.kind === "expedier").map((t) => (
          <TaskCard key={t.id} task={t} state={state} articles={articles} />
        ))}
        {pendingOffers.map((o) => (
          <OfferCard key={o.id} offer={o} state={state} articles={articles} />
        ))}
        {pendingMsgs.map((c) => (
          <ConversationCard key={c.id} conv={c} state={state} articles={articles} />
        ))}
        {tasks.filter((t) => t.kind !== "expedier").map((t) => (
          <TaskCard key={t.id} task={t} state={state} articles={articles} />
        ))}
      </div>
      <aside className="card h-fit p-4" aria-labelledby="notif-title">
        <div className="flex items-center justify-between gap-2">
          <h2 id="notif-title" className="flex items-center gap-2 text-sm font-semibold">
            <Bell className="size-4" aria-hidden /> Notifications {unread > 0 && <span className="rounded-full bg-primary px-1.5 text-[10.5px] text-primary-fg">{unread}</span>}
          </h2>
          {unread > 0 && (
            <button type="button" className="focus-ring rounded text-[12px] text-fg-muted hover:text-fg" onClick={() => void run("notifications_read")}>
              Tout marquer comme lu
            </button>
          )}
        </div>
        <ul className="mt-3 grid gap-2" data-testid="notifications">
          {state.notifications.slice(0, 30).map((n) => (
            <li key={n.id} className={clsx("rounded-lg px-3 py-2 text-[13px]", n.read ? "text-fg-subtle" : "bg-white/[0.04]")}>
              <p className={clsx(!n.read && "font-medium text-fg")}>{n.title}</p>
              <p className="mt-0.5 text-[12px] text-fg-subtle">{n.detail}</p>
              <p className="mt-0.5 text-[11px] text-fg-subtle">{when(n.at, state.now)}</p>
            </li>
          ))}
          {!state.notifications.length && <li className="text-[13px] text-fg-subtle">Aucune notification.</li>}
        </ul>
      </aside>
    </div>
  );
}

function TaskCard({ task: t, state, articles }: { task: Task; state: VintedState; articles: Record<string, Article> }) {
  return (
    <div className="card p-4" data-testid="task">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{t.title}</p>
          <p className="mt-1 text-[13px] text-fg-muted">{t.detail}</p>
          {typeof t.payload.title === "string" && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px]">
              <span className="rounded-lg bg-white/[0.04] px-2 py-1">{t.payload.title}</span>
              <Button size="sm" variant="ghost" icon={<Copy className="size-3.5" />} onClick={() => void copyText(String(t.payload.title)).then(() => toast.success("Titre copié."))}>
                Copier le titre
              </Button>
              {typeof t.payload.price === "number" && <span className="text-fg-muted">Prix : {euros(t.payload.price)}</span>}
            </div>
          )}
          {typeof t.payload.text === "string" && (
            <div className="mt-2 grid gap-2 text-[13px]" data-testid="task-text">
              <p className="rounded-lg bg-white/[0.04] px-3 py-2 leading-relaxed">{t.payload.text}</p>
              <div>
                <Button size="sm" variant="secondary" icon={<Copy className="size-3.5" />} onClick={() => void copyText(String(t.payload.text)).then(() => toast.success("Message copié."))}>
                  Copier le message
                </Button>
              </div>
            </div>
          )}
          {t.kind === "publier" && t.articleId && articles[t.articleId] && state.settings.connector === "assiste" ? (
            <div className="mt-2">
              <Button size="sm" variant="secondary" icon={<Globe className="size-3.5" />} onClick={() => void openFilled(articles[t.articleId!], false)} data-testid="task-open-vinted">
                Ouvrir sur Vinted (formulaire rempli)
              </Button>
            </div>
          ) : (t.kind === "publier" || t.kind === "republier") && (
            <p className="mt-2 text-[12px] text-fg-muted" data-testid="task-extension-hint">
              Avec l&apos;extension REWEAR : ouvrez{" "}
              <a href="https://www.vinted.fr/items/new" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-fg">
                Vinted › Vendre
              </a>
              , l&apos;article y est proposé{t.kind === "republier" ? " avec le nouveau titre et les photos dans un autre ordre ; supprimez d'abord l'ancienne annonce" : ""}.
            </p>
          )}
          {t.kind === "expedier" && typeof t.payload.orderId === "string" && (() => {
            const o = state.orders.find((x) => x.id === t.payload.orderId);
            if (!o || !(o.labelCode?.startsWith("SIM-") || o.remoteId)) return null;
            return (
              <a href={`/api/vinted/label/${o.id}`} target="_blank" rel="noreferrer" className="mt-2 inline-block text-[13px] text-fg-muted underline underline-offset-2 hover:text-fg">
                {o.remoteId ? "Bordereau Vinted (PDF)" : "Bordereau (simulé)"}
              </a>
            );
          })()}
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="primary" icon={<Check className="size-3.5" />} onClick={() => void run("task_done", { taskId: t.id }, "Noté.")}>
            {t.kind === "expedier" ? "Marquer expédié" : t.kind === "publier" || t.kind === "republier" || t.kind === "relancer_favoris" ? "C'est fait sur Vinted" : "Fait"}
          </Button>
          <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} aria-label={`Annuler : ${t.title}`} onClick={() => void run("task_cancel", { taskId: t.id })} />
        </div>
      </div>
      {t.articleId && <p className="mt-2 text-[11px] text-fg-subtle">{refName(articles, t.articleId)}</p>}
    </div>
  );
}

function ResetSimulation() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => setOpen(true)}>
        Effacer la simulation
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Effacer la simulation ?"
        description="Annonces, messages, offres et ventes fictives sont supprimés ; les articles touchés repassent « à l'atelier » (référence, emplacement et prix d'achat gardés)."
        confirmLabel="Effacer la simulation"
        danger
        onConfirm={() => void run("reset_simulation", {}, "Simulation effacée.").then(() => setOpen(false))}
      />
    </>
  );
}

// ---------------------------------------------------------------------------

type PostView = "a-poster" | "programmes" | "en-ligne";
const POST_VIEWS: { id: PostView; label: string }[] = [
  { id: "a-poster", label: "À poster" },
  { id: "programmes", label: "Programmés" },
  { id: "en-ligne", label: "En ligne" },
];

function ListingsTab({ state, articles }: { state: VintedState; articles: Record<string, Article> }) {
  const [view, setView] = useState<PostView>("a-poster");
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("vue") as PostView | null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- vue lue dans l'adresse après l'hydratation
    if (v && POST_VIEWS.some((x) => x.id === v)) setView(v);
  }, []);
  const pick = (v: PostView) => {
    setView(v);
    const url = v === "a-poster" ? window.location.pathname : `${window.location.pathname}?vue=${v}`;
    window.history.replaceState(null, "", url);
  };
  const byRef = (x: Article, y: Article) => stockOf(x).ref.localeCompare(stockOf(y).ref, "fr", { numeric: true });
  const mine = Object.values(articles).filter((a) => !a.demo);
  const plannedOf = (a: Article) => state.planning.find((p) => p.articleId === a.id && p.status === "prevu");
  const taskOf = (a: Article) => state.tasks.find((t) => t.articleId === a.id && t.status === "a_faire" && !t.payload.run && (t.kind === "publier" || t.kind === "republier"));
  const groups: Record<PostView, Article[]> = {
    "a-poster": mine
      .filter((a) => stockOf(a).stage === "atelier" && !plannedOf(a) && !taskOf(a))
      .sort((x, y) => Number(lifecycleOf(y) === "pret") - Number(lifecycleOf(x) === "pret") || byRef(x, y)),
    // une annonce déjà en ligne reste dans « En ligne » même si une republication est à faire
    programmes: mine.filter((a) => (stockOf(a).stage === "atelier" && (plannedOf(a) || taskOf(a))) || (stockOf(a).stage === "en_ligne" && plannedOf(a))).sort(byRef),
    "en-ligne": mine.filter((a) => stockOf(a).stage === "en_ligne" && !plannedOf(a)).sort(byRef),
  };
  const list = groups[view];
  const ready = groups["a-poster"].filter((a) => publishBlocker(a) === null);
  const publishAll = async () => {
    try {
      const r = (await vintedAction("publish_all")) as VintedState & { planned?: number };
      const n = r.planned ?? 0;
      toast.success(`${n} publication${n > 1 ? "s" : ""} planifiée${n > 1 ? "s" : ""}, espacée${n > 1 ? "s" : ""} d'au moins ${state.settings.spacingMinutes} min.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action impossible.");
    }
  };
  return (
    <div className="grid grid-cols-1 gap-3">
      <div role="tablist" aria-label="Annonces" className="flex flex-wrap gap-1 border-b border-white/[0.07]" data-testid="post-tabs">
        {POST_VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            onClick={() => pick(v.id)}
            className={clsx(
              "focus-ring -mb-px inline-flex h-10 items-center gap-2 border-b-2 px-3 text-[13.5px] transition-colors",
              view === v.id ? "border-primary font-medium text-white" : "border-transparent text-fg-muted hover:text-fg",
            )}
          >
            {v.label}
            <span className={clsx("rounded-full px-1.5 text-[11px] tabular-nums", view === v.id ? "bg-primary text-primary-fg" : "bg-white/[0.07] text-fg-muted")}>{groups[v.id].length}</span>
          </button>
        ))}
      </div>
      {view === "a-poster" && ready.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-primary/[0.07] px-3.5 py-3" data-testid="publish-all-bar">
          <p className="text-[13px]">
            <strong className="font-medium">
              {ready.length} article{ready.length > 1 ? "s" : ""} prêt{ready.length > 1 ? "s" : ""} à publier
            </strong>
            <span className="text-fg-muted">
              {" "}
              · une publication à la fois, entre {state.settings.activeHours[0]} h et {state.settings.activeHours[1]} h
              {state.settings.connector === "assiste" && " (une tâche à faire sur vinted.fr à chaque créneau)"}
            </span>
          </p>
          <Button size="sm" variant="primary" icon={<Send className="size-3.5" />} onClick={() => void publishAll()}>
            Tout publier ({ready.length})
          </Button>
        </div>
      )}
      {view === "a-poster" && state.settings.connector === "assiste" && <ExtPrepareAll articles={groups["a-poster"]} />}
      {!list.length ? (
        <Empty>{view === "a-poster" ? "Aucun article à l'atelier." : view === "programmes" ? "Aucune publication programmée." : "Aucune annonce en ligne."}</Empty>
      ) : (
        <ul className="grid grid-cols-1 gap-2">
          {list.map((a) => (
            <ListingRow key={a.id} article={a} state={state} planned={plannedOf(a) ?? null} task={taskOf(a) ?? null} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Pourquoi un article ne peut pas encore être publié (null : il peut l'être). */
function publishBlocker(a: Article): string | null {
  if (a.pricing?.askingPrice == null) return "Fixez d'abord le prix demandé.";
  if (!(a.listing.title || a.fields.type.value).trim()) return "Rédigez d'abord l'annonce.";
  if (lifecycleOf(a) !== "pret") return "Fiche à compléter avant de publier.";
  return null;
}

function ListingRow({ article: a, state, planned, task }: { article: Article; state: VintedState; planned: VintedState["planning"][number] | null; task: Task | null }) {
  const photosMap = useStudio((x) => x.photos);
  const [scheduling, setScheduling] = useState(false);
  const s = stockOf(a);
  const photos = articlePhotos(a, photosMap);
  const l = state.listings.find((x) => x.articleId === a.id && x.status === "en_ligne");
  const rounds = state.listings.filter((x) => x.articleId === a.id).length;
  const k = state.settings.connector;
  const atelier = s.stage === "atelier";
  const blocker = atelier ? publishBlocker(a) : null;
  const reasons = atelier && lifecycleOf(a) === "a_verifier" ? missingReasons(a, photos) : [];
  const m = mappingOf(a);
  const kept = photos.filter((p) => p.includeInExport);
  const photosReady = m.photos.length > 0 && m.photosSig === photosSignature(a, kept);

  // article pris dans un lot (republication / retrait) encore en cours
  const inRun = state.run?.status === "en_cours" ? state.run.items.find((i) => i.articleId === a.id && i.step !== "fait" && i.step !== "erreur" && i.step !== "annule") : undefined;

  const primary = inRun ? (
    <Link href="/vinted/republier" className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-md glow bg-action px-3 text-[13px] font-semibold text-primary-fg hover:brightness-110">
      <RotateCcw className="size-3.5" aria-hidden /> Suivre le lot
    </Link>
  ) : l ? (
    k === "assiste" ? (
      // mode assisté : republication à l'identique par l'extension, depuis la page Republier (article déjà coché)
      <Link
        href={`/vinted/republier?sel=${encodeURIComponent(a.id)}`}
        className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-md glow bg-action px-3 text-[13px] font-semibold text-primary-fg hover:brightness-110"
      >
        <RotateCcw className="size-3.5" aria-hidden /> Republier
      </Link>
    ) : (
      <Button size="sm" variant="primary" icon={<RotateCcw className="size-3.5" />} onClick={() => void run("republish", { articleId: a.id }, "Republication lancée.")}>
        Republier
      </Button>
    )
  ) : task && task.kind === "publier" && k === "assiste" ? (
    // publication déjà demandée : un clic rouvre Vinted › Vendre, rempli par l'extension
    <Button size="sm" variant="primary" icon={<Globe className="size-3.5" />} onClick={() => void openFilled(a, photosReady)}>
      Ouvrir sur Vinted
    </Button>
  ) : task ? (
    <Link href="/vinted" className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-md glow bg-action px-3 text-[13px] font-semibold text-primary-fg hover:brightness-110">
      <ListChecks className="size-3.5" aria-hidden /> Voir la tâche
    </Link>
  ) : planned ? (
    <Button size="sm" variant="primary" icon={<CalendarClock className="size-3.5" />} onClick={() => setScheduling(true)}>
      Reprogrammer
    </Button>
  ) : k === "officiel" ? (
    <Button size="sm" variant="primary" icon={<CalendarClock className="size-3.5" />} aria-disabled={!!blocker || undefined} onClick={() => !blocker && setScheduling(true)}>
      Programmer
    </Button>
  ) : (
    <Button
      size="sm"
      variant="primary"
      icon={<Globe className="size-3.5" />}
      aria-disabled={!!blocker || undefined}
      className={clsx(blocker && "cursor-not-allowed opacity-50")}
      onClick={() => {
        if (blocker) return;
        // mode assisté : un clic suffit, Vinted s'ouvre sur « Vendre » avec le formulaire rempli par l'extension
        if (k === "assiste") void openFilled(a, photosReady, true);
        else void run("publish", { articleId: a.id }, "Publication lancée.");
      }}
    >
      Publier
    </Button>
  );

  return (
    <li className="rounded-lg bg-white/[0.025] p-3 transition-colors hover:bg-white/[0.04]" data-testid="listing-row">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/studio/${a.id}`} className="focus-ring size-14 shrink-0 overflow-hidden rounded-md bg-ink-800" aria-label={`Ouvrir ${s.ref}`}>
          {photos[0] ? <FinalThumb photo={photos[0]} article={a} alt="" className="h-full w-full" maxEdge={160} /> : null}
        </Link>
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
            <Link href={`/studio/${a.id}`} className="focus-ring min-w-0 truncate rounded hover:underline">
              {refName({ [a.id]: a }, a.id)}
            </Link>
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-fg-muted">
            <LifecycleBadge value={lifecycleOf(a)} className="h-5 px-2 text-[10.5px]" />
            {l && <RemoteBadge l={l} />}
            {l && <span>{`${l.views} vues · ${l.favorites} favoris · publiée ${when(l.publishedAt, state.now)}${rounds > 1 ? ` · ${rounds - 1} republication${rounds > 2 ? "s" : ""}` : ""}`}</span>}
            {planned && <span>{`${planned.kind === "publier" ? "Publication" : "Republication"} prévue ${when(planned.dueAt, state.now)}`}</span>}
            {inRun ? (
              <span className="text-primary">{state.run?.kind === "retirer" ? "Retrait en cours" : "Republication en cours"}</span>
            ) : (
              task && <span>· tâche à faire sur vinted.fr</span>
            )}
            {!l && !inRun && s.stage === "en_ligne" && <span>En ligne (hors app)</span>}
            {atelier && k === "assiste" && <span>{photosReady ? `${m.photos.length} photos prêtes pour l'extension` : m.photos.length ? "photos à préparer de nouveau" : "photos à préparer"}</span>}
          </p>
        </div>
        {atelier && <RowPrice article={a} />}
        <div className="flex items-center gap-1">
          {primary}
          <RowMenu article={a} state={state} planned={planned} listed={!!l} canSchedule={atelier && !task && !blocker} onSchedule={() => setScheduling(true)} />
        </div>
      </div>
      {scheduling && (
        <div className="mt-2 flex justify-end">
          <ScheduleButton articleId={a.id} now={state.now} planned={!!planned} disabled={false} initialOpen onClose={() => setScheduling(false)} />
        </div>
      )}
      {blocker && !planned && !task && (
        <p className="mt-2 text-[12.5px] text-amber-100/90" data-testid="row-blocker">
          {blocker}
          {reasons.length > 0 && ` Il manque : ${reasons.join(", ")}.`}{" "}
          {lifecycleOf(a) !== "pret" && (
            <Link href={`/studio/${a.id}`} className="focus-ring rounded text-primary hover:underline">
              Ouvrir la fiche
            </Link>
          )}
        </p>
      )}
    </li>
  );
}

/** Autres actions d'une ligne : programmer, préparer les photos, retirer, annuler. */
function RowMenu({ article: a, state, planned, listed, canSchedule, onSchedule }: { article: Article; state: VintedState; planned: VintedState["planning"][number] | null; listed: boolean; canSchedule: boolean; onSchedule: () => void }) {
  const item = "focus-ring flex w-full cursor-pointer items-center gap-2 rounded px-2.5 py-2 text-[13px] text-fg outline-none data-[highlighted]:bg-white/[0.07] data-[disabled]:cursor-not-allowed data-[disabled]:opacity-45";
  const assisted = state.settings.connector === "assiste";
  const atelier = stockOf(a).stage === "atelier";
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" className="focus-ring grid size-9 place-items-center rounded-md text-fg-muted hover:bg-white/[0.07] hover:text-fg" aria-label={`Autres actions pour ${stockOf(a).ref}`} data-testid="row-menu">
          <MoreHorizontal className="size-4" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} className="z-[60] min-w-52 rounded-lg border border-white/10 bg-ink-850 p-1 shadow-2xl">
          {atelier && !planned && (
            <DropdownMenu.Item className={item} disabled={!canSchedule} onSelect={onSchedule}>
              <CalendarClock className="size-3.5" aria-hidden /> Programmer…
            </DropdownMenu.Item>
          )}
          {atelier && assisted && (
            <DropdownMenu.Item className={item} onSelect={() => void preparePhotos(a)} data-testid="ext-photos">
              <ImageUp className="size-3.5" aria-hidden /> Préparer les photos pour l&apos;extension
            </DropdownMenu.Item>
          )}
          {planned && (
            <DropdownMenu.Item className={item} onSelect={() => void run("plan_cancel", { planId: planned.id }, "Programmation annulée.")}>
              <X className="size-3.5" aria-hidden /> Annuler la programmation
            </DropdownMenu.Item>
          )}
          {listed && assisted && (
            <DropdownMenu.Item className={item} asChild>
              <Link href={`/vinted/republier?sel=${encodeURIComponent(a.id)}`}>
                <X className="size-3.5" aria-hidden /> Retirer l&apos;annonce…
              </Link>
            </DropdownMenu.Item>
          )}
          {listed && !assisted && (
            <DropdownMenu.Item className={item} onSelect={() => void run("unpublish", { articleId: a.id }, "Annonce retirée.")}>
              <X className="size-3.5" aria-hidden /> Retirer l&apos;annonce
            </DropdownMenu.Item>
          )}
          <DropdownMenu.Item className={item} asChild>
            <Link href={`/studio/${a.id}`}>
              <PenLine className="size-3.5" aria-hidden /> Ouvrir la fiche
            </Link>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

async function preparePhotos(a: Article) {
  const id = toast.loading(`${stockOf(a).ref} : préparation des photos…`);
  try {
    const n = await prepareVintedPhotos(a.id, (d, t) => toast.loading(`${stockOf(a).ref} : photo ${d}/${t}…`, { id }));
    toast.success(`${n} photo${n > 1 ? "s" : ""} prête${n > 1 ? "s" : ""} pour l'extension.`, { id });
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Préparation impossible.", { id });
  }
}

/** Mode assisté : rend les photos finales pour que l'extension Chrome les dépose dans le formulaire de Vinted. */
/** Prix demandé, saisi sur place : sans lui, l'article ne peut être ni publié ni proposé par l'extension. */
function RowPrice({ article }: { article: Article }) {
  const p = article.pricing?.askingPrice ?? null;
  return (
    <div className="w-28" data-testid="row-price">
      <CommitField
        label="Prix demandé"
        value={p === null ? "" : String(p).replace(".", ",")}
        placeholder="à fixer"
        inputMode="decimal"
        suffix="€"
        testId="row-price-input"
        validate={(v) => (Number.isNaN(parseEuros(v)) ? "Montant illisible." : null)}
        onCommit={(v) => setAskingPrice(article.id, parseEuros(v))}
      />
    </div>
  );
}

/** Mode assisté : prépare d'un coup les photos de tous les articles qui n'en ont pas (ou plus) pour l'extension. */
function ExtPrepareAll({ articles }: { articles: Article[] }) {
  const photosMap = useStudio((x) => x.photos);
  const [busy, setBusy] = useState<string | null>(null);
  const todo = articles.filter((a) => {
    const photos = articlePhotos(a, photosMap).filter((p) => p.includeInExport);
    const m = mappingOf(a);
    return photos.length > 0 && (m.photos.length === 0 || m.photosSig !== photosSignature(a, photos));
  });
  if (!todo.length && !busy) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200/20 bg-sky-300/[0.05] px-3.5 py-3" data-testid="ext-prepare-all">
      <p className="text-[13px]">
        <strong className="font-medium">
          {todo.length} article{todo.length > 1 ? "s" : ""} sans photos prêtes pour l&apos;extension
        </strong>
        <span className="text-fg-subtle"> · l&apos;extension ne dépose que les photos finales préparées ici (fond, cadrage, sans métadonnées)</span>
      </p>
      <Button
        size="sm"
        variant="secondary"
        icon={<ImageUp className="size-3.5" />}
        loading={busy !== null}
        onClick={async () => {
          let done = 0;
          try {
            for (const a of todo) {
              setBusy(`${done + 1}/${todo.length}`);
              await prepareVintedPhotos(a.id);
              done++;
            }
            toast.success(`Photos prêtes pour ${done} article${done > 1 ? "s" : ""}.`);
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Préparation impossible.");
          }
          setBusy(null);
        }}
      >
        {busy ? `Préparation ${busy}…` : "Préparer toutes les photos"}
      </Button>
    </div>
  );
}

/** Programmer la publication d'un article à une date et une heure précises. */
function ScheduleButton({ articleId, now, planned, disabled, initialOpen, onClose }: { articleId: string; now: number; planned: boolean; disabled: boolean; initialOpen?: boolean; onClose?: () => void }) {
  const toLocal = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  const [open, setOpenState] = useState(!!initialOpen);
  const [value, setValue] = useState(() => (initialOpen ? toLocal(now + 3_600_000) : ""));
  const setOpen = (v: boolean) => {
    setOpenState(v);
    if (!v) onClose?.();
  };
  if (!open)
    return (
      <Button
        size="sm"
        variant="ghost"
        icon={<CalendarClock className="size-3.5" />}
        disabled={disabled}
        title={disabled ? "Fixez d'abord le prix et rédigez l'annonce" : undefined}
        onClick={() => {
          setValue(toLocal(now + 3_600_000));
          setOpen(true);
        }}
      >
        {planned ? "Reprogrammer" : "Programmer"}
      </Button>
    );
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5" data-testid="schedule-form">
      <input
        type="datetime-local"
        value={value}
        min={toLocal(now)}
        aria-label="Date et heure de publication"
        onChange={(e) => setValue(e.target.value)}
        className="focus-ring h-9 rounded-md border border-white/10 bg-white/[0.03] px-2 text-[13px] [color-scheme:dark]"
      />
      <Button
        size="sm"
        variant="primary"
        onClick={async () => {
          const at = new Date(value).getTime();
          if (!Number.isFinite(at)) {
            toast.error("Date illisible.");
            return;
          }
          if (await run("plan_publish", { articleId, at }, "Publication programmée.")) setOpen(false);
        }}
      >
        Programmer
      </Button>
      <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} aria-label="Annuler la programmation" onClick={() => setOpen(false)} />
    </span>
  );
}

// ---------------------------------------------------------------------------

function ConversationCard({ conv, state, articles }: { conv: Conversation; state: VintedState; articles: Record<string, Article> }) {
  const [text, setText] = useState("");
  const draft = conv.messages.find((m) => m.status === "a_valider");
  const [edit, setEdit] = useState<string | null>(null);
  const assisted = state.settings.connector === "assiste";
  return (
    <div className="card p-4" data-testid="conversation">
      <p className="text-sm font-medium">
        {conv.buyer}{" "}
        <span className="font-normal text-fg-subtle">
          · {conv.articleIds.length ? conv.articleIds.map((id) => refName(articles, id)).join(" + ") : conv.vinted?.itemTitle || "annonce inconnue de REWEAR"}
        </span>
        {conv.vinted && (
          <a href={conv.vinted.url} target="_blank" rel="noopener noreferrer" className="ml-2 text-[12px] font-normal text-primary underline-offset-2 hover:underline" data-testid="conversation-vinted-link">
            Ouvrir sur Vinted
          </a>
        )}
      </p>
      {conv.vinted && (
        <p className="mt-0.5 text-[11px] text-fg-subtle">Relevée sur vinted.fr par l&apos;extension · {when(conv.vinted.syncedAt, state.now)} · rouvrez la conversation sur Vinted pour la mettre à jour</p>
      )}
      <ol className="mt-3 grid gap-1.5">
        {conv.messages
          .filter((m) => m.status !== "a_valider")
          .map((m) => (
            <li key={m.id} className={clsx("max-w-[85%] rounded-2xl px-3 py-2 text-[13px]", m.sender === "acheteur" ? "justify-self-start bg-white/[0.05]" : "justify-self-end bg-primary text-primary-fg")}>
              {m.text}
              {/* relevé sur Vinted : la page ne donne pas l'heure de chaque message, on n'en invente pas */}
              {(!conv.vinted || m.origin === "auto" || m.status === "transmis") && (
                <span className={clsx("mt-0.5 block text-[10.5px]", m.sender === "acheteur" ? "text-fg-subtle" : "text-white/70")}>
                  {!conv.vinted && when(m.at, state.now)}
                  {m.origin === "auto" && `${conv.vinted ? "" : " · "}réponse automatique`}
                  {m.status === "transmis" && `${conv.vinted ? "" : " · "}hors fiche : à vous de répondre`}
                </span>
              )}
            </li>
          ))}
      </ol>
      {draft && (
        <div className="mt-3 rounded-2xl border border-amber-200/20 bg-amber-200/[0.05] p-3" data-testid="draft">
          <p className="text-[11px] text-amber-100">Réponse proposée ({draft.origin === "ia" ? "Claude" : "modèle"}, d&apos;après la fiche) : à valider</p>
          {edit === null ? (
            <p className="mt-1 text-[13px]">{draft.text}</p>
          ) : (
            <textarea value={edit} onChange={(e) => setEdit(e.target.value)} rows={3} className="focus-ring mt-1 w-full rounded-lg border border-white/10 bg-white/[0.03] p-2 text-[13px]" aria-label="Modifier la réponse" />
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              icon={<Send className="size-3.5" />}
              onClick={async () => {
                if (assisted) await copyText(edit ?? draft.text);
                await run("approve_message", { messageId: draft.id, text: edit ?? draft.text }, assisted ? "Réponse copiée : collez-la sur Vinted." : "Réponse envoyée.");
              }}
            >
              {assisted ? "Copier et marquer envoyée" : "Envoyer"}
            </Button>
            {edit === null && (
              <Button size="sm" variant="secondary" onClick={() => setEdit(draft.text)}>
                Modifier
              </Button>
            )}
            <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => void run("discard_message", { messageId: draft.id })}>
              Écarter
            </Button>
          </div>
        </div>
      )}
      <form
        className="mt-3 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!text.trim()) return;
          if (assisted) await copyText(text);
          if (await run("send_reply", { conversationId: conv.id, text }, assisted ? "Copié : collez-le sur Vinted." : "Message envoyé.")) setText("");
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Votre réponse…" aria-label={`Répondre à ${conv.buyer}`} className="focus-ring h-10 min-w-0 flex-1 rounded-full border border-white/10 bg-white/[0.03] px-4 text-[13px]" />
        <Button size="sm" type="submit" icon={<Send className="size-3.5" />}>
          {assisted ? "Copier" : "Envoyer"}
        </Button>
      </form>
    </div>
  );
}

function AddIncoming({ articles, kind }: { articles: Record<string, Article>; kind: "message" | "offre" }) {
  const online = Object.values(articles).filter((a) => stockOf(a).stage === "en_ligne");
  const [articleId, setArticleId] = useState("");
  const [buyer, setBuyer] = useState("");
  const [text, setText] = useState("");
  if (!online.length) return null;
  return (
    <form
      className="card grid gap-2 p-4 sm:grid-cols-[1fr_160px_1fr_auto]"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok =
          kind === "message"
            ? await run("add_message", { articleIds: [articleId || online[0].id], buyer, text }, "Message ajouté : réponse proposée si la fiche le permet.")
            : await run("add_offer", { articleIds: [articleId || online[0].id], buyer, amount: Number(text.replace(",", ".")) }, "Offre ajoutée : voir le conseil.");
        if (ok) setText("");
      }}
    >
      <select value={articleId} onChange={(e) => setArticleId(e.target.value)} aria-label="Article" className="focus-ring h-10 rounded-lg border border-white/10 bg-ink-900 px-3 text-[13px]">
        {online.map((a) => (
          <option key={a.id} value={a.id}>
            {refName(articles, a.id)}
          </option>
        ))}
      </select>
      <input value={buyer} onChange={(e) => setBuyer(e.target.value)} placeholder="Pseudo de l'acheteur" aria-label="Pseudo de l'acheteur" className="focus-ring h-10 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-[13px]" />
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={kind === "message" ? "Collez le message reçu sur Vinted" : "Montant proposé (€)"}
        inputMode={kind === "offre" ? "decimal" : undefined}
        aria-label={kind === "message" ? "Message reçu" : "Montant de l'offre"}
        className="focus-ring h-10 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-[13px]"
      />
      <Button size="sm" type="submit" disabled={!text.trim()}>
        Ajouter
      </Button>
    </form>
  );
}

function MessagesTab({ state, articles }: { state: VintedState; articles: Record<string, Article> }) {
  return (
    <div className="grid gap-4">
      {state.settings.connector !== "simulateur" && <AddIncoming articles={articles} kind="message" />}
      {!state.conversations.length && <Empty>Aucune conversation.</Empty>}
      {state.conversations.map((c) => (
        <ConversationCard key={c.id} conv={c} state={state} articles={articles} />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------

function OfferCard({ offer, state, articles }: { offer: Offer; state: VintedState; articles: Record<string, Article> }) {
  const [counter, setCounter] = useState(offer.suggestion?.amount ? String(offer.suggestion.amount).replace(".", ",") : "");
  const [force, setForce] = useState<{ action: string; amount?: number } | null>(null);
  const decide = async (action: string, amount?: number, forced = false) => {
    try {
      await vintedAction("offer_decide", { offerId: offer.id, action, amount, force: forced });
      toast.success(action === "accepter" ? "Offre acceptée." : action === "refuser" ? "Offre refusée." : "Contre-offre envoyée.");
      setForce(null);
    } catch (e) {
      if (e instanceof VintedActionError && e.code === "below_floor") setForce({ action, amount });
      else toast.error(e instanceof Error ? e.message : "Action impossible.");
    }
  };
  const s = offer.suggestion;
  return (
    <div className="card p-4" data-testid="offer">
      <p className="text-sm font-medium">
        {offer.origin === "favori" ? (
          <>
            <Heart className="mr-1 inline size-3.5 text-primary" aria-hidden />
            Offre envoyée à {offer.buyer} (favori) : <strong className="tabular-nums">{euros(offer.amount)}</strong>
          </>
        ) : (
          <>
            {offer.buyer} propose <strong className="tabular-nums">{euros(offer.amount)}</strong>
          </>
        )}
        <span className="font-normal text-fg-subtle"> · {offer.articleIds.map((id) => refName(articles, id)).join(" + ")}</span>
      </p>
      <p className="mt-1 text-[11px] text-fg-subtle">{when(offer.at, state.now)}</p>
      {s && (
        <p className="mt-2 rounded-lg bg-white/[0.04] px-3 py-2 text-[13px]" data-testid="offer-advice">
          Conseil : <strong>{s.action === "accepter" ? "accepter" : s.action === "refuser" ? "refuser" : s.amount ? `contre-offre à ${euros(s.amount)}` : "à décider"}</strong>. {s.reason}
        </p>
      )}
      {offer.status === "en_attente" ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" variant={s?.action === "accepter" ? "primary" : "secondary"} onClick={() => void decide("accepter")}>
            Accepter
          </Button>
          <span className="inline-flex items-center gap-1">
            <input value={counter} onChange={(e) => setCounter(e.target.value)} inputMode="decimal" aria-label="Montant de la contre-offre" className="focus-ring h-9 w-20 rounded-full border border-white/10 bg-white/[0.03] px-3 text-[13px]" />
            <Button size="sm" variant={s?.action === "contre_offre" ? "primary" : "secondary"} onClick={() => void decide("contre_offre", Number(counter.replace(",", ".")))}>
              Contre-offre
            </Button>
          </span>
          <Button size="sm" variant={s?.action === "refuser" ? "primary" : "ghost"} onClick={() => void decide("refuser")}>
            Refuser
          </Button>
        </div>
      ) : (
        <p className="mt-2 text-[13px] text-fg-muted">
          {offer.status === "acceptee" ? "Acceptée" : offer.status === "refusee" ? (offer.origin === "favori" ? "Sans suite" : "Refusée") : offer.status === "contre_offre" ? (offer.origin === "favori" ? "En attente de sa réponse" : `Contre-offre à ${euros(offer.counterAmount)}, en attente de l'acheteur`) : offer.status === "conclue" ? "Conclue : vendu" : "Expirée"}
          {offer.decidedBy === "regle" && " · par vos règles"}
        </p>
      )}
      {force && (
        <Notice tone="warn" className="mt-3" title="Sous votre prix plancher">
          <Button size="sm" variant="danger" onClick={() => void decide(force.action, force.amount, true)}>
            Confirmer quand même
          </Button>
        </Notice>
      )}
    </div>
  );
}

function OffersTab({ state, articles }: { state: VintedState; articles: Record<string, Article> }) {
  return (
    <div className="grid gap-4">
      {state.settings.connector !== "simulateur" && <AddIncoming articles={articles} kind="offre" />}
      {!state.offers.length && <Empty>Aucune offre.</Empty>}
      {state.offers.map((o) => (
        <OfferCard key={o.id} offer={o} state={state} articles={articles} />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------

function SalesTab({ state, articles }: { state: VintedState; articles: Record<string, Article> }) {
  return (
    <div className="grid gap-3">
      <LabelTools />
      {state.orders.length ? <SalesList state={state} articles={articles} /> : <Empty>Aucune vente pour le moment.</Empty>}
    </div>
  );
}

/** Date limite d'envoi d'un colis, en couleur quand elle approche. */
function ShipDeadline({ at, extra, now }: { at: number; extra: number; now: number }) {
  const dl = shipDeadline(at, extra);
  const left = joursOuvresRestants(dl, now);
  const date = new Date(dl).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
  return (
    <p className={clsx("mt-1 text-[12px] font-medium", left < 0 ? "text-red-300" : left <= 1 ? "text-amber-200" : "text-fg-muted")} data-testid="ship-deadline">
      {left < 0 ? `Délai dépassé depuis le ${date}` : left === 0 ? `À envoyer aujourd'hui (${date})` : `À envoyer avant le ${date} · ${left} jour${left > 1 ? "s" : ""} ouvré${left > 1 ? "s" : ""}`}
      {extra > 0 && ` (prolongé de ${extra} j)`}
    </p>
  );
}

const articleTitle = (articles: Record<string, Article>, id: string | undefined) => {
  const a = id ? articles[id] : null;
  return a ? a.listing.title || a.fields.type.value || "ton article" : "ton article";
};

function SalesList({ state, articles }: { state: VintedState; articles: Record<string, Article> }) {
  const labelOpts = useComptaPrefs((s) => s.labels);
  const extensions = useComptaPrefs((s) => s.extensions);
  const extDays = useComptaPrefs((s) => s.extensionDaysByOrder);
  const toShip = state.orders.filter((o) => o.status === "a_expedier");
  const withLabel = toShip.filter((o) => o.labelCode?.startsWith("SIM-") || o.remoteId);
  const remote = withLabel.some((o) => o.remoteId);
  return (
    <div className="grid gap-3">
      {toShip.length > 0 && (
        <div className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3" data-testid="ship-bar">
          <p className="text-[13px]">
            <strong className="font-medium">{toShip.length} colis à expédier</strong>
            <span className="text-fg-subtle">
              {withLabel.length
                ? remote
                  ? " · tous les bordereaux Vinted dans un seul fichier ZIP"
                  : " · tous les bordereaux sur une seule page à imprimer"
                : " · bordereaux à télécharger sur vinted.fr (mode assisté)"}
            </span>
          </p>
          {withLabel.length > 0 && (
            <a
              href="/api/vinted/labels"
              target="_blank"
              rel="noreferrer"
              data-testid="labels-all"
              className="focus-ring inline-flex h-9 items-center gap-2 rounded-md glow bg-action px-3.5 text-[13px] font-semibold text-primary-fg hover:brightness-110"
            >
              <Download className="size-3.5" aria-hidden />
              Tous les bordereaux ({withLabel.length})
            </a>
          )}
          {remote && (
            <Button
              size="sm"
              icon={<Printer className="size-3.5" />}
              onClick={() =>
                void cropAllLabels(labelOpts).then(
                  (n) => toast.success(`${n} bordereau${n > 1 ? "x" : ""} réunis`, { description: "Un seul PDF, une étiquette par page : à imprimer à 100 %." }),
                  (e: unknown) => toast.error("Recadrage impossible", { description: e instanceof Error ? e.message : undefined }),
                )
              }
              data-testid="labels-all-crop"
            >
              Tous, pour imprimante d&apos;étiquettes
            </Button>
          )}
        </div>
      )}
    <ul className="grid gap-3">
      {state.orders.map((o) => (
        <li key={o.id} className="card flex flex-wrap items-center justify-between gap-3 p-4" data-testid="order">
          <div className="min-w-0">
            <p className="text-sm font-medium">
              {o.articleIds.map((id) => refName(articles, id)).join(" + ")} · {euros(o.price)}
            </p>
            <p className="mt-1 text-[12px] text-fg-subtle">
              {o.buyer} · vendu {when(o.at, state.now)} · {o.status === "expedie" ? `expédié ${when(o.shippedAt ?? o.at, state.now)}` : "à expédier"}
              {o.remindedAt && o.status !== "expedie" && " · rappel envoyé"}
              {o.tracking && ` · ${o.carrier ?? "transporteur"} ${o.tracking}`}
              {extensions[o.id] && o.status !== "expedie" && ` · prolongation demandée ${when(extensions[o.id], state.now)}`}
            </p>
            {o.status === "a_expedier" && <ShipDeadline at={o.at} extra={extDays[o.id] ?? 0} now={state.now} />}
          </div>
          <div className="flex flex-wrap gap-2">
            {o.remoteId && (
              <Button
                size="sm"
                onClick={() =>
                  void cropOrderLabel(o.id, labelOpts).then(
                    () => toast.success("Bordereau recadré"),
                    (e: unknown) => toast.error("Recadrage impossible", { description: e instanceof Error ? e.message : undefined }),
                  )
                }
              >
                Pour imprimante d&apos;étiquettes
              </Button>
            )}
            {o.status === "a_expedier" && <ExtendButton order={o} articleName={articleTitle(articles, o.articleIds[0])} />}
            {(o.labelCode?.startsWith("SIM-") || o.remoteId) && (
              <a href={`/api/vinted/label/${o.id}`} target="_blank" rel="noreferrer" className="focus-ring inline-flex h-9 items-center rounded-md border border-white/10 px-3.5 text-[13px] text-fg-muted hover:text-fg">
                {o.remoteId ? "Bordereau Vinted (PDF)" : "Bordereau (simulé)"}
              </a>
            )}
            {o.status === "a_expedier" && (
              <Button size="sm" variant="primary" icon={<Truck className="size-3.5" />} onClick={() => void run("mark_shipped", { orderId: o.id }, "Marqué expédié.")}>
                Marquer expédié
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
    </div>
  );
}

function PlanningTab({ state, articles }: { state: VintedState; articles: Record<string, Article> }) {
  const items = [...state.planning].sort((x, y) => x.dueAt - y.dueAt);
  if (!items.length) return <Empty>Aucune action planifiée. Programmez une publication depuis l&apos;onglet Poster, ou activez la publication et la republication automatiques dans les réglages.</Empty>;
  return (
    <ul className="grid gap-2">
      {items.map((p) => (
        <li key={p.id} className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[13px]" data-testid="plan-item">
          <span>
            <strong className="font-medium">{p.kind === "publier" ? "Publication" : "Republication"}</strong> · {refName(articles, p.articleId)}
            <span className="text-fg-subtle">
              {" "}
              · {when(p.dueAt, state.now)} · {p.status === "prevu" ? "prévue" : p.status === "fait" ? "faite" : p.status === "annule" ? "annulée" : `échec : ${p.note}`}
              {p.note && p.status === "prevu" && ` (${p.note})`}
            </span>
          </span>
          {p.status === "prevu" && (
            <Button size="sm" variant="ghost" onClick={() => void run("plan_cancel", { planId: p.id })}>
              Annuler
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

const ACTORS = { vous: "Vous", regle: "Règle", simulateur: "Simulateur", assistant: "Assistant", systeme: "Système" };

function JournalTab({ state, articles }: { state: VintedState; articles: Record<string, Article> }) {
  if (!state.journal.length) return <Empty>Le journal est vide.</Empty>;
  return (
    <ol className="card divide-y divide-white/[0.05]" data-testid="journal">
      {state.journal.map((j) => (
        <li key={j.id} className="grid gap-0.5 px-4 py-2.5 text-[13px] sm:grid-cols-[150px_100px_minmax(0,1fr)] sm:gap-3">
          <span className="text-fg-subtle">{new Date(j.at).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
          <span className="text-fg-muted">{ACTORS[j.actor]}</span>
          <span>
            <strong className="font-medium">{j.action}</strong> {j.detail}
            {j.articleId && articles[j.articleId] && <span className="text-fg-subtle"> · {stockOf(articles[j.articleId]).ref}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

// ---------------------------------------------------------------------------

function SettingsTab({ settings, claude }: { settings: VintedSettings; claude: boolean }) {
  const [s, setS] = useState(settings);
  const [saving, setSaving] = useState(false);
  const dirty = useMemo(() => JSON.stringify(s) !== JSON.stringify(settings), [s, settings]);
  const set = (fn: (d: VintedSettings) => VintedSettings) => setS((x) => fn(structuredClone(x)));
  const numInput = (label: string, value: number, onChange: (n: number) => void, suffix?: string, testId?: string) => (
    <label className="grid gap-1 text-[13px]">
      <span className="text-xs text-fg-muted">{label}</span>
      <span className="relative">
        <input
          type="number"
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          data-testid={testId}
          className="focus-ring h-10 w-full rounded-lg border border-white/10 bg-white/[0.03] px-3 pr-10 text-sm"
        />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-fg-subtle">{suffix}</span>}
      </span>
    </label>
  );
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="card grid gap-3 p-5">
        <h2 className="text-sm font-semibold">Publication</h2>
        <p className="text-[12px] text-fg-subtle">
          Compte relié : {ACCOUNT_LABELS[s.connector]}.{" "}
          <Link href="/vinted/compte" className="text-primary hover:underline">
            Changer de compte
          </Link>
        </p>
        <Toggle checked={s.autoPublish} onChange={(v) => set((d) => ({ ...d, autoPublish: v }))} label={s.connector === "assiste" ? "Me préparer une tâche de publication pour chaque article « Prêt »" : "Publier automatiquement les articles « Prêt »"} hint={s.connector === "assiste" ? "Mode assisté : rien n'est publié à votre place. Une tâche à faire vous-même sur vinted.fr apparaît à chaque créneau, pour les articles qui ont un prix." : "Uniquement ceux qui ont un prix. Une publication à la fois, espacées dans la plage horaire choisie."} />
        <div className="grid grid-cols-3 gap-3">
          {numInput("Écart entre actions", s.spacingMinutes, (n) => set((d) => ({ ...d, spacingMinutes: n })), "min", "spacing")}
          {numInput("Actif de", s.activeHours[0], (n) => set((d) => ({ ...d, activeHours: [n, d.activeHours[1]] })), "h")}
          {numInput("à", s.activeHours[1], (n) => set((d) => ({ ...d, activeHours: [d.activeHours[0], n] })), "h")}
        </div>
      </section>

      <section className="card grid gap-3 p-5">
        <h2 className="text-sm font-semibold">Republication</h2>
        <Toggle checked={s.republish.enabled} onChange={(v) => set((d) => ({ ...d, republish: { ...d.republish, enabled: v } }))} label={s.connector === "assiste" ? "Me proposer les republications (tâches à faire)" : "Republier automatiquement"} hint={s.connector === "assiste" ? "Mode assisté : l'app ne republie rien elle-même. Elle vous signale, aux heures choisies, les annonces à republier à la main." : "Photos dans un autre ordre et titre légèrement modifié (rien d'inventé), aux heures choisies."} />
        <div className="grid grid-cols-3 gap-3">
          {numInput("Après", s.republish.afterDays, (n) => set((d) => ({ ...d, republish: { ...d.republish, afterDays: n } })), "j sans vente")}
          {numInput("Ou moins de", s.republish.minViewsAfter7Days, (n) => set((d) => ({ ...d, republish: { ...d.republish, minViewsAfter7Days: n } })), "vues à 7 j")}
          {numInput("Au plus", s.republish.maxPerDay, (n) => set((d) => ({ ...d, republish: { ...d.republish, maxPerDay: n } })), "par jour")}
        </div>
        <fieldset>
          <legend className="mb-1.5 text-xs text-fg-muted">Heures de republication</legend>
          <div className="flex flex-wrap gap-1">
            {Array.from({ length: 24 }, (_, h) => h).map((h) => (
              <button
                key={h}
                type="button"
                aria-pressed={s.republish.hours.includes(h)}
                onClick={() =>
                  set((d) => ({ ...d, republish: { ...d.republish, hours: d.republish.hours.includes(h) ? d.republish.hours.filter((x) => x !== h) : [...d.republish.hours, h].sort((x, y) => x - y) } }))
                }
                className={clsx("focus-ring h-8 w-10 rounded-lg text-[12px] tabular-nums", s.republish.hours.includes(h) ? "bg-primary text-primary-fg" : "bg-white/[0.04] text-fg-muted hover:text-fg")}
              >
                {h}h
              </button>
            ))}
          </div>
        </fieldset>
      </section>

      <section className="card grid gap-3 p-5">
        <h2 className="text-sm font-semibold">Messagerie</h2>
        <div role="radiogroup" aria-label="Mode de réponse" className="flex flex-wrap gap-2">
          {(
            [
              ["validation", "Réponse à valider"],
              ["auto", "Réponse automatique"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={(s.connector === "assiste" ? "validation" : s.messaging.mode) === v}
              disabled={s.connector === "assiste" && v === "auto"}
              title={s.connector === "assiste" && v === "auto" ? "Indisponible en mode assisté : l'app ne peut pas envoyer de message sur un compte Vinted classique" : undefined}
              onClick={() => set((d) => ({ ...d, messaging: { ...d.messaging, mode: v } }))}
              className={clsx(
                "focus-ring h-9 rounded-full border px-3.5 text-[13px] disabled:cursor-not-allowed disabled:opacity-45",
                (s.connector === "assiste" ? "validation" : s.messaging.mode) === v ? "border-primary bg-primary text-primary-fg" : "border-white/10 text-fg-muted",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {s.connector === "assiste" && (
          <p className="text-[12px] text-fg-subtle" data-testid="assist-messaging-note">
            Mode assisté : les réponses sont toujours proposées, jamais envoyées. Vous les copiez ou les insérez avec l&apos;extension, puis vous cliquez vous-même sur « Envoyer ».
          </p>
        )}
        <p className="text-[12px] text-fg-subtle">
          Réponses tirées uniquement de la fiche (mesures, défauts, état, taille, matière, délai d&apos;envoi). Une question hors fiche vous est toujours transmise.
          {s.connector !== "simulateur" && " Hors simulateur, chaque réponse est à copier et envoyer vous-même sur Vinted."}
        </p>
        <label className="grid gap-1 text-[13px]">
          <span className="text-xs text-fg-muted">Délai d&apos;envoi annoncé</span>
          <input value={s.messaging.shippingDelay} onChange={(e) => set((d) => ({ ...d, messaging: { ...d.messaging, shippingDelay: e.target.value } }))} className="focus-ring h-10 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-sm" />
        </label>
        <Toggle
          checked={s.messaging.useClaude && claude}
          disabled={!claude}
          onChange={(v) => set((d) => ({ ...d, messaging: { ...d.messaging, useClaude: v } }))}
          label="Rédiger avec Claude"
          hint={
            claude ? (
              "Payant (≈ 0,001 $ par message). Comprend mieux les questions variées ; ne répond toujours qu'avec la fiche."
            ) : (
              <>
                Indisponible : ajoutez votre clé Claude dans{" "}
                <Link href="/reglages" className="text-primary hover:underline">
                  IA et services
                </Link>
                .
              </>
            )
          }
        />
      </section>

      <section className="card grid gap-3 p-5">
        <h2 className="text-sm font-semibold">Offres</h2>
        <div role="radiogroup" aria-label="Mode de négociation" className="flex flex-wrap gap-2">
          {(
            [
              ["validation", "Décision à valider"],
              ["auto", "Décision automatique"],
            ] as const
          ).map(([v, label]) => (
            <button key={v} type="button" role="radio" aria-checked={s.negotiation.mode === v} onClick={() => set((d) => ({ ...d, negotiation: { ...d.negotiation, mode: v } }))} className={clsx("focus-ring h-9 rounded-full border px-3.5 text-[13px]", s.negotiation.mode === v ? "border-primary bg-primary text-primary-fg" : "border-white/10 text-fg-muted")}>
              {label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {numInput("Marge minimale", s.negotiation.minMargin, (n) => set((d) => ({ ...d, negotiation: { ...d.negotiation, minMargin: n } })), "€")}
          {numInput("Accepter jusqu'à", s.negotiation.acceptDiscountPct, (n) => set((d) => ({ ...d, negotiation: { ...d.negotiation, acceptDiscountPct: n } })), "% de remise")}
          {numInput("Sans prix d'achat, plancher", s.negotiation.floorPctWithoutPurchase, (n) => set((d) => ({ ...d, negotiation: { ...d.negotiation, floorPctWithoutPurchase: n } })), "% du prix")}
          {numInput("Lot de 2", s.negotiation.lotDiscount2, (n) => set((d) => ({ ...d, negotiation: { ...d.negotiation, lotDiscount2: n } })), "%")}
          {numInput("Lot de 3 et +", s.negotiation.lotDiscount3, (n) => set((d) => ({ ...d, negotiation: { ...d.negotiation, lotDiscount3: n } })), "%")}
        </div>
        <p className="text-[12px] text-fg-subtle">Jamais sous le plancher (prix d&apos;achat + marge minimale) sans votre confirmation. En mode assisté, les décisions restent à valider.</p>
      </section>

      <section className="card grid gap-3 p-5 lg:col-span-2" data-testid="favorites-settings">
        <h2 className="text-sm font-semibold">Favoris</h2>
        <Toggle
          checked={s.favorites.enabled}
          onChange={(v) => set((d) => ({ ...d, favorites: { ...d.favorites, enabled: v } }))}
          label="Relancer les personnes qui mettent un article en favori"
          hint="Un prix réduit leur est proposé, une seule fois par personne et jamais sous votre plancher."
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {numInput("Remise proposée", s.favorites.discountPct, (n) => set((d) => ({ ...d, favorites: { ...d.favorites, discountPct: n } })), "%", "fav-discount")}
          {numInput("Au plus", s.favorites.maxPerDay, (n) => set((d) => ({ ...d, favorites: { ...d.favorites, maxPerDay: n } })), "par jour")}
        </div>
        <p className="text-[12px] text-fg-subtle">
          {s.connector === "simulateur"
            ? "Compte de démonstration : l'offre part toute seule aux acheteurs fictifs."
            : "Sur un vrai compte, l'app ne voit pas qui met en favori et n'envoie rien à votre place : quand le nombre de favoris saisi sur une fiche augmente, une tâche vous donne le prix et le message à copier."}
        </p>
        {s.favorites.maxPerDay >= 5 ? (
          <p className="text-[12px] text-warn" data-testid="favorites-cap-warning">
            Les conditions de Vinted visent les messages identiques envoyés à 5 personnes ou plus : restez à 4 par jour au plus, et personnalisez chaque message.
          </p>
        ) : null}
      </section>

      <div className="sticky bottom-4 flex justify-end lg:col-span-2">
        <Button
          variant="primary"
          disabled={!dirty}
          loading={saving}
          onClick={async () => {
            setSaving(true);
            try {
              await saveVintedSettings(s);
              toast.success("Réglages enregistrés.");
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Enregistrement impossible.");
            } finally {
              setSaving(false);
            }
          }}
        >
          Enregistrer les réglages
        </Button>
      </div>
    </div>
  );
}
