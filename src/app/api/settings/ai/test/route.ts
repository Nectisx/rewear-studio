import { connection } from "next/server";
import { storeGuard } from "@/lib/server/store/access";
import { getConfig } from "@/lib/server/config";
import { cfCheck } from "@/lib/server/segment/cloudflare";
import { geminiFetch } from "@/lib/server/gemini";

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
  if (new URL(req.url).searchParams.get("service") === "gemini") {
    if (!cfg.gemini) return Response.json({ ok: false, message: "Aucune clé Gemini enregistrée." });
    try {
      // liste des modèles : gratuit, rien n'est généré
      const res = await geminiFetch(cfg.gemini.apiKey, "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", { signal: AbortSignal.timeout(15_000), cache: "no-store" });
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        const why = ((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? "";
        return Response.json({ ok: false, message: `Clé refusée par Google${why ? ` : ${why.slice(0, 160)}` : ""}. Recréez-la dans Google AI Studio (Get API key › Create API key).` });
      }
      if (!res.ok) return Response.json({ ok: false, message: `Google répond ${res.status}. Réessayez dans un instant.` });
      const j = (await res.json().catch(() => null)) as { models?: { name: string }[] } | null;
      const ids = (j?.models ?? []).map((m) => m.name.replace(/^models\//, ""));
      const has = !ids.length || ids.includes(cfg.gemini.model);
      return Response.json({ ok: true, message: has ? `Clé valide : ${cfg.gemini.model} est prêt (gratuit).` : `Clé valide, mais le modèle ${cfg.gemini.model} est introuvable.` });
    } catch {
      return Response.json({ ok: false, message: "Google injoignable depuis ce PC (connexion Internet ?)." });
    }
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
