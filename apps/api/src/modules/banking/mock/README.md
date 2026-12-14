# Mock core banking (jetable)

Ce dossier contient le faux core banking utilisé tant que l’IMF n’a pas fourni l’accès CBS.

## Suppression en fin de développement

1. Supprimer entièrement `apps/api/src/modules/banking/mock/`
2. Implémenter `RealCoreBankingService` (HTTP vers le CBS) et l’enregistrer dans `banking.module.ts`
3. Mettre `CORE_BANKING_PROVIDER=real` dans l’env
4. **Conserver** : `core-banking.port.ts`, `banking.controller.ts`, types `@imf/shared` (`BankingLookupResult`, etc.), appels `lookup` / `notifyDecision`

Ne pas coupler la logique métier au contenu de ce dossier.

## Comptes de démonstration

Chaque entrée de `mock-clients.json` est un compte ; `cas` décrit le profil. Une entrée peut fixer ses `mouvements` (relevé réel au lieu du relevé généré) et, par crédit, `typeTableau`, `encours` et `echeancier`.

- `1002003011` — KABONGO BIKEBELA Annie : crédit dégressif BBA01DMD2026051U00195 de 22 000 USD sur 18 mois (débloqué le 10/11/2026), encours 30 023,45 USD, tableau d'amortissement repris du tableau papier de l'IMF.
