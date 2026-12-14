import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { livreRecettesPdf } from "@/lib/compta-pdf";

describe("livre des recettes en PDF", () => {
  it("pagine les ventes de l'année et accepte les accents, € et espaces insécables", async () => {
    const r = Array.from({ length: 120 }, (_, i) => ({ date: new Date(2026, 0, 1 + (i % 300), 12).getTime(), ref: `R-${i}`, client: "zoé martin", libelle: "Veste « jean » été — très bon état", montant: 12.5 }));
    const bytes = await livreRecettesPdf([...r, { date: new Date(2025, 5, 1).getTime(), ref: "x", libelle: "autre année", montant: 1 }], 2026, { nom: "Johan Fulcrand", siret: "123 456 789 00012", adresse: "Bondy" });
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(3);
    expect(doc.getTitle()).toBe("Livre des recettes 2026");
  });
});
