'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { nomSignatureCorrespond } from '@imf/shared';
import { ApiError, apiFetch } from '../../lib/api';
import { useDialogFocus } from '../../lib/useDialogFocus';
import { docStyles } from '../documents/DocumentKit';
import { dashStyles as styles } from './DashboardShell';

type ActeVue = {
  etat: string;
  aSigner: boolean;
  html: string;
  acte: { signeAt: string } | null;
  /** Nom complet du compte : la signature attendue. */
  nomAttendu: string;
};

/** Page de dossier vide, sans aucune donnée : rien du dossier n'est chargé avant la signature. */
function SqueletteDossier() {
  return (
    <div className={styles.acteSquelette} aria-hidden="true">
      <div className={`${styles.acteSqueletteBloc} ${styles.acteSqueletteTitre}`} />
      <div className={styles.acteSqueletteLigne}>
        <div className={styles.acteSqueletteBloc} />
        <div className={styles.acteSqueletteBloc} />
        <div className={styles.acteSqueletteBloc} />
      </div>
      <div className={`${styles.acteSqueletteBloc} ${styles.acteSqueletteGrand}`} />
      <div className={`${styles.acteSqueletteBloc} ${styles.acteSqueletteGrand}`} />
    </div>
  );
}

/**
 * Acte d'engagement à signer avant tout accès à un dossier attribué : fenêtre
 * obligatoire, qui ne se ferme ni par Échap ni par un clic à côté. L'agent
 * signe en tapant son nom complet ; s'il ne peut pas prendre le dossier, le
 * responsable crédit le lui retire.
 */
export function ActeEngagementSignature({ id, onSigne }: { id: string; onSigne: () => void }) {
  const [vue, setVue] = useState<ActeVue | null>(null);
  const [erreurChargement, setErreurChargement] = useState<string | null>(null);
  const [luEtApprouve, setLuEtApprouve] = useState(false);
  const [nom, setNom] = useState('');
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  // Pas de fermeture : sans onClose, Échap n'a pas d'effet.
  const ref = useDialogFocus(true);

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

  const nomValide = vue ? nomSignatureCorrespond(nom, vue.nomAttendu) : false;
  const peutSigner = luEtApprouve && nomValide && !busy;

  async function signer(e: React.FormEvent) {
    e.preventDefault();
    if (!peutSigner) return;
    setBusy(true);
    setErreur(null);
    try {
      await apiFetch(`/agent/dossiers/${id}/engagement/signer`, {
        method: 'POST',
        body: JSON.stringify({ nomSignataire: nom, luEtApprouve: true }),
      });
      onSigne();
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Signature impossible');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SqueletteDossier />
      <div className={`${styles.avisModalRoot} ${styles.acteModalRacine}`}>
        <div className={`${styles.avisModalBackdrop} ${styles.acteModalFond}`} aria-hidden="true" />
        <div
          ref={ref}
          className={`${styles.avisModalPanel} ${styles.acteModalPanel}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="acte-titre"
          aria-describedby="acte-consigne"
        >
          <div className={styles.acteModalEntete}>
            <h2 id="acte-titre" className={styles.avisModalTitle}>
              Acte d’engagement à signer
            </h2>
            <p id="acte-consigne" className={styles.avisModalHint}>
              Ce dossier vous a été attribué. Lisez l’acte puis signez-le de votre nom complet pour accéder au dossier.
              Si vous ne pouvez pas le prendre, contactez le responsable crédit.
            </p>
          </div>

          <div className={styles.acteModalCorps}>
            {erreurChargement ? (
              <p className={styles.msgErr}>
                Impossible de charger l’acte d’engagement : {erreurChargement}{' '}
                <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => void charger()}>
                  Réessayer
                </button>
              </p>
            ) : vue ? (
              /* HTML produit par le serveur, valeurs échappées (genererActeEngagementHtml). */
              <div className={docStyles.docContent} dangerouslySetInnerHTML={{ __html: vue.html }} />
            ) : (
              <p className={styles.avisModalHint}>Préparation de l’acte à signer…</p>
            )}
          </div>

          <form className={styles.acteModalPied} onSubmit={signer}>
            {vue?.aSigner ? (
              <>
                <label className={styles.acteModalCase}>
                  <input type="checkbox" checked={luEtApprouve} onChange={(e) => setLuEtApprouve(e.target.checked)} />
                  <span>Lu et approuvé</span>
                </label>
                <div className={styles.acteModalChamp}>
                  <label htmlFor="acte-nom">Nom complet (signature)</label>
                  <input
                    id="acte-nom"
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    value={nom}
                    onChange={(e) => setNom(e.target.value)}
                    aria-describedby="acte-nom-aide"
                  />
                  <p id="acte-nom-aide" className={styles.avisModalHint}>
                    Tapez : <strong>{vue.nomAttendu}</strong>
                  </p>
                </div>
                {erreur ? <p className={styles.msgErr}>{erreur}</p> : null}
              </>
            ) : null}
            <div className={styles.avisModalActions}>
              <Link href="/agent/dossiers-en-cours" className={`${styles.btn} ${styles.btnSecondary}`}>
                Retour à mes dossiers
              </Link>
              {vue?.aSigner ? (
                <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={!peutSigner}>
                  {busy ? 'Signature…' : 'Signer l’acte d’engagement'}
                </button>
              ) : null}
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
