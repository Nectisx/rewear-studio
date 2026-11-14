import { connection } from "next/server";
import { storeGuard } from "@/lib/server/store/access";
import { getSettings, journal, clock, saveSettings } from "@/lib/server/vinted/db";
import type { VintedSettings } from "@/lib/vinted/types";

const bad = (message: string) => Response.json({ error: { code: "bad_request", message, retryable: false } }, { status: 400 });
const num = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

/** Réglages du moteur (depuis le PC uniquement). */
export async function PUT(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  let b: VintedSettings;
  try {
    b = (await req.json()) as VintedSettings;
  } catch {
    return bad("Réglages illisibles.");
  }
  const cur = getSettings();
  const next: VintedSettings = {
    // le type de compte se change depuis « Compte Vinted » (route /api/vinted/account)
    connector: cur.connector,
    account: cur.account,
    autoPublish: !!b.autoPublish,
    republish: {
      enabled: !!b.republish?.enabled,
      afterDays: num(b.republish?.afterDays, 1, 365) ? Math.round(b.republish.afterDays) : cur.republish.afterDays,
      minViewsAfter7Days: num(b.republish?.minViewsAfter7Days, 0, 100000) ? Math.round(b.republish.minViewsAfter7Days) : cur.republish.minViewsAfter7Days,
      hours: Array.isArray(b.republish?.hours) ? [...new Set(b.republish.hours.filter((h) => Number.isInteger(h) && h >= 0 && h <= 23))].sort((x, y) => x - y) : cur.republish.hours,
      maxPerDay: num(b.republish?.maxPerDay, 1, 100) ? Math.round(b.republish.maxPerDay) : cur.republish.maxPerDay,
    },
    messaging: {
      mode: b.messaging?.mode === "auto" ? "auto" : "validation",
      shippingDelay: typeof b.messaging?.shippingDelay === "string" && b.messaging.shippingDelay.trim() ? b.messaging.shippingDelay.trim().slice(0, 60) : cur.messaging.shippingDelay,
      useClaude: !!b.messaging?.useClaude,
    },
    negotiation: {
      mode: b.negotiation?.mode === "auto" ? "auto" : "validation",
      minMargin: num(b.negotiation?.minMargin, 0, 10000) ? b.negotiation.minMargin : cur.negotiation.minMargin,
      floorPctWithoutPurchase: num(b.negotiation?.floorPctWithoutPurchase, 10, 100) ? b.negotiation.floorPctWithoutPurchase : cur.negotiation.floorPctWithoutPurchase,
      acceptDiscountPct: num(b.negotiation?.acceptDiscountPct, 0, 90) ? b.negotiation.acceptDiscountPct : cur.negotiation.acceptDiscountPct,
      lotDiscount2: num(b.negotiation?.lotDiscount2, 0, 90) ? b.negotiation.lotDiscount2 : cur.negotiation.lotDiscount2,
      lotDiscount3: num(b.negotiation?.lotDiscount3, 0, 90) ? b.negotiation.lotDiscount3 : cur.negotiation.lotDiscount3,
    },
    favorites: {
      enabled: !!b.favorites?.enabled,
      discountPct: num(b.favorites?.discountPct, 1, 90) ? b.favorites.discountPct : cur.favorites.discountPct,
      maxPerDay: num(b.favorites?.maxPerDay, 1, 200) ? Math.round(b.favorites.maxPerDay) : cur.favorites.maxPerDay,
    },
    spacingMinutes: num(b.spacingMinutes, 1, 24 * 60) ? Math.round(b.spacingMinutes) : cur.spacingMinutes,
    activeHours:
      Array.isArray(b.activeHours) && num(b.activeHours[0], 0, 23) && num(b.activeHours[1], 1, 24) && b.activeHours[0] < b.activeHours[1]
        ? [Math.round(b.activeHours[0]), Math.round(b.activeHours[1])]
        : cur.activeHours,
  };
  if (next.republish.hours.length === 0) return bad("Choisissez au moins une heure de republication.");
  saveSettings(next);
  journal(clock(), "vous", "Réglages modifiés", null, `Messagerie ${next.messaging.mode} ; négociation ${next.negotiation.mode} ; ${next.connector === "assiste" ? "tâches de publication" : "publication automatique"} ${next.autoPublish ? "oui" : "non"} ; ${next.connector === "assiste" ? "tâches de republication" : "republication"} ${next.republish.enabled ? "oui" : "non"} ; relance des favoris ${next.favorites.enabled ? "oui" : "non"}.`);
  return Response.json(next);
}
