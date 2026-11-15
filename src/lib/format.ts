/**
 * Montant en euros pour les textes (messages aux acheteurs, journal) : « 17 € », « 12,50 € ».
 * Pour l'affichage d'un prix pouvant être vide dans l'interface, voir `euros` dans stock.ts.
 */
export const eur = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`;
