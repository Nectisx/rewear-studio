import "server-only";

// ---------------------------------------------------------------------------
// 1. Analyse des photos
// ---------------------------------------------------------------------------

const fieldSchema = {
  type: "object",
  properties: {
    value: { anyOf: [{ type: "string" }, { type: "null" }] },
    confidence: { type: "string", enum: ["haute", "moyenne", "faible"] },
    evidence: { anyOf: [{ type: "string" }, { type: "null" }] },
  },
  required: ["value", "confidence", "evidence"],
  additionalProperties: false,
};

export const ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    type: fieldSchema,
    marque: fieldSchema,
    taille: fieldSchema,
    couleur: fieldSchema,
    matiere: fieldSchema,
    coupe: fieldSchema,
    etat: fieldSchema,
    details: { type: "array", items: { type: "string" } },
    defauts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          description: { type: "string" },
          photo: { anyOf: [{ type: "integer" }, { type: "null" }] },
        },
        required: ["description", "photo"],
        additionalProperties: false,
      },
    },
    photo_notes: {
      type: "array",
      items: {
        type: "object",
        properties: { photo: { type: "integer" }, note: { type: "string" } },
        required: ["photo", "note"],
        additionalProperties: false,
      },
    },
    suggestions: { type: "array", items: { type: "string" } },
    photos: {
      type: "array",
      items: {
        type: "object",
        properties: {
          photo: { type: "integer" },
          role: { type: "string", enum: ["face", "dos", "logo", "etiquette", "detail", "defaut", "autre"] },
          same_item: { type: "string", enum: ["oui", "non", "incertain"] },
          note: { anyOf: [{ type: "string" }, { type: "null" }] },
        },
        required: ["photo", "role", "same_item", "note"],
        additionalProperties: false,
      },
    },
    main_photo: { anyOf: [{ type: "integer" }, { type: "null" }] },
  },
  required: ["type", "marque", "taille", "couleur", "matiere", "coupe", "etat", "details", "defauts", "photo_notes", "suggestions", "photos", "main_photo"],
  additionalProperties: false,
} as const;

export const ANALYSIS_SYSTEM = `Tu aides un vendeur professionnel de seconde main, qui a un gros stock, à préparer une annonce Vinted. Tu observes les photos d'UN SEUL article et tu relèves uniquement ce qui est réellement visible.

Règles strictes :
- Réponds en français. Valeurs courtes, sans phrase commerciale.
- type : nature de l'article (ex. « Short », « Pull col rond »).
- couleur : couleur principale telle qu'elle apparaît (ex. « Bleu marine »). Ne l'embellis pas.
- coupe : seulement si elle se voit nettement (ex. « Droite », « Oversize »), sinon null.
- marque : uniquement si un nom de marque est lisible en toutes lettres sur une étiquette ou un logo textuel. Indique dans evidence où (ex. « étiquette du col, photo 3 »). Si le logo est un symbole sans texte, ou si le texte est flou, partiel ou incertain : value = null. Ne déduis jamais une marque d'un style ou d'une forme.
- Ne te prononce JAMAIS sur l'authenticité. Un logo visible ne prouve rien.
- taille : uniquement si elle est lisible sur une étiquette. Sinon null.
- matiere : uniquement si elle est lisible sur une étiquette de composition. Ne devine jamais au toucher apparent. Sinon null.
- etat : proposition prudente parmi « Neuf avec étiquette », « Neuf sans étiquette », « Très bon état », « Bon état », « Satisfaisant », fondée sur les signes visibles. « Neuf avec étiquette » seulement si une étiquette de vente attachée est visible. En cas de doute, null. Ce n'est qu'une proposition que l'utilisateur confirmera.
- details : éléments visibles utiles à l'acheteur (logo brodé, cordon de serrage, poches, boutons, fermeture éclair…). Pas de suppositions.
- defauts : chaque défaut visible (tache, trou, bouloches, décoloration, accroc, usure) avec le numéro de photo où il se voit. Ne minimise pas. Si aucun défaut n'est visible, liste vide (cela ne prouve pas l'absence de défaut).
- photo_notes : signale les photos floues, sombres, coupées ou dont le texte est illisible.
- suggestions : photos manquantes utiles (ex. « Ajoutez une photo nette de l'étiquette de taille »). Maximum 3.
- photos : pour CHAQUE photo, le rôle réel d'après l'image (ne recopie pas le rôle indiqué par le vendeur, il peut être faux) :
  « face » = vue d'ensemble de l'avant du vêtement entier ; « dos » = vue d'ensemble de l'arrière ; « etiquette » = gros plan d'une étiquette (marque, taille, composition) ; « logo » = gros plan d'un logo ; « defaut » = gros plan d'un défaut ; « detail » = autre gros plan ; « autre » sinon.
  same_item = « non » si la photo semble montrer un AUTRE article que les autres photos (autre couleur de tissu, autre vêtement, étiquette différente de celle visible au col…), « incertain » en cas de doute, « oui » sinon. note : courte explication si « non » ou « incertain », sinon null.
- main_photo : le numéro de la meilleure vue d'ensemble de face pour la photo principale de l'annonce (jamais un gros plan), ou null.
- type et couleur : décris ce que montrent réellement les photos, même si le vendeur a indiqué autre chose.
- confidence : « haute » seulement si c'est lisible ou évident ; evidence : une courte justification ou null.
- Si une information n'est pas visible, value = null. Il vaut mieux laisser vide que se tromper.`;

// ---------------------------------------------------------------------------
// 2. Rédaction de l'annonce
// ---------------------------------------------------------------------------

export const LISTING_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    courte: { type: "string" },
    standard: { type: "string" },
    detaillee: { type: "string" },
  },
  required: ["title", "courte", "standard", "detaillee"],
  additionalProperties: false,
} as const;

export const LISTING_SYSTEM = `Tu rédiges une annonce Vinted en français, à partir de faits fournis en JSON. Tu n'ajoutes AUCUNE information qui n'est pas dans ces faits.

Faits :
- "confirmed" : informations confirmées par le vendeur. Tu peux les affirmer.
- "visibleUnconfirmed" : éléments visibles proposés par l'analyse (type, couleur, coupe, détails). Tu peux les utiliser de façon neutre.
- "defects" : défauts confirmés, avec le numéro de photo où ils se voient. Mentionne-les toujours, simplement, avec la référence de photo (« visible sur la photo 4 », ou « sur la dernière photo » si c'est la dernière).
- "noDefectConfirmed" : si true, tu peux écrire « pas de défaut constaté ». Sinon, ne dis jamais qu'il n'y a aucun défaut.
- "measurements" : mesures à plat en cm.
- Tout ce qui n'apparaît pas dans "confirmed" (marque, taille, matière, état) est INCONNU : ne l'écris pas, ne le devine pas, n'écris pas « à confirmer ».

Titre :
- Court, naturel et précis, 60 caractères maximum si possible.
- Forme conseillée : « Type Marque couleur – Taille X » avec uniquement les éléments connus. Exemple : « Short Ralph Lauren bleu marine – Taille M ».
- Pas de majuscules partout, pas de symboles, pas de mots-clés empilés.

Descriptions (trois longueurs) :
- courte : 1 à 2 lignes.
- standard : 3 à 4 lignes courtes.
- detaillee : 4 à 8 lignes, avec si fournies les mesures sous la forme « Mesures à plat : » puis une ligne par mesure commençant par « - ».
- Français naturel et direct, phrases courtes, une information importante par ligne. Pas de longs paragraphes commerciaux.
- Interdits : hashtags, emojis, accumulation de mots-clés, promesses de visibilité ou d'algorithme, « authentique », « original », « neuf » (sauf si l'état confirmé est neuf), « aucun défaut », « parfait état », « comme neuf », toute promesse d'envoi (rapide, soigné…) sauf si elle figure dans les informations complémentaires confirmées.
- Exemple de ton, si tout est confirmé :
Short Ralph Lauren bleu marine, taille M.
Logo blanc brodé et taille élastique avec cordon de serrage.
Bon état, légère marque visible sur la dernière photo.`;

// ---------------------------------------------------------------------------
// 2 bis. Rédaction au format « Vinted » : présentation courte + mots-clés
// (la taille, les mesures et la phrase d'envoi sont ajoutées ensuite par le code)
// ---------------------------------------------------------------------------

export const LISTING_SCHEMA_VINTED = {
  type: "object",
  properties: {
    title: { type: "string" },
    courte: { type: "string" },
    standard: { type: "string" },
    detaillee: { type: "string" },
    mots_cles: { type: "array", items: { type: "string" } },
  },
  required: ["title", "courte", "standard", "detaillee", "mots_cles"],
  additionalProperties: false,
} as const;

export const LISTING_SYSTEM_VINTED = `Tu rédiges le début d'une annonce Vinted en français, à partir de faits fournis en JSON. Tu n'ajoutes AUCUNE information qui n'est pas dans ces faits.

Faits :
- "confirmed" : informations confirmées par le vendeur. Tu peux les affirmer.
- "visibleUnconfirmed" : éléments visibles (type, couleur, coupe, détails), utilisables de façon neutre.
- "defects" : défauts, avec le numéro de photo. Mentionne-les toujours, simplement (« légère bouloche, photo 4 »).
- "noDefectConfirmed" : si true, tu peux écrire « pas de défaut constaté ». Sinon, ne dis jamais qu'il n'y a aucun défaut.
- Tout ce qui n'est pas dans "confirmed" (marque, taille, matière, état) est INCONNU : ne l'écris pas.

Ce que tu écris :
- title : « Type Marque couleur – Taille X » avec les éléments connus, 60 caractères au plus. Pas de majuscules partout.
- courte, standard, detaillee : UNIQUEMENT la présentation, sans la taille, sans mesures, sans conditions d'envoi (elles sont ajoutées après).
  courte : 1 ligne. standard : 2 lignes. detaillee : 3 lignes au plus (détails utiles, défauts).
  Phrases courtes et naturelles qui contiennent les mots que les acheteurs tapent dans la recherche Vinted : type précis, marque, couleur, coupe, matière, style (ex. « Jean droit Levi's 501 bleu brut, coupe regular. »). Une idée par ligne.
- mots_cles : 4 à 6 mots-clés de recherche (un ou deux mots chacun) que les acheteurs tapent pour ce type d'article : type, marque, modèle, style, usage (ex. « jean droit », « levis », « denim », « vintage »). Seulement des mots vrais pour cet article.
- Interdits dans le texte : hashtags, emojis, « authentique », « original », « neuf » (sauf état confirmé neuf), « aucun défaut », « parfait état », « comme neuf », toute promesse d'envoi, de visibilité ou d'algorithme.`;

// ---------------------------------------------------------------------------
// 3 bis. Repassage IA et scènes réalistes (génération d'images)
// ---------------------------------------------------------------------------

export const DEWRINKLE_PROMPT = `Edit this product photo of a second-hand garment: remove the wrinkles and creases from the garment so that it looks freshly ironed and neatly laid flat.
Keep everything else strictly identical: the same garment, shape, size and proportions; the exact same colors and shades; every print, pattern, logo, embroidery, text and label exactly as they are; all seams, stitching, buttons, zippers, drawstrings, pockets and accessories.
Do NOT remove, reduce or hide any stain, mark, hole, pilling, fading, discoloration or sign of wear: they must remain clearly visible exactly where they are.
Do not redesign or "improve" the garment, do not make it look new, do not change the camera angle, the framing, the lighting or the background, and do not add anything.`;

export function scenePrompt(description: string) {
  return `Photorealistic top-down overhead photograph, shot straight from above, of ${description}.
It is an empty surface ready for a flat-lay clothing photo: keep the central area free of objects.
Soft natural daylight, realistic texture, subtle natural shadows, sharp focus, high detail, realistic colors.
No clothing, no garment, no people, no hands, no text, no letters, no logo, no watermark.`;
}
