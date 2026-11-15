"use client";

import { useEffect, useState } from "react";
import { RefreshCw, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Dialog, Notice } from "./ui/primitives";

interface PairInfo {
  expiresAt: number;
  urls: string[];
  qr: string | null;
}
interface Device {
  id: string;
  name: string;
  createdAt: number;
  lastSeen: number;
}

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60_000);
  if (m < 2) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `il y a ${h} h`;
  return `le ${new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}`;
};

/** Liste des appareils reliés au PC, avec retrait. */
export function DeviceList({ refreshKey = 0 }: { refreshKey?: number }) {
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch("/api/devices", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { devices: [] }))
      .then((j: { devices: Device[] }) => alive && setDevices(j.devices))
      .catch(() => alive && setDevices([]));
    return () => {
      alive = false;
    };
  }, [refreshKey, tick]);

  async function revoke(d: Device) {
    const res = await fetch(`/api/devices?id=${encodeURIComponent(d.id)}`, { method: "DELETE" });
    if (res.ok) {
      toast.success(`${d.name} n'a plus accès au PC.`);
      setTick((t) => t + 1);
    } else toast.error("Retrait impossible.");
  }

  if (!devices) return null;
  if (!devices.length) return <p className="text-xs text-fg-subtle">Aucun appareil relié pour l&apos;instant.</p>;
  return (
    <ul className="grid gap-1.5" aria-label="Appareils reliés">
      {devices.map((d) => (
        <li key={d.id} className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
          <span className="flex min-w-0 items-center gap-2.5">
            <Smartphone className="size-4 shrink-0 text-fg-muted" aria-hidden />
            <span className="min-w-0">
              <span className="block truncate text-sm">{d.name}</span>
              <span className="block text-[11px] text-fg-subtle">
                relié {ago(d.createdAt)} · vu {ago(d.lastSeen)}
              </span>
            </span>
          </span>
          <Button size="sm" variant="ghost" icon={<Trash2 className="size-3.5" />} onClick={() => void revoke(d)} aria-label={`Retirer ${d.name}`}>
            Retirer
          </Button>
        </li>
      ))}
    </ul>
  );
}

interface NetStatus {
  managed: boolean;
  lan: boolean;
  forced: "on" | "off" | "adresse" | null;
  addresses: string[];
}

/**
 * Accès depuis le Wi-Fi : fermé par défaut, ouvert quand on relie un téléphone, refermable ici.
 * Fermé, l'app n'écoute que ce PC : rien n'est visible des autres appareils du réseau.
 */
export function LanAccess({ refreshKey = 0 }: { refreshKey?: number }) {
  const [st, setSt] = useState<NetStatus | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/network", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { status: null }))
      .then((j: { status: NetStatus | null }) => alive && setSt(j.status))
      .catch(() => alive && setSt(null));
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  if (!st || !st.managed) return null;
  async function set(lan: boolean) {
    setBusy(true);
    try {
      const r = await fetch("/api/network", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lan }) });
      const j = (await r.json()) as { status: NetStatus | null };
      if (r.ok) {
        setSt(j.status);
        toast.success(lan ? "Accès depuis le Wi-Fi ouvert." : "Accès depuis le Wi-Fi fermé : seul ce PC peut ouvrir REWEAR.");
      } else toast.error("Réglage impossible.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2" data-testid="lan-access">
      <span className="min-w-0 text-xs leading-relaxed text-fg-muted">
        <strong className="font-medium text-fg">Accès depuis le Wi-Fi : {st.lan ? "ouvert" : "fermé"}</strong>
        <br />
        {st.forced
          ? "Imposé au lancement de l'app (REWEAR_LAN)."
          : st.lan
            ? "Les téléphones reliés peuvent joindre le PC. Fermez-le sur un Wi-Fi public."
            : "Seul ce PC peut ouvrir REWEAR. Relier un téléphone l'ouvre."}
      </span>
      {!st.forced && (
        <Button size="sm" variant="secondary" loading={busy} onClick={() => void set(!st.lan)} data-testid="lan-toggle">
          {st.lan ? "Fermer" : "Ouvrir"}
        </Button>
      )}
    </div>
  );
}

/** Fenêtre « Connecter mon téléphone » : QR code à usage unique, valable 10 minutes. */
export function PhoneLinkDialog({ open, onOpenChange, received }: { open: boolean; onOpenChange: (v: boolean) => void; received?: number }) {
  const [pair, setPair] = useState<PairInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [gen, setGen] = useState(0);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetch("/api/pair", { method: "POST" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j?.error?.message ?? "Création du QR code impossible.");
        return j as PairInfo;
      })
      .then((p) => {
        if (!alive) return;
        setPair(p);
        setError(null);
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Création du QR code impossible."));
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [open, gen]);

  const left = pair ? Math.max(0, Math.round((pair.expiresAt - now) / 1000)) : 0;
  const expired = !!pair && left === 0;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Envoyer des photos depuis mon téléphone"
      description="Scannez ce QR code avec l'appareil photo du téléphone. Le téléphone et ce PC doivent être sur le même Wi-Fi."
      footer={
        <Button variant="secondary" onClick={() => onOpenChange(false)}>
          Fermer
        </Button>
      }
    >
      {error && <Notice tone="warn" title={error} />}
      {pair && !pair.urls.length && (
        <Notice tone="warn" title="Ce PC n'est relié à aucun réseau">
          Connectez le PC au Wi-Fi (ou par câble à la box), puis rouvrez cette fenêtre.
        </Notice>
      )}
      {pair?.qr && (
        <div className="grid justify-items-center gap-3">
          <div
            className={expired ? "opacity-25" : undefined}
            role="img"
            aria-label="QR code pour relier le téléphone"
            data-testid="pair-qr"
            // SVG généré par le serveur (bibliothèque uqr) à partir de l'adresse du PC : aucun contenu externe
            dangerouslySetInnerHTML={{ __html: pair.qr.replace("<svg ", '<svg width="232" height="232" style="border-radius:16px" ') }}
          />
          {expired ? (
            <Button size="sm" icon={<RefreshCw className="size-3.5" />} onClick={() => setGen((g) => g + 1)}>
              Nouveau QR code
            </Button>
          ) : (
            <p className="text-xs text-fg-subtle" aria-live="off">
              Valable encore {Math.floor(left / 60)} min {String(left % 60).padStart(2, "0")} s · usage unique
            </p>
          )}
          <details className="w-full text-xs text-fg-muted">
            <summary className="cursor-pointer select-none">Le scan ne marche pas ?</summary>
            <div className="mt-2 grid gap-1.5 leading-relaxed">
              <p>Tapez cette adresse dans le navigateur du téléphone :</p>
              <code className="block break-all rounded-lg bg-white/[0.04] px-2.5 py-2 font-mono text-[11px] text-fg" data-testid="pair-url">
                {pair.urls[0]}
              </code>
              <p>
                Si la page ne s&apos;ouvre pas, Windows bloque peut-être la connexion : autorisez « Node.js » sur les réseaux privés dans le pare-feu
                Windows, et vérifiez que le Wi-Fi du PC est en réseau « privé ».
              </p>
            </div>
          </details>
        </div>
      )}
      {received !== undefined && received > 0 && (
        <p className="mt-4 text-center text-sm" role="status">
          {received} photo{received > 1 ? "s" : ""} reçue{received > 1 ? "s" : ""} du téléphone
        </p>
      )}
      <div className="mt-6">
        <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-fg-subtle">Appareils reliés</h3>
        <DeviceList refreshKey={gen + (open ? 1 : 0) + (received ?? 0)} />
        <div className="mt-3">
          <LanAccess refreshKey={gen + (pair ? 1 : 0)} />
        </div>
      </div>
    </Dialog>
  );
}
