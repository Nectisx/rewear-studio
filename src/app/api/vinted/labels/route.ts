import { connection } from "next/server";
import { strToU8, zipSync } from "fflate";
import { storeGuard } from "@/lib/server/store/access";
import { clock, getArticle, getSettings, orders } from "@/lib/server/vinted/db";
import { tokenFor } from "@/lib/server/vinted/official";
import { getShipmentLabel, VpiError } from "@/lib/server/vinted/vpi";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const refsOf = (ids: string[]) => ids.map((id) => getArticle(id)?.stock?.ref ?? "?").join(", ");

/**
 * Tous les bordereaux des colis à expédier, d'un coup.
 * - API officielle : un ZIP des PDF de Vinted (un fichier par commande, nommé avec la référence de l'article).
 * - Simulateur : une seule page à imprimer, un bordereau fictif par feuille.
 * Le mode assisté n'a pas de bordereau ici : ils se téléchargent sur vinted.fr.
 */
export async function GET(req: Request) {
  await connection();
  const { blocked } = storeGuard(req);
  if (blocked) return blocked;
  const todo = orders
    .all()
    .filter((o) => o.status === "a_expedier" && o.labelCode)
    .sort((x, y) => x.at - y.at);
  if (!todo.length) return new Response("Aucun bordereau à télécharger.", { status: 404 });

  const remote = todo.filter((o) => o.remoteId);
  if (remote.length) {
    const s = getSettings();
    const token = tokenFor(s.account.environment);
    if (!token) return new Response("Aucun jeton Vinted Pro enregistré.", { status: 409 });
    const files: Record<string, Uint8Array> = {};
    const errors: string[] = [];
    // un par un : l'API a ses limites de débit
    for (const o of remote) {
      const name = `bordereau-${refsOf(o.articleIds).replace(/[^A-Za-z0-9-]+/g, "_")}-${o.remoteId}.pdf`;
      try {
        files[name] = new Uint8Array(await getShipmentLabel(s.account.environment, token, o.remoteId!));
      } catch (e) {
        errors.push(`${refsOf(o.articleIds)} (commande ${o.remoteId}) : ${e instanceof VpiError ? e.message : "bordereau indisponible pour le moment"}`);
      }
    }
    if (!Object.keys(files).length) return new Response(`Aucun bordereau récupéré.\n${errors.join("\n")}`, { status: 502 });
    if (errors.length) files["a-reessayer.txt"] = strToU8(`Bordereaux non récupérés :\n${errors.join("\n")}\n`);
    const day = new Date(clock()).toISOString().slice(0, 10);
    return new Response(zipSync(files, { level: 0 }) as unknown as BodyInit, {
      headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="bordereaux-${day}.zip"`, "Cache-Control": "no-store" },
    });
  }

  const pages = todo
    .map(
      (o) => `<section><p class="warn">Bordereau <strong>fictif</strong> du simulateur : il ne permet pas d'envoyer un vrai colis.</p>
<h1>Bordereau d'envoi</h1><div class="code">${esc(o.labelCode!)}</div>
<p>Destinataire : ${esc(o.buyer)}<br>Articles : ${esc(refsOf(o.articleIds))}<br>Montant : ${o.price.toFixed(2).replace(".", ",")} €</p></section>`,
    )
    .join("\n");
  const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>${todo.length} bordereaux à imprimer</title>
<style>body{font-family:system-ui,sans-serif;margin:24px}.tip{max-width:520px;margin:0 auto 16px;color:#555;font-size:14px}section{max-width:520px;margin:0 auto 24px;padding:24px;border:2px dashed #888;break-after:page}section:last-child{break-after:auto}h1{font-size:18px}.code{font:700 28px/1.2 ui-monospace,monospace;letter-spacing:2px;margin:16px 0}.warn{background:#fff3cd;padding:8px 12px;border-radius:6px}@media print{.tip{display:none}body{margin:0}}</style>
<p class="tip">${todo.length} bordereau${todo.length > 1 ? "x" : ""} à expédier, un par feuille. Imprimez cette page (Ctrl + P).</p>
${pages}</html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
