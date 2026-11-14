# Synthèse produit, cible, MVP et backlog — 11 novembre 2026

Sources : `02-recherche-utilisateurs.md` (les numéros #1 à #27 y renvoient) et `04-comparatif-ia.md`.

## Des critiques aux fonctions

| Besoin | Preuves | Fonction proposée | Impact | Effort | Coût récurrent | Priorité |
|---|---|---|---|---|---|---|
| Aucun abonnement, aucun débit surprise, coût connu avant d'agir | #1, #2, #3, #7, #8, #9, #13, #14, #20 (9 retours) | Pas de compte ni d'abonnement. Traitements locaux et gratuits par défaut. Coût affiché avant tout appel payant. Compteur de consommation. Jamais de bascule silencieuse vers un service payant. | Fort | Faible | 0 € | **P0** (fait, compteur ajouté) |
| Pleine qualité sans payer | #6, #15 | Détourage IA local (U²-Net) sur la machine ; export pleine résolution sans filigrane | Fort | Moyen | 0 € | **P0** (fait) |
| Ne pas réinventer l'article | #23, #27, règles Vinted | Composition avec les pixels d'origine ; génératif désactivé par défaut et validé photo par photo ; option « fond d'origine amélioré » ; photo 1 toujours réelle | Fort | Fait | 0 € | **P0** (fait) |
| Contrôler ce que l'outil retire (logos, contours) | #11, #16 | Vues « Comparer » et « Retiré » ; retour à l'original en un clic | Moyen | Fait | 0 € | **P0** (fait) ; correction au pinceau en P2 |
| Rôles et photo principale justes sans effort | Bilan de test du 05/11 | Lecture des photos sans IA : rôles, photo principale, silhouette contre type | Fort | Fait | 0 € | **P0** (fait) |
| Textes courts, factuels, sans réécriture | #24, #25, #26 | Rédaction à partir des seuls faits confirmés ; champs défauts et mesures ; contrôle par règles ; bio de profil sur le même principe | Fort | Faible | ≈ 0 € (règles) ou < 0,01 $ par texte (Claude Haiku) | **P0** (bio ajoutée) |
| Traitement par lot fiable | #3, #4, #5 | Sélection multiple et file de traitement avec reprise (existant) ; import de plusieurs articles d'un coup | Moyen | Élevé | 0 € | P2 |
| Outils cassés par Vinted, risque pour le compte | #18 à #21, CGU Vinted | Aucune extension ni automatisation : téléchargement des images et copie des textes, à publier soi-même | Fort (évite un risque) | 0 | 0 € | **Décision** : pas d'extension en V1 |
| Fonds cohérents et réutilisables | #10 | Préréglages et scènes réutilisables (existant) | Moyen | Fait | 0 € | fait |
| Confidentialité | Brief, sécurité | Position GPS retirée des originaux exportés ; fournisseur nommé avant tout envoi ; « Supprimer toutes mes données » | Moyen | Faible | 0 € | **P0** |
| Fond beige, intensité de retouche | Brief | Fond beige uni ; curseur d'intensité de la correction auto | Moyen | Faible | 0 € | **P0** |

## Profils représentés dans les retours

- **Vendeur occasionnel qui vide son dressing** : avis App Store élogieux sur la version gratuite (#12). Il fuit les abonnements (#7 à #9, #13). **C'est la cible V1.**
- **Revendeur régulier** (dizaines d'articles par mois) : utilise des outils de lot et d'automatisation (#3, #4, #22). Il est sensible aux quotas et aux pannes.
- **Vendeur pro** : gros volumes, abonnements Max ou Ultra (#1, #8). Hors cible V1.

**Cible V1 :** particulier ou petit revendeur, jusqu'à environ 50 articles par mois. Il prend ses photos au téléphone sur un sol ou un lit, travaille sur ordinateur, et refuse de payer un abonnement.

## MVP (parcours complet, livré)

1. Créer un article ou reprendre un brouillon (enregistré sur l'appareil).
2. Importer ses photos (glisser-déposer, galerie, appareil photo) : rôles et photo principale devinés.
3. Confirmer les informations ; l'app signale un type incohérent avec les photos.
4. Choisir le fond, dont un fond conseillé selon le vêtement.
5. Lancer la retouche : détourage local gratuit, composition fidèle, ombre douce.
6. Comparer avant/après, voir ce qui a été retiré, revenir à l'original.
7. Générer titre, descriptions et bio (règles ou Claude), puis modifier.
8. Exporter les photos (individuellement ou en ZIP, sans position GPS) et copier les textes.

## Backlog priorisé

**Indispensable V1 (fait, vérifié le 11/11) :**
- détourage local ;
- lecture sans IA (rôles, silhouette, principale) ;
- bio de profil ;
- position GPS retirée des originaux ;
- « Supprimer toutes mes données » ;
- fond beige et intensité de retouche ;
- compteur de consommation et fournisseur nommé avant envoi ;
- annulation de la retouche en cours et nouveaux essais automatiques limités, sans risque de double facturation ;
- utilisation depuis le téléphone sur le même Wi-Fi (mode production), mode d'emploi dans le README.

**Fort impact, ensuite :**
1. Hébergement accessible hors de la maison, avec le modèle local sur un petit serveur (pas sur Vercel).
2. Import de plusieurs articles en une fois, avec répartition par glisser-déposer.
3. Correction du masque au pinceau (rendre ou retirer une zone).
4. Mesure réelle des tokens et des coûts dès qu'une clé Claude est disponible.

**Reporté :**
- **Extension navigateur** : risque CGU, fragilité constatée chez les concurrents (#18 à #21).
- **Republication automatique et messages aux favoris** : interdits par les CGU selon les analyses citées, et non demandés.
- **Photo portée par un mannequin IA** : infidélité constatée (#23), risque vis-à-vis des règles Vinted.
- **Suggestion de prix** : aucune donnée fiable sans accès à Vinted.
