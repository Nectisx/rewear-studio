import { connection } from "next/server";
import { storeGuard } from "@/lib/server/store/access";
import { getOntology } from "@/lib/server/vinted/official";

/** Référentiel Vinted mis en cache (catégories, tailles, états, colis) pour l'onglet « Poster ». */
export async function GET(req: Request) {
  await connection();
  const { blocked } = storeGuard(req);
  if (blocked) return blocked;
  return Response.json({ ontology: getOntology() }, { headers: { "Cache-Control": "no-store" } });
}
