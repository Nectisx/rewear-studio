import "server-only";

/**
 * Accès depuis le Wi-Fi (téléphone relié). C'est server.mjs qui ouvre ou ferme l'écoute réseau ;
 * il expose ces fonctions dans le même processus. Sans server.mjs (développement), rien n'est piloté.
 */
export interface NetStatus {
  /** L'app pilote l'écoute réseau (false si une adresse est imposée au lancement). */
  managed: boolean;
  /** L'app est joignable depuis le Wi-Fi en ce moment. */
  lan: boolean;
  wanted: boolean;
  /** Réglage imposé par REWEAR_LAN (« on », « off ») ou par une adresse de lancement. */
  forced: "on" | "off" | "adresse" | null;
  addresses: string[];
}

type Net = { status(): NetStatus; setLan(on: boolean): NetStatus };
const net = () => (globalThis as unknown as { __rewearNet?: Net }).__rewearNet;

export function networkStatus(): NetStatus | null {
  return net()?.status() ?? null;
}

export function setLanAccess(on: boolean): NetStatus | null {
  return net()?.setLan(on) ?? null;
}
