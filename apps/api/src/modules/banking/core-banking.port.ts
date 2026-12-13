import type {
  BankingDecisionNotify,
  BankingReleve,
  BankingLookupResult,
  BankingNotifyResult,
} from '@imf/shared';

/** Contrat durable — survivra à la suppression du mock. */
export interface CoreBankingPort {
  lookupByAccount(input: {
    numeroCompte: string;
    produitCode: string;
  }): Promise<BankingLookupResult>;

  notifyDecision(input: BankingDecisionNotify): Promise<BankingNotifyResult>;

  /** Relevé de compte sur la période (dates ISO AAAA-MM-JJ) ; null si le compte est inconnu. */
  releveCompte(input: { numeroCompte: string; du: string; au: string }): Promise<BankingReleve | null>;
}

export const CORE_BANKING = Symbol('CORE_BANKING');
