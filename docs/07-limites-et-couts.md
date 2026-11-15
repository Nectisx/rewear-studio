# Limites et coûts — 11 novembre 2026 (mis à jour le 15 novembre)

Prix relevés sur les pages officielles le 11 novembre 2026 (détail et liens dans `04-comparatif-ia.md`). Ils peuvent changer : la facture du fournisseur fait foi.

## Coût par action

| Action | Fournisseur | Prix unitaire | Quand l'argent est engagé |
|---|---|---|---|
| Détourage | **Local (U²-Net), par défaut** | 0 € | Jamais |
| Détourage | Photoroom | 0,02 $ par image (offre Basic) | Au clic sur « Améliorer » ou « Retoucher », seulement si `PHOTOROOM_API_KEY` est présente et qu'aucun modèle local n'est installé, ou si `SEGMENTATION_PROVIDER=photoroom` |
| Détourage | fal.ai BiRefNet | Prix non affiché sur les pages consultées | Idem avec `FAL_KEY` |
| Repassage IA | fal.ai Nano Banana 2 edit | 0,12 $ en 2K (défaut), 0,08 $ en 1K | Seulement si le repassage est activé sur la photo, puis clic |
| Scène réaliste | fal.ai Nano Banana 2 | 0,12 $ en 2K (défaut) | Au clic sur « Générer », une fois par scène |
| Analyse des photos | Claude Sonnet 5.5 | Estimation ≈ 0,026 $ par article (4 photos ; tokens non mesurés) | Au clic sur « Analyser » ou « Améliorer et rédiger » |
| Rédaction | Claude Haiku 5.5 | Estimation ≈ 0,0007 $ par texte | Idem |
| Réponse à un acheteur (option « Rédiger avec Claude ») | Claude Haiku 5.5 | Estimation ≈ 0,001 $ par message | À chaque message reçu, seulement si l'option est cochée dans Réglages Vinted |
| Rédaction par règles, bio, contrôles, export, regroupement, catégorie, prix conseillé, revue rapide, simulateur, règles Vinted, relance des favoris, « dernier prix », blocs de description, publication programmée | Aucun | 0 € | Jamais |
| Test de la clé Claude (Réglages › IA) | Anthropic, liste des modèles | 0 € (aucun texte généré) | Au clic sur « Tester la clé » |
| API Vinted Pro Integrations | Vinted | Pas de tarif publié pour l'API ; accès réservé aux comptes Vinted Pro autorisés (frais du compte Pro non vérifiés) | Envoi, retrait, suivi et commandes, seulement avec un compte Pro relié |

## Estimation mensuelle

| Articles par mois | Configuration par défaut (local, sans clé) | + Claude pour l'analyse et la rédaction | + Photoroom au lieu du local (3 photos par article) |
|---|---|---|---|
| 10 | 0 € | ≈ 0,27 $ | + 0,60 $ |
| 50 | 0 € | ≈ 1,35 $ | + 3,00 $ |
| 300 | 0 € | ≈ 8 $ | + 18 $ |

Les montants Claude reposent sur une hypothèse de tokens par image qui reste à mesurer avec une vraie clé.

## Garde-fous de coût

- Aucun appel payant sans clic. Le coût prévu et le fournisseur sont affichés juste avant (« 2 détourages IA (Photoroom, ≈ 0,04 $) · 1 analyse IA (Claude, payante) »).
- Jamais de bascule silencieuse : le modèle local passe avant tout service payant ; un service payant n'est utilisé que si sa clé est présente.
- Traitement par lot : le coût total prévu (ou « non estimable » si un prix n'est pas publié) et chaque fournisseur sont affichés avant « Préparer les N articles » ; le repassage IA ne touche que la photo principale.
- Compteur de consommation sur l'appareil (panneau « Services IA et données »), avec estimation quand le prix est publié.
- Anti-doublon (une photo ne part qu'une fois), limites de débit et de concurrence par instance, code d'accès optionnel pour un déploiement public.
- Nouveaux essais automatiques seulement quand rien n'a pu être facturé (voir D13 dans `05-decisions.md`).
- Annulation possible à tout moment. Une photo déjà partie chez un service payant peut être facturée, et l'app le signale.

## Limites connues

**Détourage**
- Le modèle local demande un PC ou un serveur Node classique (binaires natifs, modèle de 176 Mo). L'app est prévue pour tourner sur le PC.
- Sur un PC modeste, compter environ 0,7 s par photo avec U²-Net (mesuré sur un Ryzen 5 5600G) et 2,3 s pour la première, chargement du modèle compris.
- La qualité dépend du masque : vérifier cordons, franges et zones transparentes avec la vue « Retiré ».
- Les poids U²-Net sont publiés avec un code Apache-2.0, sans licence séparée pour les poids. Pour une licence explicite, utiliser BiRefNet-lite 512 (MIT).

**Services IA payants**
- Photoroom, fal.ai et Claude sont intégrés et testés contre des services simulés aux formats documentés, **pas avec de vraies clés**. Les messages d'erreur (clé refusée, crédits épuisés, surcharge) sont vérifiés en simulation.
- Repassage et scènes sont génératifs : un logo, une couleur ou un défaut peut être altéré. L'export de ces photos est bloqué tant qu'elles ne sont pas comparées et validées.

**Données**
- Avec `npm run start`, le stock est sur le PC (`data/`) et partagé avec les téléphones reliés par QR code. La sauvegarde automatique (une fois par jour) ne protège d'une panne du disque que si son dossier est sur un autre disque ; l'app prévient sinon.
- La restauration remplace toute la base par la copie choisie (après une copie de sécurité de l'état actuel) : ce qui a été fait depuis la sauvegarde est perdu.
- Une suppression d'article peut être annulée pendant 10 secondes ; si l'onglet est fermé avant, rien n'est effacé.
- Les conversations d'acheteurs sans message depuis 180 jours sont effacées une fois par jour (durée fixe pour l'instant).
- La page Stock affiche 60 articles à la fois, mais tout le stock reste chargé dans le navigateur au démarrage (environ 4 Mo pour 1 500 articles) : au-delà de quelques milliers d'articles, il faudra des requêtes côté serveur.
- Deux appareils qui modifient le même article en même temps : la dernière modification l'emporte (sauf l'étape de vente posée par le moteur Vinted, protégée).
- Le compteur de consommation est propre à l'appareil et indicatif ; les réponses Claude de la messagerie (côté PC) n'y figurent pas.

**Import en masse**
- Regroupement sans IA : deux vêtements de même couleur photographiés à la suite, sans feuille blanche ni main entre les deux, sont fusionnés. Corrigez dans l'écran de vérification.
- La détection de la main n'a été testée que sur des images de synthèse.

**Téléphone sur le même Wi-Fi**
- Fonctionne en mode production uniquement (`npm run start`), après appairage par QR code. L'accès Wi-Fi est fermé par défaut : il s'ouvre quand vous créez un QR code et se referme d'un clic. Le pare-feu Windows doit autoriser Node.js sur les réseaux privés.
- Liaison en http sur le réseau local (pas de certificat) : à éviter sur un Wi-Fi public.
- En http (sans certificat), le partage natif et le presse-papiers moderne ne sont pas disponibles ; la copie passe par un repli, et le téléchargement reste possible.

**Vinted**
- API officielle (Vinted Pro Integrations) : seulement pour un compte Vinted Pro inscrit par Vinted sur sa liste d'autorisation (entreprise immatriculée, demande à faire auprès de Vinted ; 500 annonces actives par défaut). Testée contre un faux serveur qui suit la documentation publique, jamais contre Vinted : l'encodage de la signature (hexadécimal) est déduit de l'exemple et sera confirmé au premier essai, en environnement de test.
- L'API officielle ne gère ni les messages, ni les offres, ni les vues et favoris : ils restent en mode assisté (vous collez, l'app propose).
- Photos : Vinted les télécharge depuis Internet. Il faut une adresse publique https qui mène à ce PC (tunnel ou nom de domaine, à configurer soi-même) ; seules les photos préparées pour Vinted y sont servies, par liens signés de 7 jours.
- Relance des favoris sur un compte réel : l'app ne sait pas qui a mis un article en favori (ni l'API officielle, ni le mode assisté ne le donnent). Elle se base sur le nombre de favoris que vous saisissez sur la fiche et prépare le prix et le message ; l'envoi se fait sur vinted.fr.
- « Tout publier » et « Programmer » sur un compte classique : à l'heure prévue, une tâche et une notification, pas de publication automatique.
- Bordereaux d'un coup : seulement avec l'API officielle (PDF de Vinted) ou le simulateur (fictifs). Le ZIP n'a été testé que contre le faux serveur.
- Extension Chrome d'assistance : elle remplit (ou, en mode copier-coller, vous collez), vous cliquez. En mode remplissage, les champs sont écrits par script, ce que Vinted peut techniquement repérer. Le lien entre une conversation et l'article passe par le numéro de l'annonce, noté au moment de « C'est publié » sur la page de l'annonce : pour une annonce publiée avant, l'extension retombe sur le titre, seulement s'il est unique. Catégorie, marque, taille, état, couleur et matière restent à choisir dans les listes de Vinted : les sélectionner demanderait des clics simulés dans l'interface de Vinted, que l'extension s'interdit. Elle ne retire jamais une photo déjà déposée. Testée sur une copie des champs de vinted.fr (relevés le 13 novembre 2026), pas sur le site : si Vinted modifie sa page, un champ peut ne plus être rempli (le panneau le dit). Chrome sur ordinateur uniquement, sur le PC où tourne REWEAR.
- Compte classique : aucune action automatique (publication, republication, messages, offres). Les conditions de Vinted interdisent les outils externes et les robots ; l'app prépare, vous agissez sur vinted.fr.
- Le simulateur est fictif mais change l'étape de vos vrais articles ; « Effacer la simulation » remet tout comme avant.
- Catégories : libellés relevés sur vinted.fr le 11 novembre 2026, à reconfirmer si Vinted change son arborescence ; rayon Enfants à choisir dans Vinted.
- Prix conseillé : seulement à partir de prix que vous collez et de vos ventes ; aucune donnée Vinted n'est récupérée.
