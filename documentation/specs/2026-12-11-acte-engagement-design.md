# Acte d'engagement de l'agent de crédit — conception

Date : 2026-12-11 · Branche : `feat/ameliorations`

## Intention

Quand le responsable crédit (RC) attribue un dossier à un agent, l'agent doit signer un **acte d'engagement propre à ce dossier** avant toute manipulation. Sans acte signé, tout lui est bloqué sur ce dossier. L'IMF en a besoin pour engager formellement la responsabilité de l'agent (indépendance, intégrité, sincérité, confidentialité, conformité, diligence) dossier par dossier, avec une trace opposable.

C'est une **étape à part entière du circuit**, visible comme telle : entre l'attribution et le travail terrain.

L'agent **ne peut pas refuser** : il ne peut qu'accepter en signant. S'il ne peut pas prendre le dossier (conflit d'intérêts, maladie, absence), c'est le RC qui le lui **retire**, à tout moment tant que le dossier est chez l'agent, et l'attribue à un autre agent. Le travail déjà fait est conservé pour le nouvel agent, et la trace de qui a fait quoi est gardée.

## Objectifs

- Nouvel état `ENGAGEMENT` (« Acte d'engagement à signer ») dans la machine d'états.
- L’agent signe depuis le back-office web (l’app mobile ne sert qu’à la réception) ; l'API refuse toute autre action agent tant que le dossier est en `ENGAGEMENT`.
- Le RC peut **retirer un dossier à un agent** (motif obligatoire) dans tout état où le dossier est chez l'agent ; le dossier revient dans sa file « À attribuer » et se réattribue par le circuit d'attribution existant.
- Le nouvel agent signe son propre acte puis reprend le travail là où il en était.
- L'acte signé est archivé tel quel (texte figé), horodaté, consultable dans le dossier par les rôles qui voient le dossier.
- Le texte des engagements est éditable dans Admin › Paramètres.

## Non-objectifs

- Pas de nouvelle signature après un **renvoi à l'agent** (`RETOUR_AGENT`) : l'acte initial reste valable.
- Pas de refus par l'agent.
- Pas de retrait une fois le dossier soumis par l'agent (il est alors chez l'analyste, la conformité, etc.).
- Pas de signature électronique qualifiée ni de signature manuscrite dessinée.

## Anti-objectifs

- Un blocage seulement visuel (l'API resterait ouverte) serait un échec.
- L'IA ne signe, ne retire et ne déclenche rien : les transitions sont humaines.
- Perdre le travail de l'agent retiré, ou perdre la trace de ce qu'il a fait, serait un échec.

## Approches considérées

- **A. Réutiliser `AFFECTE` comme étape de signature** : aucun nouvel état, impact minimal ; mais l'étape n'apparaît pas sous son nom dans l'historique.
- **B. Nouvel état `ENGAGEMENT`** — **retenue par l'utilisateur** : l'étape est visible partout (historique, files, tableaux de bord, délais), au prix d'une migration d'énumération et d'une mise à jour des listes d'états.
- (Écartée) Blocage côté écran uniquement : ne protège pas l’API.

## Circuit

```
EN_ATTENTE_ATTRIBUTION_AGENT ──Attribuer (RC)──▶ ENGAGEMENT
ENGAGEMENT ──Signer l'acte (agent titulaire)──▶ AFFECTE ──Ouvrir le terrain──▶ DESCENTE …
RETOUR_AGENT ──Reprendre──▶ DESCENTE      (inchangé, pas de nouvelle signature)

ENGAGEMENT | AFFECTE | DESCENTE | RETOUR_AGENT
     ──Retirer à l'agent (RC, motif obligatoire)──▶ EN_ATTENTE_ATTRIBUTION_AGENT
```

`RAPPORT_AGENT` et `SCORING` ne sont pas concernés : ils sont franchis dans la même transaction que la soumission (`terrain.service.ts` ~l. 765), le dossier n'y stationne pas.

Règles à déclarer dans `packages/shared/src/workflow.ts` (`REGLES_TRANSITION`) :

| from | to | rôles | nature | titulaire | manuelle |
|------|----|-------|--------|-----------|----------|
| EN_ATTENTE_ATTRIBUTION_AGENT | ENGAGEMENT | RESPONSABLE_CREDIT | systeme | — | non (remplace la règle → AFFECTE) |
| ENGAGEMENT | AFFECTE | AGENT | systeme | agent | non (endpoint dédié) |
| ENGAGEMENT, AFFECTE, DESCENTE, RETOUR_AGENT (4 règles) | EN_ATTENTE_ATTRIBUTION_AGENT | RESPONSABLE_CREDIT | retour (motif requis) | — | oui : proposée dans la barre de décision du RC (et à l'admin en dépannage, comme toute règle manuelle) |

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

## Signature

- **Signer** : l'agent coche « Lu et approuvé » et ressaisit son mot de passe (vérifié par `bcrypt.compare` comme à la connexion). Dans une même transaction : création de l'acte (statut SIGNE, `signeAt`, texte HTML figé, version du texte, IP / user-agent si disponibles), transition `ENGAGEMENT → AFFECTE`, entrée d'audit.
- Un agent ne signe que pour lui-même (titulaire). Pas d'action admin de contournement.
- Après signature par un agent qui reprend un dossier retiré, l'ouverture (`AFFECTE → DESCENTE` via `ensureAgentTerrain`) réutilise la `VisiteTerrain` existante : le code actuel met déjà à jour son `agentId` et remet `completedAt` à null quand une visite existe.

## Retrait et réattribution

- **Qui / quand** : le RC, depuis la fiche du dossier ou l'onglet « Chez les agents », tant que le dossier est en `ENGAGEMENT`, `AFFECTE`, `DESCENTE` ou `RETOUR_AGENT` et non soumis.
- **Motif** : obligatoire, texte libre (ex. « agent malade », « conflit d'intérêts signalé »).
- **Effet** (une transaction) : transition vers `EN_ATTENTE_ATTRIBUTION_AGENT` avec le motif, `agentId` remis à null, audit `DOSSIER_RETIRE` (agent retiré, motif, état au moment du retrait). L'acte de l'agent retiré, s'il existe, est conservé et marqué `retireAt`.
- **Travail conservé** : visite terrain, check-list, CF2, payload enrichi, pièces, rapport en cours, pronostics : rien n'est supprimé ni réinitialisé. Le nouvel agent retrouve tout après signature.
- **Accès de l'ancien agent** : coupé immédiatement (le contrôle `assertAgentOwns` porte sur `agentId`) ; le dossier disparaît de ses listes.
- **Réattribution** : par l'écran d'attribution existant (suggestion IA, écart motivé). Le dossier repasse en `ENGAGEMENT` pour le nouvel agent, qui signe son acte.
- **Trace** : l'historique des transitions (attribution, signature, retrait, réattribution), les actes successifs (un par agent, avec dates de signature et de retrait) et le journal d'audit (auteur de chaque action) permettent de savoir qui a fait quoi. La fiche du dossier affiche la liste des agents successifs avec leurs périodes.

## Données

Nouveau modèle Prisma `ActeEngagement` : `id`, `dossierId`, `agentId`, `contenuHtml` (texte figé au moment de la signature), `versionTexte` (empreinte ou date des paramètres utilisés), `signeAt`, `ip?`, `userAgent?`, `retireAt?`, `retireParId?`, `motifRetrait?`, `createdAt`. Index sur `dossierId` et `agentId`. Plusieurs actes par dossier (un par agent successif). Si un agent est retiré avant d'avoir signé, il n'y a pas d'acte : la trace est dans la transition et l'audit.

Énumération `DossierEtat` : ajout de `ENGAGEMENT` (migration).

## Blocage

- Côté API : toute route agent sur un dossier (`terrain`, `ensureAgentTerrain`, pièces, formulaires, payload, rapport, pronostic, soumission, documents) refuse si `etat === ENGAGEMENT` (403 « Acte d'engagement à signer »). Seules la lecture du dossier et du projet d'acte et la signature sont permises.
- Côté web : dossier en `ENGAGEMENT` → écran de l'acte à la place du panneau de travail, avec la seule action « Signer ». Aucun formulaire affiché.

## Impacts à reporter (listes d'états existantes)

- `packages/shared` : `DOSSIER_ETAT_LABELS` (« Acte d'engagement à signer »), liste des états dans `index.ts`, `etapeDeEtat` (`ENGAGEMENT` → étape `AGENT`), `ETATS_AGENT` de `formulaires.ts`.
- API : `EN_COURS_ETATS` / `AGENT_CHARGE_ETATS` (affectation), `AGENT_ACTIVE_ETATS` et `agentBucket` (terrain), `ACTIFS_AGENT` / `TERRAIN` et onglets (file de travail : l'onglet agent « Nouveaux » montre `ENGAGEMENT` et `AFFECTE`), `admin.service`, statistiques de charge de l'assistant (`assistant.service.ts` ~l. 429-464 : la date d'attribution devient la transition vers `ENGAGEMENT`, en gardant `AFFECTE` pour l'historique).
- Web / mobile (affichage seul) : affichage de la date d'attribution (`DossierDetailView`, `ReceptionDetail`, `DetailScreen`) — chercher `ENGAGEMENT` puis `AFFECTE` ; `AgentDossierPanel`.
- Retour de `attribuer()` : `etat: ENGAGEMENT`.
- Statistiques de charge et de délais des agents (assistant, admin) : un dossier retiré ne compte plus pour l'agent retiré ; les retraits ne doivent pas être comptés comme des « retours » (ils ont la nature `retour` dans la machine d'états : filtrer sur `toEtat` + rôle RC, ou sur l'audit `DOSSIER_RETIRE`).
- Suggestions IA d'attribution après un retrait : exclure l'agent retiré de la suggestion pour ce dossier.

## Décisions prises par Claude (à vérifier)

- Ordre des états : l'attribution mène à `ENGAGEMENT`, la signature à `AFFECTE` (et non l'inverse), pour que `AFFECTE` garde son sens « affecté et engagé ».
- `ENGAGEMENT` compte dans l'étape `AGENT` pour les délais cibles (pas de nouvelle étape dans les paramètres de délais).
- Dossiers existants au déploiement : ceux en `AFFECTE` passent en `ENGAGEMENT` par la migration (leur agent signera) ; ceux déjà en travail (`DESCENTE` et suivants) continuent sans acte.
- Le retrait se fait en deux temps (retirer, puis attribuer via l'écran existant) plutôt qu'en une action « réattribuer » : on réutilise tel quel le circuit d'attribution (suggestions IA, écart motivé).
- Le motif de retrait est un texte libre (pas de liste de catégories).
- L'agent retiré n'a plus accès au dossier et ne le voit plus dans ses listes.
- Pas de notification dédiée à l'agent retiré ni au nouvel agent au-delà des files de travail existantes.

## Laissé au constructeur

- Présentation précise de l'écran de signature (respecter `DESIGN.md` et les composants existants).
- Endpoints exacts (`POST agent/dossiers/:id/engagement/signer`, `GET …/engagement`) et forme des DTO.
- Ajout du rendu PDF/impression si le mécanisme de documents existant le permet sans effort.
- Tests dans `packages/shared/test/workflow.test.ts` pour les nouvelles règles.
