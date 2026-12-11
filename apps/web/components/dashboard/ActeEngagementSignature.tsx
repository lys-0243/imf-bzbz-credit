'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiFetch } from '../../lib/api';
import { docStyles } from '../documents/DocumentKit';
import { dashStyles as styles } from './DashboardShell';
import { PageError, PageLoading, PageStateBlock } from './PageState';

type ActeVue = {
  etat: string;
  aSigner: boolean;
  html: string;
  acte: { signeAt: string } | null;
};

/**
 * Acte d'engagement à signer avant tout travail sur un dossier attribué.
 * L'agent ne peut qu'accepter ; s'il ne peut pas prendre le dossier, le RC le lui retire.
 */
export function ActeEngagementSignature({ id, onSigne }: { id: string; onSigne: () => void }) {
  const [vue, setVue] = useState<ActeVue | null>(null);
  const [erreurChargement, setErreurChargement] = useState<string | null>(null);
  const [luEtApprouve, setLuEtApprouve] = useState(false);
  const [motDePasse, setMotDePasse] = useState('');
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setErreurChargement(null);
    try {
      setVue(await apiFetch<ActeVue>(`/agent/dossiers/${id}/engagement`));
    } catch (e) {
      setErreurChargement(e instanceof ApiError ? e.message : 'Erreur de chargement');
    }
  }, [id]);

  useEffect(() => {
    void charger();
  }, [charger]);

  async function signer(e: React.FormEvent) {
    e.preventDefault();
    if (!luEtApprouve || !motDePasse || busy) return;
    setBusy(true);
    setErreur(null);
    try {
      await apiFetch(`/agent/dossiers/${id}/engagement/signer`, {
        method: 'POST',
        body: JSON.stringify({ motDePasse, luEtApprouve: true }),
      });
      setMotDePasse('');
      onSigne();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Signature impossible');
    } finally {
      setBusy(false);
    }
  }

  if (erreurChargement) {
    return (
      <PageStateBlock>
        <PageError title="Impossible de charger l’acte d’engagement" message={erreurChargement} onRetry={() => void charger()} />
      </PageStateBlock>
    );
  }
  if (!vue) {
    return (
      <PageStateBlock>
        <PageLoading title="Chargement de l’acte d’engagement" detail="Préparation du document à signer…" />
      </PageStateBlock>
    );
  }

  return (
    <div className={styles.descentePane}>
      <div className={styles.detailTableBlock}>
        <h3 className={styles.detailTableTitle}>Acte d’engagement à signer</h3>
        <p className={styles.descenteCardHint}>
          Ce dossier vous a été attribué. Lisez l’acte puis signez-le pour accéder au dossier : aucune saisie n’est
          possible avant la signature. Si vous ne pouvez pas prendre ce dossier, contactez le responsable crédit.
        </p>
      </div>
      <article className={styles.detailTableBlock}>
        {/* HTML produit par le serveur, valeurs échappées (genererActeEngagementHtml). */}
        <div className={docStyles.docContent} dangerouslySetInnerHTML={{ __html: vue.html }} />
      </article>
      {vue.aSigner ? (
        <form className={styles.detailTableBlock} onSubmit={signer}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={luEtApprouve} onChange={(e) => setLuEtApprouve(e.target.checked)} />
            <span>Lu et approuvé</span>
          </label>
          <div className={styles.adminField}>
            <label htmlFor="acte-mdp" className={styles.adminFieldVisibleLabel}>
              Confirmez avec votre mot de passe
            </label>
            <input
              id="acte-mdp"
              type="password"
              autoComplete="current-password"
              value={motDePasse}
              onChange={(e) => setMotDePasse(e.target.value)}
            />
          </div>
          {erreur ? <p className={styles.msgErr}>{erreur}</p> : null}
          <div className={styles.descenteFooterActions}>
            <button
              type="submit"
              className={`${styles.btn} ${styles.btnPrimary}`}
              disabled={!luEtApprouve || !motDePasse || busy}
            >
              {busy ? 'Signature…' : 'Signer l’acte d’engagement'}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
