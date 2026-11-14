# Comparatif des solutions d'IA d'image — vérifié les 10 et 11 novembre 2026

Sources : documentations et pages officielles consultées à ces dates. Les mesures ont été faites sur le PC de Johan (Ryzen 5 5600G, 7,4 Go de RAM, GTX 1660 Super, Windows, Chrome) et dans mon environnement de test Linux (2 vCPU, 8 Go). Échantillon : ses 3 photos réelles (t-shirt bleu marine sur parquet, face et dos, étiquette en gros plan) et 4 images de test (short foncé à cordons, étiquette, t-shirt crème sur bois, gros plan de défaut).

## Détourage

| Solution | Catégorie | API ou exécution | Gratuit | Carte bancaire | Filigrane | Résolution | Licence, usage commercial | Conservation des images | Coût au-delà | Mesuré |
|---|---|---|---|---|---|---|---|---|---|---|
| **U²-Net** ([rembg](https://github.com/danielgatis/rembg), modèle de [xuebinqin/U-2-Net](https://github.com/xuebinqin/U-2-Net)) | 3 et 4 : open source, exécuté sur la machine | onnxruntime-node dans le serveur de l'app | Oui, sans limite | Non | Non | Masque 320 px agrandi à la photo | Code Apache-2.0 ; poids publiés avec le dépôt, sans licence séparée | Rien ne quitte la machine | 0 € (électricité) | **0,6 à 0,8 s par photo** sur le PC (2,3 s pour la première, chargement compris) ; environ 0,75 Go ; découpe nette sur les 3 photos réelles et sur les cordons |
| **BiRefNet-lite 512** ([ZhengPeng7](https://huggingface.co/ZhengPeng7/BiRefNet_lite), réexport [studioludens/birefnet-lite-512](https://huggingface.co/studioludens/birefnet-lite-512)) | 3 et 4 | onnxruntime-node | Oui | Non | Non | Masque 512 px | **MIT** (fiche du modèle) | Rien ne quitte la machine | 0 € | **environ 5 s par photo**, 1,7 Go en pic ; rendu équivalent à U²-Net sur l'échantillon |
| BiRefNet-lite 1024 ([onnx-community](https://huggingface.co/onnx-community/BiRefNet_lite)) | 3 et 4 | navigateur (WebGPU) ou Node | Oui | Non | Non | 1024 px | MIT | Local | 0 € | **Écarté** : bloqué plus de 80 s dans Chrome (WebGPU, page figée) ; tué à plus de 6 Go en Node |
| IS-Net general use (rembg, modèle [DIS](https://github.com/xuebinqin/DIS)) | 3 et 4 | onnxruntime-node | Oui | Non | Non | 1024 px | Code Apache-2.0, **licence des poids non précisée** | Local | 0 € | 2,9 s par photo (2 vCPU), 1,15 Go ; bords nets. Disponible en option, pas par défaut |
| [Photoroom API](https://www.photoroom.com/api/pricing) | 5 : payant à bas coût, avec essai | API REST synchrone (`v1/segment`) | Mode sandbox : 1 000 appels par mois, **filigranés**. 10 appels de production offerts | Non pour les tests | Oui en sandbox | Jusqu'à 6 000 px, 50 Mo | Non précisé sur la page tarifaire | Images des appels synchrones supprimées juste après la réponse, selon la [page sécurité](https://www.photoroom.com/platform/security) | 0,02 $ par image (offre Basic, mensuelle, sans report) | Intégré et testé contre un service simulé ; **pas testé en réel** (pas de clé) |
| [fal.ai BiRefNet v2](https://fal.ai/models/fal-ai/birefnet/v2) | 5 | file d'attente asynchrone | Bac à sable mentionné, montant non indiqué | Non indiqué | Non | Exemple en 1024 px | Mention « Commercial use » | Historique des requêtes et fichiers conservés par défaut ; l'app demande de ne rien garder (voir plus bas) | **Prix non affiché** sur les pages consultées | Intégré, testé en simulation seulement |
| remove.bg | 2 et 5 | API | 50 aperçus à 0,25 Mpx (source tierce) | — | Basse résolution | — | — | — | — | **Écarté** : le site autonome ferme le **1er décembre 2026** ([remove.bg/pricing](https://www.remove.bg/pricing)) |
| Clipdrop | 5 | API via Jasper | — | — | — | — | — | — | Tarifs API non publiés, formulaire de contact | **Écarté** : API non documentée en libre-service |
| [@imgly/background-removal](https://github.com/imgly/background-removal-js) | 4 : navigateur | navigateur | Oui | Non | Non | — | **AGPL-3.0** | Local | — | **Écarté** : licence incompatible avec un projet non AGPL |
| [BRIA RMBG-1.4](https://huggingface.co/briaai/RMBG-1.4) | 4 | navigateur ou Node | — | — | — | — | **Non commercial** | — | Licence commerciale payante | **Écarté** |

### Choix

- **Principale : U²-Net local**, installé par `npm run model`. Elle est gratuite et rapide sur un PC ordinaire, n'envoie aucune photo à un tiers, et a donné un résultat fidèle sur les photos réelles.
- **Variante à licence explicite : BiRefNet-lite 512 (MIT)**, avec `npm run model -- birefnet-lite-512` puis `LOCAL_SEGMENT_MODEL=birefnet-lite-512`. Elle est plus lente.
- **Secours payant : Photoroom API** (0,02 $ par image), seulement si l'utilisateur le choisit explicitement (`SEGMENTATION_PROVIDER=photoroom`). L'app ne bascule jamais d'elle-même vers un service payant.
- **Opérations locales sans modèle**, déjà dans le navigateur : recadrage, centrage, redressement, lumière et balance des blancs plafonnées, fond, ombre et export.

Ce choix repose sur la fidélité constatée, le coût nul et l'absence de dépendance externe, pas sur la popularité. La **limite** : pas de modèle local sur un hébergement serverless type Vercel, car les binaires natifs et le modèle de 176 Mo y sont trop lourds. Sur Vercel, l'app retombe sur un fournisseur payant s'il est configuré, sinon sur la simulation, et elle le signale.

## Atténuation des plis (« repassage »)

| Solution | Prix vérifié | Statut |
|---|---|---|
| [fal.ai Nano Banana 2 edit](https://fal.ai/models/fal-ai/nano-banana-2/edit) | 0,08 $ par image en 1K ; **0,12 $ en 2K**, la résolution par défaut de l'app (`FAL_EDIT_RESOLUTION`) ; 0,16 $ en 4K | Intégré, **désactivé par défaut**. Le vêtement est redessiné : vue « Modifié » et validation obligatoire avant export. Non testé en réel. |
| fal.ai Nano Banana edit | 0,0398 $ par image | Alternative moins chère via `FAL_EDIT_ENDPOINT` |
| [fal.ai Nano Banana 2](https://fal.ai/models/fal-ai/nano-banana-2) (scènes) | 0,08 $ en 1K ; **0,12 $ en 2K**, la résolution par défaut (`FAL_SCENE_RESOLUTION`) | Une scène est générée une fois puis réutilisée |

Aucune solution déterministe fiable n'existe pour retirer des plis sans redessiner le tissu. Conformément au brief, l'option reste limitée et contrôlée.

## Analyse et rédaction (texte)

| Modèle | Prix vérifié ([platform.claude.com](https://platform.claude.com/docs/en/about-claude/pricing)) | Usage dans l'app |
|---|---|---|
| Claude Sonnet 5.5 | 2 $ (entrée) et 10 $ (sortie) par million de tokens | Analyse des photos (par défaut) |
| Claude Haiku 5.5 | 0,10 $ et 0,50 $ par million de tokens (prompts jusqu'à 100 000 tokens) | Rédaction (par défaut) ; analyse possible via `ANTHROPIC_ANALYSIS_MODEL` |
| Règles locales | 0 € | Rédaction sans clé |

## Estimation de coût

**Hypothèses** (le nombre de tokens par image n'a pas été vérifié, il reste à mesurer avec le point de comptage de tokens) :
- 4 photos analysées par article, environ 1 500 tokens par photo, et 2 000 tokens d'instructions ;
- environ 1 000 tokens de réponse ;
- environ 3 000 tokens en entrée et 800 en sortie pour la rédaction.

| Volume mensuel | Détourage local | Analyse Sonnet 5.5 + rédaction Haiku 5.5 | Avec Photoroom au lieu du local (3 photos détourées par article) |
|---|---|---|---|
| 10 articles | 0 € | ≈ 0,27 $ | + 0,60 $ |
| 50 articles | 0 € | ≈ 1,35 $ | + 3,00 $ |
| 300 articles | 0 € | ≈ 8 $ | + 18 $ |

Calcul par article : analyse 8 000 × 2 $/M + 1 000 × 10 $/M ≈ 0,026 $ ; rédaction ≈ 0,0007 $. Sans clé Claude, tout reste à 0 € : rédaction par règles et contrôles sans IA.

## Conservation des données chez les services (vérifiée le 11 novembre 2026)

| Service | Ce que dit la source officielle | Ce que fait l'app |
|---|---|---|
| Détourage local | Rien ne quitte la machine | Choix par défaut |
| [Claude (API Anthropic)](https://privacy.claude.com/en/articles/7996866) | Entrées et sorties de l'API effacées sous 30 jours, sauf accord contraire, application de la politique d'usage ou obligation légale | N'envoie que les photos préparées (sans métadonnées) au clic sur « Analyser » ; rien n'est envoyé sans clé |
| [fal.ai](https://fal.ai/docs/documentation/model-apis/media-expiration) | Historique des requêtes conservé par défaut ; désactivable par l'en-tête `X-Fal-Store-IO: 0`. Fichiers sur le CDN, durée réglable par `X-Fal-Object-Lifecycle-Preference` ; URL publiques tant qu'ils existent | Envoie `X-Fal-Store-IO: 0` et une expiration d'une heure sur chaque requête ; les images sont envoyées en données intégrées, pas en fichiers déposés. **Non vérifié en réel** (pas de clé) |
| [Photoroom](https://www.photoroom.com/platform/security) | Images des appels synchrones supprimées après la réponse ; journaux d'exploitation 15 jours, journaux d'accès un an. Entraînement : l'anglais dit « jamais sans votre consentement », la version chinoise dit que les offres API en libre-service y participent par défaut avec option de retrait | Envoie la photo préparée au clic. **À vérifier dans les réglages du compte Photoroom** avant usage (option de retrait de l'entraînement) |

Le tableau « Vos données » du panneau des services reprend ces durées pour l'utilisateur.
