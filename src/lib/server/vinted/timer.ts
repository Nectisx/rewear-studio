import "server-only";
import { tick } from "./engine";

const g = globalThis as unknown as { __rewearEngineTimer?: ReturnType<typeof setInterval> };

export function startEngineTimer() {
  if (g.__rewearEngineTimer) return;
  g.__rewearEngineTimer = setInterval(() => {
    tick().catch((e) => console.error("[rewear] moteur Vinted", e));
  }, 60_000);
  g.__rewearEngineTimer.unref?.();
}
