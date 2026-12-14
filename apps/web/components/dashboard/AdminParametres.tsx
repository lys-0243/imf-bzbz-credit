'use client';

import { useEffect, useState } from 'react';
import {
  DEFAULT_PARAMETRES_IMF,
  ETAPE_WORKFLOW_LABELS,
  ETAPES_WORKFLOW,
  PILIER_SCORE_LABELS,
  PILIERS_SCORE,
  normalizeParametresImf,
  type ParametresImf,
} from '@imf/shared';
import { ApiError, apiFetch } from '../../lib/api';
import { useToast } from '../Toast';
import { dashStyles as styles } from './DashboardShell';
import {
  AddRowButton,
  FormBlock,
  FormRow,
  RemoveRowButton,
  SaveBar,
  TextArea,
  TextInput,
} from './FormKit';
import { PageError, PageLoading, PageStateBlock } from './PageState';

const INSTITUTION: Array<[keyof ParametresImf['institution'], string]> = [
  ['raisonSociale', 'Raison sociale'],
  ['formeJuridique', 'Forme juridique'],
  ['siege', 'Siège social'],
  ['rccm', 'RCCM'],
  ['idNat', 'Identification nationale'],
  ['agrementBcc', 'Agrément BCC'],
  ['representantNom', 'Représentant (contrats)'],
  ['representantFonction', 'Fonction du représentant'],
  ['presidentComiteCredit', 'Président du comité de crédit'],
  ['telephoneReclamations', 'Téléphone réclamations'],
  ['emailReclamations', 'E-mail réclamations'],
  ['villeSignature', 'Ville de signature'],
  ['agence', 'Agence (mémo du Conseil)'],
  ['codeAgence', 'Code agence (n° du mémo du Conseil)'],
];

/** Champs en pourcentage (stockés en fraction, saisis en %). */
const POURCENTAGES: Array<[keyof ParametresImf['conditions'], string]> = [
  ['fraisDossierPct', 'Frais de dossier (%)'],
  ['fraisDecaissementPct', 'Frais de décaissement (%)'],
  ['cautionPct', 'Caution / épargne obligatoire (%)'],
  ['tvaPct', 'TVA sur frais (%)'],
  ['fraisInscriptionGagePct', 'Frais d’inscription des gages (%)'],
  ['penaliteRetardPct', 'Pénalité de retard (%)'],
];

const MONTANTS: Array<[keyof ParametresImf['conditions'], string]> = [
  ['smsMensuel', 'SMS alerte (par mois, USD)'],
  ['montantMinPret', 'Montant minimum d’un prêt (USD)'],
  ['montantMaxPret', 'Montant maximum d’un prêt (USD)'],
];

const toPct = (f: number) => String(Math.round(f * 100000) / 1000);
const fromPct = (s: string) => Number(s.replace(',', '.')) / 100;
const toNum = (s: string) => Number(s.replace(',', '.'));

export function AdminParametres() {
  const toast = useToast();
  const [params, setParams] = useState<ParametresImf | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    apiFetch<ParametresImf>('/parametres')
      .then((p) => setParams(normalizeParametresImf(p)))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'Erreur de chargement'));
  }, []);

  if (error) {
    return (
      <PageStateBlock>
        <PageError title="Paramètres indisponibles" message={error} />
      </PageStateBlock>
    );
  }
  if (!params) {
    return (
      <PageStateBlock>
        <PageLoading title="Chargement des paramètres" detail="Institution, frais et grille de taux…" />
      </PageStateBlock>
    );
  }

  function update(next: ParametresImf) {
    setParams(next);
    setDirty(true);
  }

  async function save() {
    if (!params) return;
    setBusy(true);
    try {
      const saved = await apiFetch<ParametresImf>('/admin/parametres', {
        method: 'PUT',
        body: JSON.stringify(params),
      });
      setParams(normalizeParametresImf(saved));
      setDirty(false);
      toast.success('Paramètres IMF enregistrés.');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Enregistrement impossible');
    } finally {
      setBusy(false);
    }
  }

  const c = params.conditions;
  return (
    <div>
      <h1 className={styles.pageTitle}>Paramètres IMF</h1>
      <p className={styles.assignHint}>
        Utilisés par les fiches (CF5.1, PV du comité, mémo PCA), le pronostic et les documents imprimables. Chaque
        modification est tracée dans le journal.
      </p>

      <FormBlock level={2} title="Institution (en-têtes et contrats)">
        {INSTITUTION.map(([k, label]) => (
          <FormRow key={k} label={label}>
            <TextInput
              value={params.institution[k]}
              onChange={(v) => update({ ...params, institution: { ...params.institution, [k]: v } })}
            />
          </FormRow>
        ))}
      </FormBlock>

      <FormBlock level={2} title="Conditions tarifaires">
        {POURCENTAGES.map(([k, label]) => (
          <FormRow key={k} label={label}>
            <TextInput
              type="number"
              value={toPct(c[k])}
              onChange={(v) => update({ ...params, conditions: { ...c, [k]: fromPct(v) } })}
            />
          </FormRow>
        ))}
        {MONTANTS.map(([k, label]) => (
          <FormRow key={k} label={label}>
            <TextInput
              type="number"
              value={String(c[k])}
              onChange={(v) => update({ ...params, conditions: { ...c, [k]: toNum(v) } })}
            />
          </FormRow>
        ))}
        <FormRow label="Seuil d’approbation du Conseil d’administration (USD)">
          <TextInput
            type="number"
            value={String(params.seuilApprobationCa)}
            onChange={(v) => update({ ...params, seuilApprobationCa: toNum(v) })}
          />
        </FormRow>
        <FormRow label="Taux de change (CDF pour 1 USD) — dossiers en francs face au seuil">
          <TextInput
            type="number"
            value={String(params.tauxChangeCdfUsd)}
            onChange={(v) => update({ ...params, tauxChangeCdfUsd: toNum(v) })}
          />
        </FormRow>
      </FormBlock>

      <FormBlock level={2} title="Délais cibles par étape (jours) — au-delà, le dossier est signalé en retard">
        {ETAPES_WORKFLOW.map((e) => (
          <FormRow key={e} label={ETAPE_WORKFLOW_LABELS[e]}>
            <TextInput
              type="number"
              value={String(params.delaisCiblesJours[e])}
              onChange={(v) => update({ ...params, delaisCiblesJours: { ...params.delaisCiblesJours, [e]: toNum(v) } })}
            />
          </FormRow>
        ))}
      </FormBlock>

      <FormBlock level={2} title="Grille du score de crédit">
        {PILIERS_SCORE.map((p) => (
          <FormRow key={p} label={`Poids — ${PILIER_SCORE_LABELS[p]} (%)`}>
            <TextInput
              type="number"
              value={toPct(params.grilleScore.poids[p])}
              onChange={(v) =>
                update({ ...params, grilleScore: { ...params.grilleScore, poids: { ...params.grilleScore.poids, [p]: fromPct(v) } } })
              }
            />
          </FormRow>
        ))}
        {(['A', 'B', 'C', 'D'] as const).map((c) => (
          <FormRow key={c} label={`Seuil de la classe ${c} (score ≥)`}>
            <TextInput
              type="number"
              value={String(params.grilleScore.seuilsClasses[c])}
              onChange={(v) =>
                update({
                  ...params,
                  grilleScore: { ...params.grilleScore, seuilsClasses: { ...params.grilleScore.seuilsClasses, [c]: toNum(v) } },
                })
              }
            />
          </FormRow>
        ))}
        <FormRow label="Plafond en cas de critère éliminatoire">
          <TextInput
            type="number"
            value={String(params.grilleScore.plafondEliminatoire)}
            onChange={(v) => update({ ...params, grilleScore: { ...params.grilleScore, plafondEliminatoire: toNum(v) } })}
          />
        </FormRow>
        <FormRow label="Ajustement maximal de l’IA par pilier (points)">
          <TextInput
            type="number"
            value={String(params.grilleScore.margeIaParPilier)}
            onChange={(v) => update({ ...params, grilleScore: { ...params.grilleScore, margeIaParPilier: toNum(v) } })}
          />
        </FormRow>
        <FormRow label="Écart avec l’IA imposant une justification (points)">
          <TextInput
            type="number"
            value={String(params.grilleScore.ecartCommentaire)}
            onChange={(v) => update({ ...params, grilleScore: { ...params.grilleScore, ecartCommentaire: toNum(v) } })}
          />
        </FormRow>
        <FormRow label="Version de la grille (à changer à chaque modification)">
          <TextInput
            value={params.grilleScore.version}
            onChange={(v) => update({ ...params, grilleScore: { ...params.grilleScore, version: v } })}
          />
        </FormRow>
      </FormBlock>

      <div className={styles.detailTableBlock}>
        <div className={styles.cf2TableHeader}>
          <h2 className={styles.detailTableTitle}>Grille de taux mensuels par tranche (CF 2.5)</h2>
          <AddRowButton
            onClick={() => update({ ...params, grilleTaux: [...params.grilleTaux, { min: 0, max: 0, tauxMensuel: 0 }] })}
          />
        </div>
        <div className={styles.tableWrap}>
          <table className={styles.detailDataTable}>
            <thead>
              <tr>
                <th>Montant min (USD)</th>
                <th>Montant max (USD)</th>
                <th>Taux mensuel (%)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {params.grilleTaux.map((t, i) => {
                const set = (patch: Partial<typeof t>) =>
                  update({ ...params, grilleTaux: params.grilleTaux.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
                return (
                  <tr key={i}>
                    <td><TextInput type="number" value={String(t.min)} onChange={(v) => set({ min: toNum(v) })} /></td>
                    <td><TextInput type="number" value={String(t.max)} onChange={(v) => set({ max: toNum(v) })} /></td>
                    <td><TextInput type="number" value={toPct(t.tauxMensuel)} onChange={(v) => set({ tauxMensuel: fromPct(v) })} /></td>
                    <td>
                      {params.grilleTaux.length > 1 ? (
                        <RemoveRowButton onClick={() => update({ ...params, grilleTaux: params.grilleTaux.filter((_, j) => j !== i) })} />
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className={styles.detailTableBlock}>
        <div className={styles.cf2TableHeader}>
          <h2 className={styles.detailTableTitle}>Acte d’engagement de l’agent (signé pour chaque dossier attribué)</h2>
          <AddRowButton
            onClick={() =>
              update({
                ...params,
                acteEngagement: {
                  ...params.acteEngagement,
                  engagements: [...params.acteEngagement.engagements, { titre: '', texte: '' }],
                },
              })
            }
          />
        </div>
        {params.acteEngagement.engagements.map((e, i) => {
          const set = (patch: Partial<typeof e>) =>
            update({
              ...params,
              acteEngagement: {
                ...params.acteEngagement,
                engagements: params.acteEngagement.engagements.map((r, j) => (j === i ? { ...r, ...patch } : r)),
              },
            });
          return (
            <FormBlock key={i} level={3} title={`Engagement ${i + 1}`}>
              <FormRow label="Titre">
                <TextInput value={e.titre} onChange={(v) => set({ titre: v })} />
              </FormRow>
              <FormRow label="Texte (« m’engage pour ce dossier à : … »)">
                <TextArea value={e.texte} onChange={(v) => set({ texte: v })} />
              </FormRow>
              {params.acteEngagement.engagements.length > 1 ? (
                <RemoveRowButton
                  onClick={() =>
                    update({
                      ...params,
                      acteEngagement: {
                        ...params.acteEngagement,
                        engagements: params.acteEngagement.engagements.filter((_, j) => j !== i),
                      },
                    })
                  }
                />
              ) : null}
            </FormBlock>
          );
        })}
        <FormRow label="Phrase finale (sanctions)">
          <TextArea
            value={params.acteEngagement.sanction}
            onChange={(v) => update({ ...params, acteEngagement: { ...params.acteEngagement, sanction: v } })}
          />
        </FormRow>
      </div>

      <div className={styles.descenteFooterActions}>
        <button
          type="button"
          className={`${styles.btn} ${styles.btnSecondary}`}
          onClick={() => update(DEFAULT_PARAMETRES_IMF)}
          disabled={busy}
        >
          Valeurs par défaut (Excel)
        </button>
      </div>
      <SaveBar label="Enregistrer les paramètres" busy={busy} dirty={dirty} onSave={() => void save()} />
    </div>
  );
}
