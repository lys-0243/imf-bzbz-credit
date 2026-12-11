'use client';

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import styles from './dashboard/dashboard.module.css';
import { useDialogFocus } from '../lib/useDialogFocus';

export type ConfirmOptions = {
  titre: string;
  message?: ReactNode;
  /** Libellé du bouton qui valide. */
  confirmer?: string;
  annuler?: string;
  /** Action destructive : bouton rouge. */
  danger?: boolean;
  /** Simple information : un seul bouton « Fermer ». */
  info?: boolean;
};

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

/** Fenêtre de confirmation au style de l'app, à la place de window.confirm / window.alert. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((o) => {
    resolver.current?.(false);
    setOptions(o);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const fermer = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOptions(null);
  }, []);

  const ref = useDialogFocus(options !== null, () => fermer(false));

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {options ? (
        <div className={styles.avisModalRoot}>
          <button
            type="button"
            className={styles.avisModalBackdrop}
            aria-label="Fermer"
            data-dialog-backdrop
            tabIndex={-1}
            onClick={() => fermer(false)}
          />
          <div
            ref={ref}
            className={styles.avisModalPanel}
            role={options.info ? 'dialog' : 'alertdialog'}
            aria-modal="true"
            aria-labelledby="confirm-titre"
            aria-describedby={options.message ? 'confirm-message' : undefined}
          >
            <h2 id="confirm-titre" className={styles.avisModalTitle}>
              {options.titre}
            </h2>
            {options.message ? (
              <div id="confirm-message" className={styles.avisModalHint}>
                {options.message}
              </div>
            ) : null}
            <div className={styles.avisModalActions}>
              {options.info ? (
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  onClick={() => fermer(true)}
                  data-autofocus
                >
                  {options.confirmer ?? 'Fermer'}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={() => fermer(false)}
                    data-autofocus
                  >
                    {options.annuler ?? 'Annuler'}
                  </button>
                  <button
                    type="button"
                    className={`${styles.btn} ${options.danger ? styles.btnDanger : styles.btnPrimary}`}
                    onClick={() => fermer(true)}
                  >
                    {options.confirmer ?? 'Confirmer'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm doit être utilisé dans ConfirmProvider');
  return ctx;
}
