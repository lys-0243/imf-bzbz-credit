'use client';

import { releveHtml, type BankingReleve } from '@imf/shared';
import { useEffect, useRef } from 'react';
import { docStyles } from './DocumentKit';
import styles from './piecePreview.module.css';

/**
 * Relevé de compte CBS (instantané du dossier) dans la fenêtre d'aperçu des pièces,
 * avec impression. Le HTML vient de `releveHtml` : toutes les valeurs sont échappées.
 */
export function ReleveCbsApercu({ releve, reference, onClose }: { releve: BankingReleve; reference: string; onClose: () => void }) {
  const fermer = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const html = releveHtml(releve);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    fermer.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, []);

  function imprimer() {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(
      `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Relevé de compte — ${reference.replace(/[<>&]/g, '')}</title></head><body style="max-width:820px;margin:24px auto;font-family:system-ui,sans-serif">${html}</body></html>`,
    );
    w.document.close();
    w.focus();
    w.print();
  }

  const extrait = releve.extraitLe ? new Date(releve.extraitLe).toLocaleString('fr-FR') : '';
  return (
    <div className={styles.root} role="dialog" aria-modal="true" aria-label="Relevé de compte du client">
      <button type="button" className={styles.backdrop} aria-label="Fermer" tabIndex={-1} onClick={onClose} />
      <div className={styles.panel}>
        <header className={styles.header}>
          <div className={styles.titles}>
            <h2 className={styles.title}>Relevé de compte du client</h2>
            <p className={styles.subtitle}>Core banking — extrait le {extrait}</p>
          </div>
          <button type="button" className={styles.download} onClick={imprimer}>
            Imprimer
          </button>
          <button ref={fermer} type="button" className={styles.close} aria-label="Fermer" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className={styles.body}>
          <div className={`${styles.feuille} ${docStyles.docContent}`} dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      </div>
    </div>
  );
}
