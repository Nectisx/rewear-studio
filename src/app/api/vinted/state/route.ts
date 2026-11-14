import { connection } from "next/server";
import { storeGuard } from "@/lib/server/store/access";
import { ordersForManualSales, snapshot, tick } from "@/lib/server/vinted/engine";

/** Fait avancer le moteur puis renvoie l'état complet (annonces, messages, offres, ventes, tâches, journal…). */
export async function GET(req: Request) {
  await connection();
  const { blocked } = storeGuard(req);
  if (blocked) return blocked;
  try {
    await tick();
    ordersForManualSales();
  } catch (e) {
    console.error("[rewear] moteur Vinted", e);
  }
  return Response.json(snapshot(), { headers: { "Cache-Control": "no-store" } });
}
