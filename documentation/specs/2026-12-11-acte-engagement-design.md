# Acte d'engagement de l'agent de crédit — conception

Date : 2026-12-11 · Branche : `feat/ameliorations`

## Intention

Quand le responsable crédit (RC) attribue un dossier à un agent, l'agent doit signer un **acte d'engagement propre à ce dossier** avant toute manipulation. Sans acte signé, tout lui est bloqué sur ce dossier. L'IMF en a besoin pour engager formellement la responsabilité de l'agent (indépendance, intégrité, sincérité, confidentialité, conformité, diligence) dossier par dossier, avec une trace opposable.

C'est une **étape à part entière du circuit**, visible comme telle : entre l'attribution et le travail terrain.

## Objectifs

- Nouvel état `ENGAGEMENT` (« Acte d'engagement à signer ») dans la machine d'états.
- L’agent signe (ou refuse avec motif) depuis le back-office web (l’app mobile ne sert qu’à la réception) ; l'API refuse toute autre action agent tant que le dossier est en `ENGAGEMENT`.
- L'acte signé est archivé tel quel (texte figé), horodaté, consultable dans le dossier par les rôles qui voient le dossier.
- Le texte des engagements est éditable dans Admin › Paramètres.

## Non-objectifs

- Pas de nouvelle signature après un **renvoi à l'agent** (`RETOUR_AGENT`) : l'acte initial reste valable.
- Pas de fonction de réattribution d'un dossier en cours de travail (elle n'existe pas aujourd'hui : l'attribution ne part que de `EN_ATTENTE_ATTRIBUTION_AGENT`). La « réattribution » visée est celle qui suit un refus : le nouvel agent signe son propre acte.
- Pas de signature électronique qualifiée ni de signature manuscrite dessinée.

## Anti-objectifs

- Un blocage seulement visuel (l'API ou le mobile resteraient ouverts) serait un échec.
- L'IA ne signe, ne refuse et ne déclenche rien : la transition est humaine.

## Approches considérées

- **A. Réutiliser `AFFECTE` comme étape de signature** : aucun nouvel état, impact minimal ; mais l'étape n'apparaît pas sous son nom dans l'historique.
- **B. Nouvel état `ENGAGEMENT`** — **retenue par l'utilisateur** : l'étape est visible partout (historique, files, tableaux de bord, délais), au prix d'une migration d'énumération et d'une mise à jour des listes d'états.
- (Écartée) Blocage côté écran uniquement : ne protège pas l’API.

## Circuit

```
EN_ATTENTE_ATTRIBUTION_AGENT ──Attribuer (RC)──▶ ENGAGEMENT
ENGAGEMENT ──Signer l'acte (agent titulaire)──▶ AFFECTE ──Ouvrir le terrain──▶ DESCENTE …
ENGAGEMENT ──Refuser l'acte (agent titulaire, motif obligatoire)──▶ EN_ATTENTE_ATTRIBUTION_AGENT
RETOUR_AGENT ──Reprendre──▶ DESCENTE      (inchangé, pas de nouvelle signature)
```

Règles à déclarer dans `packages/shared/src/workflow.ts` (`REGLES_TRANSITION`) :

| from | to | rôles | nature | titulaire | manuelle |
|------|----|-------|--------|-----------|----------|
| EN_ATTENTE_ATTRIBUTION_AGENT | ENGAGEMENT | RESPONSABLE_CREDIT | systeme | — | non (remplace la règle → AFFECTE) |
| ENGAGEMENT | AFFECTE | AGENT | systeme | agent | non (endpoint dédié) |
| ENGAGEMENT | EN_ATTENTE_ATTRIBUTION_AGENT | AGENT | retour (motif requis) | agent | non (endpoint dédié) |

`AFFECTE → DESCENTE` reste inchangé : après signature, l'ouverture du dossier enchaîne comme aujourd'hui.

## Le document

Texte par défaut (validé par l'utilisateur), champs remplis depuis la base :

- En-tête : `{raisonSociale}`, titre « ACTE D'ENGAGEMENT DE L'AGENT DE CRÉDIT », « Dossier n° `{reference}` ».
- Rappel : client, produit, montant sollicité et devise, RC attributeur, date d'attribution.
- « Je soussigné(e) `{agent}`, agent de crédit, m'engage pour ce dossier à : »
  1. **Indépendance** : n'avoir avec le client aucun lien familial, commercial ou financier, et signaler sans délai tout conflit d'intérêts qui apparaîtrait en cours d'instruction.
  2. **Intégrité** : ne solliciter ni accepter du client ou de ses garants aucune somme, aucun cadeau ni aucun avantage, sous quelque forme que ce soit.
  3. **Sincérité** : effectuer moi-même la visite terrain et rapporter fidèlement les constats, les pièces et les informations recueillies (formulaires, check-list, rapport agent).
  4. **Confidentialité** : ne divulguer aucune information sur le client en dehors du circuit de crédit de l'IMF.
  5. **Conformité** : respecter les procédures internes de l'IMF et les instructions de la BCC applicables à l'octroi de crédit.
  6. **Diligence** : traiter le dossier dans les délais fixés par l'IMF.
- « Je reconnais que tout manquement à ces engagements m'expose aux sanctions prévues par le règlement intérieur. »
- « Fait à `{villeSignature}`, le `{date et heure de signature}` » — `{agent}` — « Lu et approuvé ».

Les six engagements (titre + texte) et la phrase de sanction sont des paramètres IMF : valeurs par défaut dans `parametresImf.ts`, édition dans Admin › Paramètres. La génération HTML rejoint `documentsHtml.ts` (mêmes helpers `esc`, `docDate`, bloc de signature).

## Signature et refus

- **Signer** : l'agent coche « Lu et approuvé » et ressaisit son mot de passe (vérifié par `bcrypt.compare` comme à la connexion). Dans une même transaction : création de l'acte (statut SIGNE, `signeAt`, texte HTML figé, version du texte, IP / user-agent si disponibles), transition `ENGAGEMENT → AFFECTE`, entrée d'audit.
- **Refuser** : motif obligatoire (texte libre). Création de l'acte (statut REFUSE, motif, date), transition retour vers `EN_ATTENTE_ATTRIBUTION_AGENT`, `agentId` remis à null, audit. Le dossier réapparaît dans « À attribuer » du RC, avec le motif visible dans l'historique.
- Un agent ne signe que pour lui-même (titulaire). Pas d'action admin de contournement.

## Données

Nouveau modèle Prisma `ActeEngagement` : `id`, `dossierId`, `agentId`, `statut` (SIGNE | REFUSE), `contenuHtml` (texte figé au moment de l'acte), `versionTexte` (empreinte ou date des paramètres utilisés), `motifRefus?`, `signeAt` / `refuseAt`, `ip?`, `userAgent?`, `createdAt`. Index sur `dossierId` et `agentId`. Plusieurs actes par dossier possibles (refus puis nouvel agent).

Énumération `DossierEtat` : ajout de `ENGAGEMENT` (migration).

## Blocage

- Côté API : toute route agent sur un dossier (`terrain`, `ensureAgentTerrain`, pièces, formulaires, payload, rapport, pronostic, soumission, documents) refuse si `etat === ENGAGEMENT` (403 « Acte d'engagement à signer »). Seules la lecture du dossier et du projet d'acte, la signature et le refus sont permises.
- Côté web : dossier en `ENGAGEMENT` → écran de l'acte à la place du panneau de travail, avec les deux actions. Aucun formulaire affiché.

## Impacts à reporter (listes d'états existantes)

- `packages/shared` : `DOSSIER_ETAT_LABELS` (« Acte d'engagement à signer »), liste des états dans `index.ts`, `etapeDeEtat` (`ENGAGEMENT` → étape `AGENT`), `ETATS_AGENT` de `formulaires.ts`.
- API : `EN_COURS_ETATS` / `AGENT_CHARGE_ETATS` (affectation), `AGENT_ACTIVE_ETATS` et `agentBucket` (terrain), `ACTIFS_AGENT` / `TERRAIN` et onglets (file de travail : l'onglet agent « Nouveaux » montre `ENGAGEMENT` et `AFFECTE`), `admin.service`, statistiques de charge de l'assistant (`assistant.service.ts` ~l. 429-464 : la date d'attribution devient la transition vers `ENGAGEMENT`, en gardant `AFFECTE` pour l'historique).
- Web / mobile (affichage seul) : affichage de la date d'attribution (`DossierDetailView`, `ReceptionDetail`, `DetailScreen`) — chercher `ENGAGEMENT` puis `AFFECTE` ; `AgentDossierPanel`.
- Retour de `attribuer()` : `etat: ENGAGEMENT`.

## Décisions prises par Claude (à vérifier)

- Ordre des états : l'attribution mène à `ENGAGEMENT`, la signature à `AFFECTE` (et non l'inverse), pour que `AFFECTE` garde son sens « affecté et engagé ».
- `ENGAGEMENT` compte dans l'étape `AGENT` pour les délais cibles (pas de nouvelle étape dans les paramètres de délais).
- Dossiers existants au déploiement : ceux en `AFFECTE` passent en `ENGAGEMENT` par la migration (leur agent signera) ; ceux déjà en travail (`DESCENTE` et suivants) continuent sans acte.
- Le motif de refus est un texte libre (pas de liste de catégories).
- Le RC n'a pas de notification dédiée au-delà de la réapparition du dossier dans sa file « À attribuer ».

## Laissé au constructeur

- Présentation précise de l'écran de signature (respecter `DESIGN.md` et les composants existants).
- Endpoints exacts (`POST agent/dossiers/:id/engagement/signer` et `/refuser`, `GET …/engagement`) et forme des DTO.
- Ajout du rendu PDF/impression si le mécanisme de documents existant le permet sans effort.
- Tests dans `packages/shared/test/workflow.test.ts` pour les nouvelles règles.
