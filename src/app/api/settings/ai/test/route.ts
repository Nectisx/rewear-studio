import { connection } from "next/server";
import { storeGuard } from "@/lib/server/store/access";
import { getConfig } from "@/lib/server/config";
import { cfCheck } from "@/lib/server/segment/cloudflare";

/**
 * Vérifie la clé Claude en listant les modèles (requête gratuite, aucun texte n'est généré).
 * ?service=cloudflare : vérifie le compte et le jeton Cloudflare de la même façon (aucune image générée).
 * La clé FAL n'a pas de vérification gratuite : elle est contrôlée au premier repassage.
 */
export async function POST(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  const cfg = getConfig();
  if (new URL(req.url).searchParams.get("service") === "cloudflare") {
    if (!cfg.cloudflare) return Response.json({ ok: false, message: "Aucun compte Cloudflare enregistré." });
    return Response.json(await cfCheck(cfg.cloudflare));
  }
  if (!cfg.anthropic) return Response.json({ ok: false, message: "Aucune clé Claude enregistrée." });
  const base = (cfg.anthropic.baseURL ?? "https://api.anthropic.com").replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/v1/models?limit=20`, {
      headers: { "x-api-key": cfg.anthropic.apiKey, "anthropic-version": "2023-06-01" },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    if (res.status === 401 || res.status === 403) return Response.json({ ok: false, message: "Clé refusée par Anthropic (invalide ou désactivée)." });
    if (!res.ok) return Response.json({ ok: false, message: `Anthropic répond ${res.status}. Réessayez dans un instant.` });
    const j = (await res.json().catch(() => null)) as { data?: { id: string }[] } | null;
    const ids = (j?.data ?? []).map((m) => m.id);
    const wanted = [cfg.anthropic.analysisModel, cfg.anthropic.writingModel];
    const missing = ids.length ? wanted.filter((m) => !ids.includes(m)) : [];
    return Response.json({
      ok: true,
      message: missing.length ? `Clé valide. Modèle introuvable pour ce compte : ${missing.join(", ")}.` : "Clé valide : Claude est prêt.",
      models: ids.slice(0, 20),
    });
  } catch {
    return Response.json({ ok: false, message: "Anthropic injoignable depuis ce PC (connexion Internet ?)." });
  }
}
