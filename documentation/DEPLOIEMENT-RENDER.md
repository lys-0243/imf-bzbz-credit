# Déploiement de l'API sur Render (offre gratuite)

Ce document résume la mise en place de l'hébergement gratuit de l'API IMF Credit
(NestJS + Prisma) sur Render, avec une base PostgreSQL hébergée chez Neon.
Il complète [DEPLOIEMENT.md](DEPLOIEMENT.md), qui décrit le déploiement complet
(API, back-office, réception, Caddy) sur un serveur en SSH.

## État actuel (8 décembre 2026)

L'API est en ligne.

| Élément | Valeur |
|---|---|
| API | https://imf-api-u5bq.onrender.com |
| Santé | https://imf-api-u5bq.onrender.com/health → `{"status":"ok"}` |
| Swagger | https://imf-api-u5bq.onrender.com/api |
| Service Render | `imf-api` (`srv-dcc51tc0916s73cj4d5g`), plan gratuit, Francfort |
| Blueprint Render | `imf-credit` (`exs-dcc50hu7bikc73e2njag`), branche `main` |
| Base Neon | projet `imf-credit` (`cold-cell-88850538`), branche `production`, base `neondb`, Postgres 18, AWS Francfort |
| Premier déploiement | commit `43c7c36` (fusion de la PR #18) |
| Données | 15 migrations appliquées ; seed de production : 9 produits, zones et communes, un administrateur |

Render a ajouté un suffixe au nom du service : l'URL est `imf-api-u5bq.onrender.com`,
pas `imf-api.onrender.com`.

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

Commit `1f30e9d`, fusionné dans `main` par la PR #18 :

- **`deploy/render/Dockerfile.api`** : une image qui contient seulement l'API.
  - Pourquoi un Dockerfile dédié : Render construit toujours la **dernière** étape d'un Dockerfile et ne permet pas de choisir une cible. Avec `deploy/Dockerfile`, il construirait l'étape Caddy.
  - Au démarrage du conteneur, l'image lance `npx prisma migrate deploy`, puis `node apps/api/dist/main.js`. Le plan gratuit n'a pas de commande lancée avant le déploiement.
  - Stockage des pièces : l'image vaut par défaut `STORAGE_DRIVER=local` et `STORAGE_LOCAL_DIR=/tmp/imf-uploads` ; sur Render, `render.yaml` passe à `STORAGE_DRIVER=s3` (voir « Stockage des pièces »).
- **`render.yaml`** : le Blueprint Render.
  - Service web `imf-api`, plan gratuit, région Francfort, déployé depuis la branche `main`.
  - Vérification de santé sur `/health`, déploiement automatique à chaque push.

## Vérification en local

L'image a été construite et lancée en local avec un Postgres 16 temporaire :
- les 15 migrations Prisma se sont appliquées sur une base vide ;
- `/health` a répondu `{"status":"ok"}` et Swagger (`/api`) a répondu 200 ;
- l'API utilisait environ 155 Mo de mémoire, pour une limite de 512 Mo sur le plan gratuit.

Ce test incluait des modifications locales qui n'étaient pas encore commitées : `demandes.*`, des fichiers mobiles et `package-lock.json`. Elles ont depuis été commitées (`898c5a8`) et font partie du code déployé.

Commande pour reconstruire l'image en local :

```bash
docker build -f deploy/render/Dockerfile.api -t imf-api-render .
```

## Étapes de mise en ligne

Ces étapes ont été suivies pour la mise en ligne du 8 décembre 2026. Elles servent à
refaire l'installation, par exemple sur un autre compte.

1. **Créer la base sur Neon** (console.neon.tech)
   - Crée un projet dans la région AWS Europe Central 1 (Francfort), comme l'API.
   - Dans Connect, désactive « Connection pooling » et copie l'URL **directe**, sans `-pooler` dans le nom d'hôte :
     `postgresql://neondb_owner:motdepasse@ep-xxx.c-9.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require`
   - Le navigateur intégré de Claude peut boucler sur la vérification anti-robot de Neon : passe alors par ton navigateur habituel.
2. **Fusionner dans `main`** : `render.yaml` déploie depuis `main`. Render ne construit que ce qui est commité et poussé.
3. **Créer le service sur Render** : dans New → Blueprint, choisis le dépôt GitHub. Render lit `render.yaml` et demande les variables à renseigner (voir plus bas). Le build et le premier démarrage prennent quelques minutes.
4. **Créer le premier administrateur**, après le premier déploiement réussi. Le seed de production crée les produits, les zones et les communes, et un seul administrateur ; il ne crée pas les comptes de démonstration. Lance cette commande dans un vrai terminal, à la racine du projet (pas dans le mode `!` de Claude Code, qui ne permet pas de répondre aux questions). L'URL et le mot de passe ne s'affichent pas et ne restent pas dans l'historique :
   ```bash
   read -rs "DB?URL Neon : " && echo && read -r "EM?Email admin : " && read -rs "PW?Mot de passe admin (12+ car.) : " && echo && DATABASE_URL="$DB" NODE_ENV=production SEED_ADMIN_EMAIL="$EM" SEED_ADMIN_PASSWORD="$PW" npm run db:seed; unset DB PW
   ```
   Résultat attendu : `Admin … créé`, puis `Seed OK — 9 produits, admin de production`. Si l'admin existe déjà, il n'est pas modifié.
5. **Vérifier**
   - `https://imf-api-u5bq.onrender.com/health` doit répondre `{"status":"ok"}`.
   - Swagger est disponible sur `https://imf-api-u5bq.onrender.com/api`.

## Variables d'environnement

| Variable | Valeur | Origine |
|---|---|---|
| `DATABASE_URL` | URL directe Neon | à saisir dans Render |
| `WEB_ORIGIN` | URL(s) du front, séparées par des virgules ; actuellement `http://localhost:3000,http://localhost:8081`, tant que le front n'est pas en ligne | à saisir dans Render |
| `ANTHROPIC_API_KEY` | clé API Anthropic | à saisir dans Render |
| `JWT_SECRET` | généré automatiquement | `render.yaml` |
| `JWT_EXPIRES_IN` | `7d` | `render.yaml` |
| `CORE_BANKING_PROVIDER` | `mock` | `render.yaml` |
| `ANTHROPIC_MODEL` / `ANTHROPIC_EFFORT` | `claude-opus-5-5` / `medium` | `render.yaml` |
| `SWAGGER_ENABLED` | `1`, à retirer après la phase de test | `render.yaml` |
| `PORT` | `3001` | `render.yaml` |
| `STORAGE_DRIVER` | `s3` | `render.yaml` |
| `STORAGE_S3_ENDPOINT` | `https://adf66515be156c2203f61bad3159326b.r2.cloudflarestorage.com` | `render.yaml` |
| `STORAGE_S3_BUCKET` / `STORAGE_S3_REGION` | `imf-credit-pieces` / `auto` | `render.yaml` |
| `STORAGE_S3_ACCESS_KEY_ID` | Access Key ID du jeton R2 `imf-api-render` | à saisir dans Render |
| `STORAGE_S3_SECRET_ACCESS_KEY` | Secret Access Key du jeton R2 `imf-api-render` | à saisir dans Render |

Si `JWT_SECRET` est absent ou si `WEB_ORIGIN` est vide, l'API refuse de démarrer en production.
Avec `STORAGE_DRIVER=s3`, elle refuse aussi de démarrer si une variable `STORAGE_S3_*` obligatoire manque.

## Stockage des pièces (Cloudflare R2)

Les pièces et les manuels sont enregistrés dans le bucket R2 `imf-credit-pieces` :
- compte Cloudflare `adf66515be156c2203f61bad3159326b`, région Europe de l'Ouest, classe Standard ;
- bucket **privé** : l'API lit chaque fichier et le renvoie elle-même, après ses contrôles d'accès par rôle ;
- jeton API R2 `imf-api-render` : lecture et écriture des objets, limité à ce seul bucket ;
- offre gratuite : 10 Go de stockage, 1 million d'écritures et 10 millions de lectures par mois, sortie de données gratuite.

Pilote : `apps/api/src/modules/documents/storage/s3-file-storage.ts`, activé par `STORAGE_DRIVER=s3`.
Il fonctionne aussi avec l'Object storage de Neon, DigitalOcean Spaces ou MinIO : seules les variables changent.

**Mise en service** : ajoute d'abord `STORAGE_S3_ACCESS_KEY_ID` et `STORAGE_S3_SECRET_ACCESS_KEY`
dans Render (service `imf-api` › Environment), puis fusionne dans `main`. Dans l'ordre inverse,
le déploiement échoue au démarrage et Render garde l'ancienne version en ligne.

Les pièces envoyées avant le passage à R2 étaient sur le disque éphémère du conteneur : elles sont perdues.

## Back-office web (`imf-web`, web.lepasteur.store)

Ajouté en décembre 2026, dans le même Blueprint :

- **`deploy/render/Dockerfile.web`** : construit `@imf/shared` puis Next.js en mode
  `standalone`, et lance `node apps/web/server.js` (port 3000). Santé vérifiée sur `/login`.
- **Variables lues au build** : `NEXT_PUBLIC_API_URL` (`https://api.lepasteur.store`)
  et `NEXT_PUBLIC_APP_URL` (`https://web.lepasteur.store`). Elles sont figées dans le
  bundle : après une modification, il faut redéployer.
- **Domaine** : `web.lepasteur.store`, déclaré dans `render.yaml` (`domains`).
- **Toujours appeler l'API par `api.lepasteur.store`**, pas par `imf-api-u5bq.onrender.com` :
  certains réseaux coupent les connexions vers `*.onrender.com` (constaté en décembre 2026 :
  « Échec de connexion » sur le back-office alors que l'API répondait sur le domaine personnalisé).

Mise en ligne :

1. Fusionner dans `main`, puis dans Render › Blueprints › `imf-credit`, lancer
   **Manual Sync** et valider la création du service `imf-web`.
2. Chez le registrar de `lepasteur.store`, créer l'enregistrement DNS
   `CNAME web → <url onrender.com du service imf-web>` (sans `https://`).
   Si le DNS passe par Cloudflare, le laisser en « DNS only » (nuage gris) le temps
   que Render émette le certificat.
3. Dans Render › `imf-web` › Settings › Custom Domains, cliquer **Verify**.
   Le certificat HTTPS est émis automatiquement.
4. Dans Render › `imf-api` › Environment, ajouter `https://web.lepasteur.store` à
   `WEB_ORIGIN` (origines séparées par des virgules), puis enregistrer.

Le service web se met en veille comme l'API : la première page après une
période d'inactivité met 30 à 60 s à s'afficher.

## Comptes de démonstration en production (tests)

Le seed accepte `SEED_DEMO_USERS=1` : en production, il ajoute alors les 17 comptes
de démonstration (agents, réception, responsable crédit, analystes, conformité,
DG, DGA, CA), **sans** l'admin de démo. Produits, zones et communes sont
mis à jour comme d'habitude ; l'admin de production n'est pas requis.

Attention : les mots de passe de ces comptes sont dans `prisma/seed.ts` et le
README, et le dépôt est public. N'importe qui peut donc se connecter avec eux :
à réserver à une phase de test sans vraies données clients. Pour les retirer,
désactiver les comptes dans Admin › Utilisateurs.

À lancer dans un vrai terminal, à la racine du projet (l'URL Neon ne s'affiche pas) :

```bash
read -rs "DB?URL Neon : " && echo && DATABASE_URL="$DB" NODE_ENV=production SEED_DEMO_USERS=1 npm run db:seed; unset DB
```

Résultat attendu : `Seed OK — 9 produits, 17 utilisateurs de démonstration`.
Relancer la commande remet les mots de passe des comptes de démo à leur valeur d'origine.

## Limites connues

- **Mise en veille.** Après environ 15 minutes sans requête, l'API s'endort et le premier appel suivant prend 30 à 60 s. Les workers (assistant IA, envois vers le core banking) sont aussi arrêtés pendant la veille.
- **Mémoire limitée à 512 Mo.** Si Render redémarre l'instance pour manque de mémoire, c'est la cause.

## Prochaines étapes

- [x] Créer la base Neon et récupérer l'URL directe
- [x] Fusionner `fix/update` dans `main` (PR #18)
- [x] Créer le Blueprint sur Render et renseigner les variables
- [x] Lancer le seed du premier administrateur
- [x] Créer le bucket R2 `imf-credit-pieces` et le jeton `imf-api-render`
- [x] Écrire le pilote de stockage S3 (`STORAGE_DRIVER=s3`)
- [ ] Saisir les deux clés R2 dans Render, puis fusionner le pilote dans `main`
- [ ] Retirer `SWAGGER_ENABLED` une fois les tests terminés
- [x] Ajouter le back-office au Blueprint (`imf-web`, `web.lepasteur.store`)
- [x] Créer le CNAME `web.lepasteur.store`, vérifier le domaine dans Render et ajouter `https://web.lepasteur.store` à `WEB_ORIGIN`
