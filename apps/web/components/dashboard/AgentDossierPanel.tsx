'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  validateAgentChecklist,
  validateAgentEnrichmentComplete,
  type Cf2Analyse,
  type ChecklistAnswers,
  type ChecklistItemDef,
  type FamilleProduit,
  estProduitPilote,
  rendezVousRequis,
} from '@imf/shared';
import { ApiError, apiFetch, getApiUrl, getToken } from '../../lib/api';
import { useToast } from '../Toast';
import { ActeEngagementSignature } from './ActeEngagementSignature';
import { RendezVousVisite } from './RendezVousVisite';
import { AgentEnrichmentForm } from './AgentEnrichmentForm';
import { Cf2Panel } from './Cf2Panel';
import { dashStyles as styles } from './DashboardShell';
import {
  DossierDetailView,
  type DetailTransition,
  type DossierDetailData,
  type PendingAction,
} from './DossierDetailView';
import { PageError, PageLoading, PageStateBlock } from './PageState';
import { PronosticDecisionFields, usePronosticDecision } from './PronosticDecisionForm';
import { PronosticPanel, type PronosticView } from './PronosticPanel';
import { PrecontroleAgent } from '../poste/DossierWorkspace';
import { ETAT_RESUME_LIBELLES, ResumeExecutifEditeur } from './ResumeExecutifEditeur';
import { PointsRetour } from '../poste/ParcoursChronologie';

type Piece = {
  id: string;
  kind: string;
  blobPath: string;
  url?: string | null;
  originalName?: string | null;
  createdAt: string;
};

type DossierDetail = DossierDetailData & {
  editable: boolean;
  pieces: Piece[];
  checklist: ChecklistItemDef[];
  checklistAnswers: ChecklistAnswers;
  analyseCf2?: Cf2Analyse | null;
  usesAnalyseAgrPack?: boolean;
  visite?: {
    rapportTexte?: string | null;
    startedAt?: string;
    completedAt?: string | null;
  } | null;
};

export default function AgentDossierPanel({
  id,
  onSubmitted,
}: {
  id: string;
  onSubmitted?: () => void;
}) {
  const [data, setData] = useState<DossierDetail | null>(null);
  const [answers, setAnswers] = useState<ChecklistAnswers>({
    flags: { hasGarant: true, dat: false, hypotheque: false },
    values: {},
  });
  const [rapport, setRapport] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<
    Array<{ itemId: string; label: string; reason: string }>
  >([]);
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  /** Avis IA sur lequel le résumé affiché a été généré (session courante). */
  const [resumePronosticId, setResumePronosticId] = useState<string | null>(null);
  const toast = useToast();
  const [releveBusy, setReleveBusy] = useState(false);
  /** Avis et montant proposés par l'IA, à valider avant soumission. */
  const decision = usePronosticDecision();

  const load = useCallback(async () => {
    const [d, p] = await Promise.all([
      apiFetch<DossierDetail>(`/agent/dossiers/${id}`),
      apiFetch<PronosticView | null>(`/agent/dossiers/${id}/pronostic`).catch(
        () => null,
      ),
    ]);
    setData(d);
    decision.onPronostic(p ?? null);
    setAnswers(
      d.checklistAnswers ?? {
        flags: { hasGarant: true, dat: false, hypotheque: false },
        values: {},
      },
    );
    setRapport(d.visite?.rapportTexte ?? '');
    setError(null);
    setIssues([]);
    setMsg(null);
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    setResumePronosticId(null);
    decision.reset();
    (async () => {
      try {
        await load();
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof ApiError ? e.message : 'Erreur de chargement');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function retryLoad() {
    setError(null);
    setData(null);
    try {
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Erreur de chargement');
    }
  }

  const uploadedKinds = useMemo(
    () => new Set((data?.pieces ?? []).map((p) => p.kind)),
    [data?.pieces],
  );

  const pendingActions = useMemo((): PendingAction[] => {
    if (!data) return [];
    const actions: PendingAction[] = [];
    const canEdit =
      data.editable &&
      (data.etat === 'AFFECTE' ||
        data.etat === 'DESCENTE' ||
        data.etat === 'RETOUR_AGENT');
    const famille = (data.produit?.famille ??
      (data.type === 'SALAIRE' ? 'SALAIRE' : 'ACTIVITE')) as FamilleProduit;
    const payload = (data.payload ?? {}) as Record<string, any>;

    const enrichCheck = validateAgentEnrichmentComplete(famille, payload);
    if (canEdit && !enrichCheck.ok) {
      actions.push({
        id: 'enrichissement',
        label:
          famille === 'ACTIVITE'
            ? 'Compléter / corriger la CF1'
            : 'Compléter les champs du dossier',
        reason: enrichCheck.message,
        tab: famille === 'ACTIVITE' ? 'cf1' : 'completer',
      });
    }

    if (canEdit && data.etat === 'DESCENTE' && estProduitPilote(data.produit?.code ?? data.type) && !data.releveCbs) {
      actions.push({
        id: 'releve_cbs',
        label: 'Récupérer le relevé CBS',
        reason: 'Relevé de compte du client : à récupérer au core banking',
        tab: 'checklist',
      });
    }
    if (canEdit) {
      if (data.resumeExecutif) {
        if (data.resumeExecutif.etat !== 'SIGNE') {
          actions.push({
            id: 'resume_executif',
            label: 'Rédiger et signer le résumé exécutif',
            reason: `Résumé exécutif : ${ETAT_RESUME_LIBELLES[data.resumeExecutif.etat].toLowerCase()}`,
            drawer: 'soumettre',
          });
        }
      } else if (!(rapport || '').trim()) {
        actions.push({
          id: 'resume_executif',
          label: 'Générer et valider le résumé',
          reason: 'Résumé exécutif manquant',
          drawer: 'soumettre',
        });
      }
      const checklistIssues = validateAgentChecklist(
        famille,
        payload,
        answers,
        uploadedKinds,
        rapport,
        {
          produitCode: data.produit?.code ?? data.type ?? null,
          resume: data.resumeExecutif?.etat ?? null,
          releve: Boolean(data.releveCbs),
        },
      );
      for (const issue of checklistIssues) {
        // Résumé et relevé CBS ont leur propre action en attente.
        if (issue.itemId === 'resume_executif' || issue.itemId === 'releve_compte_3mois') continue;
        actions.push({
          id: issue.itemId,
          label: issue.label,
          reason: issue.reason,
          ...(issue.reason === 'Pièce manquante'
            ? { tab: 'checklist' }
            : { drawer: 'soumettre' }),
        });
      }
      if (enrichCheck.ok && checklistIssues.length === 0) {
        actions.push({
          id: 'soumettre',
          label: 'Soumettre le dossier',
          reason: 'Checklist complète — transmission à l’analyste',
          drawer: 'soumettre',
        });
      }
    }
    return actions;
  }, [data, answers, uploadedKinds, rapport]);

  const docAvis = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [itemId, val] of Object.entries(answers.values ?? {})) {
      if (val?.note?.trim()) map[itemId] = val.note.trim();
    }
    return map;
  }, [answers.values]);

  async function generateResume() {
    setGenerating(true);
    setError(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ rapportTexte: string; pronosticId: string }>(
        `/agent/dossiers/${id}/rapport/generate`,
        { method: 'POST' },
      );
      setRapport(res.rapportTexte || '');
      setResumePronosticId(res.pronosticId);
      setMsg('Résumé généré — validez ou ajustez le texte ci-dessous.');
      toast.success('Résumé généré.');
    } catch (e) {
      const message =
        e instanceof ApiError ? e.message : 'Échec de génération du résumé';
      setError(message);
      toast.error(message);
    } finally {
      setGenerating(false);
    }
  }

  async function saveDraft() {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      await apiFetch(`/agent/dossiers/${id}/checklist`, {
        method: 'PUT',
        body: JSON.stringify({ answers }),
      });
      // AGR : le texte est écrit par la signature du résumé structuré.
      if (!data?.resumeExecutif) {
        await apiFetch(`/agent/dossiers/${id}/rapport`, {
          method: 'POST',
          body: JSON.stringify({ rapportTexte: rapport }),
        });
      }
      await load();
      setMsg('Brouillon enregistré.');
      toast.success('Brouillon enregistré.');
    } catch (e) {
      const message =
        e instanceof ApiError ? e.message : 'Échec enregistrement';
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function saveEnrichment(
    enrichment:
      | import('@imf/shared').AgentSalaireEnrichment
      | import('@imf/shared').AgentActiviteEnrichment,
  ) {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const updated = await apiFetch<DossierDetail>(
        `/agent/dossiers/${id}/payload`,
        {
          method: 'PUT',
          body: JSON.stringify({ enrichment }),
        },
      );
      setData(updated);
      setAnswers(
        updated.checklistAnswers ?? {
          flags: { hasGarant: true, dat: false, hypotheque: false },
          values: {},
        },
      );
      setRapport(updated.visite?.rapportTexte ?? '');
      setMsg('Champs du dossier enregistrés.');
    } catch (e) {
      const message =
        e instanceof ApiError ? e.message : 'Échec enregistrement des champs';
      setError(message);
      throw e instanceof Error ? e : new Error(message);
    } finally {
      setBusy(false);
    }
  }

  async function saveCf2(analyse: Partial<Cf2Analyse>) {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      await apiFetch(`/agent/dossiers/${id}/cf2`, {
        method: 'PUT',
        body: JSON.stringify({ analyse }),
      });
      await load();
    } catch (e) {
      const message =
        e instanceof ApiError ? e.message : 'Échec enregistrement CF2';
      setError(message);
      throw e instanceof Error ? e : new Error(message);
    } finally {
      setBusy(false);
    }
  }

  async function upload(kind: string, file: File) {
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('kind', kind);
      const token = getToken();
      const res = await fetch(`${getApiUrl()}/agent/dossiers/${id}/pieces`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: fd,
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new ApiError(res.status, body);
      await load();
      setMsg(`Fichier envoyé : ${kind}`);
      toast.success('Document enregistré.');
    } catch (e) {
      const message = e instanceof ApiError ? e.message : 'Échec upload';
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  /** Enregistre checklist et résumé : le pronostic porte sur ces données. */
  async function saveChecklistEtRapport() {
    await apiFetch(`/agent/dossiers/${id}/checklist`, {
      method: 'PUT',
      body: JSON.stringify({ answers }),
    });
    if (!data?.resumeExecutif) {
      await apiFetch(`/agent/dossiers/${id}/rapport`, {
        method: 'POST',
        body: JSON.stringify({ rapportTexte: rapport }),
      });
    }
  }

  async function soumettre() {
    if (!decision.pronostic) {
      setError('Générez l’avis IA et validez le montant proposé avant de soumettre');
      return;
    }
    const invalid = decision.validate({ montantObligatoire: true });
    if (invalid) {
      setError(invalid);
      toast.error(invalid);
      return;
    }
    setBusy(true);
    setError(null);
    setIssues([]);
    setMsg(null);
    try {
      await saveChecklistEtRapport();
      await apiFetch(`/agent/dossiers/${id}/soumettre`, {
        method: 'POST',
        body: JSON.stringify(decision.body()),
      });
      setMsg('Dossier transmis à l’analyste.');
      toast.success('Dossier soumis.');
      onSubmitted?.();
    } catch (e) {
      if (e instanceof ApiError && e.body && typeof e.body === 'object') {
        const b = e.body as { message?: string; issues?: typeof issues };
        const message = b.message || e.message;
        setError(message);
        toast.error(message);
        if (b.issues) setIssues(b.issues);
      } else {
        const message =
          e instanceof ApiError ? e.message : 'Échec soumission';
        setError(message);
        toast.error(message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveDocAvis(itemId: string, avis: string) {
    const next: ChecklistAnswers = {
      ...answers,
      values: {
        ...answers.values,
        [itemId]: {
          ...answers.values?.[itemId],
          note: avis,
        },
      },
    };
    setAnswers(next);
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/agent/dossiers/${id}/checklist`, {
        method: 'PUT',
        body: JSON.stringify({ answers: next }),
      });
      setMsg('Avis enregistré.');
      toast.success('Avis enregistré.');
    } catch (e) {
      const message =
        e instanceof ApiError ? e.message : 'Échec enregistrement avis';
      setError(message);
      toast.error(message);
      throw e;
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) {
    return (
      <PageStateBlock>
        <PageError
          title="Impossible de charger le dossier"
          message={error}
          onRetry={() => void retryLoad()}
        />
      </PageStateBlock>
    );
  }

  if (!data) {
    return (
      <PageStateBlock>
        <PageLoading
          title="Chargement du dossier"
          detail="Récupération des informations et de la checklist…"
        />
      </PageStateBlock>
    );
  }

  if (data.etat === 'ENGAGEMENT') {
    return <ActeEngagementSignature id={id} onSigne={() => void retryLoad()} />;
  }

  if (
    rendezVousRequis({
      produitCode: data.produit?.code ?? data.type,
      etat: data.etat,
      rendezVousVisiteAt: data.rendezVousVisiteAt,
    })
  ) {
    return (
      <RendezVousVisite
        data={data}
        onFixe={(d) => {
          setData(d);
          toast.success('Visite fixée : le dossier est ouvert.');
        }}
      />
    );
  }

  const canEdit =
    data.editable &&
    (data.etat === 'AFFECTE' ||
      data.etat === 'DESCENTE' ||
      data.etat === 'RETOUR_AGENT');
  const famille = (data.produit?.famille ??
    (data.type === 'SALAIRE' ? 'SALAIRE' : 'ACTIVITE')) as FamilleProduit;
  const payload = (data.payload ?? {}) as Record<string, any>;

  const soumissionContent = (
    <div className={styles.descentePane}>
      {msg ? <p className={styles.msgOk}>{msg}</p> : null}
      {error ? <p className={styles.msgErr}>{error}</p> : null}
      {issues.length ? (
        <ul>
          {issues.map((i) => (
            <li key={i.itemId} className={styles.msgErr}>
              {i.label} — {i.reason}
            </li>
          ))}
        </ul>
      ) : null}

      <div className={styles.detailTableBlock}>
        <h3 className={styles.detailTableTitle}>
          1. Avis et montant proposés par l’IA
        </h3>
        <p className={styles.descenteCardHint}>
          L’IA propose un montant à partir de la CF1 et de la CF2 ; les ratios
          sont recalculés sur ce montant. Validez-le ou ajustez-le (commentaire
          obligatoire en cas d’écart) avant de soumettre. Régénérez l’avis si
          vous modifiez le dossier.
        </p>
        <PronosticPanel
          dossierId={id}
          endpoint={`/agent/dossiers/${id}/pronostic`}
          canRegenerate={canEdit}
          beforeGenerate={saveChecklistEtRapport}
          onChange={decision.onPronostic}
        />
        {decision.pronostic && canEdit ? (
          <PronosticDecisionFields
            decision={decision}
            disabled={busy || generating}
            idPrefix="agent"
          />
        ) : null}
      </div>

      {data.resumeExecutif ? (
        <ResumeExecutifEditeur<DossierDetail>
          id={id}
          vue={data.resumeExecutif}
          nomAttendu={data.agent?.displayName ?? ''}
          canEdit={canEdit}
          avisDisponible={Boolean(decision.pronostic)}
          onDossier={(d) => setData(d)}
        />
      ) : (
        <div className={styles.detailTableBlock}>
          <h3 className={styles.detailTableTitle}>2. Résumé exécutif (IA)</h3>
          <p className={styles.descenteCardHint}>
            {decision.pronostic
              ? 'Le résumé est rédigé à partir de l’avis ci-dessus : même décision, même montant, mêmes ratios.'
              : 'Générez d’abord l’avis IA : le résumé s’appuie dessus.'}
          </p>
          {resumePronosticId &&
          decision.pronostic &&
          decision.pronostic.id !== resumePronosticId &&
          rapport.trim() ? (
            <p className={styles.msgErr}>
              L’avis IA a été régénéré depuis ce résumé : régénérez le résumé
              pour qu’il reste cohérent.
            </p>
          ) : null}
          <div className={styles.descenteResumeActions}>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              onClick={generateResume}
              disabled={!canEdit || generating || busy || !decision.pronostic}
            >
              {generating
                ? 'Génération en cours…'
                : 'Générer un résumé du dossier'}
            </button>
            {canEdit && rapport.trim() ? (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={saveDraft}
                disabled={busy || generating}
              >
                Valider / enregistrer le résumé
              </button>
            ) : null}
          </div>
          <textarea
            className={styles.opsInlineTextarea}
            value={rapport}
            disabled={!canEdit || generating}
            rows={12}
            placeholder="Cliquez sur « Générer un résumé du dossier » pour lancer l’Agent IA."
            onChange={(e) => setRapport(e.target.value)}
          />
        </div>
      )}

      <div className={styles.descenteFooterActions}>
        <button
          type="button"
          className={`${styles.btn} ${styles.btnSecondary}`}
          onClick={saveDraft}
          disabled={busy || generating}
        >
          Enregistrer le brouillon
        </button>
        <button
          type="button"
          className={`${styles.btn} ${styles.btnPrimary}`}
          onClick={soumettre}
          disabled={busy || generating || !decision.pronostic}
        >
          Valider et soumettre
        </button>
      </div>
    </div>
  );

  async function recupererReleve() {
    setReleveBusy(true);
    try {
      setData(await apiFetch<DossierDetail>(`/agent/dossiers/${id}/releve-cbs`, { method: 'POST' }));
      toast.success('Relevé de compte récupéré au core banking.');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : 'Relevé indisponible');
    } finally {
      setReleveBusy(false);
    }
  }

  const dernierRetour = [...(data.transitions ?? [])]
    .reverse()
    .find((t) => t.toEtat === 'RETOUR_AGENT') as (DetailTransition & { details?: unknown }) | undefined;

  return (
    <DossierDetailView
      data={data}
      backHref="/agent"
      montantProposeIa={decision.pronostic ? decision.pronostic.avis.montantSuggere : null}
      onRecupererReleve={
        canEdit && data.etat === 'DESCENTE' && estProduitPilote(data.produit?.code ?? data.type)
          ? recupererReleve
          : undefined
      }
      releveBusy={releveBusy}
      extraTabs={
        famille === 'ACTIVITE' ? undefined : [{ key: 'completer', label: 'Compléter' }]
      }
      drawers={
        canEdit
          ? [
              ...(dernierRetour
                ? [
                    {
                      key: 'retour',
                      label: '↺ Points à corriger',
                      title: 'Dossier renvoyé — points à corriger',
                      badge: Array.isArray(dernierRetour.details) ? dernierRetour.details.length : null,
                      wide: true,
                      content: (
                        <div>
                          <p className={styles.itemMeta}>
                            Renvoyé le {new Date(dernierRetour.createdAt ?? '').toLocaleString('fr-FR')}
                          </p>
                          {dernierRetour.comment ? <p>{dernierRetour.comment}</p> : null}
                          <PointsRetour details={dernierRetour.details} />
                        </div>
                      ),
                    },
                  ]
                : []),
              {
                key: 'precontrole',
                label: '✦ Pré-contrôle IA',
                title: 'Pré-contrôle IA',
                wide: true,
                content: <PrecontroleAgent dossierId={data.id} />,
              },
              {
                key: 'soumettre',
                label: 'Soumettre',
                title: 'Soumettre le dossier',
                primary: true,
                wide: true,
                content: soumissionContent,
              },
            ]
          : []
      }
      extraTabContent={{
        ...(famille === 'ACTIVITE'
          ? {
              cf1: (
                <AgentEnrichmentForm
                  famille={famille}
                  produitCode={data.produit?.code ?? data.type ?? null}
                  etatCivil={payload.etatCivil}
                  payload={payload}
                  disabled={!canEdit}
                  busy={busy}
                  onSave={saveEnrichment}
                />
              ),
            }
          : {
              completer: (
                <AgentEnrichmentForm
                  famille={famille}
                  produitCode={data.produit?.code ?? data.type ?? null}
                  etatCivil={payload.etatCivil}
                  payload={payload}
                  disabled={!canEdit}
                  busy={busy}
                  onSave={saveEnrichment}
                />
              ),
            }),
        cf2: (
          <Cf2Panel
            analyse={data.analyseCf2}
            devise={String(payload.devise || payload.pret?.devise || 'USD')}
            disabled={!canEdit}
            busy={busy}
            onSave={saveCf2}
          />
        ),
      }}
      pendingActions={pendingActions}
      canManageDocs={canEdit}
      docBusy={busy}
      onUploadDoc={upload}
      docAvis={docAvis}
      onSaveDocAvis={saveDocAvis}
      checklistAnswers={answers}
    />
  );
}
