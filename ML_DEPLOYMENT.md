# Déploiement progressif des fonctions ML

## Déploiement initial de Next.js sans FastAPI

Configurer sur Vercel :

```env
ML1_ENABLED=false
ML2_ENABLED=false
```

`ML_SERVICE_URL` et `ML_INTERNAL_API_KEY` ne sont alors pas requis. La saisie manuelle des compétences et les identifiants ESCO déjà archivés restent conservés. Les missions, candidatures et remplacements classiques restent consultables; aucune similarité ou recommandation factice n'est calculée. L'interface n'effectue pas de sondage de reconnexion lorsque ML 2 est explicitement désactivé.

## Activation ultérieure de ML 2 uniquement

Configurer les mêmes valeurs côté Vercel :

```env
ML1_ENABLED=false
ML2_ENABLED=true
ML_SERVICE_URL=https://adresse-privee-ou-protegee-du-service-render
ML_INTERNAL_API_KEY=secret-serveur-partage
```

Configurer sur Render `ML_INTERNAL_API_KEY` avec exactement le même secret. Ces variables sont exclusivement serveur et ne doivent jamais porter le préfixe `NEXT_PUBLIC_`.

ML 2 conserve ses trois routes : recommandations de missions, classement des candidatures et classement des remplaçants. Une indisponibilité réseau produit des listes non classées et conserve les parcours classiques, sans score de remplacement.

## Activation future de ML 1

Après validation du modèle seulement :

```env
ML1_ENABLED=true
```

ML 1 utilise alors le même service et la même authentification serveur. Son code, ses données d'entraînement et ses artefacts restent présents pendant sa désactivation.

Après toute modification des variables Vercel, créer un nouveau déploiement afin que les fonctions serveur utilisent la configuration attendue.
