# Render Free — ML2 Granite ONNX INT8

Le service utilise le Dockerfile depuis la racine du dépôt, un seul worker Uvicorn et le port dynamique `PORT` fourni par Render.

## Déploiement manuel

1. Pousser ces changements vers le dépôt distant après revue.
2. Dans Render, choisir **New > Blueprint** et connecter le dépôt QuickJob.
3. Sélectionner le fichier `render.yaml`, vérifier que le plan affiché est **Free**, puis créer le service `quickjob-ml2`.
4. Saisir `ML_INTERNAL_API_KEY` comme secret lorsque Render le demande. Utiliser exactement la même valeur côté Vercel.
5. Attendre que `/health` retourne `200`, puis vérifier `/ready` : `ready=true` et `semantic_matcher=true`. Le Blueprint utilise `/ready` comme contrôle de santé Render.
6. Dans Vercel, configurer uniquement côté serveur :

```env
ML1_ENABLED=false
ML2_ENABLED=true
ML_SERVICE_URL=https://quickjob-ml2.onrender.com
ML_INTERNAL_API_KEY=<même secret Render>
ML_REQUEST_TIMEOUT_MS=120000
```

7. Vérifier que la durée maximale de la fonction Vercel appelante est d’au moins 120 secondes.
8. Redéployer ensuite l’application Vercel et effectuer un seul appel de recommandation authentifié.

Le disque Render Free est éphémère : le cache Granite accélère seulement l’instance courante. Les nouveaux textes restent encodables sans cache. Le cache original `semantic_embedding_cache.json` et le cache Granite `granite_embedding_cache.json` utilisent des chemins et espaces de clés distincts.

## Repli vers le modèle original

Le modèle original et son code restent inchangés. Pour construire une image de repli avec PyTorch, utiliser explicitement :

```powershell
docker build -f ml-service/deploy/model2/Dockerfile.original -t quickjob-ml2-original .
```

Cette image de repli n’est pas adaptée à la limite de 512 Mio et ne doit pas remplacer automatiquement Granite sur Render Free.
