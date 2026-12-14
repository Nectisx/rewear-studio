import { isJourOuvre } from "./compta";

/** Jours ouvrés laissés par Vinted pour envoyer un colis après la vente. */
const SHIP_DAYS = 5;

/** Ajoute des jours ouvrés (hors week-end et jours fériés) et renvoie la fin de la journée limite. */
function addJoursOuvres(from: number, days: number): number {
  const d = new Date(from);
  let cur = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  let left = days;
  while (left > 0) {
    cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1);
    if (isJourOuvre(cur)) left--;
  }
  return new Date(cur.getFullYear(), cur.getMonth(), cur.getDate(), 23, 59, 59).getTime();
}

/** Date limite d'envoi d'une commande, prolongation comprise. */
export function shipDeadline(orderAt: number, extraDays = 0): number {
  return addJoursOuvres(orderAt, SHIP_DAYS + extraDays);
}

/** Jours ouvrés restants avant la limite (0 : c'est aujourd'hui ; négatif : dépassée). */
export function joursOuvresRestants(deadline: number, now: number): number {
  const end = new Date(deadline);
  const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
  const d = new Date(now);
  let cur = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (cur.getTime() > endDay) {
    let n = 0;
    while (cur.getTime() > endDay) {
      cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() - 1);
      if (isJourOuvre(cur)) n--;
    }
    return Math.min(-1, n);
  }
  let n = 0;
  while (cur.getTime() < endDay) {
    cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1);
    if (isJourOuvre(cur)) n++;
  }
  return n;
}
