import { describe, expect, it } from "vitest";
import { scoreArticle, scorePhoto } from "@/lib/photo-score";
import type { Photo, PhotoVersion } from "@/lib/types";

const version = (over: Partial<PhotoVersion> = {}): PhotoVersion => ({
  id: "v1",
  maskKey: "m",
  provider: "local",
  createdAt: 0,
  autoAngle: 0,
  bbox: { x: 0.2, y: 0.1, w: 0.6, h: 0.8 },
  maskArea: 0.35,
  ...over,
});

function photo(over: Partial<Photo> = {}): Photo {
  return {
    id: "p1",
    articleId: "a1",
    fileName: "face.jpg",
    role: "face",
    mime: "image/jpeg",
    size: 1,
    width: 1000,
    height: 1000,
    originalKey: "o",
    workKey: "w",
    thumbKey: "t",
    workWidth: 1000,
    workHeight: 1000,
    createdAt: 0,
    keepOriginalBackground: false,
    versions: [version()],
    activeVersionId: "v1",
    choice: "retouche",
    adjust: { auto: true, exposure: 0, warmth: 0, rotation: 0, autoStraighten: true },
    job: { status: "done", attempts: 1 },
    review: "pending",
    quality: { blurScore: 40, isBlurry: false, isDark: false, cutOff: false },
    detailCrop: null,
    includeInExport: true,
    dewrinkle: false,
    ...over,
  };
}

const advice = (p: Photo, axis: string) => scorePhoto(p, "blanc").items.find((i) => i.axis === axis)!;

describe("note des photos sur 10", () => {
  it("photo retouchée, nette, bien éclairée et entière : 10/10", () => {
    const s = scorePhoto(photo(), "blanc");
    expect(s.score).toBe(10);
    expect(s.provisional).toBe(false);
    expect(s.items.every((i) => i.ok)).toBe(true);
  });

  it("pas encore retouchée : note provisoire, fond à 0", () => {
    const s = scorePhoto(photo({ versions: [], activeVersionId: null, job: { status: "idle", attempts: 0 } }), "blanc");
    expect(s.provisional).toBe(true);
    expect(s.items[0].points).toBe(0);
  });

  it("article coupé par le bord : cadrage à 0", () => {
    expect(advice(photo({ quality: { cutOff: true } }), "cadrage").points).toBe(0);
  });

  it("photo sombre : lumière relevée, un point de moins", () => {
    expect(advice(photo({ quality: { isDark: true } }), "lumiere").points).toBe(2);
  });

  it("réglage fort de la chaleur : couleurs possiblement faussées", () => {
    const p = photo({ adjust: { auto: true, exposure: 0, warmth: 30, rotation: 0, autoStraighten: true } });
    expect(advice(p, "lumiere").points).toBe(1);
  });

  it("gros plan flou plus pénalisé qu'une vue d'ensemble floue", () => {
    const flou = { blurScore: 5, isBlurry: true };
    expect(advice(photo({ quality: flou }), "nettete").points).toBe(1);
    expect(advice(photo({ role: "etiquette", keepOriginalBackground: true, quality: flou }), "nettete").points).toBe(0);
  });

  it("gros plan au fond d'origine : pas de pénalité sur le fond", () => {
    expect(advice(photo({ role: "etiquette", keepOriginalBackground: true }), "fond").points).toBe(3);
  });

  it("détourage douteux et article petit dans la photo", () => {
    const p = photo({ versions: [version({ maskArea: 0.02, bbox: { x: 0.4, y: 0.4, w: 0.2, h: 0.2 } })] });
    expect(advice(p, "fond").points).toBe(1);
    expect(advice(p, "cadrage").points).toBe(1);
  });

  it("moyenne de l'article sur les seules photos exportées", () => {
    const ok = photo();
    const sombre = photo({ id: "p2", quality: { isDark: true } });
    const exclue = photo({ id: "p3", quality: { cutOff: true }, includeInExport: false });
    expect(scoreArticle([ok, sombre, exclue], "blanc")).toBe(9.5);
    expect(scoreArticle([], "blanc")).toBeNull();
  });
});
