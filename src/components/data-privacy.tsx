"use client";

import { useEffect, useState } from "react";
import { Gauge, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useStudio } from "@/lib/client/store";
import { storageEstimate, wipeAllData } from "@/lib/client/db";
import { DeviceList, LanAccess } from "./phone-link";
import { readUsage, resetUsage, usageEstimate, USAGE_LABELS, type Usage, type UsageKind } from "@/lib/client/usage";
import { Button } from "./ui/button";
import { ConfirmDialog } from "./ui/primitives";

const usd = (n: number) => `${n < 0.01 && n > 0 ? n.toFixed(4) : n.toFixed(2)} $`.replace(".", ",");
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n > 100 * 1024 * 1024 ? 0 : 1).replace(".", ",")} Mo`;

/** Compteur de consommation des services IA (sur cet appareil). */
export function UsagePanel() {
  const [usage, setUsage] = useState<Usage | null>(null);
  useEffect(() => {
    const read = () => setUsage(readUsage());
    read();
    window.addEventListener("rewear-usage", read);
    return () => window.removeEventListener("rewear-usage", read);
  }, []);
  if (!usage) return null;
  const rows = (Object.entries(usage.counts) as [UsageKind, number][]).filter(([, n]) => n > 0);
  const { usd: total, unpriced } = usageEstimate(usage);
  const paid = rows.some(([k]) => USAGE_LABELS[k].unitUsd !== 0);

  return (
    <section aria-labelledby="usage-title" className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
      <h3 id="usage-title" className="flex items-center gap-2 text-sm font-medium">
        <Gauge className="size-4" aria-hidden /> Consommation sur cet appareil
      </h3>
      {rows.length === 0 ? (
        <p className="mt-1 text-[13px] text-fg-muted">Aucun traitement IA réussi pour l&apos;instant.</p>
      ) : (
        <>
          <p className="mt-1 text-xs text-fg-subtle">Depuis le {new Date(usage.since).toLocaleDateString("fr-FR")} · traitements réussis uniquement</p>
          <ul className="mt-2 grid gap-1 text-[13px]">
            {rows.map(([k, n]) => {
              const d = USAGE_LABELS[k];
              return (
                <li key={k} className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span>
                    {d.label} <span className="text-fg-subtle">· {d.provider}</span>
                  </span>
                  <span className="tabular-nums text-fg-muted">
                    {n} ×{" "}
                    {d.unitUsd === 0 ? "gratuit" : d.unitUsd == null ? "prix non publié" : `${usd(d.unitUsd)}${d.note ? ` (${d.note})` : ""}`}
                  </span>
                </li>
              );
            })}
          </ul>
          {paid && (
            <p className="mt-2 text-[13px]">
              Total estimé : <strong className="tabular-nums">≈ {usd(total)}</strong>
              {unpriced.length > 0 && <span className="text-fg-muted"> (hors {unpriced.map((k) => USAGE_LABELS[k].label.toLowerCase()).join(", ")}, sans prix publié)</span>}
            </p>
          )}
          <p className="mt-1 text-xs leading-relaxed text-fg-subtle">
            Estimation d&apos;après les tarifs publics relevés le 11 novembre 2026. Seule la facture du fournisseur fait foi.
          </p>
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => resetUsage()}>
            Remettre le compteur à zéro
          </Button>
        </>
      )}
    </section>
  );
}

/** Où sont les données, combien de temps, et suppression complète. */
export function DataPanel() {
  const articles = useStudio((s) => Object.keys(s.articles).length);
  const photos = useStudio((s) => Object.keys(s.photos).length);
  const [space, setSpace] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [wiping, setWiping] = useState(false);
  const storage = useStudio((s) => s.storage);
  const onPc = storage?.mode === "pc";
  const remote = onPc && !storage.local;

  useEffect(() => {
    void storageEstimate().then((e) => setSpace(e?.usage ?? null));
  }, [articles, photos]);

  async function wipe() {
    setWiping(true);
    const slow = setTimeout(() => toast.message("Suppression en attente : fermez les autres onglets REWEAR STUDIO ouverts dans ce navigateur."), 2500);
    try {
      await wipeAllData();
      clearTimeout(slow);
      toast.success(onPc ? "Toutes vos données ont été supprimées du PC et de ce navigateur." : "Toutes vos données ont été supprimées de cet appareil.");
      setTimeout(() => window.location.replace(window.location.origin), 600);
    } catch {
      clearTimeout(slow);
      setWiping(false);
      toast.error("La suppression a échoué. Fermez les autres onglets de l'app et réessayez.");
    }
  }

  return (
    <section aria-labelledby="data-title" className="rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4">
      <h3 id="data-title" className="flex items-center gap-2 text-sm font-medium">
        <ShieldCheck className="size-4" aria-hidden /> Vos données
      </h3>
      <ul className="mt-2 grid list-disc gap-1.5 pl-5 text-[13px] leading-relaxed text-fg-muted">
        {onPc ? (
          <li>
            <strong className="text-fg">Stockage :</strong> photos, articles, préréglages et décors sont enregistrés sur votre PC
            {storage.dataDir ? (
              <>
                {" "}
                (dossier <code className="break-all font-mono text-[12px] text-fg">{storage.dataDir}</code>)
              </>
            ) : null}
            , sans compte ni copie en ligne{space != null ? ` (${mb(space)} utilisés)` : ""}. Seuls ce PC et les téléphones que vous avez reliés par QR code y
            ont accès ; sauvegardez ce dossier pour ne rien perdre.
          </li>
        ) : (
          <li>
            <strong className="text-fg">Stockage :</strong> photos, articles, préréglages et décors restent dans ce navigateur, sans compte ni copie sur le serveur de
            l&apos;app, jusqu&apos;à ce que vous les supprimiez{space != null ? ` (${mb(space)} utilisés)` : ""}.
          </li>
        )}
        <li>
          <strong className="text-fg">Export :</strong> la position GPS, l&apos;appareil et la date sont retirés des originaux exportés ; les photos retouchées
          n&apos;en contiennent pas.
        </li>
        <li>
          <strong className="text-fg">Envoi à un service tiers :</strong> uniquement quand vous lancez un traitement IA en ligne, et seulement les photos
          concernées, sans métadonnées. Le détourage local n&apos;envoie rien.
        </li>
        <li>
          <strong className="text-fg">Conservation chez les services :</strong> Claude (Anthropic) efface les données de l&apos;API sous 30 jours, sauf usage abusif ou
          obligation légale ; Cloudflare Workers AI ne garde ni la photo envoyée ni l&apos;image rendue après la réponse et ne s&apos;en sert pas pour entraîner ses modèles ; l&apos;app demande à fal.ai de ne pas garder l&apos;historique et d&apos;effacer les résultats après 1 heure ; Photoroom indique
          supprimer les images juste après la réponse (service facultatif : sa clé se place dans le fichier .env.local, il n&apos;a pas de carte dans Réglages).
        </li>
      </ul>
      {onPc && storage.local && (
        <div className="mt-3">
          <h4 className="mb-1.5 text-xs font-medium text-fg-muted">Appareils reliés au PC</h4>
          <DeviceList />
          <div className="mt-2">
            <LanAccess />
          </div>
        </div>
      )}
      {remote ? (
        <p className="mt-3 text-xs text-fg-subtle">La suppression de toutes les données se fait depuis le PC.</p>
      ) : (
        <Button variant="danger" size="sm" className="mt-3" icon={<Trash2 className="size-4" />} loading={wiping} onClick={() => setConfirm(true)}>
          Supprimer toutes mes données
        </Button>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="Supprimer toutes vos données ?"
        description={`Vos ${articles} article(s) et ${photos} photo(s) (originaux, retouches, textes), vos préréglages, vos décors et le compteur de consommation seront définitivement effacés ${onPc ? "du PC (base et dossier de photos), avec la liste des téléphones reliés," : "de ce navigateur"}. Exportez d'abord ce que vous voulez garder : cette action est irréversible.${onPc ? " Les sauvegardes (Réglages › Sauvegardes) ne sont pas effacées : supprimez leur dossier vous-même si vous le souhaitez." : ""}`}
        confirmLabel="Tout supprimer définitivement"
        danger
        onConfirm={() => {
          setConfirm(false);
          void wipe();
        }}
      />
    </section>
  );
}
