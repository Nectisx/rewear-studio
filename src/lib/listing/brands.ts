import { foldText } from "../stock";

/**
 * Marques courantes en seconde main, pour repérer une faute de frappe (« Reebock » → « Reebok »).
 * Simple aide à la saisie : une marque absente de la liste n'est jamais refusée, et rien n'est corrigé sans clic.
 */
export const KNOWN_BRANDS = [
  "Adidas", "Nike", "Reebok", "Puma", "Asics", "New Balance", "Converse", "Vans", "Fila", "Kappa", "Champion", "Ellesse", "Umbro", "Lacoste", "Le Coq Sportif",
  "Levi's", "Lee", "Wrangler", "Diesel", "Carhartt", "Dickies", "Timberland", "The North Face", "Columbia", "Patagonia", "Quechua", "Decathlon", "Kalenji", "Domyos",
  "Zara", "H&M", "Mango", "Bershka", "Pull&Bear", "Stradivarius", "Uniqlo", "Primark", "Kiabi", "Jules", "Celio", "Jennyfer", "Pimkie", "Promod", "Camaïeu", "Etam",
  "Shein", "Asos", "Boohoo", "Jack & Jones", "Only", "Vero Moda", "Tommy Hilfiger", "Calvin Klein", "Ralph Lauren", "Guess", "Hugo Boss", "Armani", "Gant", "Superdry",
  "Abercrombie & Fitch", "Hollister", "Gap", "Petit Bateau", "Sergent Major", "Okaïdi", "Tape à l'œil", "Vertbaudet", "Du Pareil au Même", "Catimini", "Jacadi",
  "Maje", "Sandro", "The Kooples", "Sézane", "Ba&sh", "Claudie Pierlot", "Comptoir des Cotonniers", "Kookaï", "Morgan", "Naf Naf", "Desigual", "Bonobo", "Cache Cache",
  "Dr. Martens", "Birkenstock", "Crocs", "Ugg", "Clarks", "Geox", "Eram", "Minelli", "Bocage", "Skechers", "Under Armour", "Jordan", "Stone Island", "Stüssy", "Supreme",
  "Napapijri", "Schott", "Ellesse", "Sergio Tacchini", "Lonsdale", "Hummel", "Salomon", "Arc'teryx", "Fjällräven", "Eastpak", "Herschel", "Longchamp", "Michael Kors",
];

function distance(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

/** Marque connue très proche de la saisie (une ou deux lettres d'écart), ou null si la saisie est déjà connue ou trop différente. */
export function brandSuggestion(input: string): string | null {
  const x = foldText(input);
  if (x.length < 4) return null;
  let best: string | null = null;
  let bestD = 3;
  for (const b of KNOWN_BRANDS) {
    const y = foldText(b);
    if (x === y) return null;
    const d = distance(x, y);
    if (d < bestD && d <= (y.length >= 7 ? 2 : 1)) {
      best = b;
      bestD = d;
    }
  }
  return best;
}

/** Deux marques sont-elles la même, à une faute de frappe près ? */
export function sameBrand(a: string, b: string) {
  const x = foldText(a);
  const y = foldText(b);
  if (!x || !y) return false;
  return x === y || foldText(brandSuggestion(a) ?? a) === foldText(brandSuggestion(b) ?? b) || distance(x, y) <= 1;
}
