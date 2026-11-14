# Audit initial — 10 novembre 2026

Périmètre : application web REWEAR STUDIO (Next.js 16, TypeScript, Tailwind 4, Radix, IndexedDB), environ 10 500 lignes. Pas d'extension. Testée sur ma copie de travail (19 scénarios Playwright) et sur le PC de Johan (Windows, Chrome, `npm run dev`, aucune clé IA configurée).

## 1. Ce qui fonctionne

| Domaine | État | Vérification |
|---|---|---|
| Parcours Photos → Présentation → Annonce → Export, 3 colonnes sur ordinateur et étapes sur mobile | Implémenté | Testé (Playwright, 375 px sans débordement), vérifié dans Chrome sur le PC |
| Brouillons enregistrés sur l'appareil (IndexedDB), reprise après rechargement, migration de base v1 → v2 | Implémenté | Testé |
| Retouche fidèle : masque de détourage + pixels d'origine, 7 fonds sans IA, marges, recadrage et redressement, avant/après aligné au pixel, vues « Retiré » et « Modifié » | Implémenté | Testé, vérifié visuellement sur les photos réelles |
| Sélection multiple, préréglages réutilisables | Implémenté | Testé |
| Rédaction par règles (sans IA) et contrôle de chaque texte (pas de « neuf », d'« authentique », de promesse d'envoi…) | Implémenté | Testé |
| Contrôles de cohérence : rôles des photos, photo principale, type contre photos, autre article, chaleur forte, fond conseillé | Implémenté | Testé ; version sans IA vérifiée sur les photos réelles |
| Export JPEG/PNG, ZIP, cadrages d'origine, carré et 3:4, noms explicites, annonce .txt | Implémenté | Testé |
| Clés côté serveur, contrôle d'origine, limites de taille, de débit et de concurrence, anti-doublon, code d'accès, protection SSRF | Implémenté | Testé |

## 2. Ce qui bloque

- **Aucun service IA réel n'a été vérifié.** Photoroom, fal.ai et Claude sont intégrés, mais testés uniquement contre des services simulés : aucune clé n'est disponible.
- **Sans clé, la valeur est limitée.** Le détourage est une simulation approximative : modèle de couleur du fond, correct sur sol uni, fragile sinon. Il n'y a pas d'analyse des photos, et la rédaction exige de remplir au moins le type d'article.
- **Usage local uniquement.** L'app n'est pas déployée, et les données sont liées au navigateur, sans synchronisation.

## 3. Ce qui manque pour apporter de la valeur

- **Un détourage réel et gratuit.** C'est le plus gros manque : un modèle exécuté dans le navigateur, sans clé ni coût par photo.
- **Plusieurs points du brief manquent** : la bio de profil, le fond beige, une intensité de retouche globale, et la suppression de toutes les données en un clic.
- **Fiabilité des traitements** : on ne peut pas annuler un traitement en cours. Après une erreur temporaire, la relance est seulement manuelle.
- **Coûts** : l'app affiche une estimation avant le clic, mais ne suit pas la consommation réelle.
- **Confidentialité** : les originaux exportés gardent leurs métadonnées EXIF, dont la position GPS éventuelle. Le fournisseur qui recevra les photos n'est pas nommé avant l'envoi.
- **Volume** : un seul article à la fois, pas d'import de plusieurs articles d'un coup.

## 4. Premières corrections

1. Lecture des photos sans IA : rôles d'après le contenu, silhouette contre type, photo principale. **Faite et vérifiée sur le PC le 10/11.**
2. Retirer les métadonnées de localisation des originaux exportés.
3. Détourage réel local, après recherche des modèles et de leurs licences.
4. Nommer le fournisseur et ce qui est envoyé avant le premier envoi ; suivre la consommation.
5. Fonctions du brief manquantes : bio, fond beige, suppression globale des données.

Les priorités suivantes viennent de la recherche utilisateurs (`02-recherche-utilisateurs.md`) et de la synthèse produit (`03-produit.md`).
