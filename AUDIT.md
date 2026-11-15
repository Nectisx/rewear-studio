# Audit de REWEAR STUDIO

**Date** : 14 novembre 2026.

**Version auditée** : celle installée sur le PC ce soir, après la refonte de la navigation. L'app est en version 0.1.0 et l'extension en 1.1.1.

**Périmètre** :
- l'app, c'est-à-dire tout le dossier du projet (`C:\Users\AqmUser\Downloads\rewear-studio\rewear-studio`) ;
- l'extension, c'est-à-dire son sous-dossier `extension\`.

Pendant l'audit, aucun fichier du projet n'a été modifié ; seul ce rapport a été ajouté.

**Légende** :
- Priorité : **Critique** veut dire à faire tout de suite (perte possible de tout le travail). **Haute** veut dire à faire avant d'ajouter des fonctions. **Moyenne** est une amélioration nette. **Basse** est du confort ou de la propreté.
- Effort : **S** prend moins d'une demi-journée, **M** de 1 à 3 jours, **L** plus de 3 jours.

---

## 1. L'architecture en 10 lignes

1. L'app est en Next.js 16 (App Router, React 19, TypeScript strict). Elle est servie par `server.mjs` sur le PC (port 3000), qui note l'adresse réelle de chaque appareil.
2. Grâce à cette adresse, trois cas sont distingués. Le PC lui-même a un accès complet. Un téléphone relié par QR code est reconnu par un cookie. Tout autre appareil est refusé (`src/lib/server/store/access.ts`).
3. Les données sont rangées dans une base SQLite (`data/rewear.sqlite`) qui stocke chaque article sous forme de JSON, et dans un dossier de fichiers (`data/fichiers`). Le mode « navigateur » (IndexedDB) reste possible en secours.
4. Au démarrage, le navigateur charge tout le stock (`/api/store/all`) dans un store zustand. Il renvoie ensuite seulement ce qui a changé, regroupé toutes les 250 ms (`/api/store/batch`).
5. Les photos sont surtout traitées dans le navigateur (décodage, HEIC, composition sur le nouveau fond). Le détourage se fait sur le serveur : modèle local U²-Net (gratuit), ou Photoroom / fal.ai (payants).
6. Pour l'IA, `/api/analyze` et `/api/write` appellent Claude avec une sortie JSON imposée. Le texte est ensuite vérifié par des règles, avec une nouvelle tentative puis une rédaction par règles en secours. fal.ai sert au repassage et aux scènes.
7. Côté Vinted, un moteur tourne toutes les minutes dans le serveur (`instrumentation.ts` puis `timer.ts`). Il passe par une interface unique `VintedConnector`, qui a trois versions : simulateur, mode assisté, API officielle Vinted Pro.
8. L'extension (Manifest V3) a trois morceaux :
   - `content.js` affiche un panneau sur www.vinted.fr, isolé dans un « Shadow DOM » (une bulle que les styles de la page ne touchent pas) ;
   - `background.js` (service worker) garde le jeton et fait les appels vers REWEAR ;
   - REWEAR répond sur `http://localhost:3000/api/ext/*`, avec un jeton « Bearer ».
9. L'extension n'appelle jamais Vinted. Elle remplit le formulaire de vente (titre, description, prix, photos) ou la zone de message, et c'est toi qui cliques sur « Ajouter » et « Envoyer ».
10. Quand tu cliques sur « C'est publié », l'extension prévient l'app (`/api/ext/published`) et l'article passe « En ligne » dans REWEAR.

---

## 2. Ce que j'ai vérifié, et comment

| Contrôle | Résultat |
|---|---|
| Contrôle des types TypeScript (`npm run typecheck`) | 0 erreur |
| ESLint sur `src/` | 0 avertissement |
| ESLint sur tout le projet (`npm run lint`) | 3 avertissements, tous dans `extension/content.js` |
| `npm audit --omit=dev` | 0 vulnérabilité connue |
| `npm outdated` | 13 paquets avec une mise à jour mineure (ex. `@anthropic-ai/sdk` 1.5.0 → 1.8.0, `next` 16.4.5 → 16.4.6) |
| knip (code mort) | 16 fonctions ou constantes jamais utilisées ; `sharp` utilisé mais absent de `package.json` |
| jscpd (copier-coller) | 0,23 % de lignes dupliquées (10 petits blocs) : très bon |
| 20 pages × 2 tailles d'écran (1440 et 390 px), serveur de production neuf avec 2 articles | 0 erreur JavaScript ; seule erreur console : le 404 voulu de la page inexistante ; aucun défilement horizontal ; chargement entre 1,0 et 2,0 s |
| JavaScript chargé | 27 fichiers et 1,3 Mo bruts (environ 417 Ko compressés) sur chaque page ; le convertisseur HEIC (3,1 Mo) n'est chargé que s'il sert |
| **Stock simulé de 1 502 articles** | Accueil en 1,4 s. **Stock en 4,3 s, avec 1 502 cartes et 42 373 éléments dans la page.** Recherche en 0,27 s. Réponse de `/api/store/all` : 3,9 Mo |
| **Requête avec un nom de site étranger** (attaque dite « DNS rebinding », expliquée en 7.1) | **Acceptée** : `GET /api/store/all` répond 200, `GET /api/settings/ai` aussi |
| Extension chargée dans Chrome face à une copie du formulaire Vinted (scénario v17) | 14 vérifications réussies, 0 erreur JavaScript |
| Recherche de clés écrites en dur dans le code | aucune ; les fichiers `.env*` sont bien ignorés par git |
| Historique git | **un seul commit** (« Initial commit from Create Next App ») ; tout le travail depuis n'est pas enregistré (34 changements sur le PC) |

Ce que je n'ai pas pu vérifier :
- le vrai vinted.fr, auquel je ne touche pas ;
- l'IA avec de vraies clés, car aucune n'est configurée ;
- un vrai téléphone sur le Wi-Fi.

Les tests automatiques (33 scénarios) se trouvent dans mon banc de test, pas dans ton projet. Voir 11.2.

### Ce qui est déjà solide (à garder)
- TypeScript en mode strict, aucun `any`. Toutes les entrées d'API sont validées avec zod.
- Les clés ne quittent jamais le serveur et ne s'affichent que masquées (`src/lib/server/secrets.ts`).
- L'extension demande le minimum de droits (`storage` et `localhost`). Elle ne lit pas tes cookies Vinted et ne clique jamais à ta place.
- L'IA ne remplace jamais une information que tu as confirmée. Tout texte d'IA est vérifié, avec un secours par règles (`src/app/api/write/route.ts:85-102`).
- Le message d'un acheteur est traité comme une donnée, jamais comme une consigne (`src/lib/server/vinted/engine.ts:284`).
- Très peu de copier-coller, et des noms de fichiers clairs.

---

## 3. Comparaison avec ce que tu vises

| Fonction visée | État | Où | Ce qui manque |
|---|---|---|---|
| Importer toutes les photos du téléphone | **Partiel** | QR code puis page « Envoyer des photos au PC » (`src/components/phone/send-photos.tsx`), import en masse (`src/components/bulk/bulk-import.tsx`) | Pas de synchronisation automatique de la galerie : il faut choisir les photos à chaque fois |
| Regroupement **IA** des photos par vêtement | **Partiel** | `src/lib/grouping.ts:1-10` : règles **sans IA** (heure, couleur, feuille blanche ou main entre deux articles) et écran de vérification | Pas d'IA : deux vêtements de la même couleur pris à la suite sont confondus (voir 9.1) |
| Photos retravaillées (cadrage, aspect repassé, fond) | **Fait** | Détourage local, redressement, recadrage, fonds, repassage IA payant validé photo par photo | Repassage testé seulement avec un faux serveur (pas de clé fal.ai) |
| Description automatique | **Fait** | Claude et règles (`src/app/api/write/route.ts`), secours sans IA | Testé avec un faux serveur Claude seulement |
| Connexion au compte Vinted pour republier | **Partiel, par choix** | API officielle (`src/lib/server/vinted/official.ts`), réservée aux comptes Pro autorisés et jamais essayée en vrai ; sinon mode assisté (tâches) | L'extension ne sait pas encore préparer une republication (voir 10.2) |
| Réponse aux messages | **Partiel (assisté)** | Réponse tirée de la fiche, insérée par l'extension ; tu envoies toi-même | L'article est retrouvé par son titre : risque de mauvaise fiche (voir 5.4) |
| Conclusion des ventes | **Partiel** | Offres calculées (`src/lib/vinted/rules.ts`), ventes, expéditions, bordereaux (API officielle) | Sur un compte classique, tout se saisit à la main |

---

## Axe 1 : visuel et interface

| # | Problème ou ajout | Fichier(s) / ligne(s) | Pourquoi c'est important | Solution concrète | Priorité | Effort |
|---|---|---|---|---|---|---|
| 1.1 | **13 tailles de texte différentes**, écrites à la main : `text-[13px]` ×120, `[11px]` ×57, `[12px]` ×50, `[12.5px]` ×34, `[11.5px]` ×27, `[10.5px]` ×24, et 7 autres de `[9px]` à `[15px]` | Tout `src/components/` (ex. `src/components/studio/photos-panel.tsx:750`) | Une hiérarchie se lit grâce à **peu** de tailles nettement différentes. Avec 13 tailles proches, l'œil ne voit plus ce qui est important, et chaque nouvel écran invente la sienne. | Définir 5 tailles dans `@theme` de `src/app/globals.css` (ex. 11, 12, 13, 14 et 16 px, nommées `text-2xs` à `text-md`), puis remplacer les valeurs `[..px]` par ces noms. | Moyenne | M |
| 1.2 | Couleurs d'alerte en dur, alors que des couleurs « de sens » existent : `text-amber-100` ×23, `text-amber-200` ×12, `bg-red-400` ×10, `bg-[#ffc428]`, `bg-[#ff4848]`, `text-[#a9b8ca]` | Couleurs prévues : `src/app/globals.css:29-31` (`ok`, `warn`, `danger`) ; usages dans `src/components/` | Le même « avertissement » a 3 ou 4 teintes de jaune selon l'écran. Changer le thème oblige à fouiller tous les fichiers. | Ajouter `--color-warn-bg`, `--color-warn-border`, `--color-info`… dans `@theme` et remplacer les couleurs Tailwind brutes par ces noms. | Basse | M |
| 1.3 | Deux arrondis identiques : `--radius-lg` et `--radius-xl` valent tous deux `0.5rem` | `src/app/globals.css:35-36` | `rounded-lg` et `rounded-xl` donnent le même rendu : on croit changer quelque chose et rien ne bouge. | Garder une seule valeur, ou donner à `xl` une valeur distincte (0.75rem). | Basse | S |
| 1.4 | **La fiche article perd environ 220 px de hauteur** (sur 900) en barres fixes : barre du haut, bandeau « Mode démonstration », en-tête de la fiche, barre d'action. Le mode démo est en plus annoncé deux fois (badge **et** bandeau). | `src/components/services.tsx:29` (badge), `:270` (bandeau) ; `src/components/studio/studio.tsx:420` (barre d'action) | C'est l'écran où tu passes le plus de temps : chaque ligne perdue fait défiler davantage les photos et les champs. | Sur la fiche, ne garder que le badge (il ouvre déjà le détail) et rendre l'en-tête de fiche plus bas (titre et étapes sur une ligne). | Moyenne | S |
| 1.5 | Le titre « PHOTOS · 2/20 » passe sur deux lignes à 1440 px | `src/components/studio/photos-panel.tsx:140` | Petit défaut visible à chaque ouverture de fiche (capture de l'audit). | `whitespace-nowrap` sur le titre ; boutons « Trier » et « Sélectionner » en icônes avec info-bulle quand la colonne est étroite. | Basse | S |
| 1.6 | Sur mobile, les cartes de scènes affichent « Nécessite FAL_K… » (coupé, et jargon) | `src/components/studio/photos-panel.tsx:750` | Le texte est coupé et parle d'une variable d'environnement au lieu de dire quoi faire. | « Clé IA requise », avec un lien vers Réglages › IA et services (voir 2.4). | Basse | S |
| 1.7 | Un réglage désactivé passe à 50 % d'opacité, **texte d'explication compris** : il devient peu lisible (ex. « Repassage IA » sur l'accueil) | `src/components/ui/primitives.tsx:203` | C'est justement le texte qui explique pourquoi c'est désactivé qui devient difficile à lire (contraste sous le seuil AA). | N'atténuer que l'interrupteur ; garder l'explication en `text-fg-subtle` et y ajouter le lien vers le réglage. | Basse | S |
| 1.8 | La fiche article est la seule page sans titre de niveau 1 (`<h1>`) | `src/components/studio/studio.tsx` (le titre de l'article est un simple texte) | Les lecteurs d'écran et la navigation au clavier par titres s'appuient sur le `<h1>`. | Afficher le titre de l'article dans un `<h1>` (même style qu'aujourd'hui). | Basse | S |
| 1.9 | Le nom lu par les lecteurs d'écran pour un interrupteur colle le libellé **et** l'explication (« Fond selon la couleur Blanc pour un vêtement foncé… ») | `src/components/ui/primitives.tsx:203-216` | Le nom d'un contrôle doit être court ; l'explication est une description à part. | Mettre l'explication dans un élément relié par `aria-describedby`. | Basse | S |
| 1.10 | Thème sombre uniquement | `src/app/globals.css` (aucune variante claire) | Ce n'est pas un défaut. Un thème clair est simplement plus reposant en pleine journée ; les couleurs étant déjà centralisées, c'est faisable plus tard. | Plus tard : variante `@media (prefers-color-scheme: light)` ou un réglage. | Basse | M |

Déjà bien faits : états vides et squelettes de chargement (Stock, accueil, aperçu), animations coupées si le système le demande (`src/app/globals.css:186`), aucun défilement horizontal à 390 px.

---

## Axe 2 : expérience d'utilisation (UX)

| # | Problème ou ajout | Fichier(s) / ligne(s) | Pourquoi c'est important | Solution concrète | Priorité | Effort |
|---|---|---|---|---|---|---|
| 2.1 | **Il faut environ 20 à 30 clics par annonce**, et le plus gros morceau est dans Vinted : catégorie, marque, taille et état se choisissent à la main dans les listes de Vinted. Le panneau ne fait que les rappeler. | `extension/content.js:274-275` | Sur 500 articles, ce sont ces listes qui coûtent le plus de temps. | (a) À côté de chaque rappel, un bouton « Copier » et le chemin exact de la catégorie (ex. « Hommes › Shorts › Shorts en jean »). (b) Sélection automatique : il faudrait cliquer à ta place dans les menus de Vinted. **C'est à toi de décider** (voir les questions). | Haute | M |
| 2.2 | Chaque photo retouchée doit être validée une par une, **même quand la retouche n'est pas générative** | `src/lib/client/store.ts:393` (étape « photos à valider ») | 5 photos × 500 articles = 2 500 clics de validation. | Un bouton « Tout valider » dans la barre d'action de la fiche, et un réglage « valider d'office les retouches sans alerte ». Les photos repassées par IA restent à valider une par une (`store.ts:394-396`). | Moyenne | S |
| 2.3 | **Pas de retour en arrière après une suppression** : confirmation, puis effacement définitif des photos | `src/components/stock/stock-page.tsx:341-352` | Une erreur de sélection dans une suppression groupée efface des articles entiers, photos comprises. | Une corbeille : étape « supprimé », purge au bout de 30 jours. Ou plus simple : message « Annuler » pendant 10 s avant l'effacement réel. | Moyenne | M |
| 2.4 | Les messages parlent de `FAL_KEY`, de `.env.local` ou du « côté serveur », alors que les clés se saisissent dans l'app | `src/components/dashboard/batch-card.tsx:160`, `src/components/presets.tsx:217`, `src/components/studio/photos-panel.tsx:750`, `src/components/studio/preview-panel.tsx:339`, `src/lib/client/processing.ts:151`, et les routes `src/app/api/dewrinkle/route.ts:17`, `scene/route.ts:20`, `analyze/route.ts:32`, `write/route.ts:33`, `retouch/route.ts:19` | Ces messages sont devenus faux depuis la page « IA et services », et un message doit dire **quoi faire**, pas comment c'est codé. | Une seule fonction `cleManquante("fal" ou "claude")` qui renvoie « Clé fal.ai manquante : Réglages › IA et services », avec un lien vers ce réglage. | Moyenne | S |
| 2.5 | Le traitement par lot tourne **dans l'onglet**, et rien ne prévient si tu le fermes | `src/lib/client/batch.ts:158-253` ; aucun `beforeunload` dans `src/` | Fermer l'onglet arrête le lot sans prévenir. | Tout de suite : avertissement `beforeunload` pendant un lot, et bouton « Reprendre le lot ». Plus tard : voir 4.3. | Moyenne | S |
| 2.6 | Le prix conseillé demande de **coller des prix comparables pour chaque article** | `src/components/studio/vinted-section.tsx:26` | Pour un gros stock, cette étape à la main ne tient pas. | Un barème dans Réglages (catégorie × marque × état → prix) qui propose un prix tout seul, plus « Appliquer le barème » sur une sélection dans Stock. | Moyenne | M |
| 2.7 | Les actions groupées de Stock ne touchent ni au prix, ni à l'état, ni à l'étape | `src/components/stock/stock-page.tsx:256` (barre de sélection : photos, programmer, emplacement, supprimer) | Changer 40 prix ou marquer 10 articles vendus oblige à ouvrir 40 ou 10 fiches. | Ajouter « Prix : ± % ou montant » (jamais sous le plancher), « Confirmer l'état », « Marquer vendu / expédié ». | Moyenne | M |
| 2.8 | « C'est publié » n'est proposé que pendant 45 min, et dans le même onglet | `extension/content.js:114-127` et `:409` | Si tu publies plus tard, l'article reste « Prêt » dans REWEAR et le stock devient faux. | Dans REWEAR, une liste « remplis mais pas confirmés » avec un bouton. Dans l'extension, détecter la page `/items/<numéro>` qui suit « Ajouter » et proposer la confirmation. | Basse | S |
| 2.9 | Les raccourcis (Ctrl+K, J/K, 1 à 5 dans la revue) ne sont listés nulle part | `src/components/shell/command-palette.tsx`, `src/components/studio/article-nav.tsx`, `src/components/review/quick-review.tsx` | Un raccourci qu'on ne connaît pas ne sert à rien. | La touche « ? » ouvre une fenêtre qui liste les raccourcis. | Basse | S |
| 2.10 | Depuis le téléphone, il faut **choisir les photos à chaque fois** | `src/components/phone/send-photos.tsx` | Tu veux « toutes les photos du téléphone » : une page web ne peut pas lire la galerie seule. | Un **dossier surveillé** sur le PC (ex. dossier de OneDrive ou Google Photos où le téléphone envoie ses photos) : les nouvelles photos arrivent toutes seules dans le lot d'import. | Moyenne | M |

---

## Axe 3 : code

| # | Problème ou ajout | Fichier(s) / ligne(s) | Pourquoi c'est important | Solution concrète | Priorité | Effort |
|---|---|---|---|---|---|---|
| 3.1 | **Composants géants** :<br>• `vinted-page.tsx` fait 1 904 lignes : `AccountTab` 213 l. (l. 385), `SettingsTab` 192 l. (l. 1713), `ProEditor` 171 l. (l. 724) ;<br>• `ListingPanel` fait 662 lignes à lui seul ;<br>• dans `preview-panel.tsx`, `PhotoControls` 224 l. et `PreviewPanel` 210 l. | `src/components/vinted/vinted-page.tsx` ; `src/components/studio/listing-panel.tsx:81` ; `src/components/studio/preview-panel.tsx:50` et `:311` | Plus une fonction est longue, plus il est difficile de comprendre ce qu'elle fait, de la tester et d'y trouver un bug. React redessine en plus tout le composant au moindre changement. Repère courant : au-delà de 150 à 200 lignes, on découpe. | Un fichier par onglet dans `src/components/vinted/` (`account-tab.tsx`, `settings-tab.tsx`, `listings-tab.tsx`…). Découper `ListingPanel` en sections (champs, texte, défauts, mesures), comme c'est déjà fait pour `DefectsSection`. | Moyenne | M |
| 3.2 | **16 éléments jamais utilisés** (code mort) :<br>• `StatusBadge` et `STATUS_LABELS` (`ui/badges.tsx:16`, `:26`), `Tip` (`ui/primitives.tsx:220`) ;<br>• `isGenerating` et `regeneratePhoto` (`lib/client/actions.ts:415`, `:457`) ;<br>• `presetList` et `describePreset` (`lib/client/presets.ts:9`, `:113`), `freshRef` (`lib/client/stock-actions.ts:35`), `formatBytes` (`lib/client/util.ts:45`), `proMappingOrEmpty` (`lib/client/vinted-pro.ts:85`) ;<br>• `runInTransaction` (`lib/server/vinted/engine.ts:553`), `isOfficialLabel` et `articleOfReference` (`lib/server/vinted/official.ts:341`, `:344`) ;<br>• `LIFECYCLE_LABELS` et `STAGE_LABELS` (`lib/stock.ts:9`, `:18`), `isVintedCondition` (`lib/vinted/rules.ts:184`).<br>S'y ajoutent 22 fonctions exportées sans raison. | Voir la colonne de gauche (chemins sous `src/`) | Le code mort trompe le lecteur, qui croit qu'il sert, et doit quand même être maintenu. | Supprimer ces éléments, puis lancer `npx knip` régulièrement (voir 11.4). | Basse | S |
| 3.3 | Petits doublons :<br>• `readCookie` écrit deux fois ;<br>• le formatage des prix en euros écrit 4 fois ;<br>• 3 blocs répétés dans la route des fichiers ;<br>• un bloc de la route du téléphone recopié de celle des fichiers. | `src/lib/server/http.ts:38` et `src/lib/server/store/access.ts:30` ; `src/lib/stock.ts:96`, `src/lib/server/vinted/engine.ts:36`, `src/lib/vinted/rules.ts:9`, `extension/content.js:33` ; `src/app/api/store/blob/[key]/route.ts:18-24` (×3) ; `src/app/api/inbox/route.ts:77-88` | Si on corrige l'un, on oublie l'autre (ex. affichage de « 12,5 € » différent selon l'écran). | Un seul `euros()` dans `src/lib/format.ts` et un seul `readCookie()` dans `src/lib/server/cookies.ts`, importés partout. | Basse | S |
| 3.4 | **Ce que le navigateur enregistre n'est pas vérifié par le serveur** : la route d'écriture accepte n'importe quel objet tant qu'il a un `id`. Les types sont aussi forcés par endroits. | `src/app/api/store/batch/route.ts:31-35` ; `src/app/api/write/route.ts:44` (`as unknown as ListingFacts`) ; `src/app/api/analyze/route.ts:71` | Un article mal formé (bug, vieille version d'onglet) est enregistré tel quel, puis fait planter l'affichage au prochain chargement. | Décrire `Article` et `Photo` une seule fois avec zod (`src/lib/schemas.ts`). En tirer les types TypeScript (`z.infer`) et valider chaque enregistrement dans la route. | Moyenne | M |
| 3.5 | Des noms qui trompent :<br>• l'étape interne s'appelle `a_verifier` alors qu'elle s'affiche « À compléter » (adresse `a-completer`) ;<br>• `a.listing.length` désigne la **longueur de la description**, mais se lit comme la longueur d'un tableau. | `src/lib/status.ts:33-35`, `src/components/ui/badges.tsx:12` ; `src/lib/client/store.ts:356` | Un nom doit dire ce que la chose est : sinon on se trompe en relisant le code dans 3 mois. | Renommer en `a_completer` et `descriptionLength`, avec une petite migration des données enregistrées (voir 4.2). | Basse | M |
| 3.6 | **Aucun écran d'erreur** : il n'y a ni `src/app/error.tsx` ni `src/app/global-error.tsx` | `src/app/` | Une erreur d'affichage montre la page générique de Next (« Application error »), sans rien expliquer ni proposer. | Ajouter `error.tsx` (message en français, boutons « Recharger » et « Revenir à l'accueil », code de l'erreur) et `global-error.tsx`. | Moyenne | S |
| 3.7 | Une erreur avalée sans trace : si Claude échoue pour une réponse à un acheteur, l'app passe aux modèles de réponse sans rien noter | `src/lib/server/vinted/engine.ts:294` | Une clé révoquée ou des crédits épuisés passent inaperçus pendant des semaines. | `console.warn` plus une ligne dans l'Historique : « Claude indisponible, réponse par modèle ». | Basse | S |
| 3.8 | `sharp` est utilisé par le détourage local mais **n'est pas déclaré** dans `package.json` : il n'est présent que parce que Next l'installe en option | `src/lib/server/segment/local.ts:100` ; `package.json:14-35` | Une mise à jour de Next ou un `npm install --omit=optional` peut le retirer, et le détourage gratuit casse alors sans explication. | `npm install sharp` pour le déclarer. | Moyenne | S |
| 3.9 | Extension :<br>• 3 avertissements ESLint (virgules utilisées à la place de `if`/`else`) ;<br>• du code de test laissé en production : messages acceptés depuis `localhost:4030` si le nom finit par « (test) ». | `extension/content.js:189`, `:192`, `:195` ; `extension/background.js:56` | Le code de test n'a rien à faire dans la version que tu utilises, même s'il est inoffensif ici. | Réécrire ces 3 lignes en `if`/`else`. Sortir le crochet de test dans une copie de l'extension réservée aux tests. | Basse | S |

---

## Axe 4 : architecture

| # | Problème ou ajout | Fichier(s) / ligne(s) | Pourquoi c'est important | Solution concrète | Priorité | Effort |
|---|---|---|---|---|---|---|
| 4.1 | **Tout le stock est chargé en mémoire au démarrage, et la page Stock affiche tout.** Mesuré avec 1 502 articles : 3,9 Mo téléchargés, 4,3 s d'affichage, 42 373 éléments dans la page. | `src/lib/client/db.ts:261-268` ; `src/lib/client/store.ts:462` ; `src/components/stock/stock-page.tsx:327-333` | Le temps grandit avec le stock. Vers 5 000 articles, on peut s'attendre à plus de 10 s (estimation à partir de la mesure). C'est le principal frein pour un « gros stock ». | 1) Tout de suite : afficher la grille par paquets de 60 (« Voir plus ») ou en liste virtuelle (`@tanstack/react-virtual`). 2) Ensuite : une route `/api/stock?statut=&q=&page=` qui interroge SQLite (index sur `json_extract`), et ne charger l'article complet que dans sa fiche. | Haute | M puis L |
| 4.2 | Les données sont des documents JSON **sans numéro de version**. Les anciens formats sont corrigés au cas par cas. | `src/lib/server/store/db.ts:38-42` (table `records`) et `:56-58` (« schema 1 ») ; `src/lib/client/store.ts:111-116` | Chaque changement de forme d'un article (ex. renommage 3.5) oblige à bricoler la lecture. Un oubli casse les anciens articles. | Un champ `schemaVersion` dans chaque enregistrement et une liste de migrations numérotées, jouées une fois au démarrage du serveur. | Moyenne | M |
| 4.3 | **Le traitement par lot est piloté par l'onglet du navigateur** | `src/lib/client/batch.ts:158-253` | Impossible de lancer 300 articles le soir et de fermer l'ordinateur portable ou l'onglet. | Une file de tâches dans SQLite (table `jobs`) et une boucle dans le serveur, comme le moteur Vinted. Le navigateur ne fait plus qu'afficher la progression. | Moyenne | L |
| 4.4 | Le traitement d'image calcule **pixel par pixel dans le fil principal du navigateur** : il n'y a pas de Web Worker | `src/lib/client/image/compose.ts` (5 lectures `getImageData`), `src/lib/client/image/mask.ts:21` et `:213` | Pendant un lot, l'interface peut se figer quelques instants à chaque photo. | Faire tourner la composition et l'affinage du masque dans un Web Worker avec `OffscreenCanvas` ; `canvas.ts` centralise déjà les outils. | Moyenne | M |
| 4.5 | **Deux systèmes de stockage** (navigateur et PC) coexistent, donc deux chemins de code partout | `src/lib/client/db.ts:187` (navigateur) et `:261` (PC) | Chaque fonction doit être écrite et testée deux fois. Or ton usage est local, sur le PC. | Si tu le confirmes (question), garder seulement le mode PC. Une bonne partie de `db.ts` disparaît. | Basse | M |
| 4.6 | L'échange entre l'app et l'extension n'a **pas de numéro de version** | `src/app/api/ext/articles/route.ts` ; `extension/background.js:43-49` | Après une mise à jour de l'app, une vieille extension peut mal lire les données sans rien dire. | Renvoyer `apiVersion: 2` dans `/api/ext/articles`, et afficher « Mettez l'extension à jour » dans le panneau si ça ne correspond pas. | Basse | S |
| 4.7 | La logique métier est mêlée à l'affichage (ex. `publishBlocker`, préparation des photos et appels d'API dans `vinted-page.tsx`) | `src/components/vinted/vinted-page.tsx` | Une règle cachée dans un composant ne se teste pas facilement. Les règles déjà isolées (`src/lib/vinted/rules.ts`) montrent la bonne voie. | Déplacer ces règles dans `src/lib/` sous forme de fonctions pures, puis les tester (11.2). | Moyenne | M |

---

## Axe 5 : extension

| # | Problème ou ajout | Fichier(s) / ligne(s) | Pourquoi c'est important | Solution concrète | Priorité | Effort |
|---|---|---|---|---|---|---|
| 5.1 | **Les repères des champs de Vinted sont fragiles.** Ils sont bien regroupés (`input#title`, `[data-testid="title--input"]`…), mais une panne se résume à « Non rempli : titre ». | `extension/content.js:145-151` | Vinted change son site sans prévenir. Il faut savoir **en un coup d'œil** quel champ n'est plus trouvé, pour corriger vite. | Un bouton « Diagnostic » dans le panneau qui liste chaque champ, trouvé ou non, avec la date des repères. Garder les `data-testid` en premier. | Haute | S |
| 5.2 | Pour savoir qui a écrit un message, l'extension s'appuie sur un nom de classe CSS généré (`[class*="__current-author"]`) | `extension/content.js:452` | Si ce nom change, ton propre message est pris pour celui de l'acheteur, et l'app propose une réponse à ta propre question. | Préférer un `data-testid` ou un attribut `aria-*`. Si aucun message n'est reconnu comme le tien, le signaler dans le panneau au lieu de deviner. | Moyenne | S |
| 5.3 | Pour savoir si des photos sont déjà dans le formulaire, l'extension compte toute image de plus de 48 px dans les 6 niveaux au-dessus du champ | `extension/content.js:155-163` | Un avatar ou une vignette peut faire croire que les photos sont déjà là (rien n'est alors déposé), ou l'inverse. | Viser la grille de photos de Vinted par son `data-testid`, et afficher dans le panneau le nombre de photos trouvées. | Moyenne | S |
| 5.4 | **Pour proposer une réponse, l'article est retrouvé par la ressemblance du titre** (60 % de mots communs suffisent) | `src/app/api/ext/reply/route.ts:13-29` | Avec 20 annonces « Short Nike noir – Taille M », la réponse peut citer **les mesures ou les défauts d'un autre article**. | Lire le lien de l'annonce dans la conversation (`/items/<numéro>`) et le comparer à l'adresse enregistrée au moment de « C'est publié » (`src/app/api/ext/published/route.ts`). Ne garder le titre qu'en secours, et seulement s'il est unique. | Haute | M |
| 5.5 | Le panneau est dans un Shadow DOM « ouvert » : les scripts de la page Vinted peuvent lire son contenu (références, titres, prix de ton stock) | `extension/content.js:36` | Ces données n'ont pas à être lisibles par le site. | `attachShadow({ mode: "closed" })`, en gardant la référence dans une variable du script. | Moyenne | S |
| 5.6 | Le panneau s'ouvre tout seul sur « Vendre », et son élément est ajouté à **toutes** les pages de vinted.fr | `extension/content.js:598-602` | Plus discret et moins envahissant s'il n'apparaît que quand tu le demandes (voir aussi 8.3). | Réglage « Ouvrir automatiquement », désactivé par défaut ; n'ajouter l'élément que sur les pages Vendre et Messages. | Basse | S |
| 5.7 | Le manifeste n'a pas d'icônes ni de version minimale de Chrome | `extension/manifest.json` | L'extension apparaît avec l'icône générique (une pièce de puzzle), difficile à repérer. | Ajouter `icons` (16, 48, 128 px) et `minimum_chrome_version`. | Basse | S |
| 5.8 | La copie dans le presse-papiers n'a pas de gestion d'erreur | `extension/content.js:528` | Si Chrome refuse, rien ne s'affiche et une erreur reste en console. | Ajouter `.catch(...)` avec le message « Copie impossible : sélectionnez le texte ». | Basse | S |
| 5.9 | Les changements de page de Vinted sont détectés en vérifiant l'adresse toutes les 800 ms | `extension/content.js:588-596` | Ça marche, mais Chrome sait prévenir directement d'un changement de page. | `navigation.addEventListener("navigate", …)`, en gardant la vérification régulière en secours. | Basse | S |

Déjà bien faits :
- droits minimaux (`extension/manifest.json:6-7`) ;
- le service worker vérifie qui lui envoie un message (`extension/background.js:51-57`) ;
- le jeton n'est jamais donné à la page (`extension/background.js:2`) ;
- aucun `innerHTML` alimenté par des données.

---

## Axe 6 : performance

| # | Problème ou ajout | Fichier(s) / ligne(s) | Pourquoi c'est important | Solution concrète | Priorité | Effort |
|---|---|---|---|---|---|---|
| 6.1 | **La page Stock ne tient pas le volume.** Mesuré : 4,3 s et 42 373 éléments pour 1 502 articles (2 articles : 1,2 s). | `src/components/stock/stock-page.tsx:327-333` | C'est la page d'un vendeur pro. Plus il y a d'éléments dans la page, plus chaque défilement, filtre ou case cochée est lent. | Voir 4.1 : affichage par paquets ou liste virtuelle d'abord, requêtes côté serveur ensuite. | Haute | M |
| 6.2 | **Chaque touche tapée dans une fiche fait recalculer l'interface entière.** 13 composants (barre latérale, palette, accueil…) suivent la liste complète des articles ou des photos. Mesuré : 24 ms par touche avec 2 articles, **48 ms avec 1 502**. | `src/components/shell/app-shell.tsx`, `src/components/shell/command-palette.tsx`… (12 abonnements à `useStudio((s) => s.articles)` et 8 à `s.photos` dans `src/components/`) | La saisie ralentit à mesure que le stock grandit : au-delà de 100 ms par touche, on sent un retard. | Chaque composant ne doit suivre que ce qu'il affiche. Ex. la barre latérale lit des compteurs calculés une fois (`useStudio((s) => s.counts)`), avec `useShallow` de zustand pour les listes. | Moyenne | M |
| 6.3 | **Place sur le disque** : pour chaque photo, l'app garde l'original intact, une copie de travail en 2048 px, une miniature, et jusqu'à 4 retouches (masque et image). Mesuré : 4 photos de 300 Ko prennent 4 Mo avant toute retouche. | `src/lib/client/image/decode.ts:89-93` ; `src/lib/photo-keys.ts:4-11` | Une photo de téléphone pèse 3 à 8 Mo. Pour quelques milliers d'articles, on parle de **dizaines de Go** (estimation). | Afficher la place prise dans Réglages. Option « garder les originaux » (oui par défaut). Purge proposée des originaux et anciennes retouches des articles vendus depuis plus de 3 mois, en gardant la photo finale. | Moyenne | M |
| 6.4 | **Coût et durée de l'analyse IA en masse** : jusqu'à 10 photos par article sont envoyées (1024 px, 896 au-delà de 6), au plus 2 analyses à la fois | `src/lib/client/textgen.ts:36-42` ; `src/lib/server/config.ts:76` | Pour 500 articles, c'est long et chaque photo envoyée est facturée. | (a) Envoyer au plus 5 ou 6 photos : vues d'ensemble en 768 px, étiquettes en 1024 px pour garder le texte lisible. (b) Pour un lot du soir, l'API « Message Batches » d'Anthropic coûte 50 % moins cher, avec un résultat sous 24 h. | Moyenne | M |
| 6.5 | Mise en cache des consignes IA (« prompt caching ») : **pas utile ici** | `src/lib/server/prompts.ts:71-93` | Les consignes sont courtes. Sous un minimum de longueur, Claude ne les met pas en cache, donc le gain serait nul ou presque. Ce point est noté pour t'éviter de chercher de ce côté. | Rien à faire maintenant. À revoir si les consignes s'allongent (exemples, barème). | Basse | S |
| 6.6 | 27 fichiers JavaScript (1,3 Mo bruts) sont chargés sur chaque page, car toutes les pages sont préchargées | `next.config.ts:23-24` (`cacheComponents`, `partialPrefetching`) | En local, servi par ton PC, c'est sans effet notable (pages chargées en 1 à 2 s). Le convertisseur HEIC (3,1 Mo) est bien chargé à la demande (`src/lib/client/image/decode.ts:29`). | Rien à faire tant que l'app reste locale. | Basse | S |
| 6.7 | L'extension va chercher les photos **une par une**, encodées en texte (base64, 33 % plus lourd) | `extension/background.js:32-41` ; `extension/content.js:170-178` | Remplir une annonce de 10 photos prend quelques secondes de plus que nécessaire. | Charger 3 photos à la fois (`Promise.all` par paquets de 3). | Basse | S |

---

## Axe 7 : sécurité et données

| # | Problème ou ajout | Fichier(s) / ligne(s) | Pourquoi c'est important | Solution concrète | Priorité | Effort |
|---|---|---|---|---|---|---|
| 7.1 | **Le serveur accepte n'importe quel nom de site.** Testé : une requête qui se présente comme « attaquant.example » reçoit tout le stock (200) et l'état des clés (200). | `server.mjs:22-28` (aucune vérification du nom de site) ; `src/lib/server/store/access.ts:68-77` (compare l'origine et le nom de site, que l'attaquant contrôle tous les deux) ; cible la plus grave : `src/app/api/store/all/route.ts:14-20` (« Supprimer toutes mes données ») | C'est l'attaque dite « DNS rebinding ». Un site piégé que tu visites fait parler ton navigateur à `localhost:3000` sous son propre nom. Ta requête venant de ton PC, l'app croit que c'est toi. Le site peut alors lire ton stock, lancer des retouches payantes ou **tout effacer**. Peu probable, mais les dégâts seraient maximaux. | Dans `server.mjs`, refuser (403) toute requête dont l'en-tête `Host` n'est pas `localhost`, `127.0.0.1`, `[::1]` ou une adresse réseau du PC, suivie du bon port. Une dizaine de lignes. | **Haute** | S |
| 7.2 | L'app écoute **sur tout le réseau** par défaut, en HTTP non chiffré | `server.mjs:15` (`0.0.0.0`) | Sur un Wi-Fi public (école, café), l'app est visible des autres appareils. Ils sont bloqués par l'appairage, mais le cookie du téléphone relié circule en clair sur le Wi-Fi. | N'écouter que `127.0.0.1` par défaut. Passer en mode réseau seulement quand tu cliques « Relier mon téléphone », ou avec `REWEAR_LAN=1`. | Moyenne | S |
| 7.3 | Les clés (Claude, fal.ai, Vinted Pro) sont en clair dans `data/cles.json`. Sous Windows, la restriction des droits ne s'applique pas. | `src/lib/server/secrets.ts:44-58` (droits : `:51-55`) | C'est acceptable pour une app locale, mais **toute copie ou sauvegarde de `data/` emporte les clés** (et 10.1 recommande des sauvegardes). | Exclure `cles.json` des sauvegardes. Ou le chiffrer avec la protection de Windows (DPAPI), qui le lie à ta session Windows. | Basse | M |
| 7.4 | Le jeton de l'extension est gardé en clair alors que seule son empreinte sert à la comparaison | `src/lib/server/secrets.ts:18` ; `src/lib/server/ext.ts:21-22` | Si `cles.json` fuit, le jeton est utilisable tel quel. | Ne garder que l'empreinte SHA-256, comme pour les téléphones (`src/lib/server/store/access.ts:49`). | Basse | S |
| 7.5 | Les conversations gardent nom et messages des acheteurs **sans durée de conservation** | `src/lib/server/vinted/engine.ts:301-303` (`conversationFor`, `addMessage`) | Ce sont des données personnelles d'autres personnes : le principe (RGPD) est de n'en garder que le nécessaire, et pas indéfiniment. | Effacer les messages des ventes terminées depuis plus de 6 mois (réglable), en gardant seulement les chiffres. | Basse | S |

Vérifiés et sains :
- aucune clé écrite en dur dans le code ;
- `.env*` ignoré par git (`.gitignore:34-35`) ;
- aucun mot de passe ni cookie Vinted stocké ;
- les journaux (11 `console.*`) ne contiennent pas de clé ;
- le QR code inséré avec `dangerouslySetInnerHTML` (`src/components/phone-link.tsx:136`) est un SVG fabriqué par le serveur à partir d'un code aléatoire, sans données d'utilisateur.

---

## Axe 8 : risques côté Vinted

D'après des analyses publiées en 2026, les conditions d'utilisation de Vinted interdisent :
- les outils logiciels externes non autorisés, bots compris ;
- les messages non sollicités envoyés en masse (5 personnes ou plus) ;
- la collecte automatique de données.

Sources : [Friptadium, agent IA et Vinted](https://friptadium.com/blogs/actualites/agent-ia-vinted), [Friptadium, API Vinted officielle](https://friptadium.com/blogs/actualites/api-vinted-officielle-risques), conditions relues par l'auteur le 23/10/2026. Ce sont des sources secondaires : lis aussi les sections citées (6 et 12) dans les conditions officielles de vinted.fr.

Le principal risque est la suspension du compte.

| # | Problème ou ajout | Fichier(s) / ligne(s) | Pourquoi c'est important | Solution concrète | Priorité | Effort |
|---|---|---|---|---|---|---|
| 8.1 | « Se connecter au compte pour republier, répondre et conclure » supposerait d'**automatiser des actions sur vinted.fr** avec un compte classique | Conception actuelle : `src/lib/server/vinted/connector.ts:224-228` (mode assisté, aucune action automatique) | C'est précisément ce que les conditions interdisent, et la première cause de suspension. L'API officielle (Vinted Pro autorisé) est la seule voie automatisée admise. | **Garder le mode assisté** sur un compte classique. Accélérer la partie manuelle (10.2), et passer par l'API officielle si tu obtiens l'accès Pro. | Haute | S (rien à coder) |
| 8.2 | **Le remplissage produit des événements que le navigateur marque comme non humains**. L'extension écrit les champs et déclenche `input`, `change` et `blur` elle-même, puis dépose les photos ; tout se fait en quelques millisecondes. | `extension/content.js:137-144` ; `:179-180` | Un événement créé par un script porte `isTrusted: false`, et n'importe quel site peut le lire. Vinted peut donc techniquement voir qu'un outil a rempli le formulaire. Ton clic sur « Ajouter », lui, est bien humain. | Proposer un mode **« copier-coller »** : le panneau copie chaque champ dans le presse-papiers et tu colles avec Ctrl+V, donc chaque saisie vient vraiment de toi. Garder « Remplir » comme option, avec cette explication. | Moyenne | M |
| 8.3 | **L'extension laisse une trace visible** : l'élément `#rewear-ext-host` est ajouté à chaque page de vinted.fr, et son contenu est lisible (Shadow DOM « ouvert ») | `extension/content.js:35-36` ; `:598-600` | Le site peut voir que l'extension est installée, et lire ce qu'elle affiche. | N'ajouter le panneau que quand tu cliques sur l'icône de l'extension (`chrome.action`), en Shadow DOM fermé (5.5). | Moyenne | S |
| 8.4 | Le rythme : même en assisté, publier 50 annonces en une heure n'est pas habituel. Le planning espace déjà les tâches et plafonne les republications par jour. Il ajoute aussi un décalage au hasard de 0 à 5 min. | `src/lib/vinted/rules.ts:187-192` (espacement et décalage) ; `src/lib/server/vinted/engine.ts:210-226` (plafond par jour) | L'espacement sert à organiser ton travail. Le décalage au hasard n'a pas d'utilité : avec l'API officielle, les limites sont écrites, et sur un compte classique rien n'est automatisé, donc il n'y a rien à « masquer ». | Garder l'espacement et des plafonds prudents bien visibles dans Règles Vinted. Retirer le décalage au hasard, ou le présenter comme un simple confort. | Basse | S |
| 8.5 | La relance des favoris prépare le même message pour plusieurs personnes | `src/lib/server/vinted/engine.ts:338` (plafond par jour) | Toujours selon ces sources, envoyer le même message non sollicité à 5 personnes ou plus est visé par les conditions. | Plafond par défaut à 4 par jour, message à valider à chaque fois, et rappel de la règle dans le réglage. | Moyenne | S |
| 8.6 | L'API officielle n'a jamais été essayée en vrai | `src/lib/server/vinted/vpi.ts` ; `docs/06-validation.md` | Tant qu'elle n'a pas été testée sur l'environnement d'essai (sandbox) de Vinted, rien ne garantit qu'elle marche. | Si tu obtiens l'accès Pro : relier d'abord l'environnement de test (prévu dans l'app), publier une annonce d'essai, vérifier sa validation, puis seulement passer en réel. | Moyenne | M |

À garder tel quel :
- l'extension ne lit une conversation que quand tu cliques « Proposer une réponse » (`extension/content.js:448-459`) ;
- elle ne parcourt jamais le catalogue ni les autres vendeurs ;
- elle ne stocke ni mot de passe ni cookie Vinted.

N'ajoute jamais de connexion avec tes identifiants Vinted dans l'app : les partager est aussi contraire aux conditions.

---

## Axe 9 : IA

| # | Problème ou ajout | Fichier(s) / ligne(s) | Pourquoi c'est important | Solution concrète | Priorité | Effort |
|---|---|---|---|---|---|---|
| 9.1 | **Le regroupement des photos n'utilise pas d'IA**, alors que c'est ce que tu vises | `src/lib/grouping.ts:1-10` | Deux vêtements de la même couleur, photographiés à la suite sans feuille blanche entre eux, sont mis dans le même article. Il faut corriger à la main. | Comparer les vues d'ensemble avec un petit modèle d'image **local et gratuit**. Un modèle de type DINOv2 ou CLIP en ONNX produit une « empreinte » de chaque photo. `onnxruntime-node` est déjà installé pour le détourage. Ne demander à Claude que les cas douteux. Garder l'écran de vérification. | Moyenne | L |
| 9.2 | **L'IA n'a jamais été essayée avec une vraie clé** : sa qualité réelle est inconnue | `docs/06-validation.md` (lignes « Analyse des photos et rédaction par Claude ») | Une description automatique est au cœur de ton projet. Aujourd'hui, seuls les formats ont été testés, avec un faux serveur. | Un essai sur 20 vrais articles avec un plafond de dépense fixé dans la console d'Anthropic, mesuré avec le jeu d'essai de 9.3. | Haute | S |
| 9.3 | **Aucun jeu d'essai** pour mesurer la qualité des consignes (« prompts ») | `src/lib/server/prompts.ts` | Sans mesure, impossible de savoir si une modification des consignes améliore ou dégrade la lecture de la marque, de la taille ou de l'état. | Un dossier `eval/` : 30 articles photographiés avec les bonnes réponses, et un script qui lance l'analyse et donne le pourcentage de bonnes réponses par champ. À relancer avant chaque changement de consigne. | Moyenne | M |
| 9.4 | La consigne d'analyse s'adresse à « un particulier » | `src/lib/server/prompts.ts:71` | Tu es un vendeur pro avec un gros stock : le cadre donné à l'IA doit correspondre à l'usage réel. | « Tu aides un vendeur professionnel… ». Ajouter éventuellement ce qui compte pour un pro (ex. signaler une étiquette de composition absente). | Basse | S |
| 9.5 | Le numéro de photo d'un défaut proposé par l'IA est repris tel quel, sans vérifier qu'il existe | `src/lib/client/textgen.ts:81` (les rôles, eux, sont bien vérifiés : `:90-92`) | L'annonce pourrait dire « visible sur la photo 7 » pour un article qui en a 5. | Garder le numéro seulement s'il correspond à une photo envoyée (`idByIndex`), sinon le mettre à `null`. | Basse | S |
| 9.6 | Le message de l'acheteur est placé entre deux balises sans être nettoyé | `src/lib/server/vinted/engine.ts:285` | Un message contenant `</message_acheteur>` peut sortir du cadre prévu. Le risque est faible, car la consigne interdit déjà d'obéir au message et la réponse a un format imposé, mais c'est une bonne habitude. | Remplacer `<` et `>` dans le message, ou le passer comme texte JSON (`JSON.stringify`). | Basse | S |
| 9.7 | Les modèles Claude se changent seulement dans `.env.local` | `src/lib/server/config.ts:43-44` | Pour comparer deux modèles (coût et qualité), il faut modifier un fichier et redémarrer. | Une liste déroulante dans Réglages › IA et services, enregistrée comme les clés. | Basse | S |

Déjà bien faits :
- l'IA ne fait que **proposer**, et marque, taille, matière et état ne vont dans le texte qu'après ta confirmation (`src/lib/server/prompts.ts:111-119`) ;
- chaque texte est vérifié, avec une seconde tentative puis une rédaction par règles (`src/app/api/write/route.ts:85-102`) ;
- les photos repassées par IA doivent être validées avant export (`src/lib/client/store.ts:394-396`) ;
- la consigne de repassage interdit de cacher les défauts (`src/lib/server/prompts.ts:141-144`).

---

## Axe 10 : fonctionnalités manquantes

| # | Problème ou ajout | Fichier(s) / ligne(s) | Pourquoi c'est important | Solution concrète | Priorité | Effort |
|---|---|---|---|---|---|---|
| 10.1 | **Sauvegarde automatique du stock** | Le README le reconnaît : `README.md:245` (« sans sauvegarde du dossier `data/`… ») | Un disque qui lâche, et tout le stock part avec : photos, fiches, ventes. Pour un vendeur pro, c'est le risque n°1 après git (11.1). | Chaque jour, une copie de la base avec `VACUUM INTO 'sauvegardes/AAAA-MM-JJ.sqlite'` et une copie des nouveaux fichiers, en gardant les 7 dernières, de préférence sur un autre disque ou une clé USB. Ajouter « Restaurer » dans Réglages. | Haute | M |
| 10.2 | **Republication assistée** | Rien n'existe encore. L'extension sait déjà remplir une annonce : `extension/content.js:185-206` | C'est ta fonction visée « republier les anciennes annonces », faite de façon admise (voir 8.1). | Un bouton « Republier » dans Publier : il ouvre vinted.fr › Vendre avec le panneau prêt pour cet article (photos dans un autre ordre, titre retouché), puis rappelle de supprimer l'ancienne annonce. Le tout est noté dans l'Historique, avec un plafond par jour. | Haute | M |
| 10.3 | **Export CSV ou Excel** du stock et des ventes | Aucune exportation en tableur dans `src/` | Un vendeur pro doit pouvoir justifier son chiffre d'affaires (comptabilité, déclarations) et faire ses propres tableaux. | « Exporter » dans Stock et dans Ventes : référence, titre, date d'achat, prix d'achat, date de vente, prix de vente, marge. | Moyenne | S |
| 10.4 | **Barème de prix et baisse proposée** | `src/lib/vinted/rules.ts:12-17` (le plancher existe déjà) | Fixer et faire baisser les prix à la main sur un gros stock est long. | Un barème (catégorie, marque, état). Puis une proposition « −10 % après 30 jours sans vente, jamais sous le plancher », appliquée après ta validation. | Moyenne | M |
| 10.5 | **Lots d'achat** (savoir d'où vient chaque article) | Aujourd'hui, seul un prix d'achat par article existe (`src/components/studio/stock-panel.tsx`) | Quand tu achètes un lot de 30 pièces pour 60 €, tu veux savoir si **le lot** a été rentable. | Une fiche « lot » (fournisseur, date, coût total) dont le coût est réparti sur ses articles, avec la marge par lot et par fournisseur. | Moyenne | M |
| 10.6 | **Reprendre les anciennes annonces** dans le stock | Le stock ne se remplit qu'à partir de photos (`src/components/add/add-page.tsx`) | Les annonces déjà en ligne avant REWEAR ne sont pas suivies, alors que ce sont elles que tu veux republier. | Un import CSV (référence, titre, prix, état, emplacement) et un dossier de photos nommées par référence. Possible aussi : partir de l'export de tes données que Vinted fournit sur demande (format à vérifier). | Moyenne | M |
| 10.7 | **Statistiques plus fines** | `src/lib/kpi.ts:33` (chiffre d'affaires, marge, taux de vente, marques) | Savoir ce qui se vend vite (catégorie, taille, marque, prix) guide tes achats. | Tableaux par catégorie et par taille : délai moyen de vente, taux de vente, prix moyen, stock immobilisé par tranche d'âge. | Basse | M |
| 10.8 | **Étiquettes imprimables** avec QR code pour les bacs et cartons | `src/lib/stock.ts` (référence et emplacement existent) | Retrouver un article vendu dans 500 sacs est long. Scanner l'étiquette avec le téléphone relié ouvrirait directement sa fiche. | Une page d'impression : référence, titre court et QR code menant à `/studio/<id>`. | Basse | S |
| 10.9 | Une description type par catégorie | Les blocs réutilisables existent (`src/components/studio/snippets.tsx`) | Les jeans, les pulls ou les chaussures ont chacun leurs infos utiles (entrejambe, composition, pointure). | Un bloc ou des mesures proposés d'office selon la catégorie (ex. mesures « jean » déjà cochées). | Basse | S |

---

## Axe 11 : qualité du projet

| # | Problème ou ajout | Fichier(s) / ligne(s) | Pourquoi c'est important | Solution concrète | Priorité | Effort |
|---|---|---|---|---|---|---|
| 11.1 | **Rien n'est enregistré dans git depuis la création du projet** : un seul commit, « Initial commit from Create Next App », et 34 changements en attente sur le PC | Dossier `.git/` du projet | Une mauvaise commande, un fichier écrasé ou un disque en panne, et **tout le travail est perdu**, sans possibilité de revenir en arrière après une modification ratée. | Tout de suite : `git add -A`, puis `git commit -m "REWEAR STUDIO, état au 14/11"`. Ensuite un commit par fonction, et un dépôt **privé** en ligne (ex. GitHub privé) comme copie hors du PC. | **Critique** | S |
| 11.2 | **Les tests ne sont pas dans le projet.** Les 33 scénarios existent dans mon banc de test (en Python), mais il n'y a aucun test unitaire ni script `test`. | `package.json:5-13` | Sans tests dans le projet, tu ne peux pas vérifier toi-même qu'une modification n'a rien cassé. Or les règles « pures » (offres, plancher, créneaux, vérification des textes, prix, regroupement) sont faciles et rapides à tester. | Vitest et 30 à 50 tests unitaires sur `src/lib/vinted/rules.ts`, `src/lib/listing/rules.ts`, `src/lib/listing/price.ts`, `src/lib/grouping.ts`, `src/lib/kpi.ts`. Faire entrer les scénarios de bout en bout dans `tests/e2e/` (Playwright Test, en TypeScript). Lancer le tout avec `npm test`. | Haute | M |
| 11.3 | `npm run lint` relève 3 avertissements mais reste « vert », car rien n'interdit les avertissements | `package.json:9` | Un avertissement ignoré devient vite 30. | `"lint": "eslint --max-warnings=0"`, après avoir corrigé 3.9. | Basse | S |
| 11.4 | Aucun outil de mise en forme du code, et aucune commande unique de vérification | `package.json:5-13` (pas de Prettier) | Un formatage automatique évite les différences de style et les débats. Une commande unique évite d'oublier une étape. | Ajouter Prettier et un script `format`. Ajouter `"check": "npm run typecheck && npm run lint && npx knip && npm test"`, à lancer avant chaque commit (éventuellement par un crochet git `pre-commit`). | Basse | S |
| 11.5 | Les journaux ne vont que dans la fenêtre du serveur : rien n'est gardé si elle se ferme | `src/lib/server/http.ts:24` ; `src/lib/server/vinted/timer.ts:9` | Pour comprendre un souci survenu la nuit (moteur Vinted, lot), il faut une trace écrite. | Un petit journal dans `data/logs/rewear-AAAA-MM-JJ.log`, gardé 14 jours, avec trois niveaux (info, avertissement, erreur). Jamais de clé dedans. | Basse | M |
| 11.6 | Le README n'est plus à jour : il contient une section « Déploiement sur Vercel » alors que le projet reste privé et local, et il annonce des tests qui ne sont pas dans le projet | `README.md:211-217` et `:219-221` | Une documentation fausse fait perdre du temps, à toi en premier dans 6 mois. | Retirer la partie Vercel. Décrire le lancement sur le PC, la sauvegarde (10.1) et les tests (11.2). | Basse | S |
| 11.7 | Petit ménage : `scripts/__pycache__/` n'est pas ignoré par git. Un `package-lock.json` vide (86 octets, daté du 05/11) traîne aussi dans `C:\Users\AqmUser`, et Next affiche un avertissement à chaque démarrage à cause de lui. | `.gitignore` ; `C:\Users\AqmUser\package-lock.json` | Des fichiers parasites dans le dépôt, et un avertissement qui finit par masquer les vrais. | Ajouter `__pycache__/` à `.gitignore`. Supprimer ce `package-lock.json` s'il ne sert à rien (je te pose la question plus bas). | Basse | S |
| 11.8 | Dépendances : 0 vulnérabilité, mais 13 mises à jour mineures en attente. `@types/node` est en 22 alors que Node 24 est conseillé. | `package.json:15` (`@anthropic-ai/sdk` 1.5.0, la 1.8.0 existe), `package.json:38` (`@types/node`) | Rester à jour par petits pas évite une grosse mise à jour douloureuse plus tard. | `npm update` une fois par mois, `@types/node` en 24, puis `npm run check`. | Basse | S |

---

## Top 10 des actions à faire en premier (meilleur rapport impact / effort)

1. **Enregistrer le projet dans git** et créer un dépôt privé en ligne (11.1). Critique, S.
2. **Refuser les noms de site inconnus** dans `server.mjs` (7.1). Haute, S.
3. **Sauvegarde automatique quotidienne** de la base et des photos, avec « Restaurer » (10.1). Haute, M.
4. **Bouton « Diagnostic » dans le panneau de l'extension** pour voir tout de suite quel champ de Vinted n'est plus trouvé (5.1). Haute, S.
5. **Retrouver l'article d'une conversation par le numéro d'annonce Vinted**, plus par le titre (5.4). Haute, M.
6. **Page Stock par paquets** (60 cartes et « Voir plus », ou liste virtuelle) (4.1 et 6.1). Haute, M.
7. **Tests dans le projet** : Vitest sur les règles pures, scénarios de bout en bout dans `tests/e2e`, et `npm test` (11.2). Haute, M.
8. **Messages et écrans d'erreur** : renvoyer vers Réglages › IA et services au lieu de `.env.local` (2.4), et ajouter `error.tsx` et `global-error.tsx` (3.6). Moyenne, S.
9. **« Tout valider »** les photos d'un article, sauf les photos repassées par IA (2.2). Moyenne, S.
10. **Boutons « Copier » et chemin exact de la catégorie** dans le panneau, pour les listes de Vinted (2.1, option a). Haute, M.

---

## Roadmap en 3 étapes

### Étape 1 : corrections urgentes (environ 1 semaine)
- Sécurité du travail et des données :
  - git et dépôt privé (11.1) ;
  - sauvegarde automatique (10.1) ;
  - nom de site vérifié (7.1) ;
  - écoute réseau seulement à la demande (7.2).
- Erreurs et messages :
  - `error.tsx` et `global-error.tsx` (3.6) ;
  - messages de clés manquantes (2.4) ;
  - avertissement avant de fermer un onglet pendant un lot (2.5).
- Ménage :
  - `sharp` déclaré (3.8) ;
  - code mort supprimé (3.2) ;
  - avertissements de l'extension et crochet de test retirés (3.9) ;
  - lint strict (11.3) ;
  - README (11.6) ;
  - `__pycache__` et lockfile parasite (11.7).

### Étape 2 : améliorations (environ 2 à 4 semaines)
- Fiabilité :
  - tests dans le projet (11.2) ;
  - enregistrements validés par zod (3.4) ;
  - versions de schéma et migrations (4.2) ;
  - essai de l'IA réelle avec plafond (9.2) et jeu d'essai (9.3).
- Gros stock :
  - Stock par paquets (4.1, 6.1) ;
  - saisie fluide (6.2) ;
  - traitement d'image dans un Web Worker (4.4) ;
  - place sur le disque (6.3).
- Extension, plus solide et plus discrète :
  - diagnostic (5.1), détection des messages (5.2) et des photos (5.3) ;
  - article retrouvé par son numéro (5.4) ;
  - Shadow DOM fermé (5.5) et présence seulement à la demande (8.3) ;
  - mode copier-coller (8.2) ;
  - plafond des relances de favoris (8.5).
- Interface et confort :
  - échelle de tailles de texte (1.1) ;
  - fiche moins encombrée (1.4) ;
  - « Tout valider » (2.2) ;
  - corbeille (2.3) ;
  - actions groupées prix, état et étape (2.7) ;
  - aide aux listes de Vinted (2.1).
- Code :
  - découpage des gros composants (3.1, 4.7) ;
  - noms clarifiés (3.5).

### Étape 3 : nouvelles fonctionnalités
- Republication assistée (10.2) et reprise des anciennes annonces (10.6).
- Regroupement des photos par IA locale (9.1) et dossier surveillé pour les photos du téléphone (2.10).
- Prix : barème et baisse proposée (2.6, 10.4).
- Suivi pro : export CSV (10.3), lots d'achat (10.5), statistiques par catégorie (10.7), étiquettes QR (10.8).
- Lots du soir :
  - file de tâches dans le serveur (4.3) ;
  - analyse moins chère avec l'API Batch d'Anthropic (6.4).

---

## Questions (ce que je n'ai pas pu vérifier, ou qui demande ta décision)

1. **Chemins** : dans ta demande, `[CHEMIN_APP]` et `[CHEMIN_EXTENSION]` n'étaient pas remplis. J'ai audité le projet installé sur ton PC et son sous-dossier `extension\`. C'est bien ça ?
2. **Listes de Vinted (catégorie, marque, taille, état)** : préfères-tu l'aide « Copier » et le chemin exact (2.1 a), ou la sélection automatique ? La seconde oblige l'extension à cliquer dans les menus de Vinted, ce qui ajoute au risque décrit en 8.2.
3. **Taille de stock visée** : 500, 2 000 ou 10 000 articles ? La réponse dit si la deuxième partie de 4.1 (requêtes côté serveur, effort L) est nécessaire.
4. **Mode « navigateur »** : on peut le retirer et garder seulement le stock sur le PC (4.5) ?
5. **Originaux pleine résolution** : faut-il les garder toujours, ou proposer de les alléger après la vente (6.3) ?
6. **Budget IA** : quel plafond de dépense fixes-tu pour un premier essai réel de Claude, et éventuellement de fal.ai (9.2) ?
7. **Compte Vinted Pro** : est-ce envisagé ? C'est la seule voie pour automatiser la publication sans enfreindre les conditions (8.1, 8.6).
8. **`C:\Users\AqmUser\package-lock.json`** (vide, 05/11) : je peux le supprimer (11.7) ?
9. **Tests** : d'accord pour remplacer mes scénarios Python par des tests en TypeScript dans le projet (11.2) ?
10. **Dépôt en ligne** : d'accord pour un dépôt GitHub **privé** comme copie hors du PC (11.1) ?

Non vérifié pendant cet audit, faute d'accès ou par choix :
- les repères actuels du vrai vinted.fr, que je ne manipule pas ;
- la qualité réelle de Claude et de fal.ai (aucune clé configurée) ;
- un vrai téléphone sur le Wi-Fi et le pare-feu Windows ;
- la place disque réelle avec des milliers de photos de téléphone (estimée à partir de 4 photos de test) ;
- les conditions officielles de Vinted, lues ici à travers des sources secondaires.


---

## Suivi des corrections (14 et 15 novembre 2026)

Légende : ✅ fait · ◐ fait en partie · ⏸ en attente de ta décision (voir les questions) · ✗ pas encore fait.
Le détail de chaque choix est dans `docs/05-decisions.md` (D61 à D76). Tout est sur la branche git `corrections-audit` du PC.

| # | Statut | Ce qui a été fait |
|---|---|---|
| 1.1 | ✗ | Échelle de tailles de texte : à faire (beaucoup de fichiers touchés, gain visuel faible). |
| 1.2 | ✗ | Couleurs d'alerte « de sens » : à faire avec 1.1. |
| 1.3 | ✅ | Un seul arrondi (`rounded-lg`), `--radius-xl` retiré. |
| 1.4 | ◐ | Le bandeau du mode démonstration n'est plus affiché dans la fiche (le badge suffit). En-tête de fiche sur une ligne : pas fait. |
| 1.5 | ✅ | Titres de section sur une seule ligne. |
| 1.6 | ✅ | « Clé IA requise » au lieu de « Nécessite FAL_K… ». |
| 1.7 | ✅ | Réglage désactivé : seul l'interrupteur s'estompe, l'explication reste lisible. |
| 1.8 | ✅ | Le titre de la fiche est un `<h1>`. |
| 1.9 | ✅ | Interrupteurs : nom et description séparés pour les lecteurs d'écran. |
| 1.10 | ✗ | Thème clair : pas fait. |
| 2.1 | ◐ | Option a faite : chemin complet de la catégorie et bouton « Copier » pour chaque rappel dans le panneau. Option b (sélection automatique) : ⏸. |
| 2.2 | ✅ | « Tout valider » dans la fiche et sous l'aperçu, sauf les photos repassées par IA. |
| 2.3 | ✅ | Suppression annulable pendant 10 secondes. |
| 2.4 | ✅ | Les messages renvoient vers Réglages › IA et services. |
| 2.5 | ✅ | Avertissement du navigateur si tu fermes l'onglet pendant un lot. |
| 2.6 | ✗ | Barème de prix (avec 10.4) : à faire. |
| 2.7 | ✅ | Actions groupées : prix (± % ou ± €, jamais sous le plancher), état, étape. |
| 2.8 | ✅ | « C'est publié » proposé 24 h, dans tous les onglets, et sur la page de l'annonce. |
| 2.9 | ✅ | Touche « ? » : liste des raccourcis. |
| 2.10 | ✗ | Dossier surveillé pour les photos du téléphone : à faire. |
| 3.1 | ✗ | Découpage de `vinted-page.tsx` : à faire. |
| 3.2 | ✅ | Code mort retiré ; `knip` le vérifie dans `npm run check`. |
| 3.3 | ✅ | Un seul `eur()`, un seul `readCookie()`, une seule écriture de fichier limitée (fichiers et téléphone). |
| 3.4 | ✅ | Enregistrements vérifiés par zod côté serveur. |
| 3.5 | ✗ | Renommage `a_verifier` : à faire (touche la base et les adresses). |
| 3.6 | ✅ | `error.tsx` et `global-error.tsx`. |
| 3.7 | ✅ | Échec de Claude pour une réponse : noté dans la console et le journal. |
| 3.8 | ✅ | `sharp` déclaré. |
| 3.9 | ✅ | Avertissements de l'extension corrigés, crochet de test retiré. |
| 4.1 | ◐ | Stock par paquets de 60 avec « Voir plus ». Requêtes côté serveur : pas fait. |
| 4.2 | ✗ | Versions de schéma : à faire. |
| 4.3 | ✗ | File de tâches dans le serveur : à faire (gros chantier). |
| 4.4 | ✗ | Web Worker pour le traitement d'image : à faire. |
| 4.5 | ⏸ | Garder ou retirer le mode « tout dans le navigateur » : ta décision. |
| 4.6 | ✅ | `apiVersion: 2` ; le panneau dit laquelle des deux mettre à jour. |
| 4.7 | ✗ | Règles sorties des composants Vinted : à faire avec 3.1. |
| 5.1 | ✅ | Bouton « Diagnostic » dans le panneau. |
| 5.2 | ✅ | Si aucun de tes messages n'est reconnu, le panneau le signale. |
| 5.3 | ◐ | Nombre de photos trouvées affiché (panneau et diagnostic). Repère exact de la grille de Vinted : à relever sur vinted.fr. |
| 5.4 | ✅ | Article retrouvé par le numéro de l'annonce ; titre seulement s'il est unique. |
| 5.5 | ✅ | Shadow DOM fermé. |
| 5.6 | ✅ | Ouverture automatique désactivée par défaut (réglable) ; panneau seulement sur Vendre, Messages et l'annonce à confirmer. |
| 5.7 | ✅ | Icônes et version minimale de Chrome (110). |
| 5.8 | ✅ | Copie : message clair si Chrome refuse. |
| 5.9 | ✅ | API Navigation de Chrome, vérification régulière en secours. |
| 6.1 | ◐ | Voir 4.1. |
| 6.2 | ◐ | Barre latérale recalculée en arrière-plan, palette Ctrl+K fermée hors circuit. Les autres abonnements : pas faits. |
| 6.3 | ✗ | Place sur le disque : ⏸ (garder les originaux ?). |
| 6.4 | ✅ | 6 photos au plus, 1024 px pour les gros plans, 768 px pour les vues d'ensemble. |
| 6.5, 6.6 | — | Rien à faire (voir l'audit). |
| 6.7 | ✅ | Photos chargées 3 par 3. |
| 7.1 | ✅ | Nom de site vérifié (403 sinon). |
| 7.2 | ✅ | Écoute de ce PC seulement par défaut ; Wi-Fi ouvert à la demande. |
| 7.3 | ◐ | Les clés ne sont jamais copiées dans les sauvegardes. Chiffrement Windows (DPAPI) : pas fait. |
| 7.4 | ✅ | Jeton de l'extension gardé haché. |
| 7.5 | ✅ | Conversations sans message depuis 180 jours effacées chaque jour. |
| 8.1 | — | Rien à coder. |
| 8.2 | ✅ | Mode copier-coller dans l'extension (réglage). |
| 8.3 | ✅ | Voir 5.5 et 5.6. |
| 8.4 | — | Le planning espace déjà les publications. |
| 8.5 | ✅ | Relance des favoris : 4 par jour par défaut, avertissement à partir de 5. |
| 8.6 | ⏸ | Essai réel de l'API officielle : demande un compte Vinted Pro autorisé. |
| 9.1 | ✗ | Regroupement par IA locale : à faire (gros chantier). |
| 9.2 | ⏸ | Essai de l'IA réelle : demande ta clé et ton accord sur un budget. |
| 9.3 | ✗ | Jeu d'essai des consignes : à faire avec 9.2. |
| 9.4 | ✅ | Consigne écrite pour un vendeur pro. |
| 9.5 | ✅ | Numéro de photo d'un défaut vérifié. |
| 9.6 | ✅ | Message d'acheteur neutralisé. |
| 9.7 | ✗ | Choix du modèle Claude dans Réglages : à faire. |
| 10.1 | ✅ | Sauvegarde automatique quotidienne et « Restaurer ». |
| 10.2 | ✅ | Republication assistée dans l'extension. |
| 10.3 | ✅ | Export CSV depuis Stock (filtre « Vendu » pour les ventes). |
| 10.4 à 10.9 | ✗ | Barème, lots d'achat, reprise des anciennes annonces, statistiques, étiquettes QR, descriptions par catégorie : à faire. |
| 11.1 | ◐ | git en place sur le PC (branche `corrections-audit`). Dépôt privé en ligne : ⏸. |
| 11.2 | ◐ | 45 tests unitaires Vitest dans `tests/unit`, `npm test`. Les scénarios de bout en bout restent dans mon banc (Python) : ⏸. |
| 11.3 | ✅ | Lint strict (`--max-warnings=0`). |
| 11.4 | ◐ | `npm run check` (types, lint, knip, tests). Prettier : pas ajouté (il reformaterait tous les fichiers d'un coup). |
| 11.5 | ✅ | Journal écrit `data/logs/`, gardé 14 jours, clés masquées. |
| 11.6 | ✅ | README à jour (lancement local, sauvegarde, Wi-Fi, tests). |
| 11.7 | ◐ | `__pycache__` ignoré. Le `package-lock.json` parasite dans ton dossier utilisateur : ⏸. |
| 11.8 | ✅ | Dépendances à jour, `@types/node` 24. Reste 8 alertes « modérées » dans les outils de lint (correctif cassant, sans effet sur l'app). |
