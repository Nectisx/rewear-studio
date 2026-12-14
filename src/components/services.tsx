"use client";

import { useEffect, useState } from "react";
import { Popover } from "radix-ui";
import Link from "next/link";
import clsx from "clsx";
import { CheckCircle2, CircleSlash, FlaskConical, KeyRound, Server, WifiOff, X } from "lucide-react";
import { toast } from "sonner";
import { useStudio, loadCapabilities } from "@/lib/client/store";
import { Button } from "./ui/button";
import { Dialog, Notice } from "./ui/primitives";
import { DataPanel, UsagePanel } from "./data-privacy";

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <Link href="/" className="focus-ring group inline-flex items-center gap-2.5 rounded-md" aria-label="REWEAR STUDIO, retour au tableau de bord">
      <span className="glow grid size-7 shrink-0 place-items-center rounded-lg bg-[linear-gradient(160deg,#6df5d9,#22c7a5)] font-display text-[14px] font-extrabold text-primary-fg" aria-hidden>
        R
      </span>
      {!compact && (
        <span className="whitespace-nowrap font-display text-[16px] font-bold tracking-tight text-white">
          REWEAR <span className="font-normal text-fg-subtle">Studio</span>
        </span>
      )}
    </Link>
  );
}

export function ModeBadge() {
  const caps = useStudio((s) => s.caps);
  const capsError = useStudio((s) => s.capsError);
  const [open, setOpen] = useState(false);

  let label = "Connexion…";
  let short = "…";
  let cls = "border-white/10 text-fg-subtle";
  let icon = <Server className="size-3.5" />;
  if (capsError) {
    label = "Serveur indisponible";
    short = "Hors ligne";
    cls = "border-red-300/25 bg-red-400/10 text-red-100";
    icon = <WifiOff className="size-3.5" />;
  } else if (caps?.mode === "demo") {
    label = "Mode démonstration";
    short = "Démo";
    cls = "border-sky-200/25 bg-sky-300/[0.08] text-sky-100";
    icon = <FlaskConical className="size-3.5" />;
  } else if (caps?.mode === "partiel") {
    label = "IA partielle";
    short = "IA partielle";
    cls = "border-amber-200/25 bg-amber-200/[0.07] text-amber-100";
    icon = <CircleSlash className="size-3.5" />;
  } else if (caps?.mode === "complet") {
    label = "IA connectée";
    short = "IA";
    cls = "border-emerald-200/20 bg-emerald-300/[0.07] text-emerald-100";
    icon = <CheckCircle2 className="size-3.5" />;
  }

  const parts = caps && caps.mode !== "complet" ? missingAi(caps) : [];
  return (
    <>
      <Popover.Root>
        <Popover.Trigger asChild>
          <button
            type="button"
            className={clsx("focus-ring inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors hover:bg-white/[0.06]", cls)}
            aria-label={`${label} : état des services IA`}
            data-testid="ai-badge"
          >
            {icon}
            <span className="sm:hidden">{short}</span>
            <span className="hidden sm:inline">{label}</span>
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content align="end" sideOffset={8} className="z-[60] w-[min(92vw,320px)] rounded-lg border border-white/10 bg-ink-850 p-4 text-[13px] shadow-2xl" data-testid="ai-popover">
            <p className="font-medium text-fg">{label}</p>
            <p className="mt-1 leading-relaxed text-fg-muted">
              {capsError ? "Le serveur ne répond pas : l'IA est indisponible." : parts.length ? `Sans clé : ${parts.join(", ")}.` : "Analyse, rédaction et détourage par IA disponibles."}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {parts.length > 0 && (
                <Link href="/reglages" className="focus-ring inline-flex h-8 items-center rounded-md bg-primary px-3 text-[12.5px] font-medium text-primary-fg hover:bg-primary-dk">
                  Activer l&apos;IA
                </Link>
              )}
              <Popover.Close asChild>
                <button type="button" onClick={() => setOpen(true)} className="focus-ring inline-flex h-8 items-center rounded-md px-3 text-[12.5px] text-fg-muted hover:bg-white/[0.06] hover:text-fg">
                  Détails des services
                </button>
              </Popover.Close>
            </div>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <ServicesDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

function Row({ ok, title, detail, envs }: { ok: boolean; title: string; detail: string; envs: string[] }) {
  return (
    <div className="flex gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
      <span className={clsx("mt-0.5", ok ? "text-emerald-200" : "text-fg-subtle")}>
        {ok ? <CheckCircle2 className="size-4" /> : <CircleSlash className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-[13px] leading-relaxed text-fg-muted">{detail}</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {envs.map((e) => (
            <code key={e} className="rounded-md border border-white/10 bg-black/40 px-1.5 py-0.5 font-mono text-[11px] text-fg-muted">
              {e}
            </code>
          ))}
        </div>
      </div>
    </div>
  );
}

function ServicesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const caps = useStudio((s) => s.caps);
  const capsError = useStudio((s) => s.capsError);
  const [code, setCode] = useState("");
  const [sending, setSending] = useState(false);

  async function unlock() {
    setSending(true);
    try {
      const res = await fetch("/api/access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        toast.error(j?.error?.message ?? "Code refusé.");
      } else {
        toast.success("Accès accordé sur cet appareil.");
        setCode("");
        await loadCapabilities();
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      wide
      title="Services IA et données"
      description="Les clés restent sur le PC, jamais dans le navigateur. Sans clé, l'application fonctionne en mode démonstration clairement signalé."
      footer={
        <>
          <Button variant="secondary" onClick={() => void loadCapabilities().then(() => toast.success("Statut actualisé."))}>
            Actualiser le statut
          </Button>
          <Link href="/reglages" onClick={() => onOpenChange(false)} className="focus-ring inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-fg hover:bg-primary-dk">
            <KeyRound className="size-4" aria-hidden /> Ajouter mes clés
          </Link>
        </>
      }
    >
      <div className="grid gap-3">
        {capsError && (
          <Notice tone="danger" icon={<WifiOff />} title="Serveur injoignable">
            Le serveur de l&apos;application ne répond pas. Les fonctions locales (import, aperçu, export) restent disponibles.
          </Notice>
        )}
        {caps?.mode === "demo" && (
          <Notice tone="neutral" icon={<FlaskConical />} title="Mode démonstration">
            Aucune clé n&apos;est configurée. Les détourages sont <strong className="text-fg">simulés localement, sans IA</strong>, les
            textes sont rédigés <strong className="text-fg">par des règles</strong> et l&apos;article d&apos;exemple utilise des données
            d&apos;exemple. Rien n&apos;est présenté comme une vraie retouche IA.
          </Notice>
        )}
        <Row
          ok={!!caps?.retouch.available}
          title={`Retouche des photos (détourage)${caps?.retouch.provider ? ` · ${caps.retouch.provider === "local" ? `local, ${caps.retouch.local?.model ?? "modèle ONNX"}` : caps.retouch.provider === "fal" ? "fal.ai BiRefNet" : "Photoroom"}` : ""}`}
          detail={
            caps?.retouch.provider === "local"
              ? `Détourage IA local et gratuit : le modèle (${caps.retouch.local?.model}, licence ${caps.retouch.local?.license}) tourne sur la machine du serveur. Aucune photo n'est envoyée à un service tiers.`
              : caps?.retouch.available
                ? `Détourage IA actif, payant à la photo${caps.retouch.sandbox ? " (clé sandbox Photoroom : résultats filigranés, test uniquement)" : ""}. Les photos préparées (sans métadonnées) sont envoyées à ${caps.retouch.provider === "fal" ? "fal.ai" : "Photoroom"} au moment de votre clic. La composition sur le fond se fait ensuite dans votre navigateur, avec les pixels d'origine.`
                : "Indisponible : détourage simulé (approximatif, sans IA). Pour un vrai détourage gratuit, installez le modèle local avec « npm run model »."
          }
          envs={["npm run model", "LOCAL_SEGMENT_MODEL", "PHOTOROOM_API_KEY", "FAL_KEY", "SEGMENTATION_PROVIDER"]}
        />
        <Row
          ok={!!caps?.dewrinkle.available}
          title={`Repassage IA${caps?.dewrinkle.model ? ` · ${caps.dewrinkle.model}` : ""}`}
          detail={
            caps?.dewrinkle.available
              ? `Retrait des plis (génératif, à valider photo par photo), ${caps.dewrinkle.paid ? "payant (fal.ai)" : "gratuit (Cloudflare Workers AI, environ 90 photos par jour)"}.`
              : "Indisponible : reliez Cloudflare Workers AI (gratuit) ou une clé fal.ai. Sans repassage, les fonds sans IA restent proposés."
          }
          envs={["CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "FAL_KEY", "DEWRINKLE_PROVIDER"]}
        />
        <Row
          ok={!!caps?.scenes.available}
          title={`Scènes réalistes${caps?.scenes.model ? ` · ${caps.scenes.model}` : ""}`}
          detail={caps?.scenes.available ? "Génération de décors réalistes réutilisables (fal.ai, payant)." : "Indisponible sans clé fal.ai : seuls les fonds sans IA (blanc, gris, tapis, parquet, béton, pierre, drap) sont proposés."}
          envs={["FAL_KEY", "FAL_SCENE_ENDPOINT"]}
        />
        <Row
          ok={!!caps?.analysis.available}
          title={`Analyse des photos${caps?.analysis.model ? ` · ${caps.analysis.model}` : ""}`}
          detail={caps?.analysis.available ? "Propose type, couleur, marque lisible, taille lisible, défauts… à confirmer." : "Indisponible : les informations se saisissent à la main."}
          envs={["ANTHROPIC_API_KEY", "ANTHROPIC_ANALYSIS_MODEL"]}
        />
        <Row
          ok={!!caps?.writing.available}
          title={`Rédaction du titre et de la description${caps?.writing.model ? ` · ${caps.writing.model}` : ""}`}
          detail={caps?.writing.available ? "Texte rédigé par l'IA puis vérifié par des règles de fiabilité." : "Indisponible : rédaction par règles, sans IA, à partir des informations confirmées."}
          envs={["ANTHROPIC_API_KEY", "ANTHROPIC_WRITING_MODEL"]}
        />
        {caps?.access.required && (
          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
            <p className="flex items-center gap-2 text-sm font-medium">
              <KeyRound className="size-4" /> Code d&apos;accès {caps.access.granted ? "· accordé sur cet appareil" : "requis"}
            </p>
            <p className="mt-1 text-[13px] text-fg-muted">Ce déploiement protège ses crédits IA par un code (APP_ACCESS_CODE).</p>
            {!caps.access.granted && (
              <form
                className="mt-3 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void unlock();
                }}
              >
                <label className="sr-only" htmlFor="access-code">
                  Code d&apos;accès
                </label>
                <input
                  id="access-code"
                  type="password"
                  autoComplete="current-password"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="focus-ring h-11 min-w-0 flex-1 rounded-full border border-white/10 bg-black/40 px-4 text-sm"
                  placeholder="Code d'accès"
                />
                <Button type="submit" variant="primary" loading={sending} disabledReason={code ? null : "Saisissez le code."}>
                  Valider
                </Button>
              </form>
            )}
          </div>
        )}
        <UsagePanel />
        <DataPanel />
        <p className="text-xs leading-relaxed text-fg-subtle">
          Configuration : les clés Claude et fal.ai se saisissent dans Réglages › IA et services (effet immédiat). Photoroom et les réglages avancés passent
          par le fichier <code className="font-mono">.env.local</code> (modèle : <code className="font-mono">.env.example</code>), puis un redémarrage. Détails dans le README.
        </p>
      </div>
    </Dialog>
  );
}

/** Ce que l'IA ne fait pas avec les clés présentes, en mots courts. */
function missingAi(caps: NonNullable<ReturnType<typeof useStudio.getState>["caps"]>) {
  const parts: string[] = [];
  if (!caps.retouch.available) parts.push("détourage simulé sans IA");
  if (!caps.analysis.available) parts.push("pas d'analyse IA");
  if (!caps.writing.available) parts.push("rédaction par règles");
  return parts;
}

const AI_BANNER_KEY = "rewear-ai-banner";

/**
 * Bandeau de l'état de l'IA. Serveur injoignable : sur toutes les pages. IA partielle ou démonstration :
 * seulement là où l'IA change quelque chose (fiche article, Revue rapide), et masquable durablement.
 */
export function DemoBanner({ aiInfo = false }: { aiInfo?: boolean }) {
  const caps = useStudio((s) => s.caps);
  const capsError = useStudio((s) => s.capsError);
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- préférence lue après l'hydratation
      setHidden(localStorage.getItem(AI_BANNER_KEY) === "masque");
    } catch {
      setHidden(false);
    }
  }, []);
  if (capsError && !caps)
    return (
      <div className="border-b border-red-300/15 bg-red-400/[0.07]" role="status">
        <div className="mx-auto flex max-w-[1600px] items-center gap-2 px-4 py-2 text-[12.5px] text-red-50/90 sm:px-6">
          <WifiOff className="size-3.5 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1">
            <strong className="font-semibold">Serveur injoignable</strong> · import, aperçu et export restent disponibles ; l&apos;IA est indisponible.
          </p>
          <button type="button" onClick={() => void loadCapabilities()} className="focus-ring shrink-0 rounded-full px-2 py-0.5 font-medium hover:underline">
            Réessayer
          </button>
        </div>
      </div>
    );
  if (!caps || caps.mode === "complet" || !aiInfo || hidden) return null;
  const parts = missingAi(caps);
  return (
    <div className="border-b border-sky-200/10 bg-sky-300/[0.05]">
      <div className="mx-auto flex max-w-[1600px] items-center gap-2 px-4 py-2 text-[12.5px] text-sky-50/90 sm:px-6">
        <FlaskConical className="size-3.5 shrink-0" aria-hidden />
        <p className="min-w-0 flex-1 truncate">
          <strong className="font-semibold">{caps.mode === "demo" ? "Mode démonstration" : "IA partielle"}</strong> · {parts.join(" · ")}
        </p>
        <button type="button" onClick={() => setOpen(true)} className="focus-ring shrink-0 rounded-full px-2 py-0.5 font-medium underline-offset-2 hover:underline">
          Activer l&apos;IA
        </button>
        <button
          type="button"
          onClick={() => {
            setHidden(true);
            try {
              localStorage.setItem(AI_BANNER_KEY, "masque");
            } catch {
              // masqué pour cette page seulement
            }
          }}
          className="focus-ring grid size-7 shrink-0 place-items-center rounded-full text-sky-50/70 hover:bg-white/[0.08] hover:text-white"
          aria-label="Masquer ce bandeau (l'état de l'IA reste dans le badge en haut à droite)"
          data-testid="ai-banner-hide"
        >
          <X className="size-3.5" />
        </button>
      </div>
      <ServicesDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}
