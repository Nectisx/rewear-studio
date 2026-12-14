"use client";

import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { strToU8, zipSync } from "fflate";
import { Copy, Download, ExternalLink, FileSpreadsheet, FileText, Landmark, Receipt } from "lucide-react";
import { toast } from "sonner";
import {
  bilanAnnuel,
  declaration,
  declarationsCsv,
  depensesCsv,
  enteteRegistre,
  livreRecettesCsv,
  periodeADeclarer,
  periodesOfYear,
  PLAFOND_VENTE,
  registreAchatsCsv,
  tauxCotisations,
  type Periodicite,
} from "@/lib/compta";
import { achatsFromStock, recettesFromStock } from "@/lib/compta-data";
import { initComptaPrefs, setComptaPrefs, useComptaPrefs } from "@/lib/client/compta-prefs";
import { useStudio } from "@/lib/client/store";
import { useVinted } from "@/lib/client/vinted";
import { downloadBlob } from "@/lib/client/util";
import { euros, parseEuros } from "@/lib/stock";
import { PAGES } from "@/lib/nav";
import { Button } from "../ui/button";
import { Notice, Toggle } from "../ui/primitives";
import { PageBody, PageHeader, Panel } from "../shell/app-shell";
import { DepensesPanel } from "./depenses-panel";

const URSSAF_URL = "https://autoentrepreneur.urssaf.fr";
const pct = (n: number) => `${(n * 100).toFixed(1).replace(".", ",")} %`;
const dateLong = (t: number) => new Date(t).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const dateCourte = (t: number) => new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const toInput = (t: number | null) => {
  if (t === null) return "";
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const fromInput = (v: string) => {
  const [y, m, d] = v.split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d, 12).getTime() : null;
};

const clock = (t = Date.now()) => t;

const input = "focus-ring h-10 w-full rounded-lg border border-white/10 bg-white/[0.03] px-3 text-sm";

/** Comptabilité de la micro-entreprise : montant à déclarer, échéance, cotisations, registres. */
export function ComptaPage() {
  useEffect(() => initComptaPrefs(), []);
  const ready = useStudio((s) => s.ready);
  const articles = useStudio((s) => s.articles);
  const orders = useVinted((s) => s.state?.orders);
  const prefs = useComptaPrefs();
  const { compta, entreprise, depenses } = prefs;
  // l'heure n'est lue qu'une fois le stock chargé, donc au navigateur (jamais au rendu serveur)
  const now = useMemo(() => (ready ? clock() : null), [ready]);

  const list = useMemo(() => Object.values(articles), [articles]);
  const recettes = useMemo(() => recettesFromStock(list, orders ?? []), [list, orders]);
  const achats = useMemo(() => achatsFromStock(list), [list]);
  const years = useMemo(() => {
    const ys = new Set<number>([new Date(now ?? 0).getFullYear()]);
    for (const r of recettes) ys.add(new Date(r.date).getFullYear());
    for (const a of achats) ys.add(new Date(a.date).getFullYear());
    return [...ys].filter((y) => y > 2000).sort((a, b) => b - a);
  }, [recettes, achats, now]);
  const [year, setYear] = useState<number | null>(null);
  const y = year ?? years[0];

  if (!ready || now === null) return <PageBody>{null}</PageBody>;

  const periode = periodeADeclarer(now, compta.periodicite);
  const d = declaration(recettes, periode, compta, now);
  const bilan = bilanAnnuel(recettes, achats, y);
  const taux = tauxCotisations(compta, now);
  const entete = (titre: string) => enteteRegistre(titre, y, entreprise);
  const files = () => ({
    [`livre-des-recettes-${y}.csv`]: livreRecettesCsv(recettes, y, entete("Livre des recettes")),
    [`registre-des-achats-${y}.csv`]: registreAchatsCsv(achats, y, entete("Registre des achats")),
    [`declarations-urssaf-${y}.csv`]: declarationsCsv(recettes, y, compta, now, entete("Déclarations Urssaf")),
    [`depenses-${y}.csv`]: depensesCsv(depenses, y, entete("Dépenses")),
  });
  const depAn = depenses.filter((x) => new Date(x.date).getFullYear() === y).reduce((t, x) => t + x.montant, 0);
  const cotisAn = periodesOfYear(y, compta.periodicite).reduce((t, p) => t + declaration(recettes, p, compta, now).total, 0);
  const benefice = Math.round((bilan.margeBrute - depAn - cotisAn) * 100) / 100;
  const csvBlob = (text: string) => new Blob([text], { type: "text/csv;charset=utf-8" });
  const downloadOne = (name: string) => downloadBlob(csvBlob(files()[name]), name);
  const downloadAll = () => {
    const f = files();
    const zip = zipSync(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, strToU8(v)])));
    downloadBlob(new Blob([zip as BlobPart], { type: "application/zip" }), `dossier-comptable-${y}.zip`);
  };
  const copy = async () => {
    const amount = String(Math.round(d.ca));
    try {
      await navigator.clipboard.writeText(amount);
      toast.success(`${amount} € copié`, { description: "L'Urssaf demande un montant arrondi à l'euro." });
    } catch {
      toast.error("Copie impossible", { description: `Montant à saisir : ${amount} €` });
    }
  };
  const setCompta = (patch: Partial<typeof compta>) => setComptaPrefs({ compta: { ...compta, ...patch } });
  const late = d.joursRestants < 0;

  return (
    <PageBody>
      <PageHeader title={PAGES.comptabilite.label}>{PAGES.comptabilite.subtitle}</PageHeader>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="À déclarer" subtitle={periode.label} id="a-declarer" testId="compta-due">
          <p className="text-[2.1rem] font-semibold leading-none tracking-tight tabular-nums text-white" data-testid="compta-amount">
            {euros(d.ca)}
          </p>
          <p className="mt-2 text-[13px] text-fg-muted">
            Ventes de marchandises (BIC) · {d.ventes} vente{d.ventes > 1 ? "s" : ""}
          </p>
          <p className={clsx("mt-3 text-[14px] font-medium", late ? "text-red-300" : d.joursRestants <= 7 ? "text-amber-200" : "text-white")}>
            À déclarer avant le {dateLong(periode.deadline)}{" "}
            <span className="font-normal text-fg-muted">
              ({late ? `en retard de ${-d.joursRestants} jour${d.joursRestants < -1 ? "s" : ""}` : d.joursRestants === 0 ? "aujourd'hui" : `dans ${d.joursRestants} jour${d.joursRestants > 1 ? "s" : ""}`})
            </span>
          </p>
          <p className="mt-1.5 text-[12.5px] text-fg-subtle">
            Cotisations estimées : <strong className="font-medium text-fg-muted">{euros(d.cotisations)}</strong> ({pct(d.taux.social + d.taux.formation)}
            {d.taux.acre ? ", avec l'Acre" : ", hors Acre"})
            {d.impot > 0 && (
              <>
                {" "}
                · impôt (versement libératoire) : <strong className="font-medium text-fg-muted">{euros(d.impot)}</strong>
              </>
            )}
            . Même à 0 €, la déclaration est obligatoire.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" icon={<Copy className="size-4" />} onClick={() => void copy()} data-testid="compta-copy">
              Copier le montant
            </Button>
            <a href={URSSAF_URL} target="_blank" rel="noreferrer" className="focus-ring inline-flex h-10 items-center gap-2 rounded-md border border-white/10 px-3.5 text-[13px] text-fg-muted hover:text-fg">
              <ExternalLink className="size-4" aria-hidden /> Déclarer en ligne
            </a>
          </div>
        </Panel>

        <Panel
          title="Dossier comptable"
          subtitle="Pour ton comptable, les impôts et tes archives"
          id="dossier"
          options={
            <select value={y} onChange={(e) => setYear(Number(e.target.value))} className="focus-ring h-8 rounded-md border border-white/10 bg-ink-900 px-2 text-[13px]" aria-label="Année">
              {years.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          }
        >
          <dl className="grid grid-cols-3 gap-2">
            {[
              ["Chiffre d'affaires", euros(bilan.ca), `${bilan.ventes} vente${bilan.ventes > 1 ? "s" : ""}`],
              ["Achats", euros(bilan.achats), "prix d'achat renseignés"],
              ["Marge brute", euros(bilan.margeBrute), "CA moins achats"],
            ].map(([l, v, h]) => (
              <div key={l} className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                <dt className="text-[11px] text-fg-subtle">{l}</dt>
                <dd className="mt-1 text-lg font-semibold tabular-nums">{v}</dd>
                <dd className="text-[10.5px] text-fg-subtle">{h}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3">
            <div className="flex justify-between text-[12px] text-fg-subtle">
              <span>Plafond de la micro-entreprise (vente)</span>
              <span className="tabular-nums">
                {Math.round(bilan.plafond * 100)} % de {euros(PLAFOND_VENTE)}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
              <div className={clsx("h-full rounded-full", bilan.plafond >= 0.9 ? "bg-amber-300" : "bg-primary")} style={{ width: `${Math.min(100, bilan.plafond * 100)}%` }} />
            </div>
          </div>
          <p className="mt-3 text-[12.5px] text-fg-muted">
            Bénéfice réel {y} : <strong className="font-medium tabular-nums text-white">{euros(benefice)}</strong> (marge, moins {euros(depAn)} de dépenses et {euros(cotisAn)} de cotisations estimées)
          </p>
          <p className="mt-1 text-[12.5px] text-fg-muted">
            Revenus {y} à déclarer au printemps {y + 1} (formulaire 2042-C-PRO), case 5KO : <strong className="font-medium tabular-nums text-white">{bilan.case5KO.toLocaleString("fr-FR")} €</strong>
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            {[
              [`livre-des-recettes-${y}.csv`, "Livre des recettes", Receipt],
              [`registre-des-achats-${y}.csv`, "Registre des achats", FileSpreadsheet],
              [`declarations-urssaf-${y}.csv`, "Déclarations", Landmark],
            ].map(([name, label, Icon]) => {
              const I = Icon as typeof Receipt;
              return (
                <button key={name as string} type="button" onClick={() => downloadOne(name as string)} className="focus-ring flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-left text-[13px] text-fg-muted hover:bg-white/[0.04] hover:text-fg">
                  <I className="size-4 shrink-0 text-primary" aria-hidden />
                  {label as string}
                </button>
              );
            })}
          </div>
          <Button
            className="mt-2 w-full"
            icon={<FileText className="size-4" />}
            onClick={() =>
              void import("@/lib/compta-pdf")
                .then((m) => m.livreRecettesPdf(recettes, y, entreprise))
                .then((b) => downloadBlob(new Blob([b as BlobPart], { type: "application/pdf" }), `livre-des-recettes-${y}.pdf`))
            }
            data-testid="compta-pdf"
          >
            Livre des recettes en PDF
          </Button>
          <Button className="mt-2 w-full" variant="primary" icon={<Download className="size-4" />} onClick={downloadAll} data-testid="compta-zip">
            Télécharger le dossier {y}
          </Button>
          <p className="mt-2 text-[11.5px] text-fg-subtle">Fichiers CSV qui s&apos;ouvrent dans Excel. Le livre des recettes et le registre des achats sont obligatoires en micro-entreprise.</p>
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Panel title="Ton entreprise" subtitle="À remplir une fois : en tête des registres. Gardé dans ce navigateur." id="entreprise">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-[13px] sm:col-span-2">
              <span className="text-xs text-fg-muted">Nom et prénom (ou nom commercial)</span>
              <input value={entreprise.nom} onChange={(e) => setComptaPrefs({ entreprise: { ...entreprise, nom: e.target.value.slice(0, 80) } })} className={input} />
            </label>
            <label className="grid gap-1 text-[13px]">
              <span className="text-xs text-fg-muted">SIRET</span>
              <input
                value={entreprise.siret}
                inputMode="numeric"
                placeholder="14 chiffres"
                onChange={(e) => setComptaPrefs({ entreprise: { ...entreprise, siret: e.target.value.replace(/[^\d ]/g, "").slice(0, 17) } })}
                className={input}
              />
            </label>
            <label className="grid gap-1 text-[13px]">
              <span className="text-xs text-fg-muted">Début d&apos;activité</span>
              <input type="date" value={toInput(compta.creation)} onChange={(e) => setCompta({ creation: fromInput(e.target.value) })} className={input} />
            </label>
            <label className="grid gap-1 text-[13px] sm:col-span-2">
              <span className="text-xs text-fg-muted">Adresse</span>
              <input value={entreprise.adresse} onChange={(e) => setComptaPrefs({ entreprise: { ...entreprise, adresse: e.target.value.slice(0, 160) } })} className={input} />
            </label>
            <label className="grid gap-1 text-[13px]">
              <span className="text-xs text-fg-muted">Déclaration</span>
              <select value={compta.periodicite} onChange={(e) => setCompta({ periodicite: e.target.value as Periodicite })} className={clsx(input, "bg-ink-900")} data-testid="compta-periodicite">
                <option value="mensuelle">Chaque mois</option>
                <option value="trimestrielle">Chaque trimestre</option>
              </select>
            </label>
            <label className="grid gap-1 text-[13px] sm:col-span-2">
              <span className="text-xs text-fg-muted">Objectif de chiffre d&apos;affaires par mois (accueil)</span>
              <input
                value={prefs.objectifMensuel === null ? "" : String(prefs.objectifMensuel).replace(".", ",")}
                inputMode="decimal"
                placeholder="ex. 600"
                onChange={(e) => {
                  const v = parseEuros(e.target.value);
                  setComptaPrefs({ objectifMensuel: v !== null && !Number.isNaN(v) && v > 0 ? v : null });
                }}
                className={input}
                data-testid="compta-objectif"
              />
            </label>
            <div className="grid content-end gap-2">
              <Toggle checked={compta.acre} onChange={(v) => setCompta({ acre: v })} label="Acre" hint={compta.acre && compta.creation === null ? "Indiquez la date de début d'activité." : undefined} />
              <Toggle checked={compta.versementLiberatoire} onChange={(v) => setCompta({ versementLiberatoire: v })} label="Versement libératoire (1 %)" />
            </div>
          </div>
          <p className="mt-3 text-[12px] text-fg-subtle">
            Taux appliqué aujourd&apos;hui : {pct(taux.total)}
            {taux.acre ? " (Acre en cours)" : ""}.
          </p>
        </Panel>

        <Panel title={`Déclarations ${y}`} subtitle={compta.periodicite === "mensuelle" ? "Une déclaration par mois" : "Une déclaration par trimestre"} id="declarations" bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]" data-testid="compta-table">
              <thead>
                <tr className="border-b border-white/[0.06] text-left text-[11px] uppercase tracking-wide text-fg-subtle">
                  <th className="px-4 py-2 font-medium">Période</th>
                  <th className="px-3 py-2 text-right font-medium">CA</th>
                  <th className="px-3 py-2 text-right font-medium">Cotisations</th>
                  <th className="px-4 py-2 font-medium">Avant le</th>
                </tr>
              </thead>
              <tbody>
                {periodesOfYear(y, compta.periodicite).map((p) => {
                  const r = declaration(recettes, p, compta, now);
                  const future = p.start > now;
                  const current = p.start <= now && now < p.end;
                  const due = p.key === periode.key;
                  return (
                    <tr key={p.key} className={clsx("border-b border-white/[0.04] last:border-0", future && "text-fg-subtle", due && "bg-primary/[0.06]")}>
                      <td className="px-4 py-2">
                        {p.label}
                        {current && <span className="ml-2 rounded-full bg-white/[0.06] px-2 py-0.5 text-[10.5px] text-fg-muted">en cours</span>}
                        {due && <span className="ml-2 rounded-full bg-primary/20 px-2 py-0.5 text-[10.5px] text-primary">à déclarer</span>}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{future ? "—" : euros(r.ca)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{future ? "—" : euros(r.total)}</td>
                      <td className="px-4 py-2 tabular-nums">{dateCourte(p.deadline)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      <div className="mt-4">
        <DepensesPanel year={y} />
      </div>

      <Notice className="mt-4">
        Estimations à partir de ton stock : date et prix de vente des articles vendus, prix d&apos;achat des articles. Taux 2026 relevés le 14 décembre 2026 (service-public.gouv.fr) :
        12,3 % de cotisations et 0,1 % de formation professionnelle pour la vente de marchandises. Le montant exact est celui calculé par l&apos;Urssaf. REWEAR STUDIO ne remplace pas un expert-comptable : en cas
        de doute, demande à l&apos;Urssaf ou à un comptable.
      </Notice>
    </PageBody>
  );
}
