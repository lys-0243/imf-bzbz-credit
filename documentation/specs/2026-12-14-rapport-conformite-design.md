# Rapport de risques et conformité — conception

Date : 2026-12-14 · Produit pilote : AGR

## Intention

Après vérification d'un dossier, le département Risques et Conformité de Bisou Bisou établit un **rapport papier** (modèles : `documentation/bzbz/conformité_1.jpeg`, `conformité_2.jpg`, `conformité_3.jpeg`). L'application doit produire ce même rapport, à partir de l'avis de conformité saisi dans le back-office, en s'appuyant sur les **instructions BCC et les manuels internes** (RAG existant) et sur les **paramètres de l'IMF** (grille de taux, caution).

Structure du modèle papier :

1. **Identification du dossier** : client, agent de crédit, analyste, secteur à financer, n° de compte, n° de dossier, montant sollicité, montant proposé, garantie proposée, cycle, taux d'intérêt (dégressif), durée, fréquence de remboursement.
2. **Commentaires** : récit (activité, objet, AML, schéma de garanties, couverture cash en %).
3. **A. Avis** : faiblesses relevées.
4. **B. Recommandations** : actions à mener, souvent conditions préalables au décaissement.
5. **Avis de risque et conformité** : Favorable / Favorable sous réserve / Défavorable.
6. Lieu et date (« Fait à Kinshasa, le … »), nom et signature.

## Objectifs

- Le formulaire `AVIS_CONFORMITE` porte toutes les rubriques du modèle.
- Le bloc d'identification est **calculé** depuis le dossier, jamais ressaisi.
- Des **contrôles chiffrés par règles** (sans IA) s'ajoutent aux constats RAG : taux proposé contre grille, couverture par la caution cash.
- Le copilote propose un premier jet des Commentaires, Faiblesses et Recommandations ; la conformité corrige.
- Un **rapport imprimable** au format Bisou Bisou, consultable comme les autres documents du dossier.

## Non-objectifs

- **Les réserves restent du texte** : aucun suivi, aucune case à cocher, aucun blocage du décaissement. À revoir après la décision de la Direction à la démo.
- Pas de signature électronique ni dessinée : nom du signataire et zone de signature vide à l'impression.
- Pas de nouvel état dans la machine ; seules les conditions des deux transitions de `CONFORMITE` changent.

## Anti-objectifs

- L'IA ne conclut pas : l'avis final est choisi par l'agent de conformité ; l'accord/désaccord avec l'IA reste tracé.
- Le code doit fonctionner sans `ANTHROPIC_API_KEY` (contrôles par règles + constats par règles).
- Perdre les avis déjà saisis (anciens `CONFORME` / `NON_CONFORME`) serait un échec.

## Approches considérées

- **1. Enrichir l'avis de conformité existant** — **retenue par l'utilisateur** : réutilise constats, citations des manuels et copilote ; le formulaire change de forme, les anciens avis sont convertis à la lecture.
- 2. Rapport imprimable seul, généré depuis les constats actuels : rapide, mais sans recommandations ni avis « sous réserve ».
- 3. Nouveau formulaire séparé : deux écrans pour le même travail.

## Conception

### Données (`packages/shared/src/rapportAnalyse.ts`)

`AvisConformiteData` devient :

| champ | type | note |
|---|---|---|
| `avis` | `'' \| 'FAVORABLE' \| 'FAVORABLE_SOUS_RESERVE' \| 'DEFAVORABLE'` | remplace `decision` |
| `reserve` | texte court | objet de la réserve (« de conformité du taux »), requis si sous réserve |
| `constats` | inchangé | constats RAG + contrôles par règles |
| `commentaires` | texte long | rubrique Commentaires |
| `faiblesses` | liste de textes | A. Avis |
| `recommandations` | liste de textes | B. Recommandations |
| `lieu` | texte | défaut « Kinshasa » |
| `dateAvis` | date | défaut : jour de l'enregistrement |
| `signataire` | texte | défaut : nom de l'agent de conformité titulaire |
| `avisIaId` | inchangé | |

`normalizeAvisConformite` convertit l'ancien format : `decision: 'CONFORME'` → `FAVORABLE`, `NON_CONFORME` → `DEFAVORABLE`, `commentaire` → `commentaires`.

### Identification (shared, calculée)

Nouvelle fonction `identificationConformite(ctx: DossierContexte)` dans `dossierSynthese.ts`, réutilisant `demandeInitiale`, `conditionsPret`, `totauxGaranties` :
client, agent, analyste, secteur (`business.secteur`), n° de compte, n° de dossier (référence du dossier), montant sollicité, montant proposé (CF 2.5), garantie proposée (caution cash + biens CF5.1, libellé court), cycle (n° du cycle : historique + 1), durée, fréquence, taux mensuel.

### Contrôles par règles (shared)

`controlesConformite(ctx)` → constats au format `ConstatConformite`, ajoutés en tête, marqués `origine: 'regle'` :

- **Taux** : taux proposé (CF 2.5) comparé au taux de la grille (`tauxParTranche`, Admin › Paramètres). Supérieur → `NON_CONFORME` (« 5 % proposé, 4 % prévu par la grille : régulariser ou joindre une dérogation DG / Comité »).
- **Couverture caution cash** : montant de la caution / montant proposé, comparé à `conditions.cautionPct`. Inférieur → `NON_CONFORME` ; sinon `CONFORME` avec le pourcentage (ex. 53,38 %).
- **Montant** : montant proposé ≤ montant sollicité, sinon `A_VERIFIER`.

### Copilote (`modules/assistant`)

L'avis IA de l'étape `CONFORMITE` reçoit en plus le bloc d'identification et les contrôles par règles, et renvoie aussi `commentaires`, `faiblesses[]`, `recommandations[]` et un avis suggéré à trois niveaux. Sans clé : premier jet par règles (faiblesses = constats non conformes, recommandations = correctifs types). « Reprendre » remplit les champs vides sans écraser ce que la conformité a écrit. Les données passent par `redact-pii.ts` comme aujourd'hui.

### Circuit (`workflow.ts`)

Pas de nouvel état. L'avis de conformité est consultatif : il éclaire le RC et le comité, il ne bloque pas. Contrôle à la transition (API) :
- `CONFORMITE → EN_ATTENTE_VALIDATION_RC` : **tout avis renseigné** (`FAVORABLE`, `FAVORABLE_SOUS_RESERVE` avec réserve renseignée, ou `DEFAVORABLE`) — **décidé par l'utilisateur**. Un avis défavorable remonte donc au RC, qui tranche.
- `CONFORMITE → RETOUR_ANALYSTE` : reste possible quel que soit l'avis, pour faire corriger le dossier (motif obligatoire, comme aujourd'hui).
- Libellés des actions : « Transmettre l'avis au RC », « Renvoyer à l'analyste pour correction ».
- Côté RC, l'avis (et la réserve éventuelle) est affiché en tête du dossier ; un avis défavorable est signalé visuellement.

### Écran (`apps/web/components/poste/Travail.tsx`, `AvisConformiteEditor`)

Dans l'ordre du papier : identification (lecture seule) → constats (règles puis RAG) → Commentaires → Faiblesses (liste éditable) → Recommandations (liste éditable) → avis (3 choix + réserve) → lieu, date, signataire. Composants et jetons existants (`DESIGN.md`) ; vérifié sur desktop et mobile.

### Document imprimable (`documentsHtml.ts`)

Nouveau document `RAPPORT_CONFORMITE` dans `genererDocumentHtml` : en-tête Bisou Bisou + bandeau « CONTRÔLE DE RISQUES ET CONFORMITÉ », tableau d'identification, Commentaires, A. Avis, B. Recommandations, avis en gras, « Fait à {lieu}, le {date} », cadre Nom et signature. Ajouté aux documents du dossier visibles par Conformité, RC, Direction, Admin.

## Laissé au constructeur

- Libellé exact de la « garantie proposée » (ex. « 1 022 USD + RENAFER »).
- Source du n° de dossier si aucune référence lisible n'existe (sinon laisser vide, comme sur le papier).
- Tests `node --test` dans `packages/shared/test` pour la conversion d'ancien format, les contrôles taux/caution et l'identification.
