# Rapport de risques et conformité — plan de mise en œuvre

> **Pour les agents :** sous-compétence requise : superpowers:subagent-driven-development (recommandé) ou superpowers:executing-plans, tâche par tâche. Les étapes utilisent des cases `- [ ]`.

**Objectif :** l'avis de conformité suit le modèle papier Bisou Bisou (identification, commentaires, faiblesses, recommandations, avis à trois niveaux, signature) et devient un rapport imprimable.

**Architecture :** la logique (format de l'avis, identification, contrôles chiffrés, premier jet par règles, conditions de transmission) vit dans `packages/shared/src/rapportConformite.ts` et `rapportAnalyse.ts`, testée par `node --test`. L'API s'en sert pour la transition et l'avis IA ; le web pour l'éditeur et le document imprimable.

**Stack :** TypeScript, NestJS, Next.js, zod, `node:test`.

**Spec :** `documentation/specs/2026-12-14-rapport-conformite-design.md`

## Contraintes globales

- Code, identifiants, commentaires, libellés : en français.
- Les réserves restent du texte : aucun suivi ni blocage du décaissement.
- Pas de nouvel état ; seules changent les conditions de `CONFORMITE → EN_ATTENTE_VALIDATION_RC`.
- Le code fonctionne sans `ANTHROPIC_API_KEY`. L'IA ne conclut pas.
- Toute donnée envoyée au LLM passe par `redact-pii.ts` / `masquerIdentite`.
- `@imf/shared` : `npm run build -w @imf/shared` avant tout test ou usage par l'API (les tests importent `../dist/index.js`).
- UI : lire `DESIGN.md`, réutiliser les classes existantes (`s.card`, `s.field`, `s.chip…`, `docStyles`), aucune nouvelle couleur ni police.

## Écart assumé avec la spec

La spec place le document dans `documentsHtml.ts`. Ce fichier ne sert qu'aux contrats **éditables** après décision. Le rapport suit plutôt le modèle des documents en lecture seule (`PvComite`, `MemoPca`) : un composant React dans `apps/web/components/documents/Documents.tsx`, servi par `/documents/[id]/rapport-conformite`.

## Points d'attention en revue

1. **Ancien avis** `{decision: 'CONFORME', commentaire: '…'}` en base : il doit s'ouvrir, s'imprimer et se transmettre sans perte (→ Tâche 1).
2. **Dossier sans analyse CF2** (`analyse: null`) ou **sans taux** : l'identification affiche « — » et le contrôle de taux devient `A_VERIFIER`, sans planter (→ Tâche 2).
3. **Taux saisi en « 5 » ou en « 0,05 »** : ces deux écritures doivent donner le même contrôle (→ Tâche 2, `resolveTauxPeriodique`).
4. **« Favorable » alors qu'un constat reste « Non conforme »** : la transmission est refusée, avec un message qui oriente vers « sous réserve » ou « défavorable » (→ Tâche 3).
5. **« Reprendre » le premier jet** alors que la conformité a déjà écrit : ses textes ne doivent pas être écrasés (→ Tâche 4, `fusionnerPremierJet`).

---

### Tâche 1 : nouveau format de l'avis de conformité (shared)

**Fichiers :**
- Modifier : `packages/shared/src/rapportAnalyse.ts` (bloc « Avis de conformité », l. 63-118)
- Créer : `packages/shared/test/rapportConformite.test.ts`

**Interfaces :**
- Produit :
  ```ts
  export const AVIS_CONFORMITE = ['', 'FAVORABLE', 'FAVORABLE_SOUS_RESERVE', 'DEFAVORABLE'] as const;
  export type AvisConformite = (typeof AVIS_CONFORMITE)[number];
  export const AVIS_CONFORMITE_LABELS: Record<Exclude<AvisConformite, ''>, string>;
  // 'Favorable' | 'Favorable sous réserve' | 'Défavorable'
  export type ConstatConformite = { …existant…; origine: 'regle' | 'manuel' };
  export type AvisConformiteData = {
    avis: AvisConformite; reserve: string; constats: ConstatConformite[];
    commentaires: string; faiblesses: string[]; recommandations: string[];
    lieu: string; dateAvis: string; signataire: string; avisIaId: string;
  };
  ```
  `emptyAvisConformite()` : `lieu: 'Kinshasa'`, le reste vide. `normalizeAvisConformite(raw)` accepte les deux formats.
- Supprimés : `DECISIONS_CONFORMITE`, `DecisionConformite`. Il faut corriger leurs usages, que le compilateur signalera : `Travail.tsx`, `SyntheseDecision.tsx`, `workflow.service.ts` et `assistant.service.ts`. Les vrais changements de ces fichiers arrivent aux tâches 3, 5 et 6 ; ici, seulement de quoi compiler.

- [ ] **Étape 1 : tests qui échouent** (`describe('Avis de conformité — format')`)
  - `normalizeAvisConformite({ decision: 'CONFORME', commentaire: 'RAS', constats: [] })` → `avis === 'FAVORABLE'`, `commentaires === 'RAS'`, `lieu === 'Kinshasa'`.
  - `{ decision: 'NON_CONFORME' }` → `avis === 'DEFAVORABLE'`.
  - `{ avis: 'FAVORABLE_SOUS_RESERVE', reserve: 'de conformité du taux', faiblesses: ['a', '', 'b'] }` → `faiblesses` vaut `['a', 'b']` (lignes vides retirées), réserve conservée.
  - Un constat sans `origine` → `origine === 'manuel'`.
- [ ] **Étape 2 :** `npm run build -w @imf/shared && node --test packages/shared/test/rapportConformite.test.ts` → ÉCHEC.
- [ ] **Étape 3 :** implémenter. Limites : `reserve` 300, `commentaires` 6000, chaque faiblesse ou recommandation 1000, 20 au plus par liste, `signataire` 200, `dateAvis` 40.
- [ ] **Étape 4 :** même commande → SUCCÈS ; `npm test` → SUCCÈS ; `npm run build -w @imf/api` et `npm run build -w @imf/web` compilent.
- [ ] **Étape 5 : commit** `Shared : avis de conformité au format du rapport Risques et Conformité`

### Tâche 2 : identification et contrôles chiffrés (shared)

**Fichiers :**
- Créer : `packages/shared/src/rapportConformite.ts` (+ `export * from './rapportConformite'` dans `index.ts`)
- Modifier : `packages/shared/src/dossierSynthese.ts` : `DossierContexte` reçoit `analyste?: { displayName: string } | null` et `conformite?: { displayName: string } | null`.
- Test : `packages/shared/test/rapportConformite.test.ts`

**Interfaces :**
- Consomme : `demandeInitiale`, `identiteDemandeur`, `computeCf5Totaux`, `resolveTauxPeriodique`, `tauxParTranche`.
- Produit :
  ```ts
  export type IdentificationConformite = {
    client: string; agent: string; analyste: string; secteur: string;
    numeroCompte: string; numeroDossier: string; devise: string;
    montantSollicite: number | null; montantPropose: number | null;
    cautionCash: number | null; garantieProposee: string;
    cycle: number | null; dureeMois: number | null;
    frequence: string; tauxMensuel: number | null;
  };
  export function identificationConformite(ctx: DossierContexte): IdentificationConformite;
  export function controlesConformite(ctx: DossierContexte): ConstatConformite[]; // origine 'regle'
  ```
- Valeurs :
  - `montantPropose` = `analyse.cf25.montantPropose`, sinon `null` ; `dureeMois` = `cf25.echeanceMois`, sinon la durée de la demande.
  - `tauxMensuel` = `resolveTauxPeriodique(cf25.tauxPeriodique)`.
  - `cautionCash` = `computeCf5Totaux(CF5_1_DEMANDEUR, { montantPropose, cautionPct }).parType.CDTG` (`null` si 0).
  - `garantieProposee` = « {cautionCash} {devise} » + « + biens en gage » s'il existe d'autres biens.
  - `cycle` = `nouveauClient === true ? 1 : HISTORIQUE.cycles.length + 1`.
  - `frequence` = `'Mensuel'`.
  - `numeroDossier` = `ctx.reference`.
- Contrôles, dans cet ordre, avec `references: 'Paramètres IMF — grille de taux'` (taux), `'Paramètres IMF — conditions (caution)'` (caution) et `'Demande de crédit'` (montant) :
  1. **Taux** : `tauxPlafond = tauxParTranche(montantPropose, parametres.grilleTaux)`. Si `taux > tauxPlafond + 1e-9` → `NON_CONFORME`, exigence « Taux d'intérêt conforme à la grille », commentaire « Taux proposé 5 % mensuel, grille 4 % : ramener au plafond ou joindre une dérogation de la Direction générale / Comité de crédit. » Si l'un des deux est absent → `A_VERIFIER`. Sinon → `CONFORME`.
  2. **Caution** : couverture = `cautionCash / montantPropose`. Si elle est inférieure à `conditions.cautionPct` → `NON_CONFORME`, sinon `CONFORME`. Commentaire avec le pourcentage au format français à 2 décimales (« 53,38 % »). Montant ou caution absent → `A_VERIFIER`.
  3. **Montant** : si `montantPropose > montantSollicite` → `A_VERIFIER`, sinon `CONFORME`. Si l'un des deux manque, pas de constat.
- Les `id` des constats sont stables : `regle-taux`, `regle-caution`, `regle-montant`.

- [ ] **Étape 1 : tests qui échouent.** Contexte de test copié de `formulaires.test.ts` `contexte()`, avec `analyse.cf25` surchargé :
  - Cas papier n° 3 : `montantPropose '1700'`, `tauxPeriodique '5'`, une ligne CF5.1 `{ type: 'CDTG', valeurMarchande: '907.55' }`, et une grille `[{ min: 0, max: 5000, tauxMensuel: 0.04 }]`. Résultat attendu : `regle-taux` est `NON_CONFORME` ; `regle-caution` est `CONFORME` avec un commentaire qui contient « 53,38 % » ; `identificationConformite(ctx).cautionCash ≈ 907.55`.
  - `tauxPeriodique '0.05'` donne le même statut que `'5'`.
  - `analyse: null` : l'identification sort sans erreur avec `montantPropose === null` ; `regle-taux` est `A_VERIFIER`.
  - `nouveauClient: true` → `cycle === 1`.
- [ ] **Étape 2 :** build + `node --test packages/shared/test/rapportConformite.test.ts` → ÉCHEC.
- [ ] **Étape 3 :** implémenter.
- [ ] **Étape 4 :** même commande → SUCCÈS ; `npm test` → SUCCÈS.
- [ ] **Étape 5 : commit** `Shared : identification et contrôles chiffrés du rapport de conformité`

### Tâche 3 : conditions de transmission au RC (shared + API + workflow)

**Fichiers :**
- Modifier : `packages/shared/src/rapportConformite.ts`, `packages/shared/src/workflow.ts:101-102` (libellés), `apps/api/src/modules/workflow/workflow.service.ts:326-350` (`preconditionConformite`)
- Test : `packages/shared/test/rapportConformite.test.ts`, `packages/shared/test/workflow.test.ts`

**Interfaces :**
- Produit :
  ```ts
  /** null si l'avis peut être transmis au RC, sinon le message d'erreur. */
  export function blocageTransmissionConformite(a: AvisConformiteData): string | null;
  /** Écart avec l'IA : null si pas d'avis IA. */
  export function avisConformiteDiverge(verdictIa: 'CONFORME' | 'NON_CONFORME' | 'A_VERIFIER' | null, avis: AvisConformite): boolean | null;
  ```
- Règles de `blocageTransmissionConformite` :
  - avis vide → « Choisissez l'avis de risque et conformité avant de transmettre au RC » ;
  - `FAVORABLE_SOUS_RESERVE` sans réserve → « Précisez la réserve » ;
  - `FAVORABLE` avec au moins un constat `NON_CONFORME` → « {n} constat(s) non conforme(s) : choisissez « Favorable sous réserve » ou « Défavorable » » ;
  - `DEFAVORABLE` → transmission autorisée.
- `avisConformiteDiverge` : vrai si l'avis est `FAVORABLE` et le verdict IA différent de `CONFORME`, ou si l'avis est `DEFAVORABLE` et le verdict IA `CONFORME`. Faux dans les autres cas.
- Libellés : `CONFORMITE → EN_ATTENTE_VALIDATION_RC` devient « Transmettre l'avis au RC » ; `CONFORMITE → RETOUR_ANALYSTE` devient « Renvoyer à l'analyste pour correction ».
- API : `preconditionConformite` lève `BadRequestException(blocage)` quand il y a un blocage. Elle garde `exigerJustification(divergent, motif || avisHumain.commentaires, …)` et enregistre la recommandation : `FAVORABLE` → `ACCORD`, `FAVORABLE_SOUS_RESERVE` → `ACCORD_CONDITIONNEL`, `DEFAVORABLE` → `REFUS`. Vérifier les noms exacts de `PronosticRecommandation` avant d'écrire.

- [ ] **Étape 1 : tests qui échouent** : les trois blocages, `DEFAVORABLE` autorisé, deux cas de divergence. Dans `workflow.test.ts`, `actionsDisponibles` pour `CONFORMITE` / `CONFORMITE` (rôle) contient « Transmettre l'avis au RC ».
- [ ] **Étape 2 :** build + `node --test packages/shared/test/rapportConformite.test.ts packages/shared/test/workflow.test.ts` → ÉCHEC.
- [ ] **Étape 3 :** implémenter shared puis API.
- [ ] **Étape 4 :** tests → SUCCÈS ; `npm run build -w @imf/api` compile.
- [ ] **Étape 5 : commit** `Conformité : tout avis renseigné peut être transmis au RC`

### Tâche 4 : premier jet du rapport (shared + copilote API)

**Fichiers :**
- Modifier : `packages/shared/src/rapportConformite.ts`, `packages/shared/src/assistant.ts` (`conformiteIaSchema`, `AvisConformiteIa`), `apps/api/src/modules/assistant/prompts.ts` (`PROMPT_CONFORMITE`), `apps/api/src/modules/assistant/assistant.service.ts` (`entreeConformite` ~l. 800, `conformite` ~l. 865)
- Test : `packages/shared/test/rapportConformite.test.ts`, `packages/shared/test/assistant.test.ts`

**Interfaces :**
- Produit :
  ```ts
  export type PremierJetConformite = { commentaires: string; faiblesses: string[]; recommandations: string[]; avisSuggere: Exclude<AvisConformite, ''> };
  /** Repli sans IA. */
  export function premierJetParRegles(constats: ConstatConformite[]): PremierJetConformite;
  /** Remplit seulement les champs vides de l'avis humain. */
  export function fusionnerPremierJet(a: AvisConformiteData, jet: PremierJetConformite): AvisConformiteData;
  ```
- Règles de `premierJetParRegles` :
  - `faiblesses` = l'exigence et le commentaire de chaque constat `NON_CONFORME` ;
  - `recommandations` = une ligne par faiblesse, « Régulariser : {exigence} » ;
  - `avisSuggere` = `FAVORABLE` si rien n'est non conforme, `FAVORABLE_SOUS_RESERVE` sinon ;
  - `commentaires` = ''.
- `fusionnerPremierJet` ne touche jamais l'`avis` choisi par l'humain : `avisSuggere` reste une simple suggestion affichée.
- Schéma `conformiteIaSchema` : ajout de `commentaires: texte(3000).default('')`, `faiblesses: liste(10)`, `recommandations: liste(10)` et `avisSuggere: z.enum([...]).catch('FAVORABLE_SOUS_RESERVE')`. Un ancien avis IA stocké sans ces champs doit toujours se lire.
- Entrée IA : ajouter `identification` (sans `client`, `agent`, `analyste` ni `numeroCompte`) et `controles: controlesConformite(ctx)`. Il faut construire un `DossierContexte` dans `entreeConformite` : réutiliser le chargement de `documents-edites.service.ts#contexte` ou le factoriser.
- Prompt : ajouter les rubriques du rapport (Commentaires narratifs, A. Avis = faiblesses, B. Recommandations formulées comme conditions préalables au décaissement) et le JSON étendu. Les contrôles chiffrés sont des faits : l'IA ne les contredit pas.
- Repli sans IA, ou sans manuels : `contenu` reçoit aussi `premierJetParRegles([...controles, ...constats])`.

- [ ] **Étape 1 : tests qui échouent.**
  - `premierJetParRegles` sur le cas taux 5 % : une faiblesse, une recommandation, `avisSuggere === 'FAVORABLE_SOUS_RESERVE'`.
  - `fusionnerPremierJet` sur un avis où `commentaires` vaut 'écrit' : la valeur 'écrit' est conservée et les faiblesses vides sont remplies.
  - `conformiteIaSchema.parse` d'un JSON à l'ancien format : `faiblesses` vaut `[]`.
- [ ] **Étape 2 :** build + `node --test …rapportConformite.test.ts …assistant.test.ts` → ÉCHEC.
- [ ] **Étape 3 :** implémenter shared puis API.
- [ ] **Étape 4 :** tests → SUCCÈS ; `npm run build -w @imf/api` compile.
- [ ] **Étape 5 : commit** `Copilote conformité : premier jet du rapport et contrôles chiffrés`

### Tâche 5 : éditeur de l'avis (web)

**Fichiers :**
- Modifier : `apps/web/components/poste/Travail.tsx` (`AvisConformiteEditor`, l. 558-680), `apps/web/components/poste/brouillon.tsx` (le champ `constats` du brouillon devient `conformite: { constats; jet: PremierJetConformite | null } | null`), `apps/web/components/poste/Copilote.tsx` (~l. 374, « Reprendre » envoie constats et premier jet), `apps/web/components/poste/SyntheseDecision.tsx` (~l. 113)

**Interfaces :**
- Consomme : `identificationConformite`, `controlesConformite`, `fusionnerPremierJet`, `blocageTransmissionConformite`, `AVIS_CONFORMITE_LABELS` (tâches 1 à 4). Le `DossierContexte` s'obtient comme dans `FichesPanel` (`ctx` du contexte des fiches) ; s'il n'est pas accessible depuis `Travail.tsx`, le construire comme `/documents/[id]/[doc]/page.tsx`.

Ordre de l'écran, comme sur le papier :
1. « Identification du dossier » : tableau en lecture seule.
2. Constats : règles d'abord (puce « Contrôle automatique »), puis manuels.
3. Commentaires (textarea).
4. A. Avis — faiblesses (liste éditable, ajout et suppression).
5. B. Recommandations (même composant).
6. Avis : 3 boutons radio, avec le champ « Réserve » visible seulement si l'avis est sous réserve. La suggestion IA est affichée à côté (« Le copilote suggère : … »).
7. Lieu, date, signataire : le signataire vaut par défaut le `displayName` de l'utilisateur connecté.

Fonctionnement :
- Le message de `blocageTransmissionConformite` s'affiche sous l'avis à la place de l'actuel `errorText`.
- Un lien « Imprimer le rapport » ouvre `/documents/{id}/rapport-conformite`.
- Les constats `regle` sont recalculés à l'ouverture et remplacent ceux enregistrés (même `id`). Le commentaire saisi par l'humain est conservé.
- `SyntheseDecision` : chip « Avis conformité : {libellé} » en tête, rouge si défavorable, ambre si sous réserve, verte si favorable, avec la réserve affichée.

- [ ] **Étape 1 :** implémenter ; `npm run build -w @imf/web` compile.
- [ ] **Étape 2 : vérification visuelle.** Lancer `npm run dev:api` et `npm run dev:web`, se connecter avec un compte conformité du seed sur un dossier en `CONFORMITE`. Saisir un avis « sous réserve » sans réserve : le message de blocage apparaît. Renseigner la réserve et transmettre : le dossier passe au RC, et la chip est ambre côté RC. Prendre des captures en desktop et en mobile (375 px).
- [ ] **Étape 3 : commit** `Web : avis de conformité au format du rapport papier`

### Tâche 6 : rapport imprimable (web)

**Fichiers :**
- Modifier : `apps/web/components/documents/Documents.tsx` (nouveau `RapportConformite`), `apps/web/components/dashboard/fiches/DocumentsFiche.tsx` (`{ key: 'rapport-conformite', label: 'Rapport de risques et conformité', feuille: 'Conformité', apresDecision: false }`), `apps/web/app/documents/[id]/[doc]/page.tsx` (entrée dans `contenu` ; `analyste` et `conformite` repris de `d.titulaires` dans le `DossierContexte`)

Mise en page, avec `DocHeader`, `styles.title`, `styles.table`, `styles.subtitle`, `P` :
- titre « CONTRÔLE DE RISQUES ET CONFORMITÉ » ;
- tableau « Identification du dossier », avec les mêmes lignes que le papier ; taux affiché « 5 % Dégressif » ;
- « Commentaires » : texte libre, puis « Toutefois, sur le plan de conformité, les faiblesses suivantes ont été relevées : » quand il y a des faiblesses ;
- « A. Avis » en liste numérotée, « B. Recommandations » en liste numérotée ;
- en gras : « Avis de risque et conformité : Favorable » / « Favorable sous réserve {réserve} » / « Défavorable » ;
- « Fait à {lieu}, le {dateFr(dateAvis)} » ;
- cadre « Nom et signature » avec le signataire.

Un avis vide imprime « … » partout, comme `PvComite`.

- [ ] **Étape 1 :** implémenter ; `npm run build -w @imf/web` compile.
- [ ] **Étape 2 : vérification visuelle.** Ouvrir `/documents/{id}/rapport-conformite` sur le dossier de la tâche 5, comparer avec `documentation/bzbz/conformité_3.jpeg`, puis faire un aperçu d'impression (une page A4 pour un avis court). Captures.
- [ ] **Étape 3 : commit** `Web : rapport de risques et conformité imprimable`

### Tâche 7 : vérification finale

- [ ] `npm test` → tous les tests passent.
- [ ] `npm run build -w @imf/api && npm run build -w @imf/web` → succès.
- [ ] Parcours sans `ANTHROPIC_API_KEY` : l'avis IA de conformité contient un premier jet par règles, et « Reprendre » remplit les faiblesses.
- [ ] Ouvrir un dossier dont l'avis est à l'ancien format (`decision: 'CONFORME'`) : l'avis s'affiche « Favorable » et s'imprime.
