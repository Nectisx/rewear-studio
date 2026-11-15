import "server-only";
import { tick } from "./engine";
import { maybeAutoBackup } from "../backup";
import { purgeOldConversations } from "./db";

const g = globalThis as unknown as { __rewearEngineTimer?: ReturnType<typeof setInterval> };

/** Toutes les minutes : moteur Vinted (planning, simulateur, rappels), sauvegarde quotidienne du stock, effacement des vieilles conversations. */
export function startEngineTimer() {
  if (g.__rewearEngineTimer) return;
  g.__rewearEngineTimer = setInterval(() => {
    tick().catch((e) => console.error("[rewear] moteur Vinted", e));
    try {
      maybeAutoBackup();
    } catch (e) {
      console.error("[rewear] sauvegarde", e);
    }
    try {
      purgeOldConversations();
    } catch (e) {
      console.error("[rewear] conservation des conversations", e);
    }
  }, 60_000);
  g.__rewearEngineTimer.unref?.();
}
