/** Types partagés entre le moteur Vinted (serveur du PC) et l'interface. */

/**
 * simulateur : compte de démonstration (acheteurs fictifs) ;
 * assiste : vrai compte Vinted sans automatisation (vous faites les actions sur vinted.fr) ;
 * officiel : API Vinted Pro Integrations (comptes Pro autorisés par Vinted).
 */
export type ConnectorKind = "simulateur" | "assiste" | "officiel";

export interface VintedAccount {
  /** false : l'espace Vinted affiche l'écran « Relier mon compte ». */
  linked: boolean;
  /** Nom affiché (boutique, pseudo). */
  name: string;
  /** API officielle : environnement de test (sandbox) ou réel. */
  environment: "sandbox" | "production";
  /** API officielle : adresse publique (https) par laquelle Vinted télécharge les photos. */
  publicUrl: string;
  /** API officielle : créer les annonces en brouillon sur Vinted. */
  asDraft: boolean;
  linkedAt: number | null;
}

const DEFAULT_ACCOUNT: VintedAccount = { linked: false, name: "", environment: "sandbox", publicUrl: "", asDraft: false, linkedAt: null };

export interface VintedSettings {
  connector: ConnectorKind;
  account: VintedAccount;
  /** Publier automatiquement les articles « Prêt » (en simulateur ; en assisté : une tâche à faire est créée). */
  autoPublish: boolean;
  republish: {
    enabled: boolean;
    /** Republier après ce nombre de jours sans vente. */
    afterDays: number;
    /** … ou plus tôt si l'annonce a moins de ce nombre de vues après 7 jours. */
    minViewsAfter7Days: number;
    /** Heures choisies pour republier (0–23). */
    hours: number[];
    maxPerDay: number;
  };
  messaging: {
    /** auto : la réponse part seule ; validation : elle attend votre accord. */
    mode: "auto" | "validation";
    /** Délai d'envoi annoncé aux acheteurs. */
    shippingDelay: string;
    /** Rédiger les réponses avec Claude (payant, ≈ 0,001 $ par message) plutôt qu'avec des modèles. */
    useClaude: boolean;
  };
  negotiation: {
    mode: "auto" | "validation";
    /** Marge minimale au-dessus du prix d'achat (plancher). */
    minMargin: number;
    /** Sans prix d'achat : plancher = ce pourcentage du prix demandé. */
    floorPctWithoutPurchase: number;
    /** Accepter sans discuter jusqu'à cette remise (en %) sur le prix demandé, si le plancher est respecté. */
    acceptDiscountPct: number;
    /** Remise pour un lot : 2 articles, 3 articles et plus (en %). */
    lotDiscount2: number;
    lotDiscount3: number;
  };
  /** Relance des favoris : proposer un prix à ceux qui ont mis un article en favori. */
  favorites: {
    enabled: boolean;
    /** Remise proposée sur le prix demandé (en %), jamais sous le plancher. */
    discountPct: number;
    maxPerDay: number;
  };
  /** Écart minimal entre deux actions planifiées, en minutes (plus une variation aléatoire). */
  spacingMinutes: number;
  /** Plage horaire autorisée pour les actions planifiées. */
  activeHours: [number, number];
}

export const DEFAULT_SETTINGS: VintedSettings = {
  connector: "simulateur",
  account: DEFAULT_ACCOUNT,
  autoPublish: false,
  republish: { enabled: false, afterDays: 21, minViewsAfter7Days: 20, hours: [18, 19, 20], maxPerDay: 5 },
  messaging: { mode: "validation", shippingDelay: "sous 2 jours ouvrés", useClaude: false },
  negotiation: { mode: "validation", minMargin: 3, floorPctWithoutPurchase: 70, acceptDiscountPct: 10, lotDiscount2: 10, lotDiscount3: 15 },
  // au plus 4 par jour : les conditions de Vinted visent les messages identiques envoyés à 5 personnes ou plus
  favorites: { enabled: false, discountPct: 10, maxPerDay: 4 },
  spacingMinutes: 12,
  activeHours: [9, 22],
};

export interface Listing {
  id: string;
  articleId: string;
  status: "en_ligne" | "retiree" | "vendue";
  title: string;
  price: number;
  photoOrder: string[];
  publishedAt: number;
  endedAt: number | null;
  views: number;
  favorites: number;
  republishOf: string | null;
  manual: boolean;
  /** Mode assisté : nombre de favoris déjà relancés (une tâche par nouveau favori saisi). */
  relancedFavorites?: number;
  /** Adresse de l'annonce sur vinted.fr, notée par l'extension au moment de « C'est publié ». */
  url?: string | null;
  /** API officielle : suivi de l'annonce chez Vinted. */
  remote?: RemoteListing;
}

export interface RemoteListing {
  itemId: string | null;
  /** Statut Vinted : IN_PROGRESS, ACTIVE, SOLD, DELETED, VALIDATION_ERROR… */
  status: string;
  errors: string[];
  /** Opération à envoyer à Vinted. */
  pending: "create" | "delete" | null;
  photoKeys: string[];
  lastCheck: number | null;
  marketplaceId: string | null;
}

export interface Message {
  id: string;
  conversationId: string;
  at: number;
  sender: "acheteur" | "vous";
  text: string;
  /** recu ; envoye ; a_valider (brouillon proposé) ; transmis (question hors fiche, à vous de répondre) */
  status: "recu" | "envoye" | "a_valider" | "transmis";
  origin?: "auto" | "vous" | "modele" | "ia";
}

export interface Conversation {
  id: string;
  articleIds: string[];
  buyer: string;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
  /** Conversation relevée sur vinted.fr par l'extension (mode assisté) : fil, annonce et adresse. */
  vinted?: { threadId: string; itemId: string | null; itemTitle: string; url: string; syncedAt: number };
}

/**
 * Annonce relevée sur vinted.fr par l'extension (votre dressing, ou la page de l'annonce ouverte).
 * Elle devient un article REWEAR (importé par l'app ouverte sur le PC), relié à son annonce en ligne.
 */
export interface VintedImport {
  itemId: string;
  url: string;
  title: string;
  description: string | null;
  price: number;
  brand: string;
  size: string;
  etat: string;
  couleur: string;
  matiere: string;
  /** Chemin de catégorie (fil d'Ariane de l'annonce), sans la dernière marche « marque ». */
  category: string[];
  /** Photos en grand (page de l'annonce) ; sinon la miniature du dressing. */
  photos: string[];
  thumb: string | null;
  views: number | null;
  favorites: number | null;
  status: "en_ligne" | "vendue" | "reservee" | "masquee";
  seenAt: number;
  /** Page de l'annonce lue (description et toutes les photos). */
  detailedAt: number | null;
  articleId: string | null;
  /** Niveau importé dans l'article : miniature du dressing, ou annonce complète. */
  importedLevel: "miniature" | "complet" | null;
}

export interface OfferDecision {
  action: "accepter" | "contre_offre" | "refuser";
  amount: number | null;
  reason: string;
  reply: string;
}

export interface Offer {
  id: string;
  conversationId: string | null;
  articleIds: string[];
  buyer: string;
  amount: number;
  at: number;
  status: "en_attente" | "acceptee" | "refusee" | "contre_offre" | "conclue" | "expiree";
  counterAmount: number | null;
  suggestion: OfferDecision | null;
  decidedBy: "regle" | "vous" | null;
  /** favori : offre envoyée par vous à quelqu'un qui a mis l'article en favori (et non reçue d'un acheteur). */
  origin?: "favori";
}

export interface Order {
  id: string;
  articleIds: string[];
  buyer: string;
  price: number;
  at: number;
  labelCode: string | null;
  shippedAt: number | null;
  remindedAt: number | null;
  status: "a_expedier" | "expedie";
  /** API officielle : commande Vinted, transporteur et suivi. */
  remoteId?: string | null;
  carrier?: string | null;
  tracking?: string | null;
}

export interface Task {
  id: string;
  at: number;
  kind: "publier" | "republier" | "retirer" | "envoyer_message" | "repondre_offre" | "expedier" | "relancer_favoris";
  articleId: string | null;
  title: string;
  detail: string;
  payload: Record<string, unknown>;
  status: "a_faire" | "fait" | "annule";
}

export interface PlanItem {
  id: string;
  dueAt: number;
  kind: "publier" | "republier";
  articleId: string;
  payload: Record<string, unknown>;
  status: "prevu" | "fait" | "annule" | "echec";
  doneAt: number | null;
  note: string | null;
}

export interface JournalEntry {
  id: number;
  at: number;
  actor: "vous" | "regle" | "simulateur" | "assistant" | "systeme";
  action: string;
  articleId: string | null;
  detail: string;
}

export interface Notification {
  id: string;
  at: number;
  kind: "vente" | "message" | "offre" | "expedition" | "tache" | "info";
  title: string;
  detail: string;
  articleId: string | null;
  read: boolean;
}

/**
 * Lot lancé depuis REWEAR (mode assisté) : republier ou retirer plusieurs annonces. L'extension l'exécute
 * dans l'onglet vinted.fr où vous l'avez démarré : suppression de l'ancienne annonce, formulaire rempli,
 * vous cliquez « Ajouter », puis l'article suivant. Un seul lot à la fois.
 */
export type RunStep = "attente" | "suppression" | "remplissage" | "a_ajouter" | "fait" | "erreur" | "annule";

export interface RunItem {
  articleId: string;
  ref: string;
  title: string;
  /** Annonce actuelle sur vinted.fr (à supprimer). */
  oldUrl: string;
  listingId: string;
  taskId: string;
  step: RunStep;
  error: string | null;
  newUrl: string | null;
  at: number;
}

export interface Run {
  id: string;
  at: number;
  kind: "republier" | "retirer";
  status: "en_cours" | "termine" | "annule";
  items: RunItem[];
  /** Démarré dans un onglet vinted.fr (l'extension l'a pris en main). */
  startedAt: number | null;
  endedAt: number | null;
}

export interface VintedState {
  settings: VintedSettings;
  /** Lot en cours ou dernier lot (republication / retrait). */
  run: Run | null;
  now: number;
  listings: Listing[];
  conversations: Conversation[];
  offers: Offer[];
  orders: Order[];
  tasks: Task[];
  planning: PlanItem[];
  journal: JournalEntry[];
  notifications: Notification[];
  /** Étapes de stock modifiées par le moteur (à fusionner côté navigateur). */
  stock: Record<string, import("../types").StockInfo>;
  claude: boolean;
  /** API officielle : état de la connexion (jamais la clé). */
  official: OfficialStatus;
}

export interface OfficialStatus {
  /** Une clé est enregistrée pour l'environnement choisi. */
  configured: boolean;
  environment: "sandbox" | "production";
  lastSync: number | null;
  lastError: string | null;
  ontology: { loaded: boolean; source: "v1" | "v2" | null; categories: number; fetchedAt: number | null };
}

/** Référentiel Vinted (catégories, tailles, formats de colis, états), simplifié pour l'interface. */
export interface VpiOntology {
  source: "v1" | "v2";
  fetchedAt: number;
  country: string | null;
  currency: string | null;
  hash: string | null;
  leaves: { id: number; path: string[]; sizeGroupIds: string[]; packageSizeGroupIds: string[] }[];
  sizeGroups: Record<string, { title: string; sizes: { id: number; title: string }[] }>;
  /** Formats de colis, par groupe (v2) ou dans le groupe « tous » (v1). */
  packageSizes: Record<string, { id: number; title: string; detail: string }[]>;
  conditions: { id: number; title: string }[];
  /** v1 : status_id ; v2 : attribut « condition ». */
  conditionMode: "status_id" | "attribute";
  colors: { id: number; title: string }[];
  rules: { maxPhotos: number | null; minPrice: number | null; maxPrice: number | null };
}

/** Correspondance d'un article avec le référentiel Vinted (API officielle). */
export interface VintedProMapping {
  catalogId: number | null;
  sizeId: number | null;
  packageSizeId: number | null;
  conditionId: number | null;
  colorIds: number[];
  brand: string;
  /** Photos finales (rendues) déposées sur le PC pour Vinted, dans l'ordre de l'article. */
  photos: { photoId: string; key: string }[];
  /** Empreinte des photos au moment du rendu (pour repérer une retouche faite après). */
  photosSig: string | null;
  photosAt: number | null;
}
