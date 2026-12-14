import { describe, expect, it } from "vitest";
import { joursOuvresRestants, shipDeadline } from "@/lib/shipping";

const t = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const day = (ms: number) => new Date(ms).toDateString();

describe("délai d'envoi Vinted", () => {
  it("5 jours ouvrés, week-end sauté", () => {
    // vendu le jeudi 10 décembre 2026 → vendredi 11, lundi 14, mardi 15, mercredi 16, jeudi 17
    expect(day(shipDeadline(t(2026, 12, 10)))).toBe(day(t(2026, 12, 17)));
  });

  it("Noël et le jour de l'An ne comptent pas", () => {
    // mercredi 23 déc. → 24, (25 férié), 28, 29, 30, 31
    expect(day(shipDeadline(t(2026, 12, 23)))).toBe(day(t(2026, 12, 31)));
  });

  it("prolongation : jours ouvrés en plus", () => {
    expect(day(shipDeadline(t(2026, 12, 10), 2))).toBe(day(t(2026, 12, 21)));
  });

  it("jours restants : 0 le jour même, négatif une fois dépassé", () => {
    const dl = shipDeadline(t(2026, 12, 10));
    expect(joursOuvresRestants(dl, t(2026, 12, 14, 9))).toBe(3);
    expect(joursOuvresRestants(dl, t(2026, 12, 17, 20))).toBe(0);
    expect(joursOuvresRestants(dl, t(2026, 12, 18, 9))).toBe(-1);
  });
});
