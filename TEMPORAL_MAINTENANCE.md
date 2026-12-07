# Maintenance temporelle QuickJob

La route `GET /api/internal/temporal-maintenance` clôture les missions commencées, expire les candidatures en attente et ferme les invitations de remplacement devenues invalides. Le traitement est idempotent et utilise les instants calculés dans le fuseau `Africa/Tunis`.

## Développement local

Définir un `CRON_SECRET` aléatoire d’au moins 32 caractères dans `.env`, démarrer Next.js, puis lancer :

```bash
npm run dev:maintenance
```

`npm run dev:all` démarre Next.js, FastAPI et ce worker. L’URL peut être adaptée avec `TEMPORAL_MAINTENANCE_URL`; l’intervalle local vaut 60 secondes par défaut.

## Production

Le fichier `vercel.json` appelle la route toutes les cinq minutes. Dans Vercel, ajouter `CRON_SECRET` aux variables d’environnement de production : Vercel transmet automatiquement sa valeur dans l’en-tête `Authorization: Bearer …` des requêtes Cron.

Pour un autre hébergeur, programmer un appel HTTPS équivalent avec l’en-tête `Authorization`, sans placer la clé dans l’URL, les logs ou le dépôt. Une réponse réussie contient uniquement les compteurs et l’heure d’exécution.
