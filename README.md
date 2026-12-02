# REWEAR STUDIO

Studio de préparation d'annonces Vinted : photos améliorées **fidèles à l'article**, titre et description **vérifiés**, export prêt à publier à la main.

Parcours : **Photos → Présentation → Annonce → Export**, puis suivi du stock : **Brouillon → Prêt → En ligne → Vendu → Expédié**.

## Démarrer

Prérequis : Node.js 22.13 ou plus récent (24 conseillé : la base du stock utilise `node:sqlite`).

```bash
npm install
npm run model                # détourage IA local et gratuit : télécharge U²-Net (176 Mo, empreinte vérifiée)
npm run build && npm run start   # http://localhost:3000 (usage normal, stock sur le PC)
```

- Sans `npm run model` ni clé, l'app tourne en « Mode démonstration » (détourage simulé, signalé comme tel).
- Clés facultatives (Claude, fal.ai) : **Réglages › IA et services** dans l'app (depuis le PC), effet immédiat ; ou `cp .env.example .env.local`, remplir, redémarrer (Photoroom : `.env.local` seulement). Aucune n'est nécessaire pour retoucher, rédiger et exporter.
- `npm run start` lance `server.mjs`, qui active le **stock sur le PC** (voir plus bas). Ne lancez pas `next start` directement : le stock resterait dans le navigateur. `npm run dev` sert seulement à modifier le code.
- Ouvrez l'app avec `http://localhost:3000`. Une autre adresse (nom de site inconnu) est refusée : c'est une protection contre les pages web qui essaieraient de parler à l'app.
- Variante de modèle à licence MIT, plus lente : `npm run model -- birefnet-lite-512`, puis `LOCAL_SEGMENT_MODEL=birefnet-lite-512` dans `.env.local`.
- Régénérer les textures de fond et l'article d'exemple : `npm run assets` (Python 3 + numpy + Pillow).

### Stock sur le PC

Avec `npm run start`, articles, photos, préréglages et décors sont enregistrés **sur le PC** : base SQLite `data/rewear.sqlite` et photos dans `data/fichiers/` (dossier modifiable avec `REWEAR_DATA_DIR`).
- **Sauvegarde automatique** une fois par jour (Réglages › Sauvegarde) : copie de la base (les 7 dernières sont gardées) et copie des photos, dans `data/sauvegardes/` par défaut. Choisissez de préférence un dossier sur **un autre disque** (clé USB, disque externe, dossier synchronisé) : l'app vous prévient si la sauvegarde est sur le même disque que le stock. « Restaurer » remet une copie en place après une copie de sécurité de l'état actuel. Les clés (`cles.json`) ne sont jamais copiées.
- Au premier lancement, ce qui était déjà dans le navigateur du PC y est **copié automatiquement** (une seule fois ; la copie du navigateur n'est pas effacée).
- `REWEAR_STORAGE=navigateur` revient à l'ancien fonctionnement (tout dans le navigateur).

### Depuis le téléphone (même Wi-Fi que le PC)

1. Sur le PC : `npm run build`, puis `npm run start`. Par défaut, l'app n'écoute **que ce PC** : l'accès depuis le Wi-Fi s'ouvre tout seul quand vous créez un QR code, et se referme d'un clic (Réglages › Données, ou la fenêtre « Relier mon téléphone »). Le choix est gardé dans `data/reseau.json`.
2. Ouvrez **Ajouter des articles** → **« Relier mon téléphone »** : un QR code s'affiche, valable 10 minutes, à usage unique.
3. Scannez-le avec l'appareil photo du téléphone : le téléphone est relié et arrive sur la page **« Envoyer des photos au PC »**. Les photos prises ou choisies arrivent dans le lot d'import du PC, triées par vêtement.
4. Le téléphone relié peut aussi ouvrir le stock complet. Retirez-le à tout moment depuis le PC (« Appareils reliés »).

Un appareil du réseau qui n'est pas relié ne voit rien : ni stock, ni photos, ni IA (les crédits restent protégés). Si la page ne s'ouvre pas sur le téléphone, autorisez « Node.js » sur les réseaux privés dans le pare-feu Windows et vérifiez que le Wi-Fi du PC est en réseau « privé ».

## Ce que fait l'application

**Navigation** (barre latérale, dans l'ordre du travail)
- **Accueil** · **Préparer** : Ajouter des articles, Stock, Revue rapide · **Vendre sur Vinted** : Publier, Messages et offres, Ventes et expéditions, Planning · en bas : Réglages, Historique. Les libellés sont définis une seule fois (`src/lib/nav.ts`) et repris partout : barre latérale, titres, fil d'Ariane, onglets du navigateur, palette.
- Barre dépliée par défaut sur toutes les pages, fiche article comprise ; repliée, chaque icône a une infobulle ; le choix est mémorisé.
- **Ctrl/Cmd + K** : palette de recherche (articles par référence, titre, marque ou emplacement ; pages ; actions comme « Lancer la revue »).
- Anciennes adresses : `/import` redirige vers `/ajouter/lot`.

**Ajouter des articles** (`/ajouter`) : un article (jusqu'à 20 photos), l'import en masse (`/ajouter/lot`), ou le téléphone (QR code).
- **Photo express** (en haut de la page) : une photo prise telle quelle (sur le lit, au sol), à l'appareil photo ou depuis la galerie. L'article est créé et la retouche (fond, lumière, cadrage) démarre aussitôt si le détourage est gratuit (local ou simulé) ; avec un service payant, rien ne part sans un clic sur « Retoucher ». La carte dit où la photo est traitée.

**Stock** (`/stock`)
- Grille (miniature de la version retouchée, référence, titre, prix, statut, ancienneté, emplacement) ou liste compacte, au choix (mémorisé).
- Filtres par statut avec compteurs, gardés dans l'adresse (`/stock?statut=a-completer`), recherche (référence, titre, marque, emplacement, prix), tri (récents, plus anciens en stock, prix, référence).
- Sélection multiple : préparer les photos pour l'extension, programmer (toutes les 15 min à partir de l'heure choisie), changer d'emplacement, supprimer.
- Pour un article « À compléter », la raison est écrite sur la carte (« état à indiquer », « 2 photos à valider », « prix à fixer »…).

**Accueil** (`/`) : étapes Brouillon → À compléter → Prêt → En ligne → Vendu → Expédié (chacune ouvre le Stock filtré), bloc **À faire** (colis à expédier, offres, messages, tâches Vinted, informations à confirmer, articles à compléter, brouillons à préparer, articles prêts), zone de dépôt, traitement par lot, chiffres clés, 6 articles récents. L'article d'exemple n'est proposé que tant que le stock est vide.

**Import en masse** (`/ajouter/lot`)
- Un dossier entier ou toutes les photos d'une séance, sans limite de nombre ; HEIC converti en JPEG automatiquement ; envoi depuis le téléphone par QR code.
- Tri par heure de prise de vue (EXIF), puis regroupement par vêtement sans IA : temps écoulé, couleur dominante, et photos « séparateur » (feuille blanche ou main devant l'objectif) écartées automatiquement.
- Écran de vérification : déplacer une photo, fusionner, couper aux ciseaux, écarter et réintégrer ; raison de chaque coupure affichée ; le lot survit à un rechargement.
- Création des articles en un clic, avec rôles devinés (face, dos, étiquette…).

**Traitement par lot** (accueil)
- Prépare tous les articles « à l'atelier » d'un coup : détourage, redressement, recadrage et lumière de chaque photo, puis rédaction des annonces, avec une seule barre de progression et un bouton « Annuler le lot ».
- Fond choisi selon la couleur du vêtement (blanc pour le foncé ou le coloré, gris clair pour le clair), jamais par-dessus un fond choisi à la main ou par un préréglage.
- Repassage IA (gratuit avec Cloudflare, sinon payant avec fal.ai) limité à la photo principale de chaque article, sur option.
- Coût prévu affiché avant le clic, fournisseur nommé ; « Relancer les erreurs » à la fin.

**Photos**
- Import multiple par glisser-déposer, galerie ou appareil photo (mobile). JPEG, PNG, WebP, 25 Mo et 20 photos max par article.
- HEIC : décodé si le navigateur le sait (Safari), sinon message explicite avec la marche à suivre. Sur iPhone, le bouton « Galerie » convertit automatiquement en JPEG.
- Rôle par photo (face, dos, logo, étiquette, détail, défaut), réorganisation par glisser (poignée) ou menu, photo principale, exclusion de l'export.
- L'original est toujours conservé tel quel.

**Retouche, sans réinventer l'article**
- L'IA ne fait que le **détourage** (un masque), **par défaut en local et gratuitement** (U²-Net sur le PC, aucune photo envoyée à un tiers). L'image finale est composée dans le navigateur : pixels d'origine de l'article, nouveau fond, ombre douce calculée à partir du masque.
- Ajustements plafonnés : exposition (+0,4 EV max en auto) et balance des blancs (±8 % par canal), avec un curseur d'**intensité** de la correction automatique. Un interrupteur désactive tout pour garder les couleurs strictement d'origine.
- Centrage, cadrage et redressement automatique (±10°, seulement si le gain est net). Rotation manuelle possible.
- Les gros plans (étiquette, logo, détail, défaut) gardent leur fond par défaut. Le recadrage de détail n'utilise que les pixels de la photo choisie.
- Comparateur avant/après **aligné pixel à pixel**, vue « Retiré » (zones supprimées en rouge), agrandissement en taille réelle.
- Régénération d'une seule photo, jusqu'à 4 versions par photo, choix « Retouchée / Originale », validation photo par photo.
- Contrôles automatiques : article coupé par le cadre, détourage douteux, photo sombre ou floue.

**Note sur 10** (sous l'aperçu de chaque photo, et pastille sur l'image)
- Barème sans IA, à partir des contrôles existants : fond 3, lumière 3, cadrage 2, netteté 2 (`src/lib/photo-score.ts`).
- Pour chaque point, ce qui va ou la correction à faire (photo pas retouchée, détourage douteux, photo sombre, réglage fort, article coupé ou trop petit, flou). Un gros plan au fond d'origine n'est pas pénalisé ; un gros plan flou l'est davantage.
- Note « provisoire » tant que la photo n'est pas retouchée ; moyenne de l'article sur les photos exportées.

**Sélection multiple et préréglages**
- Bouton « Sélectionner » puis « Tout sélectionner » : retouche, repassage, fond, validation, exclusion ou suppression en un clic sur toutes les photos choisies. Les curseurs (lumière, chaleur), la version exportée et le fond s'appliquent alors à toute la sélection ; rotation et recadrage de détail restent propres à chaque photo.
- Préréglages réutilisables (Réglages › Annonces, ou « Enregistrer ces réglages comme préréglage » dans le studio) : fond ou scène, marge de recadrage, cadrage et format d'export, lumière, repassage, longueur de description. Un préréglage « par défaut » s'applique à chaque nouvel article.

**Fonds réalistes et repassage**
- Fonds sans IA : blanc, gris clair, beige, tapis blanc, tapis noir, parquet clair, béton gris, pierre claire, drap blanc, ou fond d'origine avec lumière améliorée.
- Scènes réalistes générées par IA (`FAL_KEY`) : tapis noir et plante, gris studio, béton, lin beige, parquet chevron, marbre blanc, ou une description libre. Seul le décor est généré, une fois, puis réutilisé ; le vêtement y est posé avec ses pixels d'origine.
- Marge de recadrage : serré, normal, large.
- Repassage IA (retrait des plis) : **gratuit** avec Cloudflare Workers AI (modèle FLUX.2 [klein] 4B, environ 90 photos par jour sans carte bancaire ; identifiant de compte et jeton dans Réglages › IA et services, ou `CLOUDFLARE_ACCOUNT_ID` et `CLOUDFLARE_API_TOKEN`), en définition réduite (entrée 512 px, rendu 1024 px), couleurs du vêtement recalées ensuite sur la photo d'origine (le modèle peut les ternir). Son filtre automatique refuse les photos où un logo est bien visible (essai : face d'un t-shirt Reebok refusée, dos accepté) ; le message le dit. Ou payant avec fal.ai (`FAL_KEY`, Nano Banana 2 en 2K) : choisi seulement s'il est le seul configuré, ou avec `DEWRINKLE_PROVIDER=fal`. Quota gratuit atteint : la photo passe en erreur avec un message clair, rien n'est facturé, il revient à minuit UTC. Désactivé par défaut, jamais sur étiquette, logo, détail ou défaut. Le vêtement étant redessiné, la vue « Modifié » montre en jaune les pixels changés, et la photo n'est **pas exportée** tant qu'elle n'a pas été comparée et validée.

**Annonce**
- Analyse des photos par Claude, en sortie JSON stricte : chaque information est **« Proposée par l'IA »** jusqu'à votre confirmation.
- Marque, taille, matière et état n'apparaissent **jamais** dans le texte sans confirmation. Aucune déduction d'authenticité à partir d'un logo.
- Titre court et trois longueurs de description (courte, standard, détaillée), modifiables, copiables, régénérables. La régénération conserve les informations confirmées et vous avertit avant d'écraser une modification manuelle.
- Vérification par règles côté serveur de chaque texte IA : pas de hashtag, pas d'emoji, pas de « neuf », « authentique », « aucun défaut », « comme neuf », pas de promesse d'envoi ni de visibilité, pas de mesures inventées. En cas d'écart : une nouvelle tentative, puis une rédaction par règles, signalée.
- Les mêmes règles s'appliquent en direct au texte que vous modifiez.
- **Blocs réutilisables** (« Mes blocs » sous la description) : ce que vous répétez d'une annonce à l'autre, ajouté en un clic ou automatiquement à chaque rédaction.

**Bio de profil**
- Carte « Bio de profil » (Réglages › Annonces) : prénom, catégories, style, tailles, ton sobre ou chaleureux.
- Les engagements (délai d'envoi, vêtements lavés, maison non-fumeur, sans animaux, lots, offres) n'apparaissent que s'ils sont cochés.
- Contrôle en direct : pas de coordonnées, de lien, de réseau social ni de paiement hors Vinted, pas de promesse non cochée, de garantie générale ni de remboursement. Copie en un clic, enregistrée sur l'appareil.

**Contrôles de cohérence**
- L'analyse vérifie le rôle de chaque photo (le rôle indiqué n'est qu'un indice) et choisit la meilleure vue d'ensemble comme photo principale. Les rôles devinés à l'import et la principale non choisie par vous sont corrigés automatiquement (résumé affiché) ; un rôle ou une principale choisis à la main ne sont jamais écrasés : l'IA les propose seulement (« Appliquer les propositions »).
- **Sans IA** : rôles devinés d'après le contenu des photos à l'import (vue d'ensemble, dos, étiquette), silhouette haut ou bas comparée au type saisi, photo principale en gros plan signalée avec échange en un clic.
- Alerte si le type confirmé ne correspond pas aux photos (« Les photos montrent plutôt : T-shirt », correction en un clic).
- Photo qui semble montrer un autre article (tissu ou couleur différents) : badge « Autre article ? », explication, rappel avant export.
- Photo principale en gros plan (étiquette, logo, détail, défaut) : avertissement et bouton pour mettre la vue de face en premier.
- Réglage fort (chaleur ≥ 20 ou lumière ≥ 35) : avertissement « couleurs possiblement faussées » et remise à zéro en un clic.
- Fond conseillé selon le vêtement retouché : gris clair pour un vêtement clair, blanc sinon.
- Les défauts, notes et indices de l'IA désignent une photo par son numéro : ils sont renumérotés à chaque changement d'ordre, pour que l'annonce ne renvoie jamais vers la mauvaise photo.

**Export**
- Téléchargement photo par photo ou en ZIP (JPEG ou PNG, cadrage d'origine, carré ou 3:4, sans jamais couper l'article).
- Noms explicites et numérotés (`short-atelier-nord-bleu-marine-taille-m-01-face.jpg`), annonce en `.txt`, originaux en option : **position GPS, appareil et date retirés**, pixels intacts.
- Partage natif des photos sur mobile, copie du titre et de la description.

**Catégorie et prix** (section de l'annonce)
- Rayon (Femmes, Hommes, Enfants ; rayon par défaut mémorisé) et catégorie Vinted proposée d'après le type (libellés relevés sur vinted.fr), à confirmer ou corriger.
- Prix conseillé à partir de prix comparables collés (texte d'une recherche Vinted ou un prix par ligne ; prix « protection acheteurs incluse » et frais d'envoi ignorés) et de vos ventes passées de la même catégorie (même marque : poids double). Médiane, fourchette, et **plancher** = prix d'achat + marge minimale (3 € par défaut) : jamais de conseil en dessous.
- Prix payé par l'acheteur affiché (protection acheteurs : 0,70 € + 5 %).

**Revue rapide** (`/revue`)
- Fait défiler ce qui se règle au clavier : propositions de l'IA (type, marque, taille, couleur, état, matière, coupe), état manquant (obligatoire sur Vinted), catégorie, prix conseillé ou à saisir.
- Ce qui ne se règle que dans la fiche (photos à valider, texte à rédiger…) est listé à part, article par article, avec la raison et un lien.
- Au clavier : Entrée valide (ou corrige), ↓ passe, ↑ revient, 1 à 5 choisit l'état Vinted, Échap quitte. Une valeur vidée efface la proposition.
- À la fin, « Mettre à jour les annonces » réécrit seulement les annonces touchées.

**Vinted** (`/vinted`, stock sur le PC uniquement)
- **Relier votre compte** (`/vinted/compte`) : tant que rien n'est relié, l'espace Vinted affiche l'écran de connexion et le moteur ne fait rien. Trois types de compte :
  - **Vinted Pro · API officielle** (Vinted Pro Integrations, réservée par Vinted aux comptes Pro autorisés) : jeton du portail Vinted Pro (testé avant d'être retenu, gardé sur le PC), environnement de test ou réel, adresse publique https par laquelle Vinted télécharge les photos. Les annonces partent vraiment ; ventes, transporteur, suivi et bordereau PDF remontent.
  - **Compte classique · mode assisté** : aucune action automatique sur vinted.fr ; chaque publication, republication ou réponse devient une tâche, vous collez les messages et offres reçus.
  - **Compte de démonstration** (simulateur) : faux acheteurs, messages, offres, lots, ventes, bordereau fictif ; « +1 h », « +24 h », « Effacer la simulation ».
- Pages : **Publier** (onglets À poster · Programmés · En ligne ; chaque ligne : miniature, statut, prix modifiable, une action principale, les autres dans le menu « … », et la raison écrite en clair quand la publication est impossible), **Messages et offres**, **Ventes et expéditions**, **Planning**, **Tâches Vinted** (`/vinted`, depuis l'accueil), **Historique**, et dans Réglages : **Compte Vinted**, **Règles Vinted**. Les notifications passent par la cloche.
- Seuls les articles « Prêt » se publient.
- **Poster** avec l'API officielle : catégorie, taille, état et format de colis du référentiel Vinted (proposés d'après la fiche, à confirmer), marque, puis « Préparer les photos » (photos finales rendues, sans métadonnées) et « Envoyer à Vinted » (file d'attente, synchronisation espacée). Refus de Vinted : annonce retirée, article remis à l'atelier, raison affichée.
- Une seule interface `VintedConnector` : le moteur ne sait pas quel compte il utilise. Messages et offres restent assistés même avec l'API officielle (elle n'y donne pas accès).
- Publication automatique des articles « Prêt » (avec titre et prix), espacée dans le temps et dans une plage horaire. **« Tout publier »** planifie d'un clic tous les articles prêts, un par un ; **« Programmer »** fixe la date et l'heure d'un article.
- Republication selon des règles (21 jours sans vente, ou peu de vues à 7 jours) : photos dans un autre ordre, titre légèrement modifié sans rien inventer, aux heures choisies, plafond par jour.
- Messagerie : réponse tirée uniquement de la fiche (mesures, défauts, état, taille, matière, délai d'envoi) ; question hors fiche (rendez-vous, photo en plus…) transmise ; mode automatique ou à valider ; rédaction par Claude en option (payante).
- « Dernier prix ? » : réponse chiffrée, prix demandé moins la remise que vous acceptez déjà, jamais sous le plancher.
- **Relance des favoris** (réglage) : un prix réduit proposé une fois à chaque personne qui met un article en favori, plafonné par jour. Compte de démonstration : l'offre part seule. Compte réel : une tâche avec le prix et le message à copier, dès que le nombre de favoris saisi sur la fiche augmente.
- Offres : accepter au-dessus du seuil (plancher respecté), contre-offre à mi-chemin, refus poli ; remise sur les lots (10 % à 2, 15 % à 3+) ; jamais sous le plancher sans confirmation.
- **Tous les bordereaux d'un coup** (onglet Ventes) : un ZIP des PDF de Vinted avec l'API officielle, une page à imprimer avec le simulateur.
- Après la vente : remerciement, bordereau, tâche d'expédition, rappel à 2 jours, « Marquer expédié » ; l'article passe en Vendu puis Expédié.
- Journal de chaque action (vous, règle, simulateur, assistant) et planning des actions prévues, annulables.

**Extension Chrome « REWEAR pour Vinted »** (dossier `extension/`, compte classique en mode assisté)
- Installation : `chrome://extensions` › Mode développeur › « Charger l'extension non empaquetée » › dossier `extension/` ; puis jeton créé dans **Réglages › IA et services › Extension Chrome**, collé dans les réglages de l'extension.
- Sur vinted.fr › Vendre : le panneau liste vos articles à poster ; « Remplir » dépose titre, description, prix et photos finales (préparées toutes seules dès qu'un article passe « Prêt », ou dans Publier › « Préparer toutes les photos »). En mode remplissage, il choisit aussi dans les listes de Vinted ce que la fiche confirme : catégorie (par la recherche « Trouver une catégorie » ; s'il reste plusieurs sous-catégories possibles, la liste reste ouverte, choix encadrés, et « Remplir marque, taille, état… » termine après votre clic), marque, taille, état, couleur et matière. Seul un libellé identique est choisi ; un choix déjà fait sur la page n'est jamais changé ; le reste est rappelé avec un bouton « Copier ». Vous cliquez vous-même sur « Ajouter ». « C'est publié » passe l'article « En ligne » dans REWEAR.
- **Retrouver vos annonces et conversations** (réglage « Retrouver mes annonces… », activé par défaut) : quand vous ouvrez **votre dressing**, l'extension relève les annonces affichées (titre, prix, marque, taille, état, vues, favoris, vendue ou non) et les envoie à REWEAR, qui en fait des articles « En ligne » (ou « Vendu ») avec leur photo, reliés à leur annonce. Faites défiler le dressing pour la suite. Ouvrir **une de vos annonces** complète l'article (description, catégorie, couleur, matière et les photos affichées par la page). Ouvrir **une conversation** l'ajoute à Messages, reliée à l'article. Lecture seule de ce que vous affichez : aucune requête vers Vinted, aucun clic, rien en arrière-plan. Il faut que l'app soit ouverte sur le PC pour créer les articles (toutes les 20 s).
- **Republier ou retirer en lot** (Vendre sur Vinted › Republier) : cochez des annonces en ligne, puis « Republier » (mêmes photos, même prix, même texte) ou « Retirer ». Sur vinted.fr, le panneau propose « Démarrer le lot ici » : l'extension ouvre l'ancienne annonce, la supprime (fenêtre de confirmation de Vinted comprise), ouvre « Vendre », remplit tout, puis **attend votre clic sur « Ajouter »** ; elle note la nouvelle adresse et passe à l'article suivant après 10 s. Barre de progression dans REWEAR et dans le panneau ; « Mettre en pause » (panneau) et « Arrêter » (REWEAR). Un seul lot à la fois.
- Dans une conversation : « Proposer une réponse » lit le dernier message de l'acheteur et propose une réponse tirée de la fiche ; « Insérer » la place dans la zone de saisie, vous envoyez.
- Elle ne clique jamais sur « Ajouter », « Sauvegarder » ni « Envoyer », n'appelle pas l'API de Vinted et ne lit pas vos cookies. En mode copier-coller, elle ne touche à aucun champ ni aucune liste.

**Chiffres clés** (accueil)
- Sur 7 jours, 30 jours ou depuis le début : chiffre d'affaires, marge brute, taux de vente, délai moyen avant vente, articles en ligne, stock immobilisé, marques qui se vendent le mieux.

**Stock et vente** (panneau « Stock et vente » de chaque article)
- Référence automatique (R-0001, R-0002…), emplacement physique (bac, carton…) avec suggestions, prix d'achat.
- Étapes Brouillon → À compléter → Prêt (calculées ; « Prêt » exige notamment l'état), puis En ligne → Vendu (prix de vente, marge brute) → Expédié, datées ; retour en arrière possible. Libellés, couleurs et icônes dans `src/lib/status.ts`.
- Âge (en stock depuis, en ligne depuis, vendu en), vues et favoris saisis à la main.
- Fiche article : fil d'Ariane « Stock › R-0001 · titre », article précédent / suivant dans l'ordre du Stock (J/K ou ←/→), barre du bas avec une seule action principale selon l'étape.

**IA et services** (`/reglages`, depuis le PC)
- Clé Claude et clé FAL saisies dans l'app : gardées dans `data/cles.json`, jamais renvoyées au navigateur (affichées masquées), prioritaires sur `.env.local`, actives sans redémarrer. Test gratuit de la clé Claude ; effacement en un clic.
- État du détourage local, connexion du téléphone, consommation et données.

**Mise en page** : reprise du tableau de bord **Gentelella v4** (MIT, Colorlib), en thème sombre : barre latérale par étapes du travail, tiroir sur mobile, barre du haut avec fil d'Ariane cliquable, palette Ctrl+K, notifications et badge de l'IA (avec « Activer l'IA »). Un gabarit de page commun (titre, sous-titre d'une ligne, actions à droite) ; texte secondaire contrasté (AA). Bandeau « IA partielle » seulement dans la fiche et la Revue rapide, masquable ; explication du mode assisté affichée une fois, puis badge ⓘ.

**Vos données et vos coûts** (badge en haut à droite, panneau « Services IA et données »)
- Tout reste chez vous : sur le PC (mode par défaut) ou dans le navigateur, sans compte ni copie en ligne. Durée de conservation chez chaque service tiers affichée.
- « Supprimer toutes mes données » : articles, photos, préréglages, décors, bio et compteur, après confirmation.
- Compteur de consommation par service, avec estimation quand le prix est publié.
- Coût et fournisseur annoncés avant chaque clic ; annulation de la retouche en cours ; 2 nouveaux essais automatiques au plus, seulement quand rien n'a pu être facturé.

## Architecture

| Élément | Choix |
|---|---|
| Interface | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Radix UI, Lucide |
| Serveur | `server.mjs` (Node) : sert l'app Next.js et fournit l'adresse réelle de chaque appareil (ce PC, ou un téléphone du réseau) |
| Persistance | Sur le PC : SQLite (`node:sqlite`) + dossier de fichiers, via `/api/store/*`. Repli : IndexedDB dans le navigateur. |
| Appareils | Appairage par QR code (`/api/pair`, code à usage unique 10 min), cookie d'appareil HttpOnly, liste et retrait (`/api/devices`), boîte d'envoi du téléphone (`/api/inbox`) |
| Backend | Routes API Next.js (Node), seules à détenir les clés (`.env.local` ou `data/cles.json` via `/api/settings/ai`) |
| Extension | Manifest V3 : script de contenu sur vinted.fr (panneau en Shadow DOM), service qui parle à REWEAR sur ce PC (`/api/ext/*`, jeton), page de réglages |
| Vinted | Moteur sur le PC (`/api/vinted/*`) ; API officielle Vinted Pro Integrations : client signé HMAC-SHA256 (`src/lib/server/vinted/vpi.ts`), file d'envoi et synchronisation (`official.ts`), photos par liens signés (`/api/public/photo/…`) |
| 1. Analyse | `POST /api/analyze` → Claude (Messages API, `output_config.format` JSON Schema) |
| 2. Rédaction | `POST /api/write` → Claude, puis validation par règles |
| 3. Retouche | `POST /api/retouch` → **modèle local** U²-Net ou BiRefNet-lite (onnxruntime-node + sharp, une photo à la fois), **ou** Photoroom `v1/segment` (`channels=alpha`) en synchrone, **ou** fal.ai BiRefNet en file d'attente (`202` + `GET /api/retouch/status`) |
| 3 bis. Repassage | `POST /api/dewrinkle` → Cloudflare Workers AI `flux-2-klein-4b` (réponse directe, gratuit) ou fal.ai `nano-banana-2/edit` (file d'attente), puis détourage de l'image repassée |
| 3 ter. Scènes | `POST /api/scene` → fal.ai `nano-banana-2` (texte vers image, fond seul), stockée sur l'appareil |

**Traitements longs.** Une requête courte par photo, aucune requête ouverte pendant des minutes. Le statut de chaque photo est enregistré. Les tâches fal.ai sont reprises après un rechargement, sans nouvel appel payant. Une tâche synchrone interrompue est marquée « interrompue » et se relance d'un clic.

**Ordre des fournisseurs de détourage.** `SEGMENTATION_PROVIDER` s'il est défini, sinon modèle local s'il est installé, sinon Photoroom, sinon fal.ai, sinon simulation. Un service payant n'est jamais choisi à la place du local sans réglage explicite.

**Garde-fous.** Clés côté serveur uniquement. Contrôle d'origine, taille maximale des requêtes, nom de site vérifié, écoute réseau seulement à la demande, limites de fréquence et de concurrence, anti-doublon (verrou par article et par photo), vérification des types d'image, protection SSRF sur les URL fal.ai, code d'accès optionnel (`APP_ACCESS_CODE`, cookie HttpOnly signé). Aucun appel payant avant un clic explicite ; le coût prévu est affiché avant.

## Mode démonstration

Sans modèle local ni clé, l'application démarre et affiche « Mode démonstration » partout où c'est pertinent :
- **Article d'exemple** : un short fictif « Atelier Nord », avec illustrations, masques et analyse d'exemple, tous étiquetés « Exemple ».
- **Vos photos** : détourage **simulé localement, sans IA** (modèle de couleur du fond + seuil). Approximatif, toujours signalé comme simulation.
- **Rédaction** : par règles, à partir de vos informations confirmées.
- **Analyse** : indisponible. Les champs se remplissent à la main.

Avec `npm run model`, le détourage devient réel et gratuit ; seules l'analyse et la rédaction IA restent indisponibles sans clé Claude. Les variables sont listées dans `.env.example` et dans le panneau « Services IA et données ».

## Tests

```bash
npm test          # tests unitaires (Vitest) des règles : prix plancher, offres, messages d'acheteurs, vérification des textes, regroupement des photos, note des photos
npm run check     # types + lint strict + code inutilisé (knip) + tests unitaires
```

Les scénarios de bout en bout (Playwright : parcours complet, mobile, mode IA avec fournisseurs simulés, erreurs, détourage local, extension face à une copie du formulaire Vinted, sauvegarde…) sont décrits dans `docs/06-validation.md`.

## Documentation

| Fichier | Contenu |
|---|---|
| `docs/01-audit.md` | Audit de départ |
| `docs/02-recherche-utilisateurs.md` | 27 retours d'utilisateurs sourcés |
| `docs/03-produit.md` | Besoins, cible, MVP, backlog |
| `docs/04-comparatif-ia.md` | Services d'IA d'image vérifiés, conservation des données |
| `docs/05-decisions.md` | Journal des décisions |
| `docs/06-validation.md` | Résultats de validation |
| `docs/07-limites-et-couts.md` | Coûts par action, estimation mensuelle, limites |

## Limites connues

Voir aussi `docs/07-limites-et-couts.md`.

- Photoroom, fal.ai et Claude n'ont été testés qu'avec des services simulés : aucune vraie clé n'était disponible.
- Extension Chrome : un essai réel sur vinted.fr (13 novembre, brouillon rempli, rien publié) ; les corrections suivantes ne sont testées que face à une copie des champs de vinted.fr. Vinted peut changer ses pages : un champ non trouvé est signalé dans le panneau. Même assistée, une extension reste un outil tiers aux yeux de Vinted.
- Pas de robot sur vinted.fr, contrairement aux extensions d'automatisation (Bleam, DoTB…) : sur un compte classique, rien ne part tout seul (publication, republication, messages, offres aux favoris). L'app calcule, rédige et planifie ; vous envoyez. Raison : Vinted interdit ces outils et peut suspendre le compte.
- Vinted : l'API officielle n'est ouverte qu'aux comptes Vinted Pro autorisés par Vinted ; elle a été testée contre un faux serveur conforme à la documentation, pas contre Vinted (aucun jeton disponible). Elle ne donne accès ni aux messages, ni aux offres, ni aux vues. Sans elle, pas d'automatisation (conditions d'utilisation de Vinted) : mode assisté.
- Le simulateur change l'étape de vos vrais articles (c'est voulu, pour tester le tableau de bord) : « Effacer la simulation » remet tout comme avant.
- Stock sur le PC : un seul PC « maître ». Deux appareils qui modifient le même article en même temps : la dernière modification l'emporte, et un écran déjà ouvert ne se met à jour qu'au rechargement.
- La sauvegarde automatique protège d'une erreur ou d'une base abîmée ; elle ne protège d'une panne du disque que si son dossier est sur un autre disque.
- Le regroupement automatique confond deux vêtements de même couleur photographiés à la suite sans séparateur : l'écran de vérification sert à corriger.
- Les limites de fréquence sont en mémoire par instance. Pour un usage public intensif, branchez un stockage partagé (ex. Upstash Redis).
- Le détourage ne vaut que la qualité du masque du fournisseur. Vérifiez les fines structures (cordons, franges) avec la vue « Retiré » ; en cas de doute, gardez l'original.
- Les textures tapis, parquet, béton, pierre et drap sont procédurales (générées par script, sans IA).
- Résolution d'export plafonnée à 2048 px (largement suffisant pour Vinted). Les originaux pleine résolution peuvent être ajoutés au ZIP.
- Clé Photoroom `sandbox_` : résultats filigranés, réservée aux tests.
- Le repassage IA est génératif : malgré les consignes données au modèle, un logo, une couleur ou un défaut peut être altéré. D'où la vue « Modifié » et la validation obligatoire avant export.
- Une scène générée appartient à l'appareil (comme les articles) : un préréglage qui l'utilise retombe sur le fond blanc sur un autre appareil.
- Sans clé Claude, les rôles et la silhouette sont lus sans IA (forme et texture) : fiable sur une photo à plat, approximatif sur une photo portée. « Photo d'un autre article » demande l'analyse Claude.
