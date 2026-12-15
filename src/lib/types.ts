// Types partagés entre le navigateur et le serveur.

export type BackgroundStyle = "blanc" | "gris" | "beige" | "tapis" | "tapis-noir" | "parquet" | "beton" | "pierre" | "drap" | "scene" | "original";
/** Marge autour de l'article lors du recadrage automatique. */
export type Margin = "serre" | "normal" | "large";
export type PhotoRole = "face" | "dos" | "logo" | "etiquette" | "detail" | "defaut" | "autre";
export type ExportFrame = "original" | "carre" | "portrait";
export type ExportFormat = "jpeg" | "png";
export type DescriptionLength = "courte" | "standard" | "detaillee";

/** Champs de l'annonce gérés comme « proposition IA » ou « confirmé ». */
export type FieldKey =
  | "type"
  | "marque"
  | "taille"
  | "couleur"
  | "etat"
  | "matiere"
  | "coupe"
  | "details"
  | "infos";

export type FieldStatus = "empty" | "suggested" | "confirmed";
export type FieldSource = "ia" | "utilisateur" | "exemple";

export interface FieldValue {
  value: string;
  status: FieldStatus;
  source?: FieldSource;
  evidence?: string;
  confidence?: "haute" | "moyenne" | "faible";
}

export interface Defect {
  id: string;
  text: string;
  status: "suggested" | "confirmed";
  /** Numéro de photo (1 = première) où le défaut est visible. */
  photo?: number | null;
  source?: FieldSource;
}

export interface Measurement {
  id: string;
  label: string;
  value: string; // en cm, saisi par l'utilisateur
}

export interface ListingTexts {
  title: string;
  courte: string;
  standard: string;
  detaillee: string;
}

export interface Listing extends ListingTexts {
  length: DescriptionLength;
  titleEdited: boolean;
  /** Longueurs de description modifiées à la main. */
  editedLengths: DescriptionLength[];
  generatedAt?: number;
  generator?: "ia" | "regles";
  /** Propositions non confirmées utilisées dans le texte (couleur, coupe…). */
  usedUnconfirmed: FieldKey[];
  warnings: string[];
  /** Empreinte des faits utilisés lors de la dernière rédaction. */
  factsKey?: string;
}

export interface TaskState {
  status: "idle" | "running" | "done" | "error";
  error?: string;
  retryable?: boolean;
  at?: number;
  mode?: "ia" | "exemple" | "regles";
}

export interface PhotoRoleSuggestion {
  photoId: string;
  role: PhotoRole;
  sameItem: "oui" | "non" | "incertain";
  note?: string | null;
}

export interface AnalysisState extends TaskState {
  suggestions?: string[];
  photoNotes?: { photo: number; note: string }[];
  /** Rôle proposé par l'IA pour chaque photo analysée. */
  photoRoles?: PhotoRoleSuggestion[];
  /** Photo que l'IA recommande comme principale. */
  mainPhotoId?: string | null;
  /** Ce que l'IA voit sur les photos, même si le champ a été confirmé autrement (contrôle de cohérence). */
  observed?: { type?: string | null; couleur?: string | null };
  /** Changements de rôles appliqués automatiquement après la dernière analyse. */
  rolesApplied?: string[];
}

export type ArticleStatus = "brouillon" | "traitement" | "a_verifier" | "pret";

export interface ExportPrefs {
  format: ExportFormat;
  frame: ExportFrame;
  includeOriginals: boolean;
  includeText: boolean;
}

/** Étape de vente, choisie par l'utilisateur (l'état « brouillon / prêt » se calcule tout seul). */
export type SaleStage = "atelier" | "en_ligne" | "vendu" | "expedie";

export interface StockInfo {
  /** Référence interne, ex. « R-0042 », à écrire sur l'étiquette du sac ou du carton. */
  ref: string;
  /** Emplacement physique : bac, carton, portant… */
  location: string;
  /** Prix d'achat en euros (null : non renseigné). */
  purchasePrice: number | null;
  /** Date d'achat (registre des achats). Absente : date d'entrée en stock. */
  purchasedAt?: number | null;
  /** Date où Vinted a crédité le porte-monnaie (livre des recettes). Absente : date de vente. */
  paidAt?: number | null;
  stage: SaleStage;
  listedAt: number | null;
  soldAt: number | null;
  shippedAt: number | null;
  /** Prix de vente réel, en euros. */
  salePrice: number | null;
  /** Relevés manuels (ou du simulateur) : vues et favoris de l'annonce. */
  views: number | null;
  favorites: number | null;
  /** Révision posée par le moteur Vinted quand il change l'étape (publication, vente…), pour ne pas l'écraser avec une copie périmée. */
  rev?: number;
}

export interface Article {
  id: string;
  createdAt: number;
  updatedAt: number;
  style: BackgroundStyle;
  photoIds: string[];
  fields: Record<FieldKey, FieldValue>;
  defects: Defect[];
  noDefectConfirmed: boolean;
  measurements: Measurement[];
  /** Mesures trouvées en ligne (fiche du modèle ou guide des tailles de la marque). */
  sizeGuide?: SizeGuide | null;
  listing: Listing;
  analysis: AnalysisState;
  writing: TaskState;
  exportPrefs: ExportPrefs;
  /** Scène réaliste générée (si style = "scene"). */
  sceneId: string | null;
  margin: Margin;
  /** Origine du fond : choisi à la main, par un préréglage, ou automatiquement selon la couleur du vêtement. */
  styleSource?: "utilisateur" | "preset" | "auto";
  /** Préréglage appliqué en dernier (affichage). */
  presetId?: string | null;
  /** Photo principale choisie par l'utilisateur (sinon l'IA peut la proposer). */
  mainSource?: "auto" | "utilisateur" | "ia";
  demo?: boolean;
  /** Statut calculé, mis en cache pour le tableau de bord. */
  status: ArticleStatus;
  /** Gestion du stock (absent sur les articles créés avant cette version : complété au chargement). */
  stock?: StockInfo;
  /** Rayon et catégorie Vinted. category null : la proposition calculée s'applique tant qu'elle n'est pas confirmée. */
  vinted?: {
    rayon: "Femmes" | "Hommes" | "Enfants" | null;
    category: string | null;
    categoryConfirmed: boolean;
    /** API Vinted Pro Integrations : catégorie, taille, colis, état et photos prêtes. */
    pro?: import("./vinted/types").VintedProMapping;
    /** Annonce importée de vinted.fr (relevé de l'extension) : numéro et adresse. */
    itemId?: string;
    url?: string;
  };
  /** Prix : prix comparables collés par l'utilisateur et prix demandé. */
  pricing?: { comparablesText: string; askingPrice: number | null };
}

export type SegmentProvider = "local" | "photoroom" | "fal" | "simulation" | "exemple";

export interface PhotoVersion {
  id: string;
  maskKey: string;
  provider: SegmentProvider;
  createdAt: number;
  /** Angle de redressement automatique (degrés). */
  autoAngle: number;
  /** Boîte englobante normalisée (0..1) de l'article dans l'image de travail. */
  bbox: { x: number; y: number; w: number; h: number };
  maskArea: number;
  /** Version générative (repassage IA) : les pixels du vêtement proviennent de imageKey. */
  generative?: boolean;
  imageKey?: string;
}

export type PhotoJobStatus = "idle" | "queued" | "running" | "done" | "error";

export interface PhotoJob {
  status: PhotoJobStatus;
  step?: string;
  error?: string;
  retryable?: boolean;
  /** Jeton de tâche distante (fournisseur asynchrone) pour reprendre le suivi. */
  remoteJob?: string;
  /** Étape de la tâche distante en cours : repassage (image) ou détourage (masque). */
  remoteKind?: "edit" | "mask";
  /** Image repassée déjà obtenue (évite de repayer après un rechargement). */
  pendingImageKey?: string;
  provider?: SegmentProvider;
  startedAt?: number;
  attempts: number;
}

export interface PhotoAdjust {
  /** Lumière et balance des blancs automatiques (modérées). */
  auto: boolean;
  /** Intensité de la correction automatique, 0..100 (100 par défaut). */
  intensity?: number;
  /** -100..100 */
  exposure: number;
  /** -100..100 (négatif = plus froid) */
  warmth: number;
  /** Rotation manuelle en degrés (-15..15), ajoutée au redressement auto. */
  rotation: number;
  autoStraighten: boolean;
  /** Défroissage sans IA du vêtement détouré, 0..100. Absent : valeur par défaut. */
  unwrinkle?: number;
}

export interface PhotoQuality {
  blurScore?: number;
  isBlurry?: boolean;
  isDark?: boolean;
  cutOff?: boolean;
  maskWarning?: string;
  /** L'IA pense que cette photo montre un autre article. */
  otherItem?: string | null;
}

/** Lecture rapide de la photo, sans IA (voir image/shot.ts). */
export interface ShotInfo {
  /** Part de l'image occupée par l'article (plus grande zone détectée). */
  area: number;
  bboxW: number;
  bboxH: number;
  texture: number;
  lum: number;
  sat: number;
  /** Forme reconnue : haut (manches) ou bas (deux jambes). */
  silhouette: "haut" | "bas" | null;
}

export interface Photo {
  id: string;
  articleId: string;
  fileName: string;
  role: PhotoRole;
  /** Origine du rôle : deviné à l'import, choisi par l'utilisateur, ou proposé par l'IA. */
  roleSource?: "auto" | "utilisateur" | "ia";
  mime: string;
  size: number;
  width: number;
  height: number;
  originalKey: string;
  workKey: string;
  thumbKey: string;
  workWidth: number;
  workHeight: number;
  createdAt: number;
  /** Garde le fond d'origine pour cette photo (gros plans : étiquette, logo, défaut). */
  keepOriginalBackground: boolean;
  versions: PhotoVersion[];
  activeVersionId: string | null;
  /** Version à conserver pour l'export. */
  choice: "retouche" | "original";
  adjust: PhotoAdjust;
  job: PhotoJob;
  review: "pending" | "validated";
  quality: PhotoQuality;
  /** Recadrage de détail normalisé (0..1) dans l'image de travail. */
  detailCrop: { x: number; y: number; w: number; h: number } | null;
  includeInExport: boolean;
  /** Repassage IA souhaité (retrait des plis, génératif). */
  dewrinkle: boolean;
  /** Chemin d'un masque d'exemple (article de démonstration uniquement). */
  demoMaskUrl?: string;
  /** Lecture rapide sans IA, calculée à l'import. */
  shot?: ShotInfo;
}

// ---------------------------------------------------------------------------
// Contrats d'API
// ---------------------------------------------------------------------------

/** Réglages › IA : état des clés (toujours masquées). */
export interface AiSettingsInfo {
  anthropic: { configured: boolean; source: "app" | "env" | null; masked: string | null; analysisModel: string | null; writingModel: string | null; savedInApp: boolean };
  fal: { configured: boolean; source: "app" | "env" | null; masked: string | null; editModel: string | null; savedInApp: boolean };
  gemini: { configured: boolean; source: "app" | "env" | null; masked: string | null; model: string | null; savedInApp: boolean; active: boolean };
  cloudflare: { configured: boolean; source: "app" | "env" | null; masked: string | null; account: string | null; editModel: string | null; savedInApp: boolean; active: boolean };
  local: { model: string; license: string } | null;
  retouchProvider: "local" | "photoroom" | "fal" | null;
}

export interface Capabilities {
  mode: "demo" | "partiel" | "complet";
  analysis: { available: boolean; provider: string | null; model: string | null };
  writing: { available: boolean; provider: string | null; model: string | null };
  retouch: {
    available: boolean;
    provider: "local" | "photoroom" | "fal" | null;
    sandbox: boolean;
    /** Détourage local (modèle ONNX sur la machine du serveur) : gratuit, rien n'est envoyé à un tiers. */
    local?: { model: string; license: string } | null;
    /** Le fournisseur actif facture chaque photo. */
    paid?: boolean;
  };
  /** Repassage IA : Cloudflare Workers AI (gratuit, quota du jour) ou fal.ai (payant). */
  dewrinkle: { available: boolean; model: string | null; provider?: "cloudflare" | "fal" | null; paid?: boolean };
  scenes: { available: boolean; model: string | null };
  access: { required: boolean; granted: boolean };
  limits: { maxUploadBytes: number; maxPhotos: number };
  missing: string[];
}

export interface ApiError {
  error: { code: string; message: string; retryable: boolean };
}

export interface AnalyzedField {
  value: string | null;
  confidence: "haute" | "moyenne" | "faible";
  evidence: string | null;
}

export interface AnalysisResult {
  type: AnalyzedField;
  marque: AnalyzedField;
  taille: AnalyzedField;
  couleur: AnalyzedField;
  matiere: AnalyzedField;
  coupe: AnalyzedField;
  etat: AnalyzedField;
  details: string[];
  defauts: { description: string; photo: number | null }[];
  photo_notes: { photo: number; note: string }[];
  suggestions: string[];
  photos?: { photo: number; role: PhotoRole; same_item: "oui" | "non" | "incertain"; note: string | null }[];
  main_photo?: number | null;
}

/** Mesures relevées sur internet pour la marque, le modèle et la taille de l'article. */
export interface SizeGuide {
  /** Marque, type et taille cherchés : une nouvelle recherche n'a lieu que s'ils changent. */
  key: string;
  /** « produit » : mesures du modèle lui-même ; « guide » : guide des tailles de la marque ; « aucune » : rien de fiable trouvé. */
  kind: "produit" | "guide" | "aucune";
  sourceUrl: string | null;
  sourceName: string | null;
  /** Taille à laquelle correspondent les mesures. */
  size: string | null;
  rows: { label: string; value: string }[];
  at: number;
}

export type DescriptionStyle = "vinted" | "classique";

export interface ListingFacts {
  confirmed: Partial<Record<FieldKey, string>>;
  /** Propositions visibles non confirmées (type, couleur, coupe, détails). */
  visibleUnconfirmed: Partial<Record<FieldKey, string>>;
  /** Valeurs sensibles proposées mais NON confirmées : interdites dans le texte. */
  unconfirmedSensitive: Partial<Record<FieldKey, string>>;
  defects: { text: string; photo: number | null }[];
  unconfirmedDefects: number;
  noDefectConfirmed: boolean;
  measurements: { label: string; value: string }[];
  /** Mesures trouvées en ligne, citées comme telles dans l'annonce. */
  sizeGuide?: { kind: "produit" | "guide"; sourceName: string | null; size: string | null; rows: { label: string; value: string }[] } | null;
  photoCount: number;
  photos: { index: number; role: PhotoRole }[];
}

export interface WriteResult extends ListingTexts {
  generator: "ia" | "regles";
  warnings: string[];
}

// ---------------------------------------------------------------------------
// Préréglages et scènes
// ---------------------------------------------------------------------------

export interface PresetSettings {
  style: BackgroundStyle;
  sceneId: string | null;
  margin: Margin;
  frame: ExportFrame;
  format: ExportFormat;
  includeOriginals: boolean;
  includeText: boolean;
  length: DescriptionLength;
  adjust: { auto: boolean; exposure: number; warmth: number; autoStraighten: boolean; unwrinkle?: number };
  dewrinkle: boolean;
  /** Les gros plans (étiquette, logo, détail, défaut) gardent leur fond d'origine. */
  closeupsKeepBackground: boolean;
}

export interface Preset {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  isDefault: boolean;
  settings: PresetSettings;
}

export interface Scene {
  id: string;
  /** Identifiant du catalogue (ou "perso"). */
  catalogId: string;
  label: string;
  prompt: string;
  blobKey: string;
  width: number;
  height: number;
  createdAt: number;
  model: string;
}
