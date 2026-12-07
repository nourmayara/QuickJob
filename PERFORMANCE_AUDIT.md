# Audit de performances QuickJob

Date : 24 novembre 2026  
Environnement : Windows, Node.js local, Next.js 16.3.8, build Turbopack, serveur `next start` sur le port 3100.

## Périmètre analysé

- Routes publiques, authentification, espaces travailleur, recruteur et administrateur.
- Frontières Server/Client Components, chargements dynamiques et navigation.
- Messagerie, notifications, présence, filtres, finance, tableaux de bord et recommandations.
- Requêtes Prisma, relations chargées et stratégies de pagination.
- Images publiques, animations, Glassmorphism et prise en charge de `prefers-reduced-motion`.
- Build, typage TypeScript, lint ciblé et réponses HTTP du serveur de production.

## Baseline mesurée

| Mesure | Avant |
| --- | ---: |
| Build de production chaud | 88,275 s |
| Polling de la liste des conversations | 7,5 requêtes/minute par onglet visible |
| Actualisation RSC après marquage des messages lus | 1 rafraîchissement complet par lot |
| Chargement du SDK Stripe sur la page finance | Immédiat |
| Création des URL Blob des aperçus | À chaque rendu du compositeur |

La première tentative de mesure après modification a détecté un fichier généré corrompu dans `.next/dev/types/validator.ts`. Le cache a été déplacé vers `.next-stale-performance-audit`, puis une reconstruction propre a été effectuée. Cette sauvegarde peut être supprimée manuellement après vérification.

## Problèmes détectés

### Priorité élevée

- La messagerie déclenchait `router.refresh()` après le simple marquage local des messages lus, provoquant une nouvelle requête RSC et un nouveau rendu serveur inutiles.
- Le SDK Stripe était importé dans le bundle interactif principal de la table financière, même lorsqu'aucun paiement n'était lancé.
- Le compositeur recréait toutes les URL `blob:` à chaque rendu, y compris pendant la progression d'envoi ou l'enregistrement audio.
- La requête financière chargeait la relation `payout` complète alors que la page n'en utilisait aucune donnée.

### Priorité moyenne

- La liste des conversations rafraîchissait la route toutes les 8 secondes, même si une actualisation au retour du focus permet de réduire le polling sans perdre la cohérence.
- Aucun `loading.tsx` global ne protégeait les navigations dynamiques contre un état visuel vide.
- La configuration d'image ne demandait pas explicitement AVIF et ne fixait pas une durée de cache durable pour les variantes optimisées.
- Plusieurs illustrations PNG sources dépassent 1 Mo. Elles restent visuellement nécessaires, mais leurs usages doivent continuer à passer par `next/image` ou par des variantes WebP/AVIF.

### Points déjà satisfaisants

- Les pages de données sont majoritairement des Server Components.
- Les agrégations des tableaux de bord sont parallélisées avec `Promise.all` dans des transactions Prisma.
- Les listes principales utilisent des limites et de la pagination.
- Les notifications, la présence et la messagerie suspendent leurs appels utiles lorsque l'onglet est masqué.
- Le service de matching possède une gestion de délai et ne bloque pas définitivement la navigation.
- Les animations principales respectent déjà `prefers-reduced-motion`.
- Aucun cache partagé n'a été ajouté aux paiements, contrats, permissions ou données privées.

## Optimisations appliquées

1. Suppression du rafraîchissement RSC après marquage des messages lus ; l'état est déjà réconcilié localement.
2. Mémorisation des URL Blob des pièces jointes et révocation uniquement lorsque la liste de fichiers change.
3. Chargement dynamique de `StripeCheckout` uniquement lorsqu'une action de paiement est réellement rendue.
4. Remplacement de l'`include` Prisma du paiement et du payout par un `select` limité à `id`, `status` et `paidAt`.
5. Passage du polling des conversations de 8 à 15 secondes, avec rafraîchissement immédiat au retour du focus.
6. Ajout d'un Skeleton Loader global, responsive et compatible avec la réduction des animations.
7. Activation explicite des formats AVIF/WebP et cache des variantes optimisées pendant 30 jours.
8. Conservation des Server Components, des protections de soumission et de toutes les règles métier.

## Résultats après optimisation

### Build

| Mesure | Avant | Après | Écart |
| --- | ---: | ---: | ---: |
| Build chaud complet | 88,275 s | 38,970 s | -49,305 s (-55,9 %) |
| Compilation Turbopack | 34,8 s | 17,8 s | -17,0 s (-48,9 %) |
| TypeScript | 18,8 s | 6,8 s | -12,0 s (-63,8 %) |

Ces temps dépendent du cache disque et de la charge de la machine. Ils prouvent le bon fonctionnement du build et donnent une comparaison locale reproductible, mais ne constituent pas un benchmark matériel universel.

### Serveur de production local

Mesures avec `curl` contre `npm run start`, après échauffement :

| Route | Statut | Taille HTML | Temps total observé |
| --- | ---: | ---: | ---: |
| `/` | 200 | 17 688 octets | 11,6 ms à chaud ; 90,6 ms sur l'échantillon précédent |
| `/login` | 200 | 36 510 octets | 108,2 ms |
| `/register` | 200 | 34 787 octets | 396,7 ms |
| `/conditions` | 200 | 16 773 octets | 90,4 ms |
| `/dashboard/travailleur` sans session | 307 | 6 octets | 14,9 ms |
| `/recruteur/dashboard` sans session | 307 | 6 octets | 49,4 ms |
| `/admin/categories` sans session | 307 | 6 octets | 28,3 ms |

### Réseau et mémoire

- Polling de la liste des conversations : de 7,5 à 4 requêtes/minute, soit **46,7 % de requêtes périodiques en moins** par onglet visible.
- Marquage des messages lus : suppression d'un rafraîchissement RSC complet par lot marqué.
- Aperçus de fichiers : une URL Blob par fichier et par changement de sélection, au lieu d'une nouvelle URL à chaque rendu.
- Finance : suppression du chargement des objets payout inutilisés et report du bundle Stripe jusqu'au besoin.

## Tests réalisés

- `npm run build` : réussi, 71 pages générées, typage TypeScript réussi.
- Second build chaud : réussi en 38,970 s.
- ESLint ciblé sur tous les fichiers modifiés : 0 erreur, 1 avertissement attendu pour l'aperçu local Blob avec `<img>`.
- `npm run lint` global : non exploitable dans l'état actuel, car ESLint parcourt `.artifacts`, des builds `.next` archivés, une extension Chromium de test et `ml-service/.venv`. Les erreurs proviennent majoritairement de code généré ou tiers.
- Requêtes HTTP sur serveur `next start` : accueil, connexion, inscription, conditions et redirections des trois espaces.

## Core Web Vitals et Lighthouse

Lighthouse n'est pas installé dans les dépendances du projet. Chrome est présent, mais aucun score Lighthouse ni LCP/INP/CLS fiable n'a été déclaré sans outil de mesure. Les objectifs LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1 et Performance ≥ 90 restent donc à valider avec Lighthouse en navigation privée ou avec des données terrain.

Les temps HTTP ci-dessus mesurent le serveur et le transfert HTML ; ils ne remplacent pas les Core Web Vitals rendus dans un navigateur.

## Fichiers modifiés pour cet audit

- `next.config.ts`
- `src/app/loading.tsx`
- `src/app/globals.css`
- `src/components/communication/ConversationList.tsx`
- `src/components/communication/MessageComposer.tsx`
- `src/components/communication/MessageThread.tsx`
- `src/components/finance/FinanceContractsTable.tsx`
- `src/components/finance/FinanceWorkspace.tsx`
- `PERFORMANCE_AUDIT.md`

## Problèmes restants et recommandations

1. Exclure explicitement `.artifacts`, `.next-stale-*`, les profils Chromium et `ml-service/.venv` de la configuration ESLint afin que `npm run lint` analyse uniquement les sources maintenues.
2. Ajouter Lighthouse CI uniquement si l'équipe accepte cette dépendance de développement ; conserver les rapports comme artefacts CI.
3. Mesurer les espaces authentifiés avec des comptes de test dédiés et un profil Chrome propre pour obtenir LCP, CLS et INP réels.
4. Convertir les grandes illustrations PNG sources en AVIF/WebP après validation visuelle pixel par pixel.
5. À moyen terme, remplacer le polling de messagerie par SSE ou WebSocket si l'infrastructure de déploiement le permet.
6. Profiler les requêtes Prisma sur un volume de production représentatif avant de proposer de nouveaux index. Aucun changement de schéma n'a été effectué pendant cet audit.

## Garanties fonctionnelles

- Aucun schéma Prisma, modèle ML, contrat, calcul financier, workflow Stripe, remboursement, permission ou règle métier n'a été modifié.
- Aucune donnée de `dev.db` n'a été supprimée.
- Aucun cache partagé de données privées n'a été introduit.
- Le thème Light Glassmorphism Dashboard with Soft 3D UI et les animations accessibles ont été conservés.
