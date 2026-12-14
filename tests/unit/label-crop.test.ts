import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { autoZone, cropLabels, cropLabelsMany } from "@/lib/label-crop";

async function pdf(...sizes: [number, number][]) {
  const d = await PDFDocument.create();
  for (const s of sizes) d.addPage(s).drawRectangle({ x: 20, y: 20, width: 100, height: 60 });
  return d.save();
}

describe("bordereaux pour imprimante d'étiquettes", () => {
  it("zone automatique : moitié haute d'un A4, page entière sinon", () => {
    expect(autoZone(595.28, 841.89)).toBe("haut");
    expect(autoZone(841.89, 595.28)).toBe("gauche");
    expect(autoZone(283.46, 425.2)).toBe("page");
  });

  it("une étiquette 100 × 150 mm par page du PDF d'origine", async () => {
    const out = await PDFDocument.load(await cropLabels(await pdf([595.28, 841.89], [595.28, 841.89])));
    expect(out.getPageCount()).toBe(2);
    const { width, height } = out.getPage(0).getSize();
    expect(width).toBeCloseTo(283.46, 1);
    expect(height).toBeCloseTo(425.2, 1);
  });

  it("page vide : étiquette vide, pas d'erreur", async () => {
    const d = await PDFDocument.create();
    d.addPage([595.28, 841.89]);
    const out = await PDFDocument.load(await cropLabels(await d.save()));
    expect(out.getPageCount()).toBe(1);
  });

  it("plusieurs bordereaux réunis dans un seul PDF", async () => {
    const out = await PDFDocument.load(await cropLabelsMany([await pdf([595.28, 841.89]), await pdf([595.28, 841.89], [595.28, 841.89])]));
    expect(out.getPageCount()).toBe(3);
  });

  it("format 4 × 6 pouces", async () => {
    const out = await PDFDocument.load(await cropLabels(await pdf([595.28, 841.89]), { zone: "page", size: "102x152", rotation: 0 }));
    expect(out.getPage(0).getSize().width).toBeCloseTo(288, 0);
  });
});
