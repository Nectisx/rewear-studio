import { BadgeEuro, FilePen, Globe, ListTodo, PackageCheck, Truck } from "lucide-react";
import type { Lifecycle } from "./stock";

/**
 * Statuts d'un article : un seul modèle, avec libellé, adresse, couleurs et icône.
 * Barre latérale, tableau de bord, Stock, fiche article et badges lisent tous ce fichier.
 *
 * « À compléter » (anciennement « À vérifier ») : l'article a été travaillé, mais il manque quelque chose
 * pour le publier (état, photos à valider, texte…) ; la raison est toujours affichée à côté.
 */
export interface StatusInfo {
  label: string;
  /** Valeur dans l'adresse de la page Stock (?statut=…). */
  slug: string;
  /** Ce que veut dire ce statut, en une phrase. */
  hint: string;
  icon: typeof Globe;
  /** Badge : bordure, fond, texte. */
  badge: string;
  /** Pastille d'icône (tuiles, étapes). */
  dot: string;
}

export const STATUSES: Record<Lifecycle, StatusInfo> = {
  brouillon: {
    label: "Brouillon",
    slug: "brouillon",
    hint: "Photos importées, rien de traité encore.",
    icon: FilePen,
    badge: "border-white/10 bg-white/[0.05] text-fg-muted",
    dot: "bg-white/[0.07] text-fg-muted",
  },
  a_verifier: {
    label: "À compléter",
    slug: "a-completer",
    hint: "Il manque quelque chose pour publier : la raison est indiquée sur l'article.",
    icon: ListTodo,
    badge: "border-amber-200/25 bg-amber-200/[0.09] text-amber-100",
    dot: "bg-amber-300/15 text-amber-200",
  },
  pret: {
    label: "Prêt",
    slug: "pret",
    hint: "Fiche complète : il reste à publier.",
    icon: PackageCheck,
    badge: "border-emerald-200/25 bg-emerald-300/[0.1] text-emerald-100",
    dot: "bg-primary/15 text-primary",
  },
  en_ligne: {
    label: "En ligne",
    slug: "en-ligne",
    hint: "Annonce publiée sur Vinted.",
    icon: Globe,
    badge: "border-sky-200/25 bg-sky-300/[0.1] text-sky-100",
    dot: "bg-sky-400/15 text-sky-300",
  },
  vendu: {
    label: "Vendu",
    slug: "vendu",
    hint: "Vendu, colis à envoyer.",
    icon: BadgeEuro,
    badge: "border-violet-200/25 bg-violet-300/[0.1] text-violet-100",
    dot: "bg-violet-400/15 text-violet-300",
  },
  expedie: {
    label: "Expédié",
    slug: "expedie",
    hint: "Colis envoyé.",
    icon: Truck,
    badge: "border-white/15 bg-white/[0.06] text-fg-muted",
    dot: "bg-white/[0.07] text-fg-muted",
  },
};

/** Statut d'après la valeur de l'adresse (« a-verifier » de l'ancienne adresse est encore compris). */
export function statusFromSlug(slug: string | null): Lifecycle | null {
  if (!slug) return null;
  if (slug === "a-verifier") return "a_verifier";
  const hit = (Object.entries(STATUSES) as [Lifecycle, StatusInfo][]).find(([, s]) => s.slug === slug);
  return hit ? hit[0] : null;
}
