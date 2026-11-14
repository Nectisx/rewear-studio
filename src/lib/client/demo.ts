import type { AnalysisResult, PhotoRole } from "../types";

/**
 * Article de démonstration : short fictif « Atelier Nord ».
 * Photos et masques sont des illustrations générées (scripts/generate_assets.py),
 * clairement identifiées comme exemple dans l'interface.
 */
export const DEMO_PHOTOS: { url: string; mask?: string; role: PhotoRole; name: string }[] = [
  { url: "/demo/short-face.jpg", mask: "/demo/short-face-masque.png", role: "face", name: "exemple-short-face.jpg" },
  { url: "/demo/short-dos.jpg", mask: "/demo/short-dos-masque.png", role: "dos", name: "exemple-short-dos.jpg" },
  { url: "/demo/short-etiquette.jpg", role: "etiquette", name: "exemple-short-etiquette.jpg" },
  { url: "/demo/short-defaut.jpg", role: "defaut", name: "exemple-short-defaut.jpg" },
];

/** Résultat d'analyse d'EXEMPLE (pas une vraie analyse IA), affiché comme tel. */
export const DEMO_ANALYSIS: AnalysisResult = {
  type: { value: "Short", confidence: "haute", evidence: "Exemple : forme visible sur les photos 1 et 2" },
  marque: { value: "Atelier Nord", confidence: "haute", evidence: "Exemple : texte lisible sur l'étiquette, photo 3" },
  taille: { value: "M", confidence: "haute", evidence: "Exemple : étiquette, photo 3" },
  couleur: { value: "Bleu marine", confidence: "haute", evidence: "Exemple : photos 1 et 2" },
  matiere: { value: "100 % coton", confidence: "haute", evidence: "Exemple : étiquette de composition, photo 3" },
  coupe: { value: "Droite", confidence: "moyenne", evidence: "Exemple : silhouette à plat" },
  etat: { value: "Bon état", confidence: "moyenne", evidence: "Exemple : légère tache visible photo 4" },
  details: ["logo blanc brodé", "taille élastique avec cordon de serrage", "poches latérales"],
  defauts: [{ description: "Petite tache claire sur la jambe gauche", photo: 4 }],
  photo_notes: [{ photo: 3, note: "Exemple : étiquette lisible mais photo un peu sombre." }],
  suggestions: ["Exemple : ajoutez une photo de l'étiquette de composition intérieure si elle existe."],
  photos: [
    { photo: 1, role: "face", same_item: "oui", note: null },
    { photo: 2, role: "dos", same_item: "oui", note: null },
    { photo: 3, role: "etiquette", same_item: "oui", note: null },
    { photo: 4, role: "defaut", same_item: "oui", note: null },
  ],
  main_photo: 1,
};
