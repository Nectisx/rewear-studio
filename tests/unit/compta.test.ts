import { describe, expect, it } from "vitest";
import {
  bilanAnnuel,
  declaration,
  DEFAULT_COMPTA,
  echeance,
  finAcre,
  isJourOuvre,
  livreRecettesCsv,
  periodeADeclarer,
  periodeOf,
  registreAchatsCsv,
  tauxCotisations,
  type Recette,
} from "@/lib/compta";

const t = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const vente = (date: number, montant: number, ref = "R-0001"): Recette => ({ date, ref, libelle: "T-shirt", montant, client: "camille.vtg" });

describe("échéances Urssaf", () => {
  it("novembre 2026 se déclare avant le 31 décembre 2026", () => {
    const p = periodeOf(t(2026, 11, 14), "mensuelle");
    expect(p.label).toBe("Novembre 2026");
    expect(new Date(p.deadline).toDateString()).toBe(new Date(2026, 11, 31).toDateString());
  });

  it("échéance un dimanche : reportée au lundi", () => {
    // décembre 2026 → 31 janvier 2027, un dimanche
    expect(new Date(echeance(new Date(2027, 0, 1).getTime())).toDateString()).toBe(new Date(2027, 1, 1).toDateString());
  });

  it("jours fériés : Noël et lundi de Pâques 2027", () => {
    expect(isJourOuvre(new Date(2026, 11, 25))).toBe(false);
    expect(isJourOuvre(new Date(2027, 2, 29))).toBe(false);
    expect(isJourOuvre(new Date(2027, 2, 30))).toBe(true);
  });

  it("trimestre : 4e trimestre 2026 à déclarer avant le 1er février 2027", () => {
    const p = periodeOf(t(2026, 11, 3), "trimestrielle");
    expect(p.key).toBe("2026-T4");
    expect(new Date(p.deadline).toDateString()).toBe(new Date(2027, 1, 1).toDateString());
  });

  it("période à déclarer le 14 décembre : novembre", () => {
    expect(periodeADeclarer(t(2026, 12, 14), "mensuelle").key).toBe("2026-11");
    expect(periodeADeclarer(t(2026, 12, 14), "trimestrielle").key).toBe("2026-T3");
  });
});

describe("cotisations", () => {
  it("12,4 % hors Acre (12,3 % + 0,1 % formation)", () => {
    const r = [vente(t(2026, 11, 2), 100), vente(t(2026, 11, 30), 50), vente(t(2026, 12, 1), 999)];
    const d = declaration(r, periodeOf(t(2026, 11, 1), "mensuelle"), DEFAULT_COMPTA, t(2026, 12, 14));
    expect(d.ca).toBe(150);
    expect(d.ventes).toBe(2);
    expect(d.cotisations).toBe(18.6);
    expect(d.joursRestants).toBe(17);
  });

  it("Acre selon la date de création, jusqu'à la fin du 3e trimestre suivant", () => {
    const avant = { ...DEFAULT_COMPTA, acre: true, creation: t(2026, 3, 10) };
    expect(tauxCotisations(avant, t(2026, 4, 1)).social).toBe(0.062);
    expect(new Date(finAcre(avant.creation!)).toDateString()).toBe(new Date(2027, 0, 1).toDateString());
    expect(tauxCotisations(avant, t(2027, 1, 5)).social).toBe(0.123);
    const apres = { ...DEFAULT_COMPTA, acre: true, creation: t(2026, 9, 1) };
    expect(tauxCotisations(apres, t(2026, 10, 1)).social).toBe(0.093);
  });

  it("versement libératoire : 1 % en plus", () => {
    const s = { ...DEFAULT_COMPTA, versementLiberatoire: true };
    const d = declaration([vente(t(2026, 11, 5), 200)], periodeOf(t(2026, 11, 5), "mensuelle"), s, t(2026, 12, 1));
    expect(d.impot).toBe(2);
    expect(d.total).toBe(26.8);
  });
});

describe("bilan et registres", () => {
  it("bilan annuel : CA, achats, marge, case 5KO", () => {
    const b = bilanAnnuel([vente(t(2026, 2, 1), 30.5), vente(t(2025, 12, 31), 10)], [{ date: t(2026, 1, 15), ref: "R-0001", libelle: "Lot", montant: 12 }], 2026);
    expect(b).toMatchObject({ ca: 30.5, ventes: 1, achats: 12, margeBrute: 18.5, case5KO: 31 });
  });

  it("livre des recettes : CSV pour Excel, trié, avec total", () => {
    const out = livreRecettesCsv([vente(t(2026, 3, 2), 12.9, "R-0002"), vente(t(2026, 1, 9), 20, "R-0001; lot")], 2026);
    const lines = out.replace("﻿", "").trim().split("\r\n");
    expect(lines[1]).toBe('09/01/2026;"R-0001; lot";camille.vtg;T-shirt;20,00;Vinted (porte-monnaie)');
    expect(lines[3]).toBe(";;;Total;32,90;");
  });

  it("registre des achats vide : juste l'en-tête et le total", () => {
    expect(registreAchatsCsv([], 2026).trim().split("\r\n")).toHaveLength(2);
  });
});
