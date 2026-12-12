# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Plateforme de crédit d'une IMF (RDC) : monorepo npm workspaces. Le code, les identifiants métier, les commentaires et la documentation sont en français : garder cette convention.

## Commandes

```bash
npm install
npx prisma migrate dev        # ou npm run db:migrate
npm run db:seed               # comptes de test (voir README.md)
npm run db:generate           # après toute modification de prisma/schema.prisma

npm run dev:api               # construit @imf/shared puis NestJS en watch (port 3001, Swagger sur /api)
npm run dev:web               # Next.js (port 3000)
npm run dev:mobile            # Expo
npm run dev:mobile-web        # app mobile dans le navigateur (port 8081, réception)

npm test                      # tests de @imf/shared (compile puis node --test)
npm run build -w @imf/api
npm run build -w @imf/web
npm run build:web -w @imf/mobile
```

- Un seul fichier de test : `npm run build -w @imf/shared && node --test packages/shared/test/workflow.test.ts` (les tests importent `../dist/index.js`, donc `dist` doit être à jour ; Node exécute les `.ts` directement).
- Seul `packages/shared` a des tests. Pas de linter configuré. La CI (`.github/workflows/verification.yml`, sur les PR vers `main`) lance `prisma generate`, `npm test`, puis les builds API et web ; elle ne déploie rien.
- Base locale : PostgreSQL (voir `.env.example` ; `docker-compose.yml` fournit une instance alternative).

## Architecture

- `apps/api` — NestJS + Prisma (`prisma/` à la racine : schéma, migrations, seed). Un module par étape/domaine dans `src/modules/` (demandes, affectation, terrain, analyse, workflow, assistant, manuels, documents, banking, identity, admin, parametres, audit…). Auth JWT + `roles.guard.ts`.
- `apps/web` — Next.js (App Router) : back-office, un espace par rôle (`app/reception`, `app/agent`, `app/analyste`, `app/conformite`, `app/responsable-credit`, `app/direction`, `app/admin`). Client API dans `lib/api.ts`.
- `apps/mobile` — Expo (React Native) : app de réception, aussi compilée pour le web.
- `packages/shared` — **logique métier partagée** API + web + mobile : machine d'états (`workflow.ts`), score de crédit (`scoreCredit.ts`), formulaires CF1…CF8, pronostic, rapports, génération HTML des documents. Compilé en CommonJS dans `dist/` : l'API consomme `dist` (rebuild nécessaire après modification), le web le transpile via `transpilePackages`.
- `packages/assets` — images/logos partagés.

### Principes transverses

- **Machine d'états unique** : `packages/shared/src/workflow.ts` (`REGLES_TRANSITION`, `verifierTransition`, `actionsDisponibles`) sert à la fois au contrôle côté API et aux actions affichées côté web. Toute nouvelle transition se déclare là, pas dans l'API ou le front.
- **L'IA assiste, l'humain décide** : aucune transition n'est déclenchée par l'IA. Les avis IA sont préparés en arrière-plan à l'entrée d'un dossier dans une étape (`modules/assistant`), et chaque décision humaine trace son accord/désaccord (`DecisionHumaine.accordAvecIa`). Sans `ANTHROPIC_API_KEY`, des avis par règles prennent le relais : le code doit fonctionner sans clé.
- **LLM derrière un port** : `modules/llm/llm.provider.ts` (`LLM_PROVIDER`), implémentation Claude dans `anthropic-llm.provider.ts` (modèle/effort via `ANTHROPIC_MODEL`, `ANTHROPIC_EFFORT`, `ANTHROPIC_MODEL_PRONOSTIC`). Les données sont passées par `redact-pii.ts` avant tout envoi au LLM : les nouveaux champs nominatifs doivent être couverts par ses motifs.
- **Core banking derrière un port** : `modules/banking/core-banking.port.ts`, implémentation `mock` (`CORE_BANKING_PROVIDER=mock`). Envois via une outbox avec reprise (`cbs-outbox.service.ts`).
- **Stockage des pièces** : `modules/documents/storage/` — driver `local` ou `s3` (Cloudflare R2) selon `STORAGE_DRIVER`.
- **Workers d'arrière-plan** (avis IA, outbox CBS) désactivables via `ASSISTANT_WORKER_DISABLED=1` / `CBS_OUTBOX_DISABLED=1` ; un seul worker d'avis IA doit être actif.
- **RAG sur les manuels** : recherche plein texte Postgres (`french`, accents retirés côté application, sans extension Postgres).
- Paramètres métier (seuil du Conseil, taux CDF/USD, grille de score) stockés en base et éditables dans Admin › Paramètres ; valeurs par défaut dans `packages/shared/src/parametresImf.ts`.

## Déploiement

- Render (`render.yaml`, Blueprint redéployé à chaque push sur `main`) : service `imf-api` (`deploy/render/Dockerfile.api`, base Neon, R2) et service `imf-web` (`deploy/render/Dockerfile.web`, domaine `web.lepasteur.store`). Voir `documentation/DEPLOIEMENT-RENDER.md`. Les `NEXT_PUBLIC_*` sont figées au build.
- Variante Droplet DigitalOcean (Docker Compose + Caddy, `deploy/`) : non utilisée, décrite dans `documentation/DEPLOIEMENT.md`.
- En production, `JWT_SECRET` et `WEB_ORIGIN` sont obligatoires ; toute origine front (web, réception Expo) doit figurer dans `WEB_ORIGIN`.
- Séparation local / production : en développement, web et mobile n'appellent que l'API locale (`packages/shared/src/apiLocale.ts`, utilisé par `apps/web/lib/api.ts` et `apps/mobile/src/config.ts`) ; une URL d'API en ligne est ignorée. Ne pas contourner cette règle pour tester contre la production.

## UI/UX Engineering Rules

Before modifying any frontend interface:

1. Read DESIGN.md.
2. Follow the established design system.
3. Reuse existing design tokens and components.
4. Avoid generic AI-generated UI patterns.
5. Maintain consistency across all screens.
6. Test desktop and mobile layouts.
7. Verify visual changes using screenshots.

Never introduce new colors, fonts, spacing systems
or component styles without a justified reason.