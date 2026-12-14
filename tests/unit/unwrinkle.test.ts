import { describe, expect, it } from "vitest";
import { unwrinkleRgba } from "@/lib/client/image/unwrinkle";

const W = 240;
const H = 240;

/** Vêtement gris (masque carré au centre) avec un pli doux, un logo net et un fond très différent. */
function scene(opts: { fold?: boolean; logo?: boolean } = {}) {
  const d = new Uint8ClampedArray(W * H * 4);
  const alpha = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const j = y * W + x;
      const inside = x >= 20 && x < 220 && y >= 20 && y < 220;
      alpha[j] = inside ? 255 : 0;
      let v = inside ? 100 : 230;
      if (inside && opts.fold) v -= Math.round(14 * Math.exp(-(((x - 120) / 4) ** 2))); // pli doux vertical
      if (inside && opts.logo && x >= 50 && x < 80 && y >= 40 && y < 70) v = 220; // logo clair et net
      d[j * 4] = v;
      d[j * 4 + 1] = v;
      d[j * 4 + 2] = Math.min(255, v + 30); // un peu de bleu : la teinte doit rester
      d[j * 4 + 3] = 255;
    }
  return { d, alpha };
}
const lum = (d: Uint8ClampedArray, x: number, y: number) => d[(y * W + x) * 4];

describe("défroissage sans IA", () => {
  it("atténue un pli doux", () => {
    const { d, alpha } = scene({ fold: true });
    const before = 100 - lum(d, 120, 120);
    unwrinkleRgba(d, W, H, alpha, 1);
    const after = Math.abs(100 - lum(d, 120, 120));
    expect(after).toBeLessThan(before * 0.5);
  });

  it("garde un logo net et contrasté", () => {
    const { d, alpha } = scene({ logo: true });
    unwrinkleRgba(d, W, H, alpha, 1);
    expect(lum(d, 65, 55)).toBeGreaterThan(200);
    expect(lum(d, 150, 150)).toBeLessThan(115);
  });

  it("ne touche ni au fond, ni à la teinte, ni à l'alpha", () => {
    const { d, alpha } = scene({ fold: true });
    unwrinkleRgba(d, W, H, alpha, 1);
    expect(lum(d, 2, 2)).toBe(230);
    const i = (120 * W + 120) * 4;
    expect(d[i + 2] - d[i]).toBe(30);
    expect(d[i + 3]).toBe(255);
  });

  it("force 0 : aucun changement", () => {
    const { d, alpha } = scene({ fold: true, logo: true });
    const before = d.slice();
    unwrinkleRgba(d, W, H, alpha, 0);
    expect(d).toEqual(before);
  });
});
