/**
 * Au démarrage du serveur : le moteur Vinted passe toutes les minutes (planning, simulateur, rappels),
 * même quand aucun navigateur n'est ouvert. Inactif si le stock reste dans le navigateur.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if ((process.env.REWEAR_STORAGE ?? "").trim().toLowerCase() === "navigateur") return;
  const { startEngineTimer } = await import("./lib/server/vinted/timer");
  startEngineTimer();
}
