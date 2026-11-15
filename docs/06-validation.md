# Résultats de validation — 11 au 15 novembre 2026

Deux terrains de test :
- **Banc automatisé** (machine de développement) : 33 scénarios Playwright sur la version de production (`next build` puis `node server.mjs`), tous réussis le 14 novembre après la refonte de la navigation (lancés par groupes entre 14 h 40 et 15 h 05 ; v6, v8 et v18 relancés seuls après adaptation des tests aux nouveaux écrans), soit 221 vérifications explicites dans les journaux, plus les scénarios démo, mobile et migration qui s'arrêtent au premier écart, et des contrôles visuels (1440, 1100 et 390 px, sans débordement horizontal). 21 scénarios tournent avec le stockage dans le navigateur, 12 avec le stock sur le PC. Les services payants et l'API Vinted Pro Integrations y sont remplacés par de faux serveurs qui reproduisent leurs formats documentés (signature vérifiée pour Vinted). Mises à jour : 11 novembre (import en masse, stock sur le PC, lot, annonce complète, Vinted, tableau de bord) ; 12 novembre (compte Vinted relié, API officielle, réglages de l'IA, mise en page Gentelella) ; 13 novembre (idées reprises de Bleam : favoris, dernier prix, publication groupée et programmée, bordereaux d'un coup, blocs de description) ; 14 novembre (retours du premier essai réel de l'extension et de l'interface).
- **PC de Johan** (Windows, Ryzen 5 5600G) : la même version installée par mise à jour, compilée et lancée en production, puis utilisée dans le navigateur intégré de l'app Claude avec 3 vraies photos d'un t-shirt Reebok.

## Statut par fonctionnalité

Légende : ✅ fait · ◐ simulation seulement · ⛔ bloqué par un accès manquant · — sans objet.

| Fonctionnalité | Implémentée | Testée avec le vrai service ou en local réel | Testée en simulation | Bloquée |
|---|---|---|---|---|
| Import (galerie, appareil photo, glisser), ordre, HEIC refusé avec explication | ✅ | ✅ PC : 3 photos réelles | ✅ | — |
| Refus d'une photo de plus de 25 Mo | ✅ | — | ✅ v8 | — |
| Rôles devinés sans IA (face, dos, étiquette) et photo principale | ✅ | ✅ PC : « 1 face, 2 dos, 3 étiquette », exact | ✅ v4, v3_bilan | — |
| Silhouette haut ou bas contre le type saisi | ✅ | ✅ PC : « un haut », choix rapides proposés | ✅ v4 | — |
| **Détourage local U²-Net** | ✅ | ✅ PC : 2 photos en 2,5 s au total, découpe nette, logo intact (vérifié à l'œil) | ✅ v5 | — |
| Détourage local BiRefNet-lite 512 (variante) | ✅ | ✅ PC : environ 5 s par photo, rendu équivalent | — | — |
| Détourage Photoroom | ✅ | — | ◐ live_flow (dont 402 et 500) | ⛔ pas de clé |
| Détourage fal.ai, reprise après rechargement | ✅ | — | ◐ live_fal | ⛔ pas de clé |
| Repassage IA et scènes fal.ai | ✅ | — | ◐ v2_live | ⛔ pas de clé |
| Analyse des photos et rédaction par Claude | ✅ | — | ◐ live_flow, v3_bilan | ⛔ pas de clé |
| Rédaction par règles (sans IA) | ✅ | ✅ PC : avec le seul type connu, le texte se limite à « T-shirt. », rien n'est inventé | ✅ full_flow | — |
| Fonds blanc, gris clair, **beige**, textures, fond d'origine | ✅ | ✅ PC : beige appliqué et rendu vérifié | ✅ v6_ui | — |
| Intensité de la correction automatique | ✅ | — | ✅ v6_ui | — |
| Avant/après, comparaison, vue « Retiré », versions | ✅ | ✅ PC | ✅ live_flow | — |
| Retour à l'original à l'export (« Originale ») | ✅ | — | ✅ v8 : fond d'origine bien exporté | — |
| Export ZIP numéroté, annonce .txt, originaux | ✅ | ✅ PC : ZIP de 7 fichiers généré (intercepté, rien téléchargé) | ✅ full_flow | — |
| **Originaux exportés sans GPS ni métadonnées** | ✅ | — (les photos de Johan n'en contenaient déjà aucune) | ✅ v6_p0 : JPEG, PNG et WebP, pixels identiques octet par octet | — |
| **Bio de profil** | ✅ | ✅ PC : Lydia et Insta signalés, aucune promesse non cochée | ✅ v6_p0 | — |
| **Compteur de consommation** | ✅ | ✅ PC : « 2 détourages IA locaux, gratuit » | ✅ v6_p0, live_ok (Photoroom 2, Claude 1) | — |
| **Supprimer toutes mes données** | ✅ | ✅ PC : base vide, bio et compteur effacés | ✅ v6_p0 | — |
| **Annulation de la retouche** | ✅ | ✅ PC : 2 photos arrêtées en cours, aucune bloquée, relance normale | ✅ v7 | — |
| Nouveaux essais automatiques limités | ✅ | — | ✅ 500 → 2 essais espacés ; 402 et coupure réseau → aucun | — |
| Perte de connexion puis reprise | ✅ | — | ✅ v8 | — |
| Double clic sur « Améliorer » | ✅ | — | ✅ live_flow : une seule série d'appels | — |
| Rechargement de la page, reprise des brouillons | ✅ | — | ✅ full_flow, v2_demo, live_fal | — |
| Suppression d'un brouillon | ✅ | — | ✅ full_flow | — |
| Affichage mobile (375 px) | ✅ | ✅ PC : pas de défilement horizontal | ✅ mobile | — |
| Téléphone sur le Wi-Fi du PC | ✅ | ◐ serveur du PC joignable à son adresse réseau (192.168.0.13:3000), pas essayé depuis un vrai téléphone | ✅ adresse réseau simulée | — |
| **Import en masse** : dossier entier, HEIC converti, tri par heure EXIF (dates de fichier inversées ignorées) | ✅ | ⛔ PC injoignable le 11/11 : pas encore installé | ✅ v9 : 10 photos → 4 vêtements | — |
| Séparateurs « feuille blanche » et « main » écartés | ✅ | — | ✅ v9 (feuille), v9 et v10 (main entre deux shorts identiques) | — |
| Écran de vérification : déplacer, fusionner, couper, écarter, réintégrer à sa place, reprise après rechargement | ✅ | — | ✅ v9 | — |
| **Stock sur le PC** (SQLite + dossier de fichiers), transfert unique depuis le navigateur | ✅ | ⛔ pas encore installé | ✅ v10 : 1 article et 12 fichiers transférés, aucun second transfert ; parcours démo et mobile complets en mode PC | — |
| Fiche stock : référence, emplacement, prix d'achat, En ligne → Vendu (marge) → Expédié, retour en arrière | ✅ | — | ✅ v10 | — |
| Tableau de bord : compteurs par étape, recherche par référence et emplacement, âge, vues | ✅ | — | ✅ v10 | — |
| **Téléphone relié par QR code**, envoi de photos vers le lot du PC | ✅ | ⛔ pas de vrai téléphone | ✅ v10 : 2e navigateur sur l'adresse réseau ; 5 photos reçues et triées | — |
| Appareil non relié bloqué (stock, fichiers, QR code, IA), en-têtes falsifiés sans effet, QR code à usage unique, retrait d'appareil | ✅ | — | ✅ v10 | — |
| Suppression d'un article et de toutes les données : fichiers effacés du disque | ✅ | — | ✅ v10 (9 fichiers pour 3 photos ; dossier vidé) | — |
| **Traitement par lot** : coût annoncé, une barre, annulation, fond selon la couleur sans écraser un choix, rédaction | ✅ | ⛔ pas encore installé | ✅ v11 : 7/7 photos, gris pour le t-shirt crème, blanc pour le short olive, beige choisi à la main gardé | — |
| Repassage IA seulement sur la photo principale | ✅ | ⛔ clé FAL absente | ✅ v11 (fal.ai simulé) : 2 articles → 2 appels | — |
| Catégorie Vinted proposée, rayon par défaut | ✅ | — | ✅ v12 | Libellés relevés sur vinted.fr le 11/11 ; Enfants à choisir dans Vinted |
| Prix conseillé : comparables collés (protection acheteurs, « incl. », frais d'envoi ignorés), ventes passées, plancher | ✅ | — | ✅ v12 : 13 € puis 16 € (plancher), 20 € avec une vente de la même marque | — |
| Revue rapide au clavier (Entrée, ↓, ↑, 1–5, Échap) puis mise à jour des annonces | ✅ | — | ✅ v12 : 8 éléments, état refusé hors liste, matière effacée | — |
| **Vinted (simulateur)** : publication, messagerie (à valider / automatique / transmise), offres et lot, vente, bordereau, rappel, expédition | ✅ | — | ✅ v13 | — |
| Republication planifiée : autre ordre de photos, titre retouché, heures choisies | ✅ | — | ✅ v13 ; créneaux espacés vérifiés à part (9 h 00 puis 9 h 12, 18 h pour les heures choisies) | — |
| Consigne glissée dans un message d'acheteur | ✅ | — | ✅ v13 : transmise, aucune réponse automatique | — |
| Copie périmée d'un navigateur après une vente du moteur | ✅ | — | ✅ v13 : l'étape « En ligne » n'est pas écrasée | — |
| Vinted mode assisté : tâches, aucune action automatique | ✅ | — | ✅ v13 | — |
| Tableau de bord : CA, marge, taux de vente, délai, marques, notifications | ✅ | — | ✅ v13 : 17 €, 13 €, 50 % | — |
| **Relier un compte Vinted** : écran de connexion tant que rien n'est relié (publication refusée), compte de démonstration, mode assisté | ✅ | ✅ PC (12/11) : écran de connexion affiché, puis compte de démonstration relié et Accueil avec ses onglets | ✅ v13 | — |
| **API officielle Vinted Pro Integrations** : requêtes signées, jeton erroné refusé, référentiel v1, catégorie/taille/colis proposés, photos finales préparées, envoi, validation suivie, refus d'une annonce (retour à l'atelier), vente remontée des commandes, transporteur, suivi, bordereau PDF, retrait, déliaison | ✅ | ⛔ aucun compte Vinted Pro autorisé ni jeton | ✅ v14 (faux serveur qui vérifie la signature, l'horodatage, les champs et télécharge les photos) | Accès accordé par Vinted (liste d'autorisation) |
| Liens publics des photos : signés, temporaires, limités aux photos préparées | ✅ | — | ✅ v14 : signature modifiée ou lien inventé → 404 | — |
| Jeton Vinted Pro et clés IA jamais renvoyés au navigateur | ✅ | — | ✅ v14, v15 | — |
| **Réglages › IA et services** : clés saisies dans l'app (masquées, gardées sur le PC), test gratuit de la clé Claude, priorité sur .env.local, effacement, refus depuis le réseau, IA activée sans redémarrer | ✅ | ⛔ pas de clé | ✅ v15 | — |
| **Mise en page Gentelella** : barre latérale à sections, rail (studio), tiroir mobile, barre du haut (recherche, messages, notifications) | ✅ | ✅ PC (12/11) : tableau de bord, Compte Vinted, IA et services et Accueil Vinted affichés dans une fenêtre de 800 px, aucune erreur en console | ✅ captures 1440, 1100 et 390 px ; aucun défilement horizontal à 390 px | — |
| **Blocs de description réutilisables** : ajout en un clic, sans doublon ; bloc « automatique » ajouté à chaque rédaction | ✅ | — | ✅ v16 | — |
| **« Tout publier »** : publications planifiées une par une, espacées | ✅ | — | ✅ v16 : 2 articles, au moins 30 min d'écart | — |
| **Publication programmée** : date passée refusée, rien avant l'heure, publiée à l'heure | ✅ | — | ✅ v16 | — |
| **« Dernier prix ? »** : réponse chiffrée selon la remise acceptée et le plancher | ✅ | — | ✅ v16 : 17 € au lieu de 18 € ; « déjà mon dernier prix » sans marge de manœuvre | — |
| **Relance des favoris** (simulateur) : une offre par personne, plancher respecté, plafond par jour, réponse de l'acheteur | ✅ | — | ✅ v16 : offres à 15 € (20 %), rien tant que le réglage est coupé | — |
| Relance des favoris sur un compte réel : tâche avec prix et message à copier, rien d'envoyé | ✅ | ⛔ pas de compte Vinted utilisé | ✅ v16 (mode assisté) | L'app ne voit pas qui met en favori : nombre saisi à la main |
| **Tous les bordereaux d'un coup** | ✅ | ⛔ pas de jeton Vinted Pro | ✅ v16 (simulateur : une page, un bordereau par feuille) ; v14 (API officielle : ZIP des PDF, faux serveur) | — |
| **Extension Chrome d'assistance** : jeton (créé, masqué, révoqué), accès refusé sans jeton ou depuis le réseau, formulaire de vente rempli (titre, description, prix, photos), « C'est publié », réponse proposée et insérée, aucun bouton cliqué ; article sans prix nommé avec ce qui manque | ✅ | ✅ PC (13/11, essai de Johan) : panneau affiché sur le vrai vinted.fr, titre, description, prix et 3 photos remplis dans un brouillon ; défauts relevés (photos en double au second clic, panneau sur le bouton « Ajouter », photos périmées envoyées) corrigés le 14/11 (extension 1.1.0), correction pas encore rejouée sur vinted.fr | ✅ v17 : extension chargée dans Chrome, face à une page qui reprend les champs de vinted.fr | — |
| Extension : photos jamais redéposées, repli après remplissage, déplacement mémorisé, Échap, recherche « r0001 », hauteur fixe sans défilement horizontal, photos périmées écartées, statut « À compléter » affiché | ✅ | ◐ pas encore rejoué sur vinted.fr | ✅ v17 | — |
| Retours d'interface du 13/11 (D55) : marque mal orthographiée, doublons, « Prêt » sans état, rédaction, étapes cliquables, titre d'onglet, miniatures finales, compteurs, recherche du haut, 404, nom du compte, pages Vinted, réglages du mode assisté | ✅ | ◐ installé et compilé sur le PC (14/11), pages en 200, 404 en français ; pas rejoué à la main | ✅ v18 | — |
| **Refonte de la navigation** (D56–D60) : barre latérale par étapes, plus d'onglets Vinted, redirection `/import`, page Stock (filtres dans l'adresse, recherche, tri, vues, sélection, emplacement et suppression groupés), accueil « À faire », Réglages › Annonces, « À compléter » avec raisons, Revue rapide (état et prix manquants, articles à finir dans leur fiche), fiche (fil d'Ariane, précédent/suivant au clavier, barre d'action), Publier (onglets, miniature, raison, menu), bandeaux, palette Ctrl+K, contraste AA, aucun débordement à 390 px | ✅ | ◐ installé et compilé sur le PC (14/11 au soir, 54 fichiers vérifiés) : 18 pages en 200, `/import` redirigé, 404 en français, onglet « Stock · REWEAR STUDIO » ; depuis le réseau, stock, Vinted et réglages toujours refusés (401, extension 403) ; pas rejoué à la main | ✅ v19 (15 vérifications) ; tests existants adaptés aux nouveaux écrans | — |
| **Corrections de l'audit — sécurité** (D61, D63) : nom de site inconnu refusé (403), Wi-Fi fermé au premier lancement, ouvert puis refermé d'un clic, choix gardé ; jeton d'extension haché | ✅ | ◐ installé sur le PC (voir plus bas) | ✅ v20, v17 | — |
| **Sauvegarde et restauration** (D62) : base + photos sans les clés, avertissement « même disque », « Restaurer » après copie de sécurité | ✅ | ◐ installé sur le PC | ✅ v20 : base de 240 Ko et 12 fichiers copiés ; article supprimé retrouvé après restauration | Sauvegarde sur un autre disque : à choisir par Johan |
| **Stock par paquets de 60, suppression annulable, actions groupées, export CSV, raccourcis** (D68 à D70) | ✅ | ◐ installé sur le PC | ✅ v20 : 72 articles → 60 + « Voir plus (12) » ; −80 % arrêté au plancher 7 € ; 10 vendus ; CSV 11 lignes avec BOM ; « Annuler » puis effacement à 10 s | — |
| « Tout valider » sauf repassage IA (D71) | ✅ | — | ✅ full_flow | — |
| **Extension 1.2** (D72 à D75) : diagnostic, article par numéro d'annonce, titre ambigu refusé, auteur non reconnu signalé, Shadow DOM fermé, panneau seulement sur Vendre/Messages/annonce, ouverture auto réglable, copier-coller, chemin de catégorie, republication assistée, « C'est publié » 24 h sur la page de l'annonce | ✅ | ⛔ à essayer sur le vrai vinted.fr (recharger l'extension) | ✅ v17 : 18 vérifications | Repère de la grille photos de Vinted à relever |
| Écrans d'erreur, messages « clé manquante » vers Réglages, journal écrit, conversations effacées après 180 jours (D64, D76) | ✅ | — | ✅ v20 (messages), v2_demo, v11 ; journal vérifié sur le banc | Effacement à 180 jours : non déclenché en test (aucune conversation assez vieille) |
| **Tests unitaires** (`npm test`, Vitest) : plancher, offres, messages d'acheteurs, textes, prix conseillé, regroupement, chiffres, CSV | ✅ | — | ✅ 45/45 ; `npm run check` vert (types, lint sans avertissement, knip) | — |
| Accès depuis un appareil du Wi-Fi non relié | ✅ | ✅ PC (14/11) : requêtes envoyées à l'adresse réseau du PC (vues par l'app comme un autre appareil) : stock, Vinted, réglages de l'IA et de l'extension → 401, extension → 403 | ✅ v10, v17 | — |
| Accès à l'article d'un autre utilisateur | — | — | — | Sans comptes ; sur le réseau, seuls les appareils reliés au PC ont accès (stock, fichiers, IA, Vinted) |

## Critères d'acceptation du brief

| Critère | Résultat |
|---|---|
| 1. Importer ses propres photos | ✅ vérifié sur le PC avec de vraies photos |
| 2. Préparer une présentation fidèle | ✅ détourage local réel, pixels d'origine conservés, logo intact |
| 3. Générer et modifier son annonce | ✅ par règles (réel) ; par Claude en simulation seulement |
| 4. Sauvegarder son travail | ✅ brouillons conservés au rechargement (banc) |
| 5. Exporter les résultats | ✅ ZIP vérifié sur le banc et sur le PC |
| 6. Comprendre et résoudre les erreurs | ✅ messages par photo, relance, annulation, secours par règles (banc) |

## Ce qui reste non vérifié

- Qualité et coût réels de Photoroom, fal.ai et Claude : aucune clé disponible. Les intégrations suivent la documentation officielle et sont testées contre un serveur qui imite leurs formats, pas contre les services eux-mêmes.
- Usage réel depuis un téléphone sur le Wi-Fi (simulé seulement) : appareil photo, conversion HEIC de l'iPhone, pare-feu Windows.
- Regroupement par vêtement sur une vraie séance photo : testé sur des photos de synthèse (fonds, couleurs et main simulés) ; la détection de la main n'a jamais vu de vraie main.
- Import en masse, lot, revue rapide, messagerie, offres et ventes sur le PC de Johan : la version du 12 novembre y est installée, compilée et lancée (9 pages et routes interrogées, toutes en 200 ; tableau de bord, Compte Vinted, IA et services et Accueil Vinted ouverts), mais ces parcours n'y ont pas été rejoués un par un ; ils ne sont vérifiés que sur le banc.
- Messagerie avec Claude et analyse réelle : testées avec un faux serveur Claude, pas avec la vraie clé.
- Vrai Vinted : l'API officielle n'a été testée que contre un faux serveur conforme à la documentation (aucun compte Pro autorisé). À faire au premier jeton : relier en environnement de test (sandbox), envoyer une annonce, vérifier sa validation, puis seulement passer en production. Le mode assisté n'a été testé qu'avec des messages et offres saisis à la main.
- Fonctions du 13 novembre (favoris, dernier prix, « Tout publier », programmation, bordereaux d'un coup, blocs) : vérifiées sur le banc ; sur le PC de Johan, seulement l'affichage des écrans après installation.
- Extension sur le vrai vinted.fr : le premier essai de Johan (13/11) a rempli titre, description, prix et photos d'un brouillon. Les corrections du 14/11 (pas de photos en double, repli, déplacement) ne sont vérifiées que sur une copie des champs : la détection des photos déjà présentes lit les images de la zone photos de Vinted, à confirmer sur le vrai formulaire.
- Le retrait des métadonnées n'a pas pu être observé sur les photos de Johan, qui n'en contenaient déjà aucune : il est vérifié sur des photos de test géolocalisées.

## Batterie du 15 novembre (corrections de l'audit)

34 scénarios de bout en bout : 29 réussis du premier coup ; 5 échouaient sur des textes de test devenus faux (anciens messages « FAL_KEY », consigne d'analyse renommée dans le faux serveur Claude, bandeau IA retiré de la fiche). Tests corrigés, les 5 relancés : réussis. v10, v17 et v20 relancés après les derniers changements : réussis. Plus 45 tests unitaires.

## Relancer les tests

Scripts dans le banc de test (hors dépôt) : `bash run_all.sh` après `npx next build`. Chaque scénario part d'un navigateur vierge et d'un dossier de stock vide.
