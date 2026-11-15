import { describe, expect, it } from "vitest";
import { checkListing, tidyText } from "@/lib/listing/rules";
import { composeListing } from "@/lib/listing/compose";
import { advisePrice, parseComparables, roundPrice, withBuyerProtection } from "@/lib/listing/price";
import { facts } from "./fixtures";

const texts = (standard: string, title = "Short bleu") => ({ title, courte: "", standard, detaillee: "" });
const rules = (standard: string, f = facts()) => checkListing(texts(standard), f).map((v) => v.rule);

describe("vérification des textes d'annonce", () => {
  it("refuse hashtags, emojis et promesses de visibilité", () => {
    expect(rules("Short bleu #vintage")).toContain("hashtag");
    expect(rules("Short bleu 🔥")).toContain("emoji");
    expect(rules("Booste ta visibilité")).toContain("algorithme");
  });
  it("« neuf » seulement si l'état neuf est confirmé", () => {
    expect(rules("Short neuf")).toContain("neuf");
    expect(rules("Short neuf", facts({ confirmed: { etat: "Neuf avec étiquette" } }))).not.toContain("neuf");
  });
  it("« aucun défaut » seulement si c'est confirmé", () => {
    expect(rules("Aucun défaut.")).toContain("aucun-defaut");
    expect(rules("Aucun défaut.", facts({ noDefectConfirmed: true }))).not.toContain("aucun-defaut");
    expect(rules("Comme neuf.", facts({ noDefectConfirmed: true }))).toContain("aucun-defaut");
  });
  it("taille, matière et mesures jamais inventées", () => {
    expect(rules("Taille M.")).toContain("taille");
    expect(rules("Taille M.", facts({ confirmed: { taille: "M" } }))).not.toContain("taille");
    expect(rules("100 % coton.")).toContain("matiere");
    expect(rules("Longueur 70 cm.")).toContain("mesures");
  });
  it("pas d'affirmation d'authenticité", () => {
    expect(rules("Article authentique.")).toContain("authentique");
  });
  it("un texte sobre passe", () => {
    expect(rules("Short bleu marine. Taille élastique.")).toEqual([]);
  });
  it("nettoie les espaces", () => {
    expect(tidyText("  Short   bleu  ")).toBe("Short bleu");
  });
});

describe("rédaction par règles (sans IA)", () => {
  it("n'utilise que les informations confirmées et respecte ses propres règles", () => {
    const f = facts({ confirmed: { type: "Short", marque: "Nike", taille: "M", etat: "Bon état" }, unconfirmedSensitive: { matiere: "Coton" } });
    const t = composeListing(f);
    expect(t.title).toContain("Short");
    expect(t.title).toContain("Nike");
    expect(`${t.title} ${t.standard}`).not.toMatch(/coton/i);
    expect(checkListing(t, f)).toEqual([]);
  });
  it("sans information, n'invente rien", () => {
    const t = composeListing(facts({ confirmed: { type: "T-shirt" } }));
    expect(t.standard).not.toMatch(/taille|neuf|coton/i);
  });
});

describe("prix conseillé", () => {
  it("lit les montants d'un texte collé et ignore les prix « protection acheteurs incluse »", () => {
    expect(parseComparables("12 €\n15,50 €\n")).toEqual([12, 15.5]);
    const p = parseComparables("12,00 €\n13,30 € incl.");
    expect(p).toContain(12);
    expect(p).not.toContain(13.3);
  });
  it("frais de protection acheteurs : 0,70 € + 5 %", () => {
    expect(withBuyerProtection(10)).toBe(11.2);
  });
  it("arrondis lisibles", () => {
    expect(roundPrice(7.3)).toBe(7.5);
    expect(roundPrice(12.4)).toBe(12);
  });
  it("médiane des comparables, jamais sous le plancher", () => {
    const comparables = [10, 12, 14].map((price) => ({ price, source: "colle" as const, weight: 1 }));
    expect(advisePrice({ comparables, purchasePrice: null, minMargin: 3 }).suggested).toBe(12);
    const raised = advisePrice({ comparables, purchasePrice: 13, minMargin: 3 });
    expect(raised.suggested).toBe(16);
    expect(raised.raisedToFloor).toBe(true);
  });
  it("sans comparable : pas de conseil", () => {
    expect(advisePrice({ comparables: [], purchasePrice: 5, minMargin: 3 }).suggested).toBeNull();
  });
});

describe("export CSV du stock", async () => {
  const { toCsv, stockCsv } = await import("@/lib/csv");
  const { article } = await import("./fixtures");
  it("point-virgule, virgule décimale, guillemets et marque UTF-8 pour Excel", () => {
    const csv = toCsv([["Titre", "Prix"], ['Short "Nike"; bleu', 12.5]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain('"Short ""Nike""; bleu";12,5');
  });
  it("une formule glissée dans un titre ne s'exécute pas dans le tableur", () => {
    expect(toCsv([["=HYPERLINK(\"x\")"]])).toContain("'=HYPERLINK");
    expect(toCsv([[-3]])).toContain("-3");
  });
  it("une ligne par article avec la marge", () => {
    const a = article({ purchase: 4, asking: 20, stock: { ref: "R-0007", stage: "vendu", soldAt: Date.UTC(2026, 10, 10), salePrice: 17 } });
    (a as { listing: unknown }).listing = { title: "Short bleu" };
    (a as { createdAt: number }).createdAt = Date.UTC(2026, 10, 1);
    (a as { status: string }).status = "pret";
    const lines = stockCsv([a]).trim().split("\r\n");
    expect(lines[0]).toContain("Référence;Titre");
    expect(lines[1]).toMatch(/^R-0007;Short bleu;.*;4;20;.*;17;13;/);
  });
});
