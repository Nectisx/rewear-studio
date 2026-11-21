import { connection } from "next/server";
import { storeGuard } from "@/lib/server/store/access";
import { advanceClock, clock, conversations, getArticle, getSettings, journal, listings, notifications, offers, patchStock, planning, tasks, vdb, vid } from "@/lib/server/vinted/db";
import { connectorFor } from "@/lib/server/vinted/connector";
import { applyOfferDecision, confirmTask, handleBuyerMessage, handleOffer, markShipped, planPublication, publishNow, resetSimulation, schedulePublications, snapshot, tick } from "@/lib/server/vinted/engine";
import { floorOf } from "@/lib/vinted/rules";
import { advanceRun, cancelRun, RunError, startRun } from "@/lib/server/vinted/runs";

const bad = (message: string, status = 400) => Response.json({ error: { code: "bad_request", message, retryable: false } }, { status });
const str = (v: unknown, max = 2000) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const amount = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 && v < 100_000 ? Math.round(v * 100) / 100 : null);

type Body = Record<string, unknown> & { type?: string };

/** Actions demandées depuis l'interface. Chaque action est notée au journal. */
export async function POST(req: Request) {
  await connection();
  const { blocked } = storeGuard(req);
  if (blocked) return blocked;
  let b: Body;
  try {
    b = (await req.json()) as Body;
  } catch {
    return bad("Requête illisible.");
  }
  const now = clock();
  const s = getSettings();
  const c = connectorFor(s.connector);
  try {
    switch (b.type) {
      case "publish": {
        const id = str(b.articleId, 80);
        if (!id || !getArticle(id)) return bad("Article introuvable.");
        if (listings.ofArticle(id).some((l) => l.status === "en_ligne")) return bad("Déjà en ligne.");
        publishNow(id, "vous", now);
        break;
      }
      case "unpublish": {
        const id = str(b.articleId, 80);
        const l = id ? listings.ofArticle(id).find((x) => x.status === "en_ligne") : null;
        if (!id || !l) return bad("Aucune annonce en ligne pour cet article.");
        // déjà demandé : pas de seconde tâche identique
        if (tasks.all().some((t) => t.status === "a_faire" && t.articleId === id && (t.kind === "retirer" || t.kind === "republier"))) return bad("Une republication ou un retrait est déjà en attente pour cet article (Tâches Vinted).");
        const done = c.unpublish(l, now);
        // relire l'annonce : le connecteur a pu y noter un retrait à envoyer (API officielle)
        if (done) listings.put({ ...(listings.get(l.id) ?? l), status: "retiree", endedAt: now });
        else
          tasks.put({
            id: vid("t"),
            at: now,
            kind: "retirer",
            articleId: id,
            title: `Retirer ${getArticle(id)?.stock?.ref ?? "l'article"} de Vinted`,
            detail: "Supprimez l'annonce sur vinted.fr, puis confirmez ici.",
            payload: { listingId: l.id },
            status: "a_faire",
          });
        if (done) patchStock(id, { stage: "atelier" }, now);
        journal(now, "vous", "Retrait de la vente", id, done ? "Annonce retirée." : "Tâche créée (mode assisté).");
        break;
      }
      case "run_start": {
        const kind = b.kind === "retirer" ? "retirer" : "republier";
        const ids = Array.isArray(b.articleIds) ? b.articleIds.filter((x): x is string => typeof x === "string") : [];
        try {
          const { skipped } = startRun(kind, ids, now);
          return Response.json({ ...snapshot(), skipped });
        } catch (e) {
          if (e instanceof RunError) return bad(e.message);
          throw e;
        }
      }
      case "run_cancel": {
        cancelRun(now);
        break;
      }
      case "run_item": {
        // article bloqué dans un lot : « C'est publié » (Ajouter cliqué, nouvelle annonce non détectée) ou « Passer »
        const id = str(b.articleId, 80) ?? "";
        try {
          if (b.step === "fait") advanceRun(id, "fait", { url: typeof b.url === "string" ? b.url : undefined, manual: true }, now);
          else advanceRun(id, "erreur", { error: "passé par vous" }, now);
        } catch (e) {
          if (e instanceof RunError) return bad(e.message);
          throw e;
        }
        break;
      }
      case "republish": {
        const id = str(b.articleId, 80);
        const l = id ? listings.ofArticle(id).find((x) => x.status === "en_ligne") : null;
        if (!id || !l) return bad("Aucune annonce en ligne pour cet article.");
        if (tasks.all().some((t) => t.status === "a_faire" && t.articleId === id && (t.kind === "retirer" || t.kind === "republier"))) return bad("Une republication ou un retrait est déjà en attente pour cet article (Tâches Vinted).");
        const round = listings.ofArticle(id).length;
        c.unpublish(l, now);
        publishNow(id, "vous", now, l.id, round);
        break;
      }
      case "publish_all": {
        if (!s.account.linked) return bad("Reliez d'abord un compte Vinted (ou le compte de démonstration).");
        const n = schedulePublications(s, now, "vous");
        if (!n) return bad("Aucun article « Prêt » à publier (titre, prix et photos validées).", 422);
        await tick();
        return Response.json({ ...snapshot(), planned: n });
      }
      case "plan_publish": {
        const id = str(b.articleId, 80);
        const at = typeof b.at === "number" && Number.isFinite(b.at) ? Math.round(b.at) : null;
        if (!id || at === null) return bad("Article et date obligatoires.");
        planPublication(id, at, now);
        break;
      }
      case "plan_cancel": {
        const p = planning.get(str(b.planId, 80) ?? "");
        if (!p || p.status !== "prevu") return bad("Action déjà faite ou annulée.");
        planning.put({ ...p, status: "annule", doneAt: now });
        journal(now, "vous", "Action planifiée annulée", p.articleId, p.kind);
        break;
      }
      case "send_reply": {
        const conv = conversations.get(str(b.conversationId, 80) ?? "");
        const text = str(b.text);
        if (!conv || !text) return bad("Message vide.");
        c.sendMessage(conv, text, now);
        conversations.putMessage({ id: vid("m"), conversationId: conv.id, at: now, sender: "vous", text, status: "envoye", origin: "vous" });
        conversations.put({ id: conv.id, articleIds: conv.articleIds, buyer: conv.buyer, createdAt: conv.createdAt, updatedAt: now });
        for (const m of conv.messages) if (m.status === "transmis") conversations.putMessage({ ...m, status: "recu" });
        journal(now, "vous", "Message envoyé", conv.articleIds[0], `À ${conv.buyer}${c.kind !== "simulateur" ? " (à envoyer sur vinted.fr)" : ""}.`);
        break;
      }
      case "approve_message": {
        const m = conversations.message(str(b.messageId, 80) ?? "");
        if (!m || m.status !== "a_valider") return bad("Message déjà traité.");
        const conv = conversations.get(m.conversationId)!;
        const text = str(b.text) ?? m.text;
        c.sendMessage(conv, text, now);
        conversations.putMessage({ ...m, text, status: "envoye", at: now, origin: text === m.text ? m.origin : "vous" });
        journal(now, "vous", "Réponse validée", conv.articleIds[0], `À ${conv.buyer}${text === m.text ? "" : " (modifiée)"}.`);
        break;
      }
      case "discard_message": {
        const m = conversations.message(str(b.messageId, 80) ?? "");
        if (!m || m.status !== "a_valider") return bad("Message déjà traité.");
        vdb().prepare("DELETE FROM v_messages WHERE id = ?").run(m.id);
        journal(now, "vous", "Réponse écartée", null, "Brouillon supprimé.");
        break;
      }
      case "offer_decide": {
        const o = offers.get(str(b.offerId, 80) ?? "");
        if (!o || o.status !== "en_attente") return bad("Offre déjà traitée.");
        const action = b.action === "accepter" || b.action === "refuser" || b.action === "contre_offre" ? b.action : null;
        if (!action) return bad("Décision inconnue.");
        const counter = action === "contre_offre" ? amount(b.amount) : null;
        if (action === "contre_offre" && counter === null) return bad("Montant de contre-offre illisible.");
        const arts = o.articleIds.map(getArticle).filter((a) => !!a);
        const floor = arts.reduce((n, a) => n + (floorOf(a!, s) ?? 0), 0);
        const price = action === "accepter" ? o.amount : counter;
        if (price !== null && floor && price < floor && b.force !== true)
          return Response.json({ error: { code: "below_floor", message: `Sous votre plancher (${floor.toFixed(2).replace(".", ",")} €). Confirmez pour forcer.`, retryable: false } }, { status: 409 });
        applyOfferDecision(c, o, action, counter, "vous", now);
        break;
      }
      case "mark_shipped": {
        markShipped(str(b.orderId, 80) ?? "", now);
        break;
      }
      case "task_done": {
        const t = tasks.get(str(b.taskId, 80) ?? "");
        if (!t || t.status !== "a_faire") return bad("Tâche déjà traitée.");
        if (t.kind === "retirer" && t.articleId) {
          const l = listings.get(String(t.payload.listingId ?? ""));
          if (l) listings.put({ ...l, status: "retiree", endedAt: now });
          patchStock(t.articleId, { stage: "atelier" }, now);
        }
        confirmTask(t, now);
        break;
      }
      case "task_cancel": {
        const t = tasks.get(str(b.taskId, 80) ?? "");
        if (!t || t.status !== "a_faire") return bad("Tâche déjà traitée.");
        tasks.put({ ...t, status: "annule" });
        journal(now, "vous", "Tâche annulée", t.articleId, t.title);
        break;
      }
      case "add_message": {
        const ids = Array.isArray(b.articleIds) ? b.articleIds.filter((x): x is string => typeof x === "string" && !!getArticle(x)) : [];
        const text = str(b.text);
        if (!ids.length || !text) return bad("Article et message obligatoires.");
        // en assisté, la réponse reste toujours à valider (le moteur ne peut rien envoyer sur vinted.fr)
        await handleBuyerMessage(c, s, ids, str(b.buyer, 60) ?? "acheteur", text, now);
        break;
      }
      case "add_offer": {
        const ids = Array.isArray(b.articleIds) ? b.articleIds.filter((x): x is string => typeof x === "string" && !!getArticle(x)) : [];
        const amt = amount(b.amount);
        if (!ids.length || amt === null) return bad("Article et montant obligatoires.");
        handleOffer(c, s, ids, str(b.buyer, 60) ?? "acheteur", amt, null, now);
        break;
      }
      case "advance": {
        if (s.connector !== "simulateur") return bad("Uniquement en mode simulateur.");
        const h = typeof b.hours === "number" && b.hours > 0 && b.hours <= 24 * 60 ? b.hours : 24;
        // pas à pas, pour que le simulateur et les règles réagissent heure par heure
        for (let i = 0; i < h; i++) {
          advanceClock(3_600_000);
          await tick();
        }
        journal(clock(), "vous", "Simulation avancée", null, `+${h} h.`);
        break;
      }
      case "reset_simulation": {
        const n = resetSimulation(now);
        return Response.json({ ...snapshot(), reset: n });
      }
      case "notifications_read": {
        for (const n of notifications.all()) if (!n.read) notifications.put({ ...n, read: true });
        break;
      }
      default:
        return bad("Action inconnue.");
    }
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Action impossible.", 422);
  }
  await tick();
  return Response.json(snapshot());
}

