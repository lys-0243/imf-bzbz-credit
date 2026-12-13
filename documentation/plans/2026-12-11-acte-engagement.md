# Acte d'engagement de l'agent — plan de mise en œuvre

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** l'agent signe un acte d'engagement par dossier avant tout travail (nouvel état `ENGAGEMENT`), et le RC peut retirer un dossier à un agent à tout moment en conservant le travail et la trace.

**Architecture :** la logique pure (règles de transition, états retirables, texte par défaut, génération HTML de l'acte) vit dans `packages/shared` et est testée par `node --test`. L'API ajoute un module `engagement` (lecture + signature), bloque le travail agent en `ENGAGEMENT` dans `TerrainService`, et applique les effets du retrait dans `WorkflowService.transitionTx`. Le retrait est une règle **manuelle** de la machine d'états : il apparaît tout seul dans la `DecisionBar` du RC.

**Tech Stack :** TypeScript, NestJS, Prisma/PostgreSQL, Next.js (App Router), node:test.

**Spec :** `documentation/specs/2026-12-11-acte-engagement-design.md`

## Global Constraints

- Code, identifiants, commentaires, libellés en français.
- Toute transition se déclare dans `packages/shared/src/workflow.ts` (`REGLES_TRANSITION`), jamais dans l'API ou le front.
- Après toute modification de `packages/shared`, `npm run build -w @imf/shared` avant de lancer l'API ou les tests.
- Après toute modification de `prisma/schema.prisma`, `npm run db:generate`.
- Libellé de l'état : « Acte d'engagement à signer ».
- Texte par défaut de l'acte : exactement celui de la section « Le document » de la spec (6 engagements, phrase de sanction).
- Pas de nouvelles couleurs, polices ou styles de composants : réutiliser `poste.module.css` et les composants existants (`CLAUDE.md`, règles UI). Il n'y a pas de `DESIGN.md` dans le dépôt.
- L'IA ne déclenche aucune transition.

## Review Focus

1. Un agent appelle directement une route d'écriture (`PUT …/checklist`, `POST …/pieces`, `POST …/soumettre`, `PUT …/payload`, documents) sur un dossier en `ENGAGEMENT` : refus 403 « Acte d'engagement à signer », rien n'est écrit.
2. Retrait pendant `DESCENTE` avec visite, pièces et rapport saisis : après réattribution et signature, le nouvel agent retrouve tout et `VisiteTerrain.agentId` devient le sien.
3. L'agent retiré tente d'ouvrir le dossier par son URL : 403 « Dossier non assigné à cet agent ».
4. Signature avec un mauvais mot de passe, ou deux fois (double clic) : 403 pour le premier cas, aucun second acte ni seconde transition pour le second.
5. Un dossier soumis (`ANALYSTE` et au-delà) ne propose pas « Retirer le dossier à l'agent » et l'API le refuse.

Les points 1, 3, 4 et 5 sont couverts par les vérifications manuelles de la tâche 8 ; le point 5 aussi par les tests de la tâche 1.

---

### Task 1 : machine d'états — état `ENGAGEMENT` et retrait

**Files :**
- Modify : `packages/shared/src/index.ts` (`DOSSIER_ETATS` après `EN_ATTENTE_ATTRIBUTION_AGENT`, `DOSSIER_ETAT_LABELS`)
- Modify : `packages/shared/src/workflow.ts` (règles, `etapeDeEtat`, nouvelles constantes)
- Modify : `packages/shared/src/formulaires.ts:67` (`ETATS_AGENT` : ne PAS ajouter `ENGAGEMENT` — l'agent n'édite rien avant signature)
- Test : `packages/shared/test/workflow.test.ts`

**Interfaces :**
- Produces : `'ENGAGEMENT'` dans `DossierEtat` ; `ETATS_RETIRABLES: readonly DossierEtat[]` = `['ENGAGEMENT','AFFECTE','DESCENTE','RETOUR_AGENT']` ; `peutRetirerDossier(etat: DossierEtat): boolean`.

- [ ] **Step 1 : écrire les tests qui échouent** dans `workflow.test.ts` (importer `ETATS_RETIRABLES`, `peutRetirerDossier`, `DOSSIER_ETAT_LABELS`) :

```ts
describe('Acte d’engagement et retrait', () => {
  test('l’attribution mène à ENGAGEMENT, plus à AFFECTE', () => {
    assert.equal(verifierTransition({ from: 'EN_ATTENTE_ATTRIBUTION_AGENT', to: 'ENGAGEMENT', role: 'RESPONSABLE_CREDIT' }).ok, true);
    assert.equal(verifierTransition({ from: 'EN_ATTENTE_ATTRIBUTION_AGENT', to: 'AFFECTE', role: 'RESPONSABLE_CREDIT' }).ok, false);
  });
  test('seul l’agent titulaire signe : ENGAGEMENT → AFFECTE', () => {
    assert.equal(verifierTransition({ from: 'ENGAGEMENT', to: 'AFFECTE', role: 'AGENT', titulaires: titulaires({ userId: 'ag' }) }).ok, true);
    assert.equal(verifierTransition({ from: 'ENGAGEMENT', to: 'AFFECTE', role: 'AGENT', titulaires: titulaires({ userId: 'autre' }) }).ok, false);
    assert.equal(verifierTransition({ from: 'ENGAGEMENT', to: 'AFFECTE', role: 'ADMIN' }).ok, false);
  });
  test('l’agent ne peut pas refuser', () => {
    assert.equal(verifierTransition({ from: 'ENGAGEMENT', to: 'EN_ATTENTE_ATTRIBUTION_AGENT', role: 'AGENT', motif: 'x' }).ok, false);
  });
  test('le RC retire avec motif depuis chaque état retirable', () => {
    assert.deepEqual([...ETATS_RETIRABLES], ['ENGAGEMENT', 'AFFECTE', 'DESCENTE', 'RETOUR_AGENT']);
    for (const from of ETATS_RETIRABLES) {
      assert.equal(verifierTransition({ from, to: 'EN_ATTENTE_ATTRIBUTION_AGENT', role: 'RESPONSABLE_CREDIT', motif: ' ' }).ok, false);
      assert.equal(verifierTransition({ from, to: 'EN_ATTENTE_ATTRIBUTION_AGENT', role: 'RESPONSABLE_CREDIT', motif: 'Agent malade' }).ok, true);
      assert.ok(actionsDisponibles(from, 'RESPONSABLE_CREDIT').some((a) => a.to === 'EN_ATTENTE_ATTRIBUTION_AGENT' && a.label === 'Retirer le dossier à l’agent'));
    }
  });
  test('pas de retrait une fois le dossier soumis', () => {
    for (const from of ['ANALYSTE', 'CONFORMITE', 'EN_ATTENTE_VALIDATION_RC'] as const) {
      assert.equal(peutRetirerDossier(from), false);
      assert.equal(verifierTransition({ from, to: 'EN_ATTENTE_ATTRIBUTION_AGENT', role: 'RESPONSABLE_CREDIT', motif: 'x' }).ok, false);
    }
  });
  test('ENGAGEMENT compte dans l’étape agent et a son libellé', () => {
    assert.equal(etapeDeEtat('ENGAGEMENT'), 'AGENT');
    assert.equal(DOSSIER_ETAT_LABELS.ENGAGEMENT, 'Acte d’engagement à signer');
  });
});
```

- [ ] **Step 2 : lancer** `npm test 2>&1 | tail -30` — Expected : échec de compilation ou des 6 tests (ENGAGEMENT inconnu).
- [ ] **Step 3 : implémenter.** Dans `REGLES_TRANSITION` : remplacer la règle d'attribution par `EN_ATTENTE_ATTRIBUTION_AGENT → ENGAGEMENT` (RC, systeme, `manuelle: false`) ; ajouter `ENGAGEMENT → AFFECTE` (AGENT, systeme, label « Signer l’acte d’engagement », `titulaire: 'agent'`, `manuelle: false`) ; pour chaque état de `ETATS_RETIRABLES`, `R(from, 'EN_ATTENTE_ATTRIBUTION_AGENT', ['RESPONSABLE_CREDIT'], 'retour', 'Retirer le dossier à l’agent')` (manuelle par défaut, motif requis par la nature). `etapeDeEtat('ENGAGEMENT')` → `'AGENT'`. Libellé : `'Acte d’engagement à signer'`. Le test « admin ne signe pas » passe parce que la règle de signature n'est pas manuelle.
- [ ] **Step 4 : lancer** `npm test 2>&1 | tail -30` — Expected : tous les tests passent (les anciens aussi ; corriger tout ancien test qui attendait `→ AFFECTE` à l'attribution et le noter en Ruling).
- [ ] **Step 5 : commit** `git commit -am "Workflow : état ENGAGEMENT et retrait du dossier par le RC"`.

### Task 2 : paramètres et texte de l'acte

**Files :**
- Create : `packages/shared/src/acteEngagement.ts` ; export dans `index.ts` (`export * from './acteEngagement';`)
- Modify : `packages/shared/src/parametresImf.ts` (schéma, défauts, `normalizeParametresImf`)
- Test : `packages/shared/test/acteEngagement.test.ts`

**Interfaces :**
- Produces :
  - dans `ParametresImf` : `acteEngagement: { engagements: Array<{ titre: string; texte: string }> /* min 1 */; sanction: string }` ;
  - `DEFAULT_ACTE_ENGAGEMENT` (le texte de la spec, titres : Indépendance, Intégrité, Sincérité, Confidentialité, Conformité, Diligence) ;
  - `type ActeEngagementContexte = { reference: string; clientNom: string; produitLabel: string; montant: number | null; devise: string; agentNom: string; rcNom: string | null; attribueLe: string | null; signeLe: string | null }` ;
  - `genererActeEngagementHtml(ctx: ActeEngagementContexte, params: ParametresImf): string` — `signeLe` null = projet (ligne « Fait à … » sans date, sans « Lu et approuvé ») ;
  - `versionTexteActe(params: ParametresImf): string` — empreinte stable (ex. djb2 hex) du JSON `params.acteEngagement`.

- [ ] **Step 1 : tests qui échouent** :
  - `defaut` : `DEFAULT_PARAMETRES_IMF.acteEngagement.engagements.length === 6`, premier titre `'Indépendance'`, `sanction` commence par `'Je reconnais que tout manquement'`.
  - `normalize` : `normalizeParametresImf({})` contient l'acte par défaut ; `normalizeParametresImf({ acteEngagement: { engagements: [], sanction: '' } })` renvoie l'acte par défaut (liste vide invalide).
  - `html signé` : contient `'ACTE D’ENGAGEMENT DE L’AGENT DE CRÉDIT'`, `'Dossier n° AGR-TEST'`, le nom de l'agent, `'1. '` et `'6. '` (ou une `<ol>` à 6 `<li>`), `params.institution.villeSignature`, `'Lu et approuvé'`.
  - `html projet` : `signeLe: null` → ne contient pas `'Lu et approuvé'`.
  - `échappement` : `clientNom: '<script>'` → le HTML contient `'&lt;script&gt;'` et pas `'<script>'`.
  - `version` : `versionTexteActe` identique pour deux appels, différente si un texte change.
- [ ] **Step 2 : lancer** `npm test 2>&1 | tail -30` — Expected : FAIL (module absent).
- [ ] **Step 3 : implémenter** avec `esc` et `docDate`/`docMontant` de `documentsHtml.ts` (les exporter si besoin). Dans `normalizeParametresImf`, prendre `src.acteEngagement` seulement si `engagements.length >= 1` ; le schéma exige `titre` et `texte` non vides.
- [ ] **Step 4 : lancer** `npm test 2>&1 | tail -30` — Expected : PASS.
- [ ] **Step 5 : commit** `"Shared : texte paramétrable et génération HTML de l'acte d'engagement"`.

### Task 3 : base de données

**Files :**
- Modify : `prisma/schema.prisma` (enum `DossierEtat` + `ENGAGEMENT` après `EN_ATTENTE_ATTRIBUTION_AGENT`, modèle `ActeEngagement`, relations inverses `Dossier.actesEngagement`, `User.actesEngagement`, `User.actesRetires`)
- Create : `prisma/migrations/20261211100000_acte_engagement/migration.sql` (enum + table)
- Create : `prisma/migrations/20261211100100_acte_engagement_donnees/migration.sql` (`UPDATE "Dossier" SET "etat"='ENGAGEMENT' WHERE "etat"='AFFECTE';`) — fichier séparé : PostgreSQL n'autorise pas l'usage d'une valeur d'enum ajoutée dans la même transaction.

**Interfaces :**
- Produces : modèle `ActeEngagement { id String @id @default(cuid()); dossierId; agentId; contenuHtml String; versionTexte String; signeAt DateTime; ip String?; userAgent String?; retireAt DateTime?; retireParId String?; motifRetrait String?; createdAt DateTime @default(now()) }`, `@@index([dossierId])`, `@@index([agentId])`.

- [ ] **Step 1 :** écrire le schéma, puis `npx prisma migrate dev --create-only --name acte_engagement` ; renommer/compléter pour obtenir les deux dossiers ci-dessus.
- [ ] **Step 2 :** `npx prisma migrate dev` — Expected : « All migrations have been successfully applied » ; `npm run db:generate` OK.
- [ ] **Step 3 :** `npm run build -w @imf/shared && npm run build -w @imf/api 2>&1 | tail -30` — Expected : les erreurs de typage éventuelles listent les `Record<DossierEtat, …>` à compléter côté API ; les corriger (libellés/listes) jusqu'à un build vert.
- [ ] **Step 4 : commit** `"Base : état ENGAGEMENT et table ActeEngagement"`.

### Task 4 : API — attribution, lecture et signature de l'acte, blocage

**Files :**
- Create : `apps/api/src/modules/engagement/engagement.module.ts`, `engagement.service.ts`, `engagement.controller.ts` ; importer le module dans `app.module.ts`
- Modify : `apps/api/src/modules/affectation/affectation.service.ts` (transition vers `ENGAGEMENT`, retour `etat: ENGAGEMENT`, listes `EN_COURS_ETATS`/`AGENT_CHARGE_ETATS` + `ENGAGEMENT`), `affectation.controller.ts` (description Swagger)
- Modify : `apps/api/src/modules/terrain/terrain.service.ts` (blocage, `AGENT_ACTIVE_ETATS`, `agentBucket` : `ENGAGEMENT` → `'nouveaux'`)
- Modify : `apps/api/src/modules/dossiers/dossiers.service.ts:250` si le chemin d'écriture agent n'y passe pas par `ensureAgentTerrain`

**Interfaces :**
- Consumes : `genererActeEngagementHtml`, `versionTexteActe` (Task 2) ; `ParametresService` (lecture des paramètres IMF, existant) ; `WorkflowService.transitionTx`.
- Produces :
  - `GET /agent/dossiers/:id/engagement` (AGENT) → `{ etat: DossierEtat; aSigner: boolean; html: string; acte: { signeAt: string } | null }` ;
  - `POST /agent/dossiers/:id/engagement/signer` (AGENT), body `{ motDePasse: string; luEtApprouve: true }` → `{ etat: 'AFFECTE' }` ;
  - `TerrainService.assertAgentPeutTravailler(d: { etat: DossierEtat }): void` — 403 `'Acte d’engagement à signer'` si `etat === ENGAGEMENT`.

- [ ] **Step 1 :** blocage : `ensureAgentTerrain` appelle `assertAgentPeutTravailler` juste après `assertAgentOwns` ; idem dans les deux méthodes qui n'appellent que `assertAgentOwns` (~l. 565 et ~l. 674) et dans toute écriture agent de `dossiers.service.ts` / `documents` qui ne passe pas par `ensureAgentTerrain` (chercher `assertAgentOwns` et `Role.AGENT`). `getOne` (lecture) reste permis.
- [ ] **Step 2 :** `EngagementService.signer` : charge le dossier (client, produit, transitions), vérifie `agentId === user.id` et `etat === ENGAGEMENT` (sinon 409 `'Acte déjà signé'`), `luEtApprouve === true` (sinon 400), `bcrypt.compare(motDePasse, user.passwordHash)` (sinon 403 `'Mot de passe incorrect'`). Une transaction : relire l'état dans la transaction (garde contre le double clic), créer `ActeEngagement` (HTML avec `signeLe = now`), `workflow.transitionTx(tx, user, d, AFFECTE, { comment: 'Acte d’engagement signé' })`, audit `ACTE_ENGAGEMENT_SIGNE` (`{ acteId, versionTexte }`). `ip` / `userAgent` depuis la requête dans le contrôleur. Le RC et la date d'attribution viennent de la dernière transition vers `ENGAGEMENT` (`actorId` → `displayName`).
- [ ] **Step 3 :** `npm run build -w @imf/shared && npm run build -w @imf/api 2>&1 | tail -20` — Expected : build sans erreur.
- [ ] **Step 4 : commit** `"API : signature de l'acte d'engagement et blocage du travail agent"`.

### Task 5 : API — effets du retrait, suggestions, statistiques, trace

**Files :**
- Modify : `apps/api/src/modules/workflow/workflow.service.ts` (`transitionTx`)
- Modify : `apps/api/src/modules/assistant/assistant.service.ts` (~l. 417-465)
- Modify : `apps/api/src/modules/workflow/file-travail.service.ts` (`ACTIFS_AGENT`, `TERRAIN` + `ENGAGEMENT`), `apps/api/src/modules/admin/admin.service.ts:96`
- Modify : le service qui sert `GET /instruction/dossiers/:id` (champ `actesEngagement`)

**Interfaces :**
- Consumes : `peutRetirerDossier` (Task 1).
- Produces : dans la réponse `/instruction/dossiers/:id`, `actesEngagement: Array<{ id: string; agent: { id: string; displayName: string }; signeAt: string; retireAt: string | null; motifRetrait: string | null; contenuHtml: string }>` (ordre chronologique) ; audit `DOSSIER_RETIRE` avec payload `{ agentId, agentName, etatAuRetrait, motif }`.

- [ ] **Step 1 :** dans `transitionTx`, quand `to === EN_ATTENTE_ATTRIBUTION_AGENT && peutRetirerDossier(d.etat)` : `data.agent = { disconnect: true }` ; `tx.acteEngagement.updateMany({ where: { dossierId: d.id, agentId: d.agentId, retireAt: null }, data: { retireAt: now, retireParId: user.id, motifRetrait: motif } })` ; audit `DOSSIER_RETIRE`. Ne toucher ni à `VisiteTerrain`, ni aux pièces, ni au payload. `avisAPreparer` relance déjà `SUGGESTION_AGENTS`.
- [ ] **Step 2 :** suggestions : dans `entreeSuggestion`, exclure des candidats les `agentId` présents dans les audits `DOSSIER_RETIRE` de ce dossier. Charge et délais : remplacer `DossierEtat.AFFECTE` par `ENGAGEMENT` dans les filtres d'état (l. 429, 464) et prendre comme date d'attribution la transition vers `ENGAGEMENT`, à défaut vers `AFFECTE` (l. 436, 451) : `toEtat: { in: [ENGAGEMENT, AFFECTE, RETOUR_AGENT] }`.
- [ ] **Step 3 :** `actesEngagement` ajouté à la réponse d'instruction (include `agent: { select: { id, displayName } }`).
- [ ] **Step 4 :** `npm run build -w @imf/api 2>&1 | tail -20` — Expected : OK ; `grep -rn "DossierEtat.AFFECTE\|'AFFECTE'" apps/api/src` ne montre plus que des usages volontaires (transition de signature, ouverture terrain, listes qui contiennent aussi `ENGAGEMENT`).
- [ ] **Step 5 : commit** `"API : retrait du dossier à l'agent (travail conservé, trace) et exclusion des suggestions"`.

### Task 6 : Web — écran de signature de l'agent

**Files :**
- Create : `apps/web/components/dashboard/ActeEngagementSignature.tsx`
- Modify : `apps/web/components/dashboard/AgentDossierPanel.tsx` (si `data.etat === 'ENGAGEMENT'`, rendre uniquement `<ActeEngagementSignature id={id} onSigne={reload} />` à la place du panneau de travail)
- Modify : listes/onglets agent qui filtrent sur `'AFFECTE'` (`AgentDashboard`, `AgentDossierPanel:139,448`) pour inclure `'ENGAGEMENT'` dans « Nouveaux »

**Interfaces :**
- Consumes : `GET/POST /agent/dossiers/:id/engagement[/signer]` (Task 4).
- Produces : `ActeEngagementSignature({ id, onSigne }: { id: string; onSigne: () => void })`.

- [ ] **Step 1 :** composant : affiche le HTML de l'acte (rendu serveur, échappé) dans un cadre lisible, case « Lu et approuvé », champ mot de passe, bouton « Signer l’acte d’engagement » désactivé tant que la case n'est pas cochée et le mot de passe vide ou pendant l'envoi ; message d'erreur de l'API affiché ; texte d'aide : « Si vous ne pouvez pas prendre ce dossier, contactez le responsable crédit. » Styles existants uniquement.
- [ ] **Step 2 :** `npm run build -w @imf/web 2>&1 | tail -20` — Expected : build OK.
- [ ] **Step 3 : commit** `"Web : signature de l'acte d'engagement par l'agent"`.

### Task 7 : Web — trace côté RC, paramètres, dates d'attribution

**Files :**
- Create : `apps/web/components/poste/ActesEngagement.tsx` (liste des agents successifs : nom, signé le, retiré le + motif ; bouton « Voir l’acte » qui déplie le `contenuHtml`)
- Modify : `apps/web/lib/poste.ts` (`DossierPoste.actesEngagement`) ; `DossierWorkspace.tsx` (afficher `ActesEngagement` dans l'onglet parcours, sous `ParcoursChronologie`)
- Modify : `apps/web/components/dashboard/AdminParametres.tsx` (section « Acte d’engagement » : liste éditable titre/texte, ajout/suppression, champ sanction)
- Modify : `DossierDetailView.tsx:884`, `ReceptionDetail.tsx:185`, `apps/mobile/src/screens/DetailScreen.tsx:227` : date d'attribution = transition vers `'ENGAGEMENT'`, à défaut `'AFFECTE'`

**Interfaces :**
- Consumes : `actesEngagement` (Task 5), `ParametresImf.acteEngagement` (Task 2).

- [ ] **Step 1 :** implémenter les quatre modifications. Le retrait n'a besoin d'aucun écran : il apparaît dans la `DecisionBar` du RC (règle manuelle, motif obligatoire, nature « retour »).
- [ ] **Step 2 :** `npm run build -w @imf/web 2>&1 | tail -20 && npm run build:web -w @imf/mobile 2>&1 | tail -5` — Expected : OK.
- [ ] **Step 3 : commit** `"Web : actes d'engagement dans le dossier, paramètres de l'acte"`.

### Task 8 : vérification de bout en bout

- [ ] **Step 1 :** `npm test && npm run build -w @imf/api && npm run build -w @imf/web` — Expected : tout vert.
- [ ] **Step 2 :** base locale seedée, API + web lancés. Scénario avec `curl` (jetons via `/auth/login`) puis navigateur :
  1. RC (`r.mukeba@imf.local`) attribue un dossier en attente à Jean-Pierre Mukendi → état `ENGAGEMENT`.
  2. Agent : `PUT /agent/dossiers/:id/checklist` → 403 « Acte d’engagement à signer » (Review Focus 1).
  3. Signature avec mauvais mot de passe → 403 ; avec le bon → `AFFECTE` ; second appel → 409 (Review Focus 4).
  4. Agent saisit check-list et rapport (`DESCENTE`). RC : « Retirer le dossier à l’agent » sans motif → refus ; avec « Agent malade » → `EN_ATTENTE_ATTRIBUTION_AGENT`.
  5. Ancien agent : `GET /agent/dossiers/:id` → 403 (Review Focus 3).
  6. RC attribue à Grace Tshibanda (Jean-Pierre absent des suggestions) → elle signe → check-list et rapport toujours là, `VisiteTerrain.agentId` = Grace (Review Focus 2).
  7. Fiche RC : deux actes listés, le premier avec date et motif de retrait. Dossier soumis : pas d'action de retrait (Review Focus 5).
- [ ] **Step 3 :** noter le résultat dans le ledger.
