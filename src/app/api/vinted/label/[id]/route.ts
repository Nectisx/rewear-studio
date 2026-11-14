import { connection } from "next/server";
import { storeGuard } from "@/lib/server/store/access";
import { getArticle, getSettings, orders } from "@/lib/server/vinted/db";
import { tokenFor } from "@/lib/server/vinted/official";
import { getShipmentLabel, VpiError } from "@/lib/server/vinted/vpi";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Bordereau d'envoi : celui de Vinted (API officielle, PDF) ou celui du simulateur (factice, clairement marqué). */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  const { blocked } = storeGuard(req);
  if (blocked) return blocked;
  const o = orders.get((await ctx.params).id);
  if (!o?.labelCode) return new Response("Bordereau introuvable.", { status: 404 });
  if (o.remoteId) {
    const s = getSettings();
    const token = tokenFor(s.account.environment);
    if (!token) return new Response("Aucun jeton Vinted Pro enregistré.", { status: 409 });
    try {
      const pdf = await getShipmentLabel(s.account.environment, token, o.remoteId);
      return new Response(pdf, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="bordereau-${o.remoteId}.pdf"`, "Cache-Control": "no-store" } });
    } catch (e) {
      return new Response(e instanceof VpiError ? e.message : "Bordereau indisponible pour le moment.", { status: 502 });
    }
  }
  const refs = o.articleIds.map((id) => getArticle(id)?.stock?.ref ?? "?").join(", ");
  const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Bordereau ${esc(o.labelCode)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:520px;margin:40px auto;padding:24px;border:2px dashed #888}h1{font-size:18px}.code{font:700 28px/1.2 ui-monospace,monospace;letter-spacing:2px;margin:16px 0}.warn{background:#fff3cd;padding:8px 12px;border-radius:6px}</style>
<p class="warn">Bordereau <strong>fictif</strong> du simulateur : il ne permet pas d'envoyer un vrai colis.</p>
<h1>Bordereau d'envoi</h1><div class="code">${esc(o.labelCode)}</div>
<p>Destinataire : ${esc(o.buyer)}<br>Articles : ${esc(refs)}<br>Montant : ${o.price.toFixed(2).replace(".", ",")} €</p></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
