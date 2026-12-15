import { describe, expect, it } from "vitest";
import { formatVinted, keywordLine, sizeBlock } from "@/lib/listing/vinted-format";
import { parseMeasureAnswer } from "@/lib/measure-parse";
import type { ListingFacts } from "@/lib/types";

const facts = (over: Partial<ListingFacts> = {}): ListingFacts => ({
  confirmed: { type: "Jean droit", marque: "Levi's", taille: "W32 L32" },
  visibleUnconfirmed: {},
  unconfirmedSensitive: {},
  defects: [],
  unconfirmedDefects: 0,
  noDefectConfirmed: true,
  measurements: [{ label: "Tour de taille", value: "41" }],
  sizeGuide: null,
  photoCount: 4,
  photos: [],
  ...over,
});

describe("format Vinted", () => {
  it("mots-clés en hashtags sans accent ni doublon, 6 au plus", () => {
    expect(keywordLine(["Jean droit", "Levi's", "levis", "Dénim", "vintage", "a", "streetwear", "casual", "y2k"])).toBe("#jeandroit #levis #denim #vintage #streetwear #casual");
  });
  it("bloc taille : taille, mesures à plat en cm, puis guide en ligne cité", () => {
    const b = sizeBlock(facts({ sizeGuide: { kind: "guide", sourceName: "Levi's", size: "W32", rows: [{ label: "Tour de taille", value: "81-84 cm" }] } }));
    expect(b).toBe("Taille : W32 L32\nMesures à plat :\n- Tour de taille : 41 cm\nGuide des tailles Levi's (taille W32) :\n- Tour de taille : 81-84 cm");
  });
  it("assemble présentation, mots-clés et taille, séparés par une ligne vide", () => {
    const t = formatVinted({ title: "Jean Levi's", courte: "Jean droit Levi's bleu.", standard: "a", detaillee: "b" }, facts(), ["jean", "levis"]);
    expect(t.courte).toBe("Jean droit Levi's bleu.\n#jean #levis\n\nTaille : W32 L32\nMesures à plat :\n- Tour de taille : 41 cm");
  });
  it("sans taille ni mesure, seulement la présentation", () => {
    const t = formatVinted({ title: "", courte: "Pull.", standard: "", detaillee: "" }, facts({ confirmed: { type: "Pull" }, measurements: [] }), []);
    expect(t.courte).toBe("Pull.");
  });
});

describe("parseMeasureAnswer", () => {
  it("lit le JSON entouré de texte et ajoute les cm", () => {
    const r = parseMeasureAnswer('Voici : {"kind":"produit","source_url":"https://www.levi.com/x","source_name":"Levi\'s","size":"W32","rows":[{"label":"Tour de taille","value":"82"},{"label":"Coupe","value":"droite"}]} fin');
    expect(r).toEqual({ kind: "produit", source_url: "https://www.levi.com/x", source_name: "Levi's", size: "W32", rows: [{ label: "Tour de taille", value: "82 cm" }] });
  });
  it("sans mesure chiffrée : aucune", () => {
    expect(parseMeasureAnswer('{"kind":"guide","source_url":"javascript:x","source_name":null,"size":null,"rows":[]}')?.kind).toBe("aucune");
    expect(parseMeasureAnswer("pas de json")).toBeNull();
  });
});

describe("parseMeasureAnswer, valeurs aberrantes", () => {
  it("écarte la stature et le poids", () => {
    const r = parseMeasureAnswer('{"kind":"guide","source_url":null,"source_name":"Levi\'s","size":"32","rows":[{"label":"Tour de taille","value":"81.3 cm"},{"label":"Entrejambe","value":"172.7 - 182.8 cm"},{"label":"Poids","value":"70 kg"}]}');
    expect(r?.rows).toEqual([{ label: "Tour de taille", value: "81.3 cm" }]);
    expect(parseMeasureAnswer(`{"kind":"guide","rows":[{"label":"Taille de Hanches","value":"97.8 cm"},{"label":"Taille de Cuisses","value":"57"}]}`)?.rows.map((x) => x.label)).toEqual(["Tour de hanches", "Tour de cuisse"]);
  });
});
