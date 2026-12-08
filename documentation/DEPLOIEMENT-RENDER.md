# Déploiement de l'API sur Render (offre gratuite)

Ce document résume la mise en place de l'hébergement gratuit de l'API IMF Credit
(NestJS + Prisma) sur Render, avec une base PostgreSQL hébergée chez Neon.
Il complète [DEPLOIEMENT.md](DEPLOIEMENT.md), qui décrit le déploiement complet
(API, back-office, réception, Caddy) sur un serveur en SSH.

## Choix retenus

| Besoin | Service | Pourquoi |
|---|---|---|
| Héberger l'API seule | **Render** (plan gratuit) | Déploiement depuis GitHub à partir d'un Dockerfile, sans serveur à gérer. |
| Base de données | **Neon** (PostgreSQL, gratuit) | L'offre gratuite n'expire pas, contrairement au Postgres gratuit de Render, supprimé après 30 jours. Les données sont conservées quand l'API est en veille ou redéployée. |

Alternatives envisagées :
- **Oracle Cloud Always Free** : une VM toujours allumée, sur laquelle `deploy/docker-compose.prod.yml` tournerait presque tel quel. C'est la meilleure option pour une utilisation réelle, mais elle est plus longue à mettre en place.
- **Koyeb, Google Cloud Run** : des offres gratuites qui se mettent en veille, comme Render.
- **Railway, Fly.io** : seulement un crédit d'essai, pas d'offre gratuite durable.

## Fichiers ajoutés

Commit `1f30e9d` sur la branche `fix/update` :

- **`deploy/render/Dockerfile.api`** : une image qui contient seulement l'API.
  - Pourquoi un Dockerfile dédié : Render construit toujours la **dernière** étape d'un Dockerfile et ne permet pas de choisir une cible. Avec `deploy/Dockerfile`, il construirait l'étape Caddy.
  - Au démarrage du conteneur, l'image lance `npx prisma migrate deploy`, puis `node apps/api/dist/main.js`. Le plan gratuit n'a pas de commande lancée avant le déploiement.
  - Stockage des pièces : `STORAGE_DRIVER=local` et `STORAGE_LOCAL_DIR=/tmp/imf-uploads`.
- **`render.yaml`** : le Blueprint Render.
  - Service web `imf-api`, plan gratuit, région Francfort, déployé depuis la branche `main`.
  - Vérification de santé sur `/health`, déploiement automatique à chaque push.

## Vérification en local

L'image a été construite et lancée en local avec un Postgres 16 temporaire :
- les 15 migrations Prisma se sont appliquées sur une base vide ;
- `/health` a répondu `{"status":"ok"}` et Swagger (`/api`) a répondu 200 ;
- l'API utilisait environ 155 Mo de mémoire, pour une limite de 512 Mo sur le plan gratuit.

Ce test incluait des modifications locales qui n'étaient pas encore commitées : `demandes.*`, des fichiers mobiles et `package-lock.json`. Le code construit par Render, celui qui est commité, peut donc être un peu différent.

Commande pour reconstruire l'image en local :

```bash
docker build -f deploy/render/Dockerfile.api -t imf-api-render .
```

## Étapes de mise en ligne

1. **Créer la base sur Neon** (neon.tech)
   - Crée un projet dans une région européenne (Francfort, comme l'API).
   - Copie l'URL de connexion **directe**, sans `-pooler` dans le nom d'hôte :
     `postgresql://user:motdepasse@ep-xxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`
2. **Fusionner dans `main`** : `render.yaml` déploie depuis `main`. Ouvre la PR depuis `fix/update` :
   https://github.com/lys-0243/imf-bzbz-credit/pull/new/fix/update
3. **Créer le service sur Render** : dans New → Blueprint, choisis le dépôt GitHub. Render lit `render.yaml` et demande les variables à renseigner (voir plus bas).
4. **Créer le premier administrateur**, après le premier déploiement réussi. Lance cette commande depuis ta machine, sur la base Neon :
   ```bash
   DATABASE_URL="<url neon>" NODE_ENV=production \
   SEED_ADMIN_EMAIL="..." SEED_ADMIN_PASSWORD="..." npm run db:seed
   ```
5. **Vérifier**
   - `https://imf-api.onrender.com/health` doit répondre `{"status":"ok"}`.
   - Swagger est disponible sur `https://imf-api.onrender.com/api`.

## Variables d'environnement

| Variable | Valeur | Origine |
|---|---|---|
| `DATABASE_URL` | URL directe Neon | à saisir dans Render |
| `WEB_ORIGIN` | URL(s) du front, séparées par des virgules ; `http://localhost:3000` tant que le front n'est pas en ligne | à saisir dans Render |
| `ANTHROPIC_API_KEY` | clé API Anthropic | à saisir dans Render |
| `JWT_SECRET` | généré automatiquement | `render.yaml` |
| `JWT_EXPIRES_IN` | `7d` | `render.yaml` |
| `CORE_BANKING_PROVIDER` | `mock` | `render.yaml` |
| `ANTHROPIC_MODEL` / `ANTHROPIC_EFFORT` | `claude-opus-5-5` / `medium` | `render.yaml` |
| `SWAGGER_ENABLED` | `1`, à retirer après la phase de test | `render.yaml` |
| `PORT` | `3001` | `render.yaml` |

Si `JWT_SECRET` est absent ou si `WEB_ORIGIN` est vide, l'API refuse de démarrer en production.

## Limites connues

- **Les pièces envoyées ne sont pas conservées.** Elles sont écrites dans `/tmp` du conteneur, que Render efface à chaque redémarrage, redéploiement ou mise en veille. C'est suffisant pour tester, pas pour de vrais dossiers.
  - Cloudinary ne règle pas le problème : `cloudinary.ts` ne sert plus qu'à supprimer d'anciennes pièces.
  - Solution prévue : écrire un pilote de stockage S3, par exemple Cloudflare R2 qui a une offre gratuite, qui implémente l'interface `FileStorage` (`apps/api/src/modules/documents/storage/file-storage.ts`).
- **Mise en veille.** Après environ 15 minutes sans requête, l'API s'endort et le premier appel suivant prend 30 à 60 s. Les workers (assistant IA, envois vers le core banking) sont aussi arrêtés pendant la veille.
- **Mémoire limitée à 512 Mo.** Si Render redémarre l'instance pour manque de mémoire, c'est la cause.

## Prochaines étapes

- [ ] Créer la base Neon et récupérer l'URL directe
- [ ] Fusionner `fix/update` dans `main`
- [ ] Créer le Blueprint sur Render et renseigner les variables
- [ ] Lancer le seed du premier administrateur
- [ ] Ajouter un stockage S3 (Cloudflare R2) pour conserver les pièces
- [ ] Retirer `SWAGGER_ENABLED` une fois les tests terminés
