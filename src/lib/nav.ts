/**
 * Pages de l'app : un seul endroit pour les libellés, les adresses et la place dans la navigation.
 * Barre latérale, titres de page, fil d'Ariane, titres d'onglet et palette Ctrl+K lisent tous ce fichier,
 * pour que « Publier » s'appelle « Publier » partout.
 */

export type NavKey =
  | "dashboard"
  | "ajouter"
  | "stock"
  | "revue"
  | "studio"
  | "vinted-accueil"
  | "vinted-poster"
  | "vinted-republier"
  | "vinted-messages"
  | "vinted-offres"
  | "vinted-notifications"
  | "vinted-ventes"
  | "comptabilite"
  | "vinted-planning"
  | "vinted-journal"
  | "vinted-reglages"
  | "vinted-compte"
  | "reglages"
  | "reglages-annonces";

export type NavSection = "preparer" | "vendre" | "reglages";

export const SECTION_LABELS: Record<NavSection, string> = {
  preparer: "Préparer",
  vendre: "Vendre sur Vinted",
  reglages: "Réglages",
};

export interface PageInfo {
  label: string;
  href: string;
  section?: NavSection;
  /** Entrée de la barre latérale allumée quand on est sur cette page. */
  navAs?: NavKey;
  /** Phrase d'une ligne sous le titre. */
  subtitle?: string;
}

export const PAGES: Record<NavKey, PageInfo> = {
  dashboard: { label: "Accueil", href: "/", subtitle: "Ce qu'il y a à faire maintenant, du stock à l'expédition." },
  ajouter: { label: "Ajouter des articles", href: "/ajouter", section: "preparer", subtitle: "Un article, tout un dossier de photos, ou depuis votre téléphone." },
  stock: { label: "Stock", href: "/stock", section: "preparer", subtitle: "Tous vos articles, de l'atelier à l'expédition." },
  revue: { label: "Revue rapide", href: "/revue", section: "preparer", navAs: "stock", subtitle: "Confirmez au clavier ce qui manque pour finir vos fiches." },
  studio: { label: "Article", href: "/stock", section: "preparer", navAs: "stock" },
  "vinted-accueil": { label: "Tâches Vinted", href: "/vinted", section: "vendre", navAs: "dashboard", subtitle: "Ce que l'app vous a préparé, à faire vous-même sur vinted.fr." },
  "vinted-poster": { label: "Publier", href: "/vinted/poster", section: "vendre", subtitle: "Vos articles prêts, programmés et en ligne." },
  "vinted-republier": { label: "Republier", href: "/vinted/republier", section: "vendre", subtitle: "Cochez, choisissez, lancez : l'extension fait le reste dans votre onglet Vinted." },
  "vinted-messages": { label: "Messages et offres", href: "/vinted/messages", section: "vendre", subtitle: "Réponses proposées à partir de vos fiches." },
  "vinted-offres": { label: "Messages et offres", href: "/vinted/offres", section: "vendre", navAs: "vinted-messages", subtitle: "Offres reçues, avec un conseil selon votre prix plancher." },
  "vinted-notifications": { label: "Notifications", href: "/vinted/notifications", section: "vendre", navAs: "dashboard" },
  "vinted-ventes": { label: "Ventes et expéditions", href: "/vinted/ventes", section: "vendre", subtitle: "Commandes, bordereaux et colis à envoyer." },
  comptabilite: { label: "Comptabilité", href: "/comptabilite", section: "vendre", subtitle: "Montant à déclarer à l'Urssaf, échéance et registres pour ton comptable." },
  "vinted-planning": { label: "Planning", href: "/vinted/planning", section: "vendre", navAs: "vinted-poster", subtitle: "Publications et republications à venir." },
  "vinted-journal": { label: "Historique", href: "/vinted/journal", subtitle: "Tout ce qui s'est passé, par vous ou par l'app." },
  "vinted-reglages": { label: "Règles Vinted", href: "/vinted/reglages", section: "reglages", navAs: "reglages", subtitle: "Messagerie, négociation, publication et republication." },
  "vinted-compte": { label: "Compte Vinted", href: "/vinted/compte", section: "reglages", navAs: "reglages", subtitle: "Type de compte, connexion et options de publication." },
  reglages: { label: "IA et services", href: "/reglages", section: "reglages", subtitle: "Clés des services, extension Chrome et vos données." },
  "reglages-annonces": { label: "Annonces", href: "/reglages/annonces", section: "reglages", navAs: "reglages", subtitle: "Préréglages de photos, bio de profil et blocs de description." },
};

/** Sous-pages de Réglages, dans l'ordre de la navigation locale. */
export const SETTINGS_PAGES: NavKey[] = ["reglages", "vinted-compte", "vinted-reglages", "reglages-annonces"];

/** Fil d'Ariane d'une page : section, puis la page. */
export function crumbsFor(key: NavKey): Crumb[] {
  const p = PAGES[key];
  if (key === "dashboard") return [{ label: p.label }];
  if (p.section === "reglages") return [{ label: "Réglages", href: "/reglages" }, { label: p.label }];
  if (p.section) return [{ label: SECTION_LABELS[p.section] }, { label: p.label }];
  return [{ label: p.label }];
}

export interface Crumb {
  label: string;
  href?: string;
}

export const pageTitle = (key: NavKey) => `${PAGES[key].label} · REWEAR STUDIO`;
