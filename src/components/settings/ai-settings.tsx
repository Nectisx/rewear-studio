"use client";

import { SettingsNav } from "../shell/sub-nav";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { CheckCircle2, CircleSlash, Cpu, KeyRound, ShieldCheck, Shirt, Smartphone, Sparkles, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import type { AiSettingsInfo } from "@/lib/types";
import { loadCapabilities, useStudio } from "@/lib/client/store";
import { Button } from "../ui/button";
import { Notice } from "../ui/primitives";
import { PageBody, PageHeader, Panel } from "../shell/app-shell";
import { PhoneLinkDialog } from "../phone-link";
import { DataPanel, UsagePanel } from "../data-privacy";
import { AlertsPanel } from "./alerts-panel";
import { ExtensionPanel } from "./extension-panel";
import { BackupCard } from "./backup-card";

async function call(method: "GET" | "PUT", body?: unknown): Promise<AiSettingsInfo> {
  const res = await fetch("/api/settings/ai", { method, cache: "no-store", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const j = (await res.json().catch(() => null)) as (AiSettingsInfo & { error?: { message?: string } }) | null;
  if (!res.ok || !j) throw new Error(j?.error?.message ?? `Erreur ${res.status}`);
  return j;
}

/** Réglages › IA et services : clés Claude, Cloudflare et FAL saisies dans l'app (gardées sur le PC), test, téléphone, données. */
export function AiSettings() {
  const storage = useStudio((s) => s.storage);
  const [info, setInfo] = useState<AiSettingsInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phoneOpen, setPhoneOpen] = useState(false);

  useEffect(() => {
    call("GET").then(setInfo, (e: Error) => setError(e.message));
  }, []);

  async function save(patch: Record<string, unknown>, ok: string) {
    try {
      setInfo(await call("PUT", patch));
      await loadCapabilities();
      toast.success(ok);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Enregistrement impossible.");
      return false;
    }
  }

  return (
    <PageBody>
      <PageHeader title="IA et services">
        Les clés se saisissent ici, depuis le PC : elles restent sur la machine (data/cles.json), ne sont jamais affichées en entier ni envoyées au navigateur.
      </PageHeader>
      <SettingsNav active="reglages" />
      {error && (
        <Notice tone="warn" className="mb-4" title="Réglages indisponibles ici">
          {error}
        </Notice>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        <KeyPanel
          title="Gemini (Google) · gratuit"
          icon={<Sparkles className="size-4" />}
          info={info?.gemini ?? null}
          field="geminiKey"
          placeholder="AQ.… ou AIza…"
          uses={[
            "Analyse de toutes les photos d'un article : marque et taille lues sur l'étiquette, couleur, état, défauts.",
            "Mesures cherchées sur Google (fiche du modèle ou guide des tailles), puis rédaction de l'annonce.",
            "Clé gratuite sur aistudio.google.com › Get API key. Utilisée quand aucune clé Claude n'est enregistrée.",
          ]}
          cost="Gratuit, avec des limites par minute et par jour. En version gratuite, Google peut utiliser les photos envoyées pour améliorer ses produits."
          models={info?.gemini.configured ? `Modèle : ${info.gemini.model}${info.gemini.active ? " · utilisé" : " · en réserve (Claude est prioritaire)"}` : null}
          testable
          onSave={save}
        />
        <KeyPanel
          title="Claude (Anthropic)"
          icon={<Sparkles className="size-4" />}
          info={info?.anthropic ?? null}
          field="anthropicKey"
          placeholder="sk-ant-…"
          uses={[
            "Analyse des photos : type, couleur, marque et taille lisibles, défauts (à confirmer).",
            "Rédaction du titre et de la description, vérifiée par des règles.",
            "Réponses aux acheteurs (option, dans Règles Vinted), toujours tirées de la fiche.",
          ]}
          cost="Payant à l'usage : quelques centimes par article analysé et rédigé."
          models={info?.anthropic.configured ? `Analyse : ${info.anthropic.analysisModel} · rédaction : ${info.anthropic.writingModel}` : null}
          testable
          onSave={save}
        />
        <CloudflarePanel info={info?.cloudflare ?? null} onSave={save} />
        <KeyPanel
          title="FAL (repassage HD et décors, payant)"
          icon={<Wand2 className="size-4" />}
          info={info?.fal ?? null}
          field="falKey"
          placeholder="Clé FAL"
          uses={["Repassage IA en haute définition (2K), si vous le préférez à Cloudflare : ajoutez DEWRINKLE_PROVIDER=fal dans .env.local.", "Décors réalistes générés et réutilisables."]}
          cost="Payant à l'usage : quelques centimes par photo repassée. La clé sera vérifiée au premier repassage."
          models={info?.fal.configured ? `Modèle : ${info.fal.editModel}` : null}
          onSave={save}
        />
        <Panel title="Détourage local" subtitle="Gratuit, rien ne quitte le PC">
          <p className="flex items-center gap-2 text-[13px] text-fg-muted">
            {info?.local ? <CheckCircle2 className="size-4 text-primary" aria-hidden /> : <CircleSlash className="size-4 text-fg-subtle" aria-hidden />}
            {info?.local ? `${info.local.model} (licence ${info.local.license}) installé.` : "Modèle non installé : lancez « npm run model » une fois dans le dossier du projet."}
          </p>
          <p className="mt-2 text-[12px] text-fg-subtle">
            <Cpu className="mr-1 inline size-3.5" aria-hidden />
            Utilisé en priorité pour détourer les photos ; un service payant ne prend le relais que si vous le demandez.
          </p>
        </Panel>
        <Panel title="Téléphone" subtitle="Envoyer les photos du téléphone vers le PC">
          <p className="text-[13px] text-fg-muted">Scannez un QR code depuis le téléphone (même Wi-Fi) : les photos arrivent dans l&apos;import en masse.</p>
          <Button className="mt-3" icon={<Smartphone className="size-4" />} onClick={() => setPhoneOpen(true)} disabledReason={storage?.mode === "pc" && storage.local ? null : "Depuis le PC où tourne l'app."}>
            Connecter mon téléphone
          </Button>
        </Panel>
        <ExtensionPanel local={storage?.mode === "pc" && !!storage.local} />
        {storage?.mode === "pc" && <AlertsPanel local={!!storage.local} />}
        {storage?.mode === "pc" && <BackupCard local={!!storage.local} />}
        <div className="card p-4 xl:col-span-2">
          <UsagePanel />
          <div className="mt-4">
            <DataPanel />
          </div>
        </div>
      </div>
      {storage?.mode === "pc" && storage.local && <PhoneLinkDialog open={phoneOpen} onOpenChange={setPhoneOpen} />}
    </PageBody>
  );
}

function KeyPanel({
  title,
  icon,
  info,
  field,
  placeholder,
  uses,
  cost,
  models,
  testable,
  onSave,
}: {
  title: string;
  icon: React.ReactNode;
  info: AiSettingsInfo["anthropic"] | AiSettingsInfo["gemini"] | AiSettingsInfo["fal"] | null;
  field: "anthropicKey" | "geminiKey" | "falKey";
  placeholder: string;
  uses: string[];
  cost: string;
  models: string | null;
  testable?: boolean;
  onSave: (patch: Record<string, unknown>, ok: string) => Promise<boolean>;
}) {
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const on = !!info?.configured;
  return (
    <Panel
      title={title}
      subtitle={on ? `Active · ${info?.source === "app" ? "clé enregistrée dans l'app" : "clé du fichier .env.local"}` : "Non configurée"}
      options={
        <span className={clsx("grid size-8 place-items-center rounded-lg", on ? "bg-primary/15 text-primary" : "bg-white/[0.06] text-fg-subtle")} aria-hidden>
          {icon}
        </span>
      }
      testId={`key-${field}`}
    >
      <ul className="grid gap-1 text-[12.5px] text-fg-muted">
        {uses.map((u) => (
          <li key={u} className="flex gap-1.5">
            <span className="mt-1.5 size-1 shrink-0 rounded-full bg-fg-subtle" aria-hidden />
            {u}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[12px] text-fg-subtle">{cost}</p>
      {on && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px]">
          <span className="inline-flex items-center gap-1 rounded bg-white/[0.05] px-2 py-1 font-mono text-fg-muted" data-testid={`masked-${field}`}>
            <KeyRound className="size-3.5" aria-hidden /> {info?.masked}
          </span>
          {models && <span className="text-fg-subtle">{models}</span>}
        </p>
      )}
      <form
        className="mt-3 flex flex-wrap gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          const ok = await onSave({ [field]: value.trim() }, "Clé enregistrée sur le PC.");
          setSaving(false);
          if (ok) {
            setValue("");
            setResult(null);
          }
        }}
      >
        <label className="sr-only" htmlFor={`k-${field}`}>
          {`Nouvelle clé ${title}`}
        </label>
        <input
          id={`k-${field}`}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={on ? "Remplacer par une autre clé" : placeholder}
          className="focus-ring h-10 min-w-0 flex-1 rounded-md border border-white/10 bg-white/[0.03] px-3 font-mono text-[13px]"
        />
        <Button type="submit" variant="primary" loading={saving} disabledReason={value.trim() ? null : "Collez d'abord la clé."}>
          Enregistrer
        </Button>
      </form>
      <div className="mt-2 flex flex-wrap gap-2">
        {testable && on && (
          <Button
            size="sm"
            icon={<ShieldCheck className="size-3.5" />}
            loading={testing}
            onClick={async () => {
              setTesting(true);
              try {
                const res = await fetch(field === "geminiKey" ? "/api/settings/ai/test?service=gemini" : "/api/settings/ai/test", { method: "POST" });
                setResult((await res.json()) as { ok: boolean; message: string });
              } catch {
                setResult({ ok: false, message: "Test impossible." });
              } finally {
                setTesting(false);
              }
            }}
          >
            Tester la clé
          </Button>
        )}
        {info?.savedInApp && (
          <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => void onSave({ [field]: null }, "Clé effacée de l'app.")}>
            Effacer la clé de l&apos;app
          </Button>
        )}
      </div>
      {result && (
        <p className={clsx("mt-2 text-[12.5px]", result.ok ? "text-primary" : "text-amber-100")} role="status" data-testid={`test-${field}`}>
          {result.message}
        </p>
      )}
    </Panel>
  );
}

/** Cloudflare Workers AI : repassage IA gratuit (quota du jour), identifiant de compte + jeton. */
function CloudflarePanel({ info, onSave }: { info: AiSettingsInfo["cloudflare"] | null; onSave: (patch: Record<string, unknown>, ok: string) => Promise<boolean> }) {
  const [account, setAccount] = useState("");
  const [token, setToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const on = !!info?.configured;
  const ready = /^[0-9a-f]{32}$/i.test(account.trim()) && token.trim().length >= 8;
  return (
    <Panel
      title="Cloudflare Workers AI (repassage gratuit)"
      subtitle={on ? `Active · ${info?.source === "app" ? "enregistrée dans l'app" : "fichier .env.local"}${info?.active ? "" : " · fal.ai choisi à la place"}` : "Non configurée"}
      options={
        <span className={clsx("grid size-8 place-items-center rounded-lg", on ? "bg-primary/15 text-primary" : "bg-white/[0.06] text-fg-subtle")} aria-hidden>
          <Shirt className="size-4" />
        </span>
      }
      testId="key-cloudflare"
    >
      <ul className="grid gap-1 text-[12.5px] text-fg-muted">
        {[
          "Repassage IA (retrait des plis) avec FLUX.2 [klein], à comparer puis valider photo par photo.",
          "Gratuit : environ 90 photos par jour, sans carte bancaire. Au-delà, Cloudflare refuse jusqu'au lendemain (1 h du matin) : rien n'est facturé.",
          "Définition réduite : le modèle reçoit la photo en 512 px et la rend en 1024 px ; les couleurs du vêtement sont ensuite recalées sur la photo d'origine.",
          "Le filtre de Cloudflare refuse les photos où un logo ou une marque est bien visible : repassez le dos ou les vêtements sans logo.",
        ].map((u) => (
          <li key={u} className="flex gap-1.5">
            <span className="mt-1.5 size-1 shrink-0 rounded-full bg-fg-subtle" aria-hidden />
            {u}
          </li>
        ))}
      </ul>
      {!on && (
        <ol className="mt-3 grid list-decimal gap-1 pl-5 text-[12.5px] text-fg-muted">
          <li>Créez un compte gratuit sur dash.cloudflare.com.</li>
          <li>Ouvrez la page « Workers AI », puis « Use REST API » : copiez l&apos;« Account ID ».</li>
          <li>Sur la même page : « Create a Workers AI API Token », « Create API Token », puis « Copy API Token ».</li>
          <li>Collez les deux ci-dessous.</li>
        </ol>
      )}
      {on && (
        <p className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px]">
          <span className="inline-flex items-center gap-1 rounded bg-white/[0.05] px-2 py-1 font-mono text-fg-muted" data-testid="masked-cloudflare">
            <KeyRound className="size-3.5" aria-hidden /> compte {info?.account} · jeton {info?.masked}
          </span>
          {info?.editModel && <span className="text-fg-subtle">Modèle : {info.editModel}</span>}
        </p>
      )}
      <form
        className="mt-3 grid gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          const ok = await onSave({ cloudflare: { accountId: account.trim(), token: token.trim() } }, "Cloudflare relié : repassage IA gratuit actif.");
          setSaving(false);
          if (ok) {
            setAccount("");
            setToken("");
            setResult(null);
          }
        }}
      >
        <label className="sr-only" htmlFor="k-cf-account">
          Identifiant de compte Cloudflare
        </label>
        {/* pas de couple « texte + mot de passe » : Chrome y verrait un formulaire de connexion et le remplirait */}
        <input
          id="k-cf-account"
          name="cf-account-id"
          autoComplete="off"
          data-1p-ignore
          data-lpignore="true"
          spellCheck={false}
          value={account}
          onChange={(e) => setAccount(e.target.value)}
          placeholder={on ? "Autre identifiant de compte (32 caractères)" : "Account ID (32 caractères)"}
          className="focus-ring h-10 min-w-0 rounded-md border border-white/10 bg-white/[0.03] px-3 font-mono text-[13px]"
        />
        <div className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="k-cf-token">
            Jeton d&apos;API Workers AI
          </label>
          <input
            id="k-cf-token"
            name="cf-api-token"
            type="text"
            autoComplete="off"
            data-1p-ignore
            data-lpignore="true"
            style={{ WebkitTextSecurity: token ? "disc" : "none" } as React.CSSProperties}
            spellCheck={false}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Jeton d'API Workers AI"
            className="focus-ring h-10 min-w-0 flex-1 rounded-md border border-white/10 bg-white/[0.03] px-3 font-mono text-[13px]"
          />
          <Button type="submit" variant="primary" loading={saving} disabledReason={ready ? null : "Collez l'identifiant de compte (32 caractères) et le jeton."}>
            Enregistrer
          </Button>
        </div>
      </form>
      <div className="mt-2 flex flex-wrap gap-2">
        {on && (
          <Button
            size="sm"
            icon={<ShieldCheck className="size-3.5" />}
            loading={testing}
            onClick={async () => {
              setTesting(true);
              try {
                const res = await fetch("/api/settings/ai/test?service=cloudflare", { method: "POST" });
                setResult((await res.json()) as { ok: boolean; message: string });
              } catch {
                setResult({ ok: false, message: "Test impossible." });
              } finally {
                setTesting(false);
              }
            }}
          >
            Tester (gratuit)
          </Button>
        )}
        {info?.savedInApp && (
          <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => void onSave({ cloudflare: null }, "Cloudflare retiré de l'app.")}>
            Retirer Cloudflare
          </Button>
        )}
      </div>
      {result && (
        <p className={clsx("mt-2 text-[12.5px]", result.ok ? "text-primary" : "text-amber-100")} role="status" data-testid="test-cloudflare">
          {result.message}
        </p>
      )}
    </Panel>
  );
}
