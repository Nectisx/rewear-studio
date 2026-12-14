import { describe, expect, it } from "vitest";
import { bucketFor, revenueSeries } from "@/lib/revenue-series";

const t = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();

describe("courbe du chiffre d'affaires", () => {
  it("7 jours : un point par jour, jours sans vente à 0, dernier jour partiel", () => {
    const s = revenueSeries([{ date: t(2026, 12, 10), amount: 10 }, { date: t(2026, 12, 10, 18), amount: 5.5 }, { date: t(2026, 11, 1), amount: 99 }], t(2026, 12, 7, 20), t(2026, 12, 14, 20));
    expect(s).toHaveLength(8);
    expect(s.find((p) => p.label === "10 déc.")!.value).toBe(15.5);
    expect(s.filter((p) => p.value > 0)).toHaveLength(1);
    expect(s.at(-1)!.partial).toBe(true);
    expect(s[0].partial).toBe(false);
  });

  it("30 jours : regroupé par semaine, total identique aux ventes de la période", () => {
    expect(bucketFor(t(2026, 11, 14), t(2026, 12, 14))).toBe("semaine");
    const sales = [{ date: t(2026, 11, 14, 22), amount: 7 }, { date: t(2026, 12, 2), amount: 3 }, { date: t(2026, 11, 14, 8), amount: 50 }];
    const s = revenueSeries(sales, t(2026, 11, 14, 20), t(2026, 12, 14, 20));
    expect(s.reduce((n, p) => n + p.value, 0)).toBe(10);
  });

  it("12 mois : regroupé par mois", () => {
    expect(bucketFor(t(2026, 1, 1), t(2026, 12, 14))).toBe("mois");
    const s = revenueSeries([{ date: t(2026, 3, 9), amount: 20 }], t(2026, 1, 1), t(2026, 12, 14));
    expect(s).toHaveLength(12);
    expect(s[2]).toMatchObject({ label: "mars 26", value: 20 });
  });

  it("90 jours : par semaine, à partir du lundi", () => {
    const s = revenueSeries([], t(2026, 9, 16), t(2026, 12, 14), "semaine");
    expect(new Date(s[0].start).getDay()).toBe(1);
  });
});
