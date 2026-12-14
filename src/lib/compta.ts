/**
 * Comptabilité de la micro-entreprise (achat-revente sur Vinted) : montant à déclarer à l'Urssaf, échéance,
 * cotisations estimées, livre des recettes et registre des achats.
 *
 * Règles relevées le 14 décembre 2026 (service-public.gouv.fr F36232, economie.gouv.fr, justice.fr) :
 * - vente de marchandises : cotisations sociales 12,3 % du chiffre d'affaires encaissé, plus 0,1 % de contribution
 *   à la formation professionnelle (commerçant) ;
 * - Acre : 6,2 % pour une création avant le 1er juillet 2026, 9,3 % à partir du 1er juillet 2026 (taux minoré porté
 *   de 50 % à 75 %), jusqu'à la fin du 3e trimestre civil qui suit le début d'activité ;
 * - versement libératoire de l'impôt sur le revenu : 1 % (vente de marchandises) ;
 * - déclaration mensuelle (par défaut) ou trimestrielle, au plus tard le dernier jour du mois suivant la période,
 *   reportée au jour ouvré suivant si c'est un samedi, un dimanche ou un jour férié ; obligatoire même à 0 € ;
 * - plafond du régime pour la vente de marchandises : 203 100 € par an ;
 * - déclaration annuelle des revenus : formulaire 2042-C-PRO, case 5KO (ventes de marchandises).
 *
 * Ce sont des estimations : le montant exact est celui calculé par l'Urssaf.
 */

export type Periodicite = "mensuelle" | "trimestrielle";

export interface ComptaSettings {
  periodicite: Periodicite;
  /** Date de début d'activité (ms), pour l'Acre. */
  creation: number | null;
  acre: boolean;
  versementLiberatoire: boolean;
}

export const DEFAULT_COMPTA: ComptaSettings = { periodicite: "mensuelle", creation: null, acre: false, versementLiberatoire: false };

/** Une vente encaissée (ligne du livre des recettes). */
export interface Recette {
  /** Date d'encaissement (ms). */
  date: number;
  /** Référence de la pièce : référence de l'article ou numéro de commande. */
  ref: string;
  client?: string;
  libelle: string;
  montant: number;
  reglement?: string;
}

/** Un achat de marchandise (ligne du registre des achats). */
export interface Achat {
  date: number;
  ref: string;
  fournisseur?: string;
  libelle: string;
  montant: number;
  reglement?: string;
}

const TAUX = {
  social: 0.123,
  formation: 0.001,
  acreAvantJuillet2026: 0.062,
  acreDepuisJuillet2026: 0.093,
  versementLiberatoire: 0.01,
} as const;

export const PLAFOND_VENTE = 203_100;

/** Dépense de l'activité hors marchandise (emballages, envois…), pour le bénéfice réel. */
export interface Depense {
  id: string;
  date: number;
  libelle: string;
  categorie: string;
  montant: number;
}

export const CATEGORIES_DEPENSE = ["Emballages", "Envois", "Frais Vinted", "Matériel", "Autre"] as const;

export function totalDepenses(depenses: Depense[], from: number, to: number): number {
  return Math.round(depenses.filter((d) => d.date >= from && d.date < to).reduce((t, d) => t + d.montant, 0) * 100) / 100;
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export interface Periode {
  /** « 2026-11 » ou « 2026-T4 ». */
  key: string;
  label: string;
  start: number;
  /** Fin exclue. */
  end: number;
  /** Date limite de déclaration (ms, minuit local du dernier jour). */
  deadline: number;
}

// ── Jours fériés et échéances ───────────────────────────────────────────────

function easter(year: number): Date {
  // algorithme de Meeus (calendrier grégorien)
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Jours fériés de métropole. */
function joursFeries(year: number): Set<string> {
  const e = easter(year);
  const plus = (n: number) => new Date(e.getFullYear(), e.getMonth(), e.getDate() + n);
  const fixed = [
    [0, 1],
    [4, 1],
    [4, 8],
    [6, 14],
    [7, 15],
    [10, 1],
    [10, 11],
    [11, 25],
  ].map(([m, d]) => new Date(year, m, d));
  return new Set([...fixed, plus(1), plus(39), plus(50)].map(dayKey));
}

export function isJourOuvre(d: Date) {
  const wd = d.getDay();
  return wd !== 0 && wd !== 6 && !joursFeries(d.getFullYear()).has(dayKey(d));
}

/** Dernier jour du mois qui suit la fin de période, reporté au jour ouvré suivant. */
export function echeance(periodEnd: number): number {
  const end = new Date(periodEnd); // 1er jour après la période
  let d = new Date(end.getFullYear(), end.getMonth() + 1, 0);
  while (!isJourOuvre(d)) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  return d.getTime();
}

// ── Périodes ────────────────────────────────────────────────────────────────

export function periodeOf(date: number, periodicite: Periodicite): Periode {
  const d = new Date(date);
  const y = d.getFullYear();
  if (periodicite === "mensuelle") {
    const m = d.getMonth();
    const start = new Date(y, m, 1).getTime();
    const end = new Date(y, m + 1, 1).getTime();
    const label = `${MOIS[m][0].toUpperCase()}${MOIS[m].slice(1)} ${y}`;
    return { key: `${y}-${String(m + 1).padStart(2, "0")}`, label, start, end, deadline: echeance(end) };
  }
  const q = Math.floor(d.getMonth() / 3);
  const start = new Date(y, q * 3, 1).getTime();
  const end = new Date(y, q * 3 + 3, 1).getTime();
  const label = `${q + 1}${q === 0 ? "er" : "e"} trimestre ${y} (${MOIS[q * 3]} à ${MOIS[q * 3 + 2]})`;
  return { key: `${y}-T${q + 1}`, label, start, end, deadline: echeance(end) };
}

export function periodesOfYear(year: number, periodicite: Periodicite): Periode[] {
  const n = periodicite === "mensuelle" ? 12 : 4;
  const step = periodicite === "mensuelle" ? 1 : 3;
  return Array.from({ length: n }, (_, i) => periodeOf(new Date(year, i * step, 1).getTime(), periodicite));
}

/** Période à déclarer maintenant : la dernière période terminée (son échéance est la prochaine). */
export function periodeADeclarer(now: number, periodicite: Periodicite): Periode {
  const current = periodeOf(now, periodicite);
  return periodeOf(current.start - 1, periodicite);
}

// ── Cotisations ─────────────────────────────────────────────────────────────

/** Fin de l'Acre : fin du 3e trimestre civil qui suit celui du début d'activité (fin exclue). */
export function finAcre(creation: number): number {
  const d = new Date(creation);
  const q = Math.floor(d.getMonth() / 3);
  return new Date(d.getFullYear(), (q + 4) * 3, 1).getTime();
}

export function tauxCotisations(s: ComptaSettings, at: number) {
  let social: number = TAUX.social;
  let acre = false;
  if (s.acre && s.creation !== null && at >= s.creation && at < finAcre(s.creation)) {
    social = s.creation < new Date(2026, 6, 1).getTime() ? TAUX.acreAvantJuillet2026 : TAUX.acreDepuisJuillet2026;
    acre = true;
  }
  const vl = s.versementLiberatoire ? TAUX.versementLiberatoire : 0;
  return { social, formation: TAUX.formation, vl, total: social + TAUX.formation + vl, acre };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface Declaration {
  periode: Periode;
  ca: number;
  ventes: number;
  taux: ReturnType<typeof tauxCotisations>;
  cotisations: number;
  impot: number;
  total: number;
  /** Jours restants avant l'échéance (négatif : en retard). */
  joursRestants: number;
}

export function declaration(recettes: Recette[], periode: Periode, s: ComptaSettings, now: number): Declaration {
  const list = recettes.filter((r) => r.date >= periode.start && r.date < periode.end);
  const ca = round2(list.reduce((t, r) => t + r.montant, 0));
  const taux = tauxCotisations(s, periode.start);
  const cotisations = round2(ca * (taux.social + taux.formation));
  const impot = round2(ca * taux.vl);
  const today = new Date(now);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const joursRestants = Math.round((periode.deadline - start) / 86_400_000);
  return { periode, ca, ventes: list.length, taux, cotisations, impot, total: round2(cotisations + impot), joursRestants };
}

export interface Bilan {
  year: number;
  ca: number;
  ventes: number;
  achats: number;
  margeBrute: number;
  /** Part du plafond du régime atteinte (0..1+). */
  plafond: number;
  /** Montant pour la case 5KO de la 2042-C-PRO. */
  case5KO: number;
}

export function bilanAnnuel(recettes: Recette[], achats: Achat[], year: number): Bilan {
  const inYear = (t: number) => new Date(t).getFullYear() === year;
  const r = recettes.filter((x) => inYear(x.date));
  const a = achats.filter((x) => inYear(x.date));
  const ca = round2(r.reduce((t, x) => t + x.montant, 0));
  const tot = round2(a.reduce((t, x) => t + x.montant, 0));
  return { year, ca, ventes: r.length, achats: tot, margeBrute: round2(ca - tot), plafond: ca / PLAFOND_VENTE, case5KO: Math.round(ca) };
}

// ── Exports pour le comptable (CSV ouvrable dans Excel) ─────────────────────

const euro = (n: number) => n.toFixed(2).replace(".", ",");
const dateFr = (t: number) => {
  const d = new Date(t);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};
const cell = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const csv = (rows: string[][]) => "﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n") + "\r\n";

/** Lignes d'en-tête des registres (nom, SIRET, adresse). */
export function enteteRegistre(titre: string, year: number, e?: { nom: string; siret: string; adresse: string }): string[][] {
  const rows = [[`${titre} ${year}`]];
  if (e?.nom) rows.push([e.nom]);
  if (e?.siret) rows.push([`SIRET ${e.siret}`]);
  if (e?.adresse) rows.push([e.adresse]);
  rows.push([]);
  return rows;
}

/** Livre des recettes (obligatoire en micro-entreprise), trié par date d'encaissement. */
export function livreRecettesCsv(recettes: Recette[], year: number, entete: string[][] = []): string {
  const list = recettes.filter((r) => new Date(r.date).getFullYear() === year).sort((a, b) => a.date - b.date);
  const total = list.reduce((t, r) => t + r.montant, 0);
  return csv([
    ...entete,
    ["Date d'encaissement", "Référence", "Client", "Nature de la vente", "Montant (€)", "Mode de règlement"],
    ...list.map((r) => [dateFr(r.date), r.ref, r.client ?? "", r.libelle, euro(r.montant), r.reglement ?? "Vinted (porte-monnaie)"]),
    ["", "", "", "Total", euro(total), ""],
  ]);
}

/** Registre des achats (obligatoire pour la vente de marchandises). */
export function registreAchatsCsv(achats: Achat[], year: number, entete: string[][] = []): string {
  const list = achats.filter((a) => new Date(a.date).getFullYear() === year).sort((a, b) => a.date - b.date);
  const total = list.reduce((t, a) => t + a.montant, 0);
  return csv([
    ...entete,
    ["Date", "Référence", "Fournisseur", "Nature de l'achat", "Montant (€)", "Mode de règlement"],
    ...list.map((a) => [dateFr(a.date), a.ref, a.fournisseur ?? "", a.libelle, euro(a.montant), a.reglement ?? ""]),
    ["", "", "", "Total", euro(total), ""],
  ]);
}

/** Dépenses de l'année (hors marchandise), triées par date. */
export function depensesCsv(depenses: Depense[], year: number, entete: string[][] = []): string {
  const list = depenses.filter((d) => new Date(d.date).getFullYear() === year).sort((a, b) => a.date - b.date);
  const total = list.reduce((t, d) => t + d.montant, 0);
  return csv([...entete, ["Date", "Catégorie", "Libellé", "Montant (€)"], ...list.map((d) => [dateFr(d.date), d.categorie, d.libelle, euro(d.montant)]), ["", "", "Total", euro(total)]]);
}

/** Déclarations de l'année, une ligne par période (à garder avec les justificatifs). */
export function declarationsCsv(recettes: Recette[], year: number, s: ComptaSettings, now: number, entete: string[][] = []): string {
  return csv([
    ...entete,
    ["Période", "Chiffre d'affaires (€)", "Ventes", "Taux", "Cotisations estimées (€)", "Versement libératoire (€)", "À déclarer avant le"],
    ...periodesOfYear(year, s.periodicite).map((p) => {
      const d = declaration(recettes, p, s, now);
      return [p.label, euro(d.ca), String(d.ventes), `${(d.taux.total * 100).toFixed(1).replace(".", ",")} %`, euro(d.cotisations), euro(d.impot), dateFr(p.deadline)];
    }),
  ]);
}
