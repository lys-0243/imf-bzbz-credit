'use client';

import { useEffect, useMemo, useState, useRef } from 'react';
import {
  SECTIONS_RESUME,
  SECTION_RESUME_TITRES,
  CERTIFICATION_RESUME,
  nomSignatureCorrespond,
  resumeExecutifHtml,
  type ChiffresResume,
  type EtatResumeExecutif,
  type ResumeExecutifData,
  type SectionResume,
} from '@imf/shared';
import { ApiError, apiFetch, getApiUrl, getToken } from '../../lib/api';
import { useDialogFocus } from '../../lib/useDialogFocus';
import { useConfirm } from '../ConfirmDialog';
import { useToast } from '../Toast';
import { docStyles } from '../documents/DocumentKit';
import { dashStyles as styles } from './DashboardShell';
import { FormBlock, FormRow, TextInput } from './FormKit';

/** Résumé exécutif tel que renvoyé par l'API (crédit AGR). */
export type ResumeExecutifVue = {
  data: ResumeExecutifData | null;
  chiffres: ChiffresResume;
  etat: EtatResumeExecutif;
};

export const ETAT_RESUME_LIBELLES: Record<EtatResumeExecutif, string> = {
  A_REDIGER: 'À rédiger',
  BROUILLON: 'Brouillon',
  SIGNE: 'Signé',
  A_RESIGNER: 'À re-signer',
};

export function BadgeEtatResume({ vue }: { vue: ResumeExecutifVue }) {
  const signeAt = vue.data?.signature?.signeAt;
  const libelle =
    vue.etat === 'SIGNE' && signeAt
      ? `Signé le ${new Date(signeAt).toLocaleDateString('fr-FR')}`
      : ETAT_RESUME_LIBELLES[vue.etat];
  const classe = vue.etat === 'SIGNE' ? styles.badgeOk : vue.etat === 'A_RESIGNER' ? `${styles.badge} ${styles.badgeWarn}` : styles.badge;
  return <span className={classe}>{libelle}</span>;
}

const vide = (): Record<SectionResume, string> =>
  Object.fromEntries(SECTIONS_RESUME.map((k) => [k, ''])) as Record<SectionResume, string>;

/**
 * Éditeur du résumé exécutif AGR : chiffres en lecture seule (repris des fiches),
 * paragraphes rédigés par l'IA et corrigés par l'agent, signature par le nom.
 */
export function ResumeExecutifEditeur<T>({
  id,
  vue,
  nomAttendu,
  canEdit,
  avisDisponible,
  onDossier,
}: {
  id: string;
  vue: ResumeExecutifVue;
  /** Nom complet de l'agent : la signature attendue. */
  nomAttendu: string;
  canEdit: boolean;
  avisDisponible: boolean;
  /** Dossier renvoyé par l'API après chaque action (checklist et état à jour). */
  onDossier: (d: T) => void;
}) {
  const confirm = useConfirm();
  const toast = useToast();
  const [manuel, setManuel] = useState(vue.data?.manuel ?? { codeClient: '', soldeUsd: '', soldeCdf: '' });
  const [sections, setSections] = useState<Record<SectionResume, string>>(vue.data?.sections ?? vide());
  const [busy, setBusy] = useState<null | 'generer' | 'enregistrer'>(null);
  const [signature, setSignature] = useState(false);

  // Le dossier est rechargé par d'autres actions (brouillon, fiches, pièces) : on ne
  // remplace la saisie locale que si elle n'a pas été modifiée, ou si le serveur a
  // une nouvelle rédaction (génération) ou une nouvelle signature.
  const dernier = useRef(vue.data);
  useEffect(() => {
    const avant = dernier.current;
    dernier.current = vue.data;
    if (avant === vue.data) return;
    const nouvelleVersion =
      avant?.genereAt !== vue.data?.genereAt || avant?.signature?.signeAt !== vue.data?.signature?.signeAt;
    const localModifie =
      SECTIONS_RESUME.some((k) => sections[k] !== (avant?.sections[k] ?? '')) ||
      (Object.keys(manuel) as (keyof typeof manuel)[]).some((k) => manuel[k] !== (avant?.manuel[k] ?? ''));
    if (nouvelleVersion || !localModifie) {
      setManuel(vue.data?.manuel ?? { codeClient: '', soldeUsd: '', soldeCdf: '' });
      setSections(vue.data?.sections ?? vide());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vue.data]);

  const modifie = useMemo(() => {
    const d = vue.data;
    if (!d) return SECTIONS_RESUME.some((k) => sections[k].trim()) || Object.values(manuel).some((v) => v.trim());
    return (
      SECTIONS_RESUME.some((k) => sections[k] !== d.sections[k]) ||
      (Object.keys(manuel) as (keyof typeof manuel)[]).some((k) => manuel[k] !== d.manuel[k])
    );
  }, [vue.data, sections, manuel]);

  const apercu = useMemo(
    () => resumeExecutifHtml({ ...(vue.data ?? { version: 1, pronosticId: null, genereAt: null, signature: null }), manuel, sections } as ResumeExecutifData, vue.data?.signature?.chiffres && vue.etat === 'SIGNE' ? vue.data.signature.chiffres : vue.chiffres),
    [vue, manuel, sections],
  );

  async function appeler(action: 'generer' | 'enregistrer') {
    if (action === 'generer' && vue.data && SECTIONS_RESUME.some((k) => vue.data!.sections[k].trim())) {
      const ok = await confirm({
        titre: 'Régénérer le résumé ?',
        message: 'Les six paragraphes seront remplacés par une nouvelle rédaction. Le code client et les soldes sont gardés ; la signature est retirée.',
        confirmer: 'Régénérer',
      });
      if (!ok) return;
    }
    setBusy(action);
    try {
      if (action === 'generer') {
        await apiFetch(`/agent/dossiers/${id}/rapport/generate`, { method: 'POST' });
        onDossier(await apiFetch<T>(`/agent/dossiers/${id}`));
        toast.success('Résumé généré : relisez et corrigez chaque paragraphe avant de signer.');
      } else {
        onDossier(
          await apiFetch<T>(`/agent/dossiers/${id}/resume-executif`, {
            method: 'PUT',
            body: JSON.stringify({ manuel, sections }),
          }),
        );
        toast.success('Résumé enregistré.');
      }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Action impossible');
    } finally {
      setBusy(null);
    }
  }

  const complet = SECTIONS_RESUME.every((k) => sections[k].trim());
  const peutSigner = canEdit && complet && !modifie && vue.etat !== 'SIGNE' && vue.etat !== 'A_REDIGER';

  return (
    <div className={styles.detailTableBlock}>
      <div className={styles.cf2TableHeader}>
        <h3 className={styles.detailTableTitle}>2. Résumé exécutif du crédit</h3>
        <BadgeEtatResume vue={vue} />
      </div>
      <p className={styles.descenteCardHint}>
        {avisDisponible
          ? 'Les chiffres viennent des fiches et de l’avis IA ; l’IA rédige les paragraphes, que vous relisez, corrigez puis signez.'
          : 'Générez d’abord l’avis IA : le résumé s’appuie dessus.'}
        {vue.etat === 'A_RESIGNER' ? ' Le dossier a changé depuis votre signature : relisez et signez de nouveau.' : ''}
      </p>
      <div className={styles.descenteResumeActions}>
        <button
          type="button"
          className={`${styles.btn} ${styles.btnPrimary}`}
          onClick={() => void appeler('generer')}
          disabled={!canEdit || busy !== null || !avisDisponible}
        >
          {busy === 'generer' ? 'Génération en cours…' : vue.data ? 'Régénérer le résumé' : 'Générer le résumé'}
        </button>
        {canEdit ? (
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSecondary}`}
            onClick={() => void appeler('enregistrer')}
            disabled={busy !== null || !modifie}
          >
            {busy === 'enregistrer' ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        ) : null}
        {canEdit ? (
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            onClick={() => setSignature(true)}
            disabled={busy !== null || !peutSigner}
            title={modifie ? 'Enregistrez vos modifications avant de signer' : undefined}
          >
            Signer le résumé
          </button>
        ) : null}
      </div>

      <FormBlock title="En-tête — à compléter (relevé CBS à venir)">
        <FormRow label="Code client">
          <TextInput value={manuel.codeClient} disabled={!canEdit} onChange={(v) => setManuel({ ...manuel, codeClient: v })} />
        </FormRow>
        <FormRow label="Solde en compte USD">
          <TextInput value={manuel.soldeUsd} disabled={!canEdit} onChange={(v) => setManuel({ ...manuel, soldeUsd: v })} placeholder="ex. 233,95" />
        </FormRow>
        <FormRow label="Solde en compte CDF">
          <TextInput value={manuel.soldeCdf} disabled={!canEdit} onChange={(v) => setManuel({ ...manuel, soldeCdf: v })} placeholder="ex. 50 000" />
        </FormRow>
      </FormBlock>

      <div className={styles.detailTableBlock}>
        <h4 className={styles.detailTableTitle}>Paragraphes</h4>
        {SECTIONS_RESUME.map((k) => (
          <div key={k} className={styles.acteModalChamp}>
            <label htmlFor={`resume-${k}`}>{SECTION_RESUME_TITRES[k]}</label>
            <textarea
              id={`resume-${k}`}
              className={styles.opsInlineTextarea}
              value={sections[k]}
              rows={4}
              disabled={!canEdit || busy !== null}
              onChange={(e) => setSections({ ...sections, [k]: e.target.value })}
              placeholder={vue.data ? '' : 'Cliquez sur « Générer le résumé ».'}
            />
          </div>
        ))}
      </div>

      <h4 className={styles.detailTableTitle}>Aperçu</h4>
      {/* HTML produit par resumeExecutifHtml : toutes les valeurs sont échappées. */}
      <div className={docStyles.docContent} dangerouslySetInnerHTML={{ __html: apercu }} />

      {signature ? (
        <FenetreSignature
          id={id}
          nomAttendu={nomAttendu}
          onClose={() => setSignature(false)}
          onSigne={(d: T) => {
            setSignature(false);
            onDossier(d);
            toast.success('Résumé exécutif signé.');
          }}
        />
      ) : null}
    </div>
  );
}

function FenetreSignature<T>({
  id,
  nomAttendu,
  onClose,
  onSigne,
}: {
  id: string;
  nomAttendu: string;
  onClose: () => void;
  onSigne: (d: T) => void;
}) {
  const ref = useDialogFocus(true, onClose);
  const [nom, setNom] = useState('');
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const valide = nomSignatureCorrespond(nom, nomAttendu);

  async function signer(e: React.FormEvent) {
    e.preventDefault();
    if (!valide || busy) return;
    setBusy(true);
    setErreur(null);
    try {
      onSigne(
        await apiFetch<T>(`/agent/dossiers/${id}/resume-executif/signer`, {
          method: 'POST',
          body: JSON.stringify({ nomSignataire: nom }),
        }),
      );
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Signature impossible');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.avisModalRoot}>
      <div className={styles.avisModalBackdrop} onClick={onClose} aria-hidden="true" />
      <div ref={ref} className={styles.avisModalPanel} role="dialog" aria-modal="true" aria-labelledby="resume-signer-titre">
        <h2 id="resume-signer-titre" className={styles.avisModalTitle}>
          Signer le résumé exécutif
        </h2>
        <form onSubmit={signer}>
          <p className={styles.avisModalHint}>{CERTIFICATION_RESUME}</p>
          <div className={styles.acteModalChamp}>
            <label htmlFor="resume-nom">Nom complet (signature)</label>
            <input
              id="resume-nom"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              aria-describedby="resume-nom-aide"
            />
            <p id="resume-nom-aide" className={styles.avisModalHint}>
              Tapez : <strong>{nomAttendu}</strong>
            </p>
          </div>
          {erreur ? <p className={styles.msgErr}>{erreur}</p> : null}
          <div className={styles.avisModalActions}>
            <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={onClose}>
              Annuler
            </button>
            <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={!valide || busy}>
              {busy ? 'Signature…' : 'Signer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/**
 * Résumé exécutif AGR en lecture seule (analyste, conformité, comité, admin) :
 * version signée, avec impression et export Word.
 */
export function ResumeExecutifLecture({ dossierId, reference, vue }: { dossierId: string; reference: string; vue: ResumeExecutifVue }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const signature = vue.data?.signature ?? null;
  const html = vue.data && signature ? resumeExecutifHtml(vue.data, signature.chiffres) : null;

  function imprimer() {
    if (!html) return;
    const w = window.open('', '_blank');
    if (!w) {
      toast.error('Autorisez les fenêtres pour imprimer le résumé.');
      return;
    }
    w.document.write(
      `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Résumé exécutif — ${reference.replace(/[<>&]/g, '')}</title></head><body style="max-width:780px;margin:24px auto;font-family:system-ui,sans-serif">${html}</body></html>`,
    );
    w.document.close();
    w.focus();
    w.print();
  }

  async function exporterWord() {
    setBusy(true);
    try {
      const token = getToken();
      const res = await fetch(`${getApiUrl()}/instruction/dossiers/${dossierId}/resume-executif/docx`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new ApiError(res.status, await res.text());
      const lien = document.createElement('a');
      lien.href = URL.createObjectURL(await res.blob());
      lien.download = `Resume_executif_${reference}.docx`;
      lien.click();
      setTimeout(() => URL.revokeObjectURL(lien.href), 60_000);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Export Word impossible');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.detailTableBlock}>
      <div className={styles.cf2TableHeader}>
        <h3 className={styles.detailTableTitle}>Résumé exécutif du crédit</h3>
        <BadgeEtatResume vue={vue} />
      </div>
      {html ? (
        <>
          <div className={styles.descenteResumeActions}>
            <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={imprimer}>
              Imprimer / PDF
            </button>
            <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={() => void exporterWord()} disabled={busy}>
              {busy ? 'Export…' : 'Exporter en Word (.docx)'}
            </button>
          </div>
          {vue.etat === 'A_RESIGNER' ? (
            <p className={styles.msgErr}>Le dossier a changé depuis la signature : la version ci-dessous est celle signée par l’agent.</p>
          ) : null}
          {/* HTML produit par resumeExecutifHtml : toutes les valeurs sont échappées. */}
          <div className={docStyles.docContent} dangerouslySetInnerHTML={{ __html: html }} />
        </>
      ) : (
        <p className={styles.descenteCardHint}>L’agent n’a pas encore signé le résumé exécutif.</p>
      )}
    </div>
  );
}
