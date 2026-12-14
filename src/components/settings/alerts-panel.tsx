"use client";

import { useEffect, useState } from "react";
import { BellRing, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Toggle } from "../ui/primitives";
import { Panel } from "../shell/app-shell";

interface AlertPrefs {
  discordUrl: string;
  ventes: boolean;
  offres: boolean;
  messages: boolean;
}

const EMPTY: AlertPrefs = { discordUrl: "", ventes: true, offres: false, messages: false };
const URL_RE = /^https:\/\/(?:discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\/\d{5,30}\/[\w-]{20,120}$/;

/** Alertes de vente sur le téléphone, par un webhook Discord (gardé dans le stock du PC). */
export function AlertsPanel({ local }: { local: boolean }) {
  const [p, setP] = useState<AlertPrefs | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let off = false;
    void fetch("/api/store/prefs?k=alertes", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { value: null }))
      .then((j: { value: Partial<AlertPrefs> | null }) => !off && setP({ ...EMPTY, ...(j.value ?? {}) }))
      .catch(() => !off && setP(EMPTY));
    return () => {
      off = true;
    };
  }, []);

  if (!p) return null;
  const valid = URL_RE.test(p.discordUrl.trim());
  const save = async (next: AlertPrefs) => {
    setP(next);
    if (next.discordUrl.trim() && !URL_RE.test(next.discordUrl.trim())) return;
    await fetch("/api/store/prefs?k=alertes", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...next, discordUrl: next.discordUrl.trim() }) }).catch(() => undefined);
  };
  const test = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/alerts/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: p.discordUrl.trim() }) });
      const j = (await r.json()) as { ok: boolean; error?: string };
      if (j.ok) toast.success("Message d'essai envoyé", { description: "Regardez votre salon Discord." });
      else toast.error("Envoi impossible", { description: j.error });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Alertes sur le téléphone" subtitle="Une notification Discord à chaque vente" testId="alerts-panel">
      <label className="grid gap-1 text-[13px]">
        <span className="text-xs text-fg-muted">Adresse du webhook Discord</span>
        <input
          value={p.discordUrl}
          onChange={(e) => void save({ ...p, discordUrl: e.target.value.slice(0, 300) })}
          placeholder="https://discord.com/api/webhooks/…"
          className="focus-ring h-10 w-full rounded-lg border border-white/10 bg-white/[0.03] px-3 text-sm"
          data-testid="alerts-url"
          disabled={!local}
        />
        {p.discordUrl.trim() && !valid && <span className="text-[11.5px] text-amber-200">Ce n&apos;est pas une adresse de webhook Discord.</span>}
      </label>
      <p className="mt-2 text-[12px] text-fg-subtle">
        Dans Discord : paramètres d&apos;un salon › Intégrations › Webhooks › Nouveau webhook › Copier l&apos;URL. Installez Discord sur le téléphone pour recevoir les
        notifications. Le simulateur n&apos;envoie rien.
      </p>
      <div className="mt-3 grid gap-2">
        <Toggle checked={p.ventes} onChange={(v) => void save({ ...p, ventes: v })} label="Ventes" />
        <Toggle checked={p.offres} onChange={(v) => void save({ ...p, offres: v })} label="Offres reçues" />
        <Toggle checked={p.messages} onChange={(v) => void save({ ...p, messages: v })} label="Messages" />
      </div>
      <Button className="mt-3" icon={busy ? <BellRing className="size-4" /> : <Send className="size-4" />} loading={busy} onClick={() => void test()} disabledReason={!local ? "Depuis le PC où tourne l'app." : valid ? null : "Collez d'abord l'adresse du webhook."}>
        Envoyer un test
      </Button>
    </Panel>
  );
}
