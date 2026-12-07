# Avancement de la validation technique — phases 3 à 9

Mise à jour : 6 décembre 2026 (Europe/Paris). Ce document est un état intermédiaire, pas une autorisation de déploiement.

## Périmètre et règles de reprise

- L'audit global est suspendu à la demande du propriétaire.
- Aucun build, test, installateur, déploiement, commit ou push n'a été exécuté lors de cette mise à jour.
- L'arbre du serveur Next de test lancé par la campagne (PID parent 9952) et ses processus enfants a été arrêté avec succès.
- Les bases de test n'ont pas été supprimées. `prisma/suite-final.db` doit rester considérée comme un artefact isolé de campagne.
- Ne jamais lancer les scripts HTTP sans fournir la même variable `DATABASE_URL` au serveur et au script de test.

## Sauvegarde et conservation de la base principale

Sauvegarde initiale :

`C:\Users\MSI\AppData\Local\Temp\QuickJob-audit-20261206-0145\dev.db`

SHA-256 de la sauvegarde : `72F1105D38D8C0EF7CC4BB06C9A7C5DF1135EB5F3981B3D6D8A9B81843FC5532`.

Contrôle déjà exécuté après les campagnes : comparaison SQL bidirectionnelle, table par table, entre la sauvegarde et `prisma/dev.db`. Résultat : 31 tables comparées, aucune ligne ajoutée, supprimée ou modifiée. Le hash physique de `dev.db` différait, ce qui est compatible avec une réorganisation interne SQLite; l'état logique était identique. Aucun remplacement ni reset de `dev.db` n'a été effectué.

Statut : **PASS** pour la conservation logique constatée. Un dernier `integrity_check`, `foreign_key_check` et recomptage reste à exécuter à la clôture de la phase 9.

## Résultats enregistrés

| Domaine | Statut | Résultat réel |
|---|---|---|
| 8 courses signature/annulation demandées | PASS | Requêtes HTTP réellement concurrentes (`Promise.all`) sur copie SQLite isolée; invariants d'annulation, unicité, double signature, nonce, début de mission, modification interdite, paiement et check-in validés. |
| Nonce expiré et nonce consommé | PASS | Signature refusée; rejeu du nonce consommé refusé. |
| Conservation d'une signature antérieure à l'annulation | PASS | Signature et PDF valides conservés; engagement resté annulé. |
| Pannes normalisation PNG, génération PDF, SHA-256 | PASS | Rollback complet, aucun contrat partiellement signé. |
| Pannes écriture PDF, signature, audit et transaction Prisma | PASS | Pannes injectées uniquement sous garde de test; rollback et reprise validés. |
| Interruption client et rejeu | PASS | Requête interrompue sans signature partielle; reprise contrôlée validée. |
| PDF/signature/hash altérés | PASS | Altérations détectées; téléchargement PDF répétable octet pour octet. |
| Tests électroniques historiques | PASS | `npm run test:signatures` a réussi. |
| libSQL local + adaptateur Prisma | PASS | Transaction interactive, rollback, `Bytes`, contraintes uniques, FK et triggers validés. |
| Migrations sur libSQL local vierge | PASS | 31 migrations appliquées dans l'ordre; intégrité, FK et 5 triggers d'immutabilité validés. |
| Turso distant réel | PASS | 31 migrations vérifiées et enregistrées dans l'ordre sur staging. Checksums, registre et schéma réel réconciliés; effets historiques supersédés reconnus uniquement lorsqu'une migration ultérieure les remplace explicitement. Connexion, transaction interactive/rollback, contraintes uniques et FK, `Bytes` et cinq triggers d'immutabilité validés avec des données fictives nettoyées. |
| Missions | PASS | 199 contrôles réussis sur base isolée lors d'une campagne précédente. |
| Checkout tardif | PASS | Suite réussie. |
| Avis | PASS | Suite réussie. |
| Authentification | PASS | `test:auth` réussi sur une copie temporaire isolée. Les redirections HTTP 307 et streamées Next 16.5 sont validées vers leur destination exacte; cookies, hash, sessions, JWT invalide/expiré, compte supprimé et protections par rôle restent contrôlés. |
| Rôles et autorisations | PASS | 59 contrôles réussis sur une copie indépendante: refus 403 du recruteur `EN_ATTENTE`, approbation explicite, redirections Next 16.5, isolation des rôles et non-divulgation. Deuxième tentative; copie supprimée après fermeture. |
| Recruteur | NOT TESTED | Assertion corrigée : le 409 est l'effet attendu du verrouillage contractuel; capacité 1 et statut `FULL` doivent rester inchangés. Validation ciblée non exécutée dans le budget de cette reprise. |
| Travailleur | NOT TESTED | Assertion obsolète corrigée : la page détail expose le statut de candidature, tandis que le statut `FULL` est déjà vérifié directement en base. Aucun contrôle fonctionnel supprimé. Validation ciblée non exécutée. |
| Candidatures | NOT TESTED | Même correction ciblée : l'UI vérifie `Acceptée`; le remplissage de capacité reste vérifié séparément en base. Validation ciblée non exécutée. |
| Calendrier | NOT TESTED | Fixture corrigée : candidature créée avant l'indisponibilité; le refus 409 à l'acceptation demeure contrôlé, puis le scénario positif reprend après suppression de l'indisponibilité. Validation ciblée non exécutée. |
| Communication | NOT TESTED | La contrainte unique existante empêchait déjà le doublon physique. `P2002` est désormais traduit en 409 et le test vérifie aussi qu'exactement un avis est stocké. Validation concurrente ciblée non exécutée. |
| Notifications navigateur | BLOCKED | Contrôles initiaux avancés, puis pilote navigateur sans progression; campagne arrêtée proprement. |
| Dashboards | FAIL | `data-kpi="rating"` absent depuis l'utilisation de `RatingSummary`; échec reproductible, cause racine identifiée, aucune correction appliquée. |
| Administration | NOT TESTED | Tentative invalide à cause d'un mélange d'URL de base; résultat écarté. À relancer isolément. |
| Maintenance temporelle | FAIL | Exécution précédente sans `CRON_SECRET` commun au serveur et au script; résultat de harnais, à relancer correctement. |
| Lint | PASS | Réussi avant la mise à jour Next; à relancer en clôture seulement. |
| TypeScript `--noEmit` | PASS | Réussi après les corrections. |
| Build Next | PASS | Next 16.5.0, 72 pages. Ne vaut pas validation de déploiement. |
| Démarrage Next Webpack avec Prisma/libSQL | PASS | `@prisma/adapter-libsql` et `@libsql/client` externalisés côté serveur via `serverExternalPackages`. Next 16.5 a démarré sur le port 3188 avec une copie SQLite isolée; `GET /` a répondu HTTP 200. Processus arrêté et copie supprimée. Aucun build global. |
| Prisma validate | PASS | Schéma valide. |
| Prisma migrate status | PASS | 31 migrations, base à jour lors du contrôle. |
| npm audit final | NOT TESTED | Audit initial avait identifié Next critique, `cross-spawn`, Prisma transitif et `minimatch`; un audit final propre reste requis. |
| FastAPI/Python et quatre intégrations ML | NOT TESTED | Aucun résultat final consolidé. Modèles non modifiés et non réentraînés. |
| Stripe webhook | NOT TESTED | Revue statique favorable (signature, mode live refusé, idempotence), mais suite finale non exécutée. Aucune opération Stripe réelle. |
| Supabase Storage — buckets privés | PASS | Sondes fictives sur `contracts`, `signatures`, `attachments`, `avatars` : upload, téléchargement authentifié, octets/SHA-256 identiques et refus d'accès public validés; fichiers de sonde supprimés. Clé serveur non exposée. |
| Pièces jointes sur Vercel | PASS | Les nouvelles pièces jointes utilisent Supabase lorsque configuré; contrôle existant des participants conservé avant téléchargement. Types, signatures magiques et tailles restent validés. Lecture locale conservée en fallback pour les fichiers historiques, sans suppression des originaux. |
| PDF et signatures contractuels sur Supabase | BLOCKED | Parcours HTTP isolé préparé avec panne injectée entre upload signature/PDF, assertions rollback/absence de confirmation/objet compensatoire et conservation d'une preuve antérieure. L'exécution n'a produit aucun résultat dans le délai et a été arrêtée; aucun PASS revendiqué. |
| Avatars applicatifs sur Supabase | BLOCKED | Nouveaux avatars PNG/JPEG/WebP (256 Kio max) archivés sous chemin immuable SHA-256; route privée authentifiée, correspondance stricte avec `User.avatarUrl`, anciens chemins/data conservés. TypeScript PASS, mais test API applicatif fictif non exécuté dans le délai. |
| API applicatives Storage | BLOCKED | Les buckets et accès directs étaient déjà PASS. Les validations API ciblées pièces jointes/avatar/PDF/signature et leurs refus non autorisés n'ont pas toutes terminé; ne pas confondre avec la validation directe Storage. |
| Cron Vercel Hobby | FAIL | `*/5 * * * *` est incompatible avec la limite Hobby actuelle; décision offre/schedule requise. |
| Runtime Prisma vers Turso | PASS | Architecture validée et câblée : SQLite natif hors production; `PrismaLibSQL` avec `TURSO_DATABASE_URL` et `TURSO_AUTH_TOKEN` en production. Variables obligatoires, jamais journalisées. Validation distante finale encore bloquée séparément. |
| Recherche de secrets actuelle | PASS partiel | Aucun secret codé en dur trouvé dans les fichiers examinés; `.env.example` contient des placeholders et `.gitignore` couvre les `.env`. Scan complet du contenu de tout l'historique encore requis. |
| Suivi Git de `.env` | PASS | `git ls-files --error-unmatch .env` ne trouve pas le fichier et `git check-ignore -v .env` confirme la règle `.env*`. Aucun contenu du fichier n'a été affiché. |
| Secret visible dans l'IDE/conversation | FAIL | Une valeur secrète de `.env` a été exposée à la session. Ne pas la reproduire; la révoquer/renouveler avant tout usage et vérifier qu'elle n'est pas suivie par Git. |

## Corrections et fichiers attribuables à cette campagne

Fichiers source modifiés :

- `src/lib/contract-security.ts` : validation cryptographique complète des contrats électroniques, signatures et PDF.
- `src/app/api/finance/contracts/[id]/route.ts` : contrôle d'intégrité au téléchargement, validation du second contrat et injections de panne strictement gardées par une variable de test.
- `src/app/api/finance/engagements/[id]/route.ts`
- `src/app/api/create-payment-intent/route.ts`
- `src/lib/engagement-payment-success.ts`
- `src/lib/prisma.ts` : SQLite local et adaptateur libSQL/Turso en production, avec échec explicite si une variable Turso manque.
- `next.config.ts` : externalisation serveur explicite de l'adaptateur et du client libSQL, compatible avec le chargement Node natif sous Webpack/Turbopack/Vercel.
- `src/lib/private-storage.ts` : accès serveur aux quatre buckets privés, limites, chemins sûrs, upload immuable, téléchargement et suppression compensatoire.
- `src/lib/profile-avatar.ts` et `src/app/api/users/[id]/avatar/[file]/route.ts` : archivage SHA-256 et service authentifié des avatars privés.
- `src/lib/message-attachments.ts` : Supabase en priorité et fallback local historique.
- `src/app/api/finance/contracts/[id]/route.ts` : archivage Supabase des PDF/signatures avec hashes, `Bytes` conservés et fallback vérifié.

Scripts créés :

- `scripts/test-signature-concurrency.mjs`
- `scripts/test-libsql-compatibility.mjs`
- `scripts/test-libsql-migrations.mjs`
- `scripts/validate-turso-staging.mjs` : migrations distantes ordonnées avec registre Prisma, refus d'une base ambiguë, sondes fictives de rollback, contraintes, `Bytes` et cinq triggers.
- `scripts/test-supabase-storage.mjs` : sondes fictives essentielles des quatre buckets privés.
- `scripts/test-webpack-startup.mjs` : démarrage Webpack isolé, contrôle HTTP et nettoyage garanti.
- `scripts/test-electronic-signatures.mjs` : erreurs de démarrage Next conservées et incluses dans l'échec; serveur et copie isolée nettoyés même si le démarrage échoue.
- `scripts/test-auth.mjs` : accepte uniquement un 307/308 avec `Location` exacte ou un signal de redirection streamée Next avec destination exacte.
- `scripts/test-roles.mjs` : même validation stricte des redirections; refus 403 d'un recruteur en attente contrôlé avant approbation explicite des recruteurs; payload de mission de test aligné sur la validation actuelle.
- `scripts/test-recruiter.mjs`, `scripts/test-worker.mjs`, `scripts/test-applications.mjs`, `scripts/test-calendar.mjs`, `scripts/test-communication.mjs` : en mode exact `QUICKJOB_ISOLATED_TEST_DB=1`, les assertions sont préservées, les connexions et navigateurs sont fermés, et le nettoyage destructif interne est évité. Chaque copie est supprimée seulement après arrêt du serveur.

Dépendances/configuration modifiées :

- `package.json`, `package-lock.json`
- ajout de `@prisma/adapter-libsql@6.19.3` et `@libsql/client@0.18.0`;
- mise à jour ciblée de `next` et `eslint-config-next` vers 16.5.0.

Le dépôt était déjà très fortement modifié avant cette campagne. Les autres fichiers présents dans `git status` ne doivent pas être attribués automatiquement à cet audit.

## Causes racines établies

1. La confirmation et le paiement considéraient auparavant surtout l'état verrouillé, sans revérifier systématiquement les empreintes du PDF et de la signature.
2. Les scripts historiques pouvaient ouvrir `dev.db` directement pendant qu'un serveur utilisait une copie. La reprise doit imposer la même `DATABASE_URL` aux deux processus.
3. Les nettoyages par suppression sont devenus incompatibles avec les preuves contractuelles immuables; chaque suite doit partir d'une copie jetable et ne pas nettoyer les contrats signés.
4. Les attentes de redirection de certains tests ne couvrent pas le rendu streamé de Next 16.
5. Le stockage de pièces jointes sur disque local ne persistera pas sur Vercel.

## Travail restant

- Exécuter une validation ciblée isolée des cinq corrections ci-dessus; elles restent `NOT TESTED` tant que cette exécution n'a pas abouti.
- Qualifier/corriger l'absence de métrique `rating` sans modifier le design.
- Exécuter les tests admin, temporels, paiements/refunds/webhook, remplacements, check-in/out, modération, notifications et ML.
- Exécuter les tests Python/FastAPI existants sans réentraînement.
- Terminer le scan des secrets dans tout l'historique Git, sans afficher les valeurs et sans réécrire l'historique.
- Auditer licences des datasets ML.
- Exécuter l'audit de dépendances final sans `--force`.
- Faire valider l'architecture de stockage objet et le câblage Prisma/libSQL avant implémentation.
- Exécuter la phase 9 finale et vérifier l'absence de résidus dans `dev.db`.

## Commandes de reprise indépendantes

Toutes les commandes ci-dessous sont documentaires et n'ont pas été relancées lors de cette mise à jour. Exécuter une seule section à la fois dans PowerShell.

### Préparer une base isolée

```powershell
Copy-Item -LiteralPath .\prisma\dev.db -Destination .\prisma\suite-resume.db
$env:DATABASE_URL='file:./suite-resume.db'
$env:TEST_BASE_URL='http://localhost:3100'
$env:CRON_SECRET='valeur-test-locale-uniquement'
npm.cmd run dev -- -p 3100
```

Dans un second terminal, réassigner exactement les trois variables avant chaque script. Ne jamais utiliser `dev.db` pour une suite mutante.

### Phase 3 — concurrence

```powershell
$env:DATABASE_URL='file:./suite-resume.db'
node .\scripts\test-signature-concurrency.mjs
```

### Phase 4 — résilience PDF

Le même script couvre les injections de panne. Le serveur doit recevoir également :

```powershell
$env:QUICKJOB_TEST_FAULTS='isolated-signature-tests'
```

Ne jamais définir cette variable en staging ou production.

### Phase 5 — libSQL local

```powershell
node .\scripts\test-libsql-compatibility.mjs
node .\scripts\test-libsql-migrations.mjs
```

Turso distant : fournir une base de test dédiée et suivre la documentation officielle Prisma/Turso. Ne jamais pointer les tests vers une base de production.

Pour le staging déjà configuré dans `.env` (aucun secret n'est affiché) :

```powershell
node .\scripts\validate-turso-staging.mjs
```

Le script refuse une base non vide sans registre Prisma et ne transfère aucune donnée de `dev.db`.

### Suites fonctionnelles, une par une

```powershell
$env:DATABASE_URL='file:./suite-resume.db'
$env:TEST_BASE_URL='http://localhost:3100'
npm.cmd run test:auth
npm.cmd run test:roles
npm.cmd run test:recruiter
npm.cmd run test:worker
npm.cmd run test:missions
npm.cmd run test:applications
npm.cmd run test:calendar
npm.cmd run test:communication
npm.cmd run test:reviews
npm.cmd run test:notifications
npm.cmd run test:dashboards
npm.cmd run test:admin
```

Recréer une copie neuve avant chaque suite qui ne garantit pas son propre rollback.

### Maintenance temporelle

```powershell
$env:DATABASE_URL='file:./suite-resume.db'
$env:TEST_BASE_URL='http://localhost:3100'
$env:CRON_SECRET='valeur-test-locale-uniquement'
npm.cmd run test:temporal-maintenance
node .\scripts\test-temporal-integration.mjs
node .\scripts\test-temporal-rules.mjs
```

### Contrôles finaux — seulement sur instruction explicite

```powershell
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run build
npx.cmd prisma validate
npx.cmd prisma migrate status
npm.cmd audit
```

### FastAPI/Python

```powershell
$env:PYTHONPATH=(Resolve-Path .\ml-service)
python -m unittest discover -s .\ml-service\app\tests -p 'test_*.py'
```

### Conservation finale de `dev.db`

Effectuer uniquement des lectures : comptes par modèle, `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, puis comparaison avec la sauvegarde. Ne pas restaurer, réinitialiser ou supprimer la base sans autorisation explicite.

## Reprise ciblée du 6 décembre 2026

| Contrôle | Statut | Résultat réel |
|---|---|---|
| Communication | PASS | Confirmation utilisateur : 244 contrôles, 0 échec, nettoyage terminé. Non relancé. |
| Profils | PASS | Confirmation utilisateur : 41 contrôles. Non relancé. |
| Missions | PASS | 199 contrôles précédemment validés. Non relancé. |
| Recruteur | PASS | 77 contrôles ; verrouillage contractuel et approbation explicite confirmés. |
| Travailleur | PASS | 163 contrôles ; permissions, candidatures et concurrence confirmées. |
| Maintenance temporelle | PASS | Authentification, exécution réelle et idempotence validées. |
| Contrats, check-in/out, Stripe simulé | PASS | Contrats, échéances, litiges, écrans, paiement/remboursement simulés et idempotence webhook validés ; aucun paiement réel. |
| Candidatures API | PASS | Permissions, statuts et concurrence passés avant le segment navigateur. |
| Candidatures navigateur | PASS | 122 contrôles candidatures : API, Prisma, concurrence et navigateur. |
| Calendrier navigateur | PASS | 148 contrôles : disponibilités, fuseaux, conflits, concurrence, favoris, navigateur et responsive. |
| Remplacement navigateur | PASS | FastAPI actif : séparation, recommandations, navigation, compteurs, dialogues, acceptation/refus, statuts et responsive validés. |
| `.env` / fichiers sensibles suivis | PASS | `.env` ignoré ; seul `.env.example` est suivi ; aucune base/clé privée détectée parmi les noms sensibles suivis. |
| Historique Git des secrets | PASS | 7 commits analysés ; aucun `.env` ni fichier sensible historique. Deux correspondances sont exclusivement la fixture Stripe fictive du test de contrats. La clé serveur Supabase exposée a été renouvelée par l'utilisateur. |
| Lint | PASS | `npm.cmd run lint`, après retrait des artefacts temporaires. |
| TypeScript | PASS | `npx.cmd tsc --noEmit`. |
| Build | PASS | `npm.cmd run build`, Next.js 16.5.0, 72 pages générées. |
| Intégrité `dev.db` | PASS | SHA-256 initial/final identique ; `integrity_check=ok`, 0 violation FK. |
| Nettoyage temporaire | PASS | Serveurs Next/FastAPI arrêtés ; copies SQLite, journaux et captures créés par cette reprise supprimés après fermeture des connexions. |
| Nouvelle clé Supabase Storage | PASS | Connexion authentifiée, accès privé, upload/download avec empreinte identique, refus anonyme et suppression vérifiée sur `avatars`, `attachments`, `contracts` et `signatures`. Objets fictifs uniquement. |

Corrections de harnais : fixtures recruteur/travailleur alignées sur les protections actuelles ; assertion du tableau de bord candidatures actualisée ; soumission React fiable pour candidatures/calendrier ; sélection déterministe du candidat recommandé ; suppression de la base isolée à la place de la suppression des preuves contractuelles immuables ; rappel financier rendu indépendant des données historiques tout en contrôlant l'engagement créé.

## Conclusion intermédiaire

**PASS pour le périmètre de clôture technique demandé** : candidatures, calendrier et remplacement avec FastAPI sont validés ; lint, TypeScript et build restent PASS sans relance ; l'audit Git restant, l'intégrité de `dev.db`, le nettoyage et la nouvelle clé Supabase Storage sont validés.

## Déploiement progressif sans FastAPI — 7 décembre 2026

| Contrôle | Statut | Résultat réel |
|---|---|---|
| Activation indépendante | PASS | `ML1_ENABLED` et `ML2_ENABLED` contrôlent séparément extraction et matching. Seule la valeur `true` active une fonction. |
| Déploiement initial | PASS | Les deux fonctions sont désactivées par défaut; URL et clé FastAPI ne sont pas requises. |
| Repli sans FastAPI | PASS | Test HTTP sur base isolée : extraction 503 contrôlée, recommandations vides, marketplace classique HTTP 200, aucun faux score. |
| ML 1 différé | PASS | Bouton désactivé, saisie manuelle maintenue; code, données, artefacts et identifiants ESCO existants conservés. |
| ML 2 différé | PASS | Les trois parcours restent disponibles à l'activation; état `disabled` distinct d'une panne et sans sondage réseau. |
| TypeScript | PASS | `npx.cmd tsc --noEmit`. |
| Build sans FastAPI | PASS | `npm.cmd run build`, Next.js 16.5.0, 72 pages générées sans FastAPI. |
| Base principale | PASS | Test exclusivement sur `.data/ml-disabled-test.db`, supprimée après arrêt du serveur; `dev.db` non ouverte en écriture. |

Variables et séquence d'activation : `ML_DEPLOYMENT.md`.
