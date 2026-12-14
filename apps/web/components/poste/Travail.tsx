'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CLASSE_RISQUE_LABELS,
  MOTIF_ECART_AFFECTATION_LABELS,
  MOTIF_ECART_MIN_CARACTERES,
  MOTIFS_ECART_AFFECTATION,
  AVIS_CONFORMITE_LABELS,
  blocageTransmissionConformite,
  controlesConformite,
  fusionnerConstatsRepris,
  fusionnerPremierJet,
  identificationConformite,
  NOM_ASSISTANT_IA,
  normalizeAvisConformite,
  normalizeRapportAnalyse,
  PILIERS_SCORE,
  PILIER_SCORE_LABELS,
  rapportAnalyseManquants,
  STATUTS_CONSTAT,
  STATUT_CONSTAT_LABELS,
  type AvisConformiteData,
  type IdentificationConformite,
  type ParametresImf,
  type MotifEcartAffectation,
  type PilierScore,
  type RapportAnalyseData,
  type SuggestionAgents,
} from '@imf/shared';
import { ApiError, apiFetch } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { contexteDossier, money, rafraichir, useApi, useAvis, type ApercuScore, type DossierPoste } from '../../lib/poste';
import { useBrouillon } from './brouillon';
import { PiliersBars, ScoreRing } from './SyntheseDecision';
import s from './poste.module.css';

function msg(e: unknown) {
  return e instanceof ApiError ? e.message : 'Erreur inattendue';
}

async function enregistrerFormulaire(id: string, code: string, data: unknown) {
  await apiFetch(`/instruction/dossiers/${id}/formulaires/${code}`, { method: 'PUT', body: JSON.stringify({ data }) });
}

// ── Attribution (RC) ───────────────────────────────────────

type AgentCharge = {
  id: string;
  displayName: string;
  zone: { name: string } | null;
  dossiersActifs: number;
};

export function AttributionPanel({ d, onFait }: { d: DossierPoste; onFait: () => void }) {
  const { avis } = useAvis(d.id, 'SUGGESTION_AGENTS');
  const agents = useApi<AgentCharge[]>('/affectation/agents');
  const [busy, setBusy] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [autre, setAutre] = useState('');
  const { toast } = useBrouillon();
  const suggestion = avis?.contenu as SuggestionAgents | undefined;
  const numero1 = suggestion?.candidats.find((c) => c.rang === 1) ?? null;
  /** Choix différent du n°1 de l'IA : la raison est demandée avant d'attribuer. */
  const [ecart, setEcart] = useState<{ agentId: string; nom: string } | null>(null);

  const attribuer = async (
    agentId: string,
    nom: string,
    motif?: { motifCategorie: MotifEcartAffectation; motif: string },
  ) => {
    setBusy(agentId);
    setErreur(null);
    try {
      await apiFetch(`/affectation/dossiers/${d.id}/assign`, {
        method: 'POST',
        body: JSON.stringify({ agentId, avisIaId: avis?.id, ...(motif ?? {}) }),
      });
      setEcart(null);
      toast(`Dossier attribué à ${nom}`);
      await rafraichir('/workflow/file');
      onFait();
    } catch (e) {
      setErreur(msg(e));
    } finally {
      setBusy(null);
    }
  };

  const choisir = (agentId: string, nom: string) => {
    if (numero1 && agentId !== numero1.agentId) {
      setErreur(null);
      setEcart({ agentId, nom });
      return;
    }
    void attribuer(agentId, nom);
  };

  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <div>
          <h3 className={s.cardTitle}>Attribuer à un agent de crédit</h3>
          <p className={s.cardSub}>Le copilote classe les agents ; vous choisissez.</p>
          {suggestion?.retoursPrisEnCompte ? (
            <p className={s.hint}>
              Classement ajusté avec {suggestion.retoursPrisEnCompte} choix récent
              {suggestion.retoursPrisEnCompte > 1 ? 's' : ''} des responsables crédit.
            </p>
          ) : null}
        </div>
      </div>
      <div className={`${s.stack} imf-gap-10`}>
        {(suggestion?.candidats ?? []).slice(0, 5).map((c) => (
          <div key={c.agentId} className={s.item} style={{ alignItems: 'center' }}>
            <span className={`${s.scoreBadge} ${c.rang === 1 ? s.classeA : s.rangAutre}`}>
              {c.rang}
            </span>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <p className={s.itemText}>
                  <strong>{c.displayName}</strong> {c.zoneName ? <span className={s.hint}>· {c.zoneName}</span> : null}
                </p>
                <p className={s.itemFix}>{c.justification}</p>
              </div>
              <button
                type="button"
                className={`${s.btn} ${c.rang === 1 ? s.btnPrimary : s.btnSecondary} ${s.btnSmall}`}
                disabled={busy != null}
                onClick={() => choisir(c.agentId, c.displayName)}
              >
                {busy === c.agentId ? 'Attribution…' : 'Attribuer'}
              </button>
            </div>
          </div>
        ))}
        {!suggestion ? <p className={s.hint}>Suggestions en préparation… vous pouvez aussi choisir dans la liste.</p> : null}
        <div className={s.field}>
          <label className={s.label} htmlFor="autre-agent">
            Ou choisir un autre agent
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <select id="autre-agent" className={s.select} value={autre} onChange={(e) => setAutre(e.target.value)}>
              <option value="">— Sélectionner —</option>
              {(agents.data ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.displayName} {a.zone ? `(${a.zone.name})` : ''} — {a.dossiersActifs} en cours
                </option>
              ))}
            </select>
            <button
              type="button"
              className={`${s.btn} ${s.btnSecondary}`}
              disabled={!autre || busy != null}
              onClick={() => {
                const a = agents.data?.find((x) => x.id === autre);
                if (a) choisir(a.id, a.displayName);
              }}
            >
              Attribuer
            </button>
          </div>
        </div>
        {erreur && !ecart ? <p className={s.errorText}>{erreur}</p> : null}
      </div>

      {ecart && numero1 ? (
        <MotifEcartDialog
          choisi={ecart.nom}
          suggere={numero1.displayName}
          busy={busy != null}
          erreur={erreur}
          onCancel={() => {
            setEcart(null);
            setErreur(null);
          }}
          onConfirm={(motif) => void attribuer(ecart.agentId, ecart.nom, motif)}
        />
      ) : null}
    </section>
  );
}

/** Raison d'un écart avec le n°1 de l'IA : tracée et réutilisée par les suggestions suivantes. */
function MotifEcartDialog({
  choisi,
  suggere,
  busy,
  erreur,
  onCancel,
  onConfirm,
}: {
  choisi: string;
  suggere: string;
  busy: boolean;
  erreur: string | null;
  onCancel: () => void;
  onConfirm: (motif: { motifCategorie: MotifEcartAffectation; motif: string }) => void;
}) {
  const [categorie, setCategorie] = useState<MotifEcartAffectation | ''>('');
  const [texte, setTexte] = useState('');
  const premier = useRef<HTMLSelectElement | null>(null);
  const annuler = useRef(onCancel);
  annuler.current = onCancel;

  useEffect(() => {
    premier.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') annuler.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const manque = MOTIF_ECART_MIN_CARACTERES - texte.trim().length;
  const valide = categorie !== '' && manque <= 0;

  return (
    <div
      className={s.overlay}
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}
    >
      <div className={s.modal} role="dialog" aria-modal="true" aria-labelledby="ecart-titre">
        <h2 id="ecart-titre" className={s.modalTitle}>
          Pourquoi {choisi} ?
        </h2>
        <p className={s.hint}>
          {NOM_ASSISTANT_IA} proposait <strong>{suggere}</strong> en premier. Votre raison est tracée et servira à
          améliorer les prochaines suggestions.
        </p>
        <div className={s.stack} style={{ gap: 12, marginTop: 14 }}>
          <div className={s.field}>
            <label className={s.label} htmlFor="ecart-motif">
              Motif
            </label>
            <select
              id="ecart-motif"
              ref={premier}
              className={s.select}
              value={categorie}
              onChange={(e) => setCategorie(e.target.value as MotifEcartAffectation | '')}
            >
              <option value="">— Sélectionner —</option>
              {MOTIFS_ECART_AFFECTATION.map((m) => (
                <option key={m} value={m}>
                  {MOTIF_ECART_AFFECTATION_LABELS[m]}
                </option>
              ))}
            </select>
          </div>
          <div className={s.field}>
            <label className={s.label} htmlFor="ecart-texte">
              Explication
            </label>
            <textarea
              id="ecart-texte"
              className={s.textarea}
              rows={3}
              maxLength={1000}
              value={texte}
              placeholder="Ex. : connaît bien les commerçants du marché de Matete ; l’agent suggéré est en congé jusqu’au 15."
              onChange={(e) => setTexte(e.target.value)}
            />
            <span className={s.hint}>
              {manque > 0
                ? `Encore ${manque} caractère${manque > 1 ? 's' : ''} minimum.`
                : 'Évitez les informations personnelles sur le client.'}
            </span>
          </div>
        </div>
        {erreur ? <p className={s.errorText}>{erreur}</p> : null}
        <div className={s.modalActions}>
          <button type="button" className={`${s.btn} ${s.btnSecondary}`} disabled={busy} onClick={onCancel}>
            Annuler
          </button>
          <button
            type="button"
            className={`${s.btn} ${s.btnPrimary}`}
            disabled={!valide || busy}
            onClick={() => categorie && onConfirm({ motifCategorie: categorie, motif: texte.trim() })}
          >
            {busy ? 'Attribution…' : `Attribuer à ${choisi}`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Score (analyste) ───────────────────────────────────────

export function ScorePanel({ d, actif }: { d: DossierPoste; actif: boolean }) {
  const rapport = normalizeRapportAnalyse(d.formulaires?.RAPPORT_ANALYSE);
  const [montant, setMontant] = useState(rapport.montantPropose);
  const [duree, setDuree] = useState(rapport.dureeMois);
  const [q, setQ] = useState({ montant: rapport.montantPropose, duree: rapport.dureeMois });
  useEffect(() => {
    const t = window.setTimeout(() => setQ({ montant, duree }), 450);
    return () => window.clearTimeout(t);
  }, [montant, duree]);
  const apercu = useApi<ApercuScore>(
    `/analyse/dossiers/${d.id}/score?${new URLSearchParams({
      ...(Number(q.montant) > 0 ? { montant: q.montant } : {}),
      ...(Number(q.duree) > 0 ? { dureeMois: q.duree } : {}),
    })}`,
    // Même dossier (sous-arbre remonté par dossier) : garder l'aperçu pendant le recalcul.
    { keepPreviousData: true },
  );
  const a = apercu.data;
  const [notes, setNotes] = useState<Partial<Record<PilierScore, number>>>({});
  const [commentaire, setCommentaire] = useState('');
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const { toast } = useBrouillon();

  // Notes initiales = proposition IA (ou score déjà validé).
  useEffect(() => {
    if (!a) return;
    const base = a.valide && !a.valide.perime ? a.valide.retenu : a.propose;
    setNotes(Object.fromEntries(base.piliers.map((p) => [p.pilier, p.score])));
  }, [a?.propose.total, a?.valide?.valideLe]); // eslint-disable-line react-hooks/exhaustive-deps

  const retenu = useMemo(() => {
    if (!a) return null;
    const piliers = a.moteur.piliers.map((p) => ({ ...p, score: notes[p.pilier] ?? p.score }));
    const somme = piliers.reduce((t, p) => t + p.poids, 0) || 1;
    let total = piliers.reduce((t, p) => t + p.score * p.poids, 0) / somme;
    if (a.moteur.eliminatoires.length) total = Math.min(total, a.grille.plafondEliminatoire);
    total = Math.round(total);
    const g = a.grille.seuilsClasses;
    const classe = a.moteur.eliminatoires.length ? 'E' : total >= g.A ? 'A' : total >= g.B ? 'B' : total >= g.C ? 'C' : total >= g.D ? 'D' : 'E';
    return { ...a.moteur, piliers, total, classe } as typeof a.moteur;
  }, [a, notes]);
  const ecart = a && retenu ? Math.abs(retenu.total - a.propose.total) >= a.grille.ecartCommentaire : false;

  const valider = async () => {
    setBusy(true);
    setErreur(null);
    try {
      await apiFetch(`/analyse/dossiers/${d.id}/score`, {
        method: 'PUT',
        body: JSON.stringify({
          notes,
          commentaire: commentaire.trim() || undefined,
          montant: Number(montant) > 0 ? Number(montant) : undefined,
          dureeMois: Number(duree) > 0 ? Math.round(Number(duree)) : undefined,
        }),
      });
      toast('Score validé');
      await Promise.all([apercu.mutate(), rafraichir(`/instruction/dossiers/${d.id}`), rafraichir('/workflow/file')]);
    } catch (e) {
      setErreur(msg(e));
    } finally {
      setBusy(false);
    }
  };

  if (!a || !retenu) {
    return <section className={s.card}><div className={s.skeleton} style={{ height: 220 }} /></section>;
  }
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <div>
          <h3 className={s.cardTitle}>Score de crédit</h3>
          <p className={s.cardSub}>
            Calcul du moteur sur le montant et la durée évalués ; l’IA propose des ajustements bornés (±{a.grille.margeIaParPilier}) ; vous validez.
          </p>
        </div>
        {a.valide ? (
          <span className={`${s.chip} ${a.valide.perime ? s.chipAmber : s.chipGreen}`}>
            {a.valide.perime ? 'Validé — à revalider (dossier modifié)' : `✓ Validé : ${a.valide.retenu.total}`}
          </span>
        ) : null}
      </div>

      <div className={s.grid3} style={{ marginBottom: 14 }}>
        <div className={s.field}>
          <label className={s.label} htmlFor="sc-montant">Montant évalué</label>
          <input id="sc-montant" className={s.input} inputMode="decimal" value={montant} placeholder={a.montant != null ? String(a.montant) : ''} onChange={(e) => setMontant(e.target.value)} disabled={!actif} />
        </div>
        <div className={s.field}>
          <label className={s.label} htmlFor="sc-duree">Durée (mois)</label>
          <input id="sc-duree" className={s.input} inputMode="numeric" value={duree} placeholder={a.dureeMois != null ? String(a.dureeMois) : ''} onChange={(e) => setDuree(e.target.value)} disabled={!actif} />
        </div>
        <div className={s.stat}>
          <p className={s.statLabel}>Moteur · IA · retenu</p>
          <p className={s.statValue}>
            {a.moteur.total} <span className={s.hint}>›</span> {a.propose.total} <span className={s.hint}>›</span> {retenu.total}
          </p>
        </div>
      </div>

      <div className={s.scoreHero}>
        <ScoreRing total={retenu.total} classe={retenu.classe} />
        <div className={s.scoreText}>
          <p className={s.scoreBig}>{CLASSE_RISQUE_LABELS[retenu.classe]}</p>
          {a.moteur.eliminatoires.length ? (
            <p className={s.errorText}>Critère éliminatoire : {a.moteur.eliminatoires.join(' ; ')}</p>
          ) : (
            <p className="imf-m0">Aucun critère éliminatoire.</p>
          )}
        </div>
      </div>

      <div className="imf-mt-12">
        {PILIERS_SCORE.map((p) => {
          const m = a.moteur.piliers.find((x) => x.pilier === p)!;
          const aj = a.ajustements.find((x) => x.pilier === p);
          return (
            <div key={p} className={s.gaugeRow} style={{ gridTemplateColumns: 'minmax(140px,1.2fr) minmax(0,2fr) 90px' }}>
              <span title={m.details.join('\n')}>
                {PILIER_SCORE_LABELS[p]}
                <span className={s.hint}> · moteur {m.score}{aj ? ` · IA ${aj.delta > 0 ? '+' : ''}${aj.delta}` : ''}</span>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={notes[p] ?? m.score}
                disabled={!actif}
                aria-label={`Note retenue : ${PILIER_SCORE_LABELS[p]}`}
                onChange={(e) => setNotes((n) => ({ ...n, [p]: Number(e.target.value) }))}
              />
              <span className={s.gaugeValue}>{notes[p] ?? m.score}</span>
            </div>
          );
        })}
      </div>
      <details className="imf-mt-8">
        <summary className={s.hint} style={{ cursor: 'pointer' }}>Détail du calcul du moteur</summary>
        <PiliersBars score={a.moteur} />
        <ul className={s.bullets}>
          {a.moteur.piliers.flatMap((p) => p.details.map((x) => <li key={p.pilier + x}>{p.label} — {x}</li>))}
        </ul>
      </details>

      {actif ? (
        <div className={s.stack} style={{ gap: 10, marginTop: 14 }}>
          {ecart ? (
            <div className={s.field}>
              <label className={s.label} htmlFor="sc-com">
                Justification de l’écart avec la proposition IA (obligatoire)
              </label>
              <textarea id="sc-com" className={s.textarea} rows={2} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} />
            </div>
          ) : null}
          {erreur ? <p className={s.errorText}>{erreur}</p> : null}
          <div>
            <button type="button" className={`${s.btn} ${s.btnPrimary}`} disabled={busy || (ecart && !commentaire.trim())} onClick={() => void valider()}>
              {busy ? 'Validation…' : `Valider le score ${retenu.total}/100`}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

// ── Rapport d'analyse ──────────────────────────────────────

export function RapportEditor({ d, actif }: { d: DossierPoste; actif: boolean }) {
  const { brouillon, maj, toast } = useBrouillon();
  const enregistre = normalizeRapportAnalyse(d.formulaires?.RAPPORT_ANALYSE);
  const [r, setR] = useState<RapportAnalyseData>(enregistre);
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [modifie, setModifie] = useState(false);
  const [deIa, setDeIa] = useState(false);

  useEffect(() => {
    if (brouillon.rapport) {
      setR((x) => ({ ...x, ...brouillon.rapport }));
      setModifie(true);
      setDeIa(true);
      maj({ rapport: null });
    }
  }, [brouillon.rapport, maj]);

  const set = (k: keyof RapportAnalyseData, v: string) => {
    setR((x) => ({ ...x, [k]: v }));
    setModifie(true);
  };
  const manquants = rapportAnalyseManquants(r);

  const enregistrer = async () => {
    setBusy(true);
    setErreur(null);
    try {
      await enregistrerFormulaire(d.id, 'RAPPORT_ANALYSE', r);
      setModifie(false);
      toast('Rapport d’analyse enregistré');
      await rafraichir(`/instruction/dossiers/${d.id}`);
    } catch (e) {
      setErreur(msg(e));
    } finally {
      setBusy(false);
    }
  };

  const champ = (k: keyof RapportAnalyseData, label: string, rows = 4) => (
    <div className={s.field}>
      <label className={s.label} htmlFor={`ra-${k}`}>{label}</label>
      <textarea
        id={`ra-${k}`}
        className={`${s.textarea} ${deIa ? s.fieldIa : ''}`}
        rows={rows}
        value={r[k] as string}
        onChange={(e) => set(k, e.target.value)}
        disabled={!actif}
      />
    </div>
  );

  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <div>
          <h3 className={s.cardTitle}>Rapport d’analyse</h3>
          <p className={s.cardSub}>
            {deIa ? '✦ Brouillon repris du copilote : relisez et ajustez avant d’enregistrer.' : 'Reprenez le brouillon du copilote ou rédigez directement.'}
          </p>
        </div>
        {manquants.length ? <span className={`${s.chip} ${s.chipAmber}`}>À compléter : {manquants.join(', ')}</span> : <span className={`${s.chip} ${s.chipGreen}`}>✓ Complet</span>}
      </div>
      <div className={`${s.stack} imf-gap-12`}>
        {champ('synthese', 'Synthèse', 4)}
        {champ('analyseFinanciere', 'Analyse financière', 4)}
        {champ('coherenceTerrain', 'Cohérence terrain (CF1 / CF2 / checklist / rapport agent)', 3)}
        {champ('analyseRisques', 'Risques et mitigations', 3)}
        <div className={s.grid3}>
          <div className={s.field}>
            <label className={s.label} htmlFor="ra-reco">Recommandation</label>
            <select id="ra-reco" className={s.select} value={r.recommandation} onChange={(e) => set('recommandation', e.target.value)} disabled={!actif}>
              <option value="">—</option>
              <option value="ACCORD">Accord</option>
              <option value="ACCORD_CONDITIONNEL">Accord conditionnel</option>
              <option value="REFUS">Refus</option>
            </select>
          </div>
          <div className={s.field}>
            <label className={s.label} htmlFor="ra-montant">Montant proposé</label>
            <input id="ra-montant" className={s.input} inputMode="decimal" value={r.montantPropose} onChange={(e) => set('montantPropose', e.target.value)} disabled={!actif || r.recommandation === 'REFUS'} />
          </div>
          <div className={s.field}>
            <label className={s.label} htmlFor="ra-duree">Durée (mois)</label>
            <input id="ra-duree" className={s.input} inputMode="numeric" value={r.dureeMois} onChange={(e) => set('dureeMois', e.target.value)} disabled={!actif || r.recommandation === 'REFUS'} />
          </div>
        </div>
        {champ('conditions', 'Conditions (une par ligne)', 3)}
        {erreur ? <p className={s.errorText}>{erreur}</p> : null}
        {actif ? (
          <div>
            <button type="button" className={`${s.btn} ${s.btnPrimary}`} disabled={busy || !modifie} onClick={() => void enregistrer()}>
              {busy ? 'Enregistrement…' : modifie ? 'Enregistrer le rapport' : 'Rapport enregistré'}
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

// ── Avis de conformité (rapport de risques et conformité) ──

const taux = (t: number | null) => (t == null ? '—' : `${String(Math.round(t * 10000) / 100).replace('.', ',')} %`);

function IdentificationConformiteTable({ id }: { id: IdentificationConformite }) {
  const m = (v: number | null) => (v == null ? '—' : `${money(v)} ${id.devise}`);
  const lignes: Array<[string, string]> = [
    ['Client', id.client || '—'],
    ['Agent de crédit', id.agent || '—'],
    ['Analyste de crédit', id.analyste || '—'],
    ['Secteur d’activités à financer', id.secteur || '—'],
    ['N° de compte / N° du dossier', `${id.numeroCompte || '—'} / ${id.numeroDossier || '—'}`],
    ['Montant sollicité / proposé', `${m(id.montantSollicite)} / ${m(id.montantPropose)}`],
    ['Garantie proposée', id.garantieProposee || '—'],
    ['Cycle / Durée', `${id.cycle ?? '—'} / ${id.dureeMois != null ? `${id.dureeMois} mois` : '—'}`],
    ['Fréquence / Taux d’intérêt', `${id.frequence} / ${taux(id.tauxMensuel)} dégressif`],
  ];
  return (
    <table className={s.table}>
      <tbody>
        {lignes.map(([k, v]) => (
          <tr key={k}>
            <th scope="row">{k}</th>
            <td>{v}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ListeEditable({
  id,
  label,
  valeurs,
  actif,
  deIa,
  onChange,
  ajout,
}: {
  id: string;
  label: string;
  valeurs: string[];
  actif: boolean;
  deIa: boolean;
  onChange: (v: string[]) => void;
  ajout: string;
}) {
  // Focus sur la ligne qu'on vient d'ajouter (pas au premier rendu).
  const [ajoutee, setAjoutee] = useState<number | null>(null);
  return (
    <div className={s.field}>
      <span className={s.label} id={`${id}-label`}>{label}</span>
      <div className={`${s.stack} imf-gap-10`} role="group" aria-labelledby={`${id}-label`}>
        {valeurs.map((v, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'start' }}>
            <span className={s.hint} style={{ minWidth: 18, paddingTop: 8 }}>{i + 1}.</span>
            <textarea
              className={`${s.textarea} ${deIa ? s.fieldIa : ''}`}
              rows={2}
              aria-label={`${label} ${i + 1}`}
              autoFocus={ajoutee === i}
              value={v}
              disabled={!actif}
              onChange={(e) => onChange(valeurs.map((x, j) => (j === i ? e.target.value : x)))}
            />
            {actif ? (
              <button
                type="button"
                className={`${s.btn} ${s.btnSecondary} ${s.btnSmall}`}
                aria-label={`Retirer ${label} ${i + 1}`}
                onClick={() => onChange(valeurs.filter((_, j) => j !== i))}
              >
                Retirer
              </button>
            ) : null}
          </div>
        ))}
        {!valeurs.length ? <p className={s.hint}>Aucune entrée.</p> : null}
        {actif ? (
          <div>
            <button type="button" className={`${s.btn} ${s.btnSecondary} ${s.btnSmall}`} onClick={() => {
                setAjoutee(valeurs.length);
                onChange([...valeurs, '']);
              }}>
              {ajout}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function AvisConformiteEditor({ d, actif }: { d: DossierPoste; actif: boolean }) {
  const { brouillon, maj, toast } = useBrouillon();
  const { user } = useAuth();
  const parametres = useApi<ParametresImf>('/parametres');
  const ctx = useMemo(() => (parametres.data ? contexteDossier(d, parametres.data) : null), [d, parametres.data]);
  const identification = useMemo(() => (ctx ? identificationConformite(ctx) : null), [ctx]);
  const controles = useMemo(() => (ctx ? controlesConformite(ctx) : []), [ctx]);
  const [a, setA] = useState<AvisConformiteData>(() => normalizeAvisConformite(d.formulaires?.AVIS_CONFORMITE));
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [deIa, setDeIa] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [modifie, setModifie] = useState(false);
  const { avis } = useAvis(d.id, 'CONFORMITE');

  // Contrôles chiffrés toujours recalculés depuis le dossier (des faits, non éditables) ;
  // ils remplacent ceux enregistrés auparavant.
  const constats = useMemo(
    () => [...controles, ...a.constats.filter((c) => c.origine !== 'regle')],
    [a.constats, controles],
  );

  useEffect(() => {
    if (!brouillon.conformite) return;
    const { constats: repris, jet } = brouillon.conformite;
    setA((x) => {
      // Les constats déjà traités par la conformité gardent leur statut et leur justification.
      const avecConstats = { ...x, constats: fusionnerConstatsRepris(x.constats, repris), avisIaId: avis?.id ?? x.avisIaId };
      return jet ? fusionnerPremierJet(avecConstats, jet) : avecConstats;
    });
    if (jet) {
      setSuggestion(AVIS_CONFORMITE_LABELS[jet.avisSuggere]);
      setDeIa(true);
    }
    setModifie(true);
    maj({ conformite: null });
  }, [brouillon.conformite, maj, avis?.id]);

  const set = <K extends keyof AvisConformiteData>(k: K, v: AvisConformiteData[K]) => {
    setA((x) => ({ ...x, [k]: v }));
    setModifie(true);
  };
  const complet: AvisConformiteData = {
    ...a,
    constats,
    faiblesses: a.faiblesses.map((x) => x.trim()).filter(Boolean),
    recommandations: a.recommandations.map((x) => x.trim()).filter(Boolean),
    dateAvis: a.dateAvis || new Date().toISOString().slice(0, 10),
    signataire: a.signataire || d.titulaires.conformite?.displayName || user?.displayName || '',
  };
  const blocage = blocageTransmissionConformite(complet);
  const ouverts = constats.filter((c) => c.statut === 'NON_CONFORME').length;

  const enregistrer = async () => {
    setBusy(true);
    setErreur(null);
    try {
      await enregistrerFormulaire(d.id, 'AVIS_CONFORMITE', complet);
      setA(complet);
      setModifie(false);
      toast('Rapport de conformité enregistré');
      await rafraichir(`/instruction/dossiers/${d.id}`);
    } catch (e) {
      setErreur(msg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <div>
          <h3 className={s.cardTitle}>Rapport de risques et conformité</h3>
          <p className={s.cardSub}>
            {deIa
              ? '✦ Premier jet repris du copilote : relisez et ajustez avant d’enregistrer.'
              : 'Reprenez le premier jet du copilote ou rédigez directement, puis donnez votre avis.'}
          </p>
        </div>
        <div className={s.chips}>
          {ouverts ? <span className={`${s.chip} ${s.chipRed}`}>{ouverts} non conforme(s)</span> : null}
          <a className={s.linkBtn} href={`/documents/${d.id}/rapport-conformite`} target="_blank" rel="noopener noreferrer">
            Imprimer le rapport
          </a>
        </div>
      </div>
      <div className={`${s.stack} imf-gap-12`}>
        <div className={s.field}>
          <span className={s.label}>Identification du dossier</span>
          {identification ? <IdentificationConformiteTable id={identification} /> : <p className={s.hint}>Chargement…</p>}
        </div>

        <div className={s.field}>
          <span className={s.label}>Constats</span>
          <div className={`${s.stack} imf-gap-10`}>
            {constats.map((c) => (
              <div key={c.id} className={s.item} style={{ gridTemplateColumns: 'minmax(0,1fr)' }}>
                <div className={s.grid2} style={{ alignItems: 'start' }}>
                  <div>
                    <p className={s.itemText}>
                      <strong>{c.exigence}</strong>{' '}
                      {c.origine === 'regle' ? <span className={`${s.chip} ${s.chipBlue}`}>Contrôle automatique</span> : null}
                    </p>
                    {c.references ? <p className={s.itemFix}>📖 {c.references}</p> : null}
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {c.origine === 'regle' ? (
                      <span className={`${s.chip} ${c.statut === 'CONFORME' ? s.chipGreen : c.statut === 'NON_CONFORME' ? s.chipRed : s.chipAmber}`}>
                        {STATUT_CONSTAT_LABELS[c.statut]}
                      </span>
                    ) : (
                      <select
                        className={s.select}
                        aria-label={`Statut : ${c.exigence}`}
                        value={c.statut}
                        disabled={!actif}
                        onChange={(e) => {
                          const statut = e.target.value as (typeof STATUTS_CONSTAT)[number];
                          set('constats', a.constats.map((y) => (y.id === c.id ? { ...y, statut } : y)));
                        }}
                      >
                        {STATUTS_CONSTAT.map((st) => (
                          <option key={st} value={st}>{STATUT_CONSTAT_LABELS[st]}</option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
                {c.origine === 'regle' ? (
                  <p className={s.itemText}>{c.commentaire}</p>
                ) : (
                  <input
                    className={s.input}
                    placeholder="Commentaire / justification"
                    aria-label={`Commentaire : ${c.exigence}`}
                    value={c.commentaire}
                    disabled={!actif}
                    onChange={(e) => {
                      const v = e.target.value;
                      set('constats', a.constats.map((y) => (y.id === c.id ? { ...y, commentaire: v } : y)));
                    }}
                  />
                )}
              </div>
            ))}
            {!constats.some((c) => c.origine !== 'regle') ? (
              <p className={s.hint}>Aucun constat des manuels repris. Utilisez « Reprendre dans le rapport » dans le copilote.</p>
            ) : null}
          </div>
        </div>

        <div className={s.field}>
          <label className={s.label} htmlFor="ac-com">Commentaires</label>
          <textarea
            id="ac-com"
            className={`${s.textarea} ${deIa ? s.fieldIa : ''}`}
            rows={5}
            value={a.commentaires}
            disabled={!actif}
            onChange={(e) => set('commentaires', e.target.value)}
          />
        </div>
        <ListeEditable id="ac-fai" label="A. Avis — faiblesses relevées" valeurs={a.faiblesses} actif={actif} deIa={deIa} onChange={(v) => set('faiblesses', v)} ajout="Ajouter une faiblesse" />
        <ListeEditable id="ac-rec" label="B. Recommandations" valeurs={a.recommandations} actif={actif} deIa={deIa} onChange={(v) => set('recommandations', v)} ajout="Ajouter une recommandation" />

        <fieldset className={s.field} style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className={s.label}>Avis de risque et conformité</legend>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            {(Object.keys(AVIS_CONFORMITE_LABELS) as Array<keyof typeof AVIS_CONFORMITE_LABELS>).map((k) => (
              <label key={k} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="radio" name="ac-avis" value={k} checked={a.avis === k} disabled={!actif} onChange={() => set('avis', k)} />
                {AVIS_CONFORMITE_LABELS[k]}
              </label>
            ))}
            {suggestion ? <span className={s.hint}>✦ Le copilote suggère : {suggestion}</span> : null}
          </div>
        </fieldset>
        {a.avis === 'FAVORABLE_SOUS_RESERVE' ? (
          <div className={s.field}>
            <label className={s.label} htmlFor="ac-res">Réserve</label>
            <input
              id="ac-res"
              className={s.input}
              placeholder="ex. de conformité du taux"
              value={a.reserve}
              disabled={!actif}
              onChange={(e) => set('reserve', e.target.value)}
            />
          </div>
        ) : null}

        <div className={s.grid3}>
          <div className={s.field}>
            <label className={s.label} htmlFor="ac-lieu">Fait à</label>
            <input id="ac-lieu" className={s.input} value={a.lieu} disabled={!actif} onChange={(e) => set('lieu', e.target.value)} />
          </div>
          <div className={s.field}>
            <label className={s.label} htmlFor="ac-date">Le</label>
            <input id="ac-date" type="date" className={s.input} value={complet.dateAvis} disabled={!actif} onChange={(e) => set('dateAvis', e.target.value)} />
          </div>
          <div className={s.field}>
            <label className={s.label} htmlFor="ac-sig">Nom du signataire</label>
            <input id="ac-sig" className={s.input} value={complet.signataire} disabled={!actif} onChange={(e) => set('signataire', e.target.value)} />
          </div>
        </div>

        {actif && blocage ? <p className={s.errorText}>{blocage}</p> : null}
        {erreur ? <p className={s.errorText}>{erreur}</p> : null}
        {actif ? (
          <div>
            <button type="button" className={`${s.btn} ${s.btnPrimary}`} disabled={busy || !modifie || !ctx} onClick={() => void enregistrer()}>
              {busy ? 'Enregistrement…' : modifie ? 'Enregistrer le rapport' : 'Rapport enregistré'}
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

// ── PV (direction) / mémo PCA (Conseil) ────────────────────

export function PvPanel({ d, code }: { d: DossierPoste; code: 'DECISION_COMITE' | 'APPRO_PCA' }) {
  const { brouillon, maj } = useBrouillon();
  const f = (d.formulaires?.[code] ?? {}) as Record<string, any>;
  const pv = brouillon.pv ?? {
    montant: f.montantApprouve ?? '',
    dureeMois: f.dureeMois ?? '',
    observations: (code === 'APPRO_PCA' ? f.observationsCa : f.observations) ?? '',
    conditionsCa: f.conditionsCa ?? '',
  };
  useEffect(() => {
    if (!brouillon.pv) maj({ pv });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: 'montant' | 'dureeMois' | 'observations' | 'conditionsCa', v: string) => maj({ pv: { ...pv, [k]: v } });
  const devise = (d.payload as Record<string, any>)?.pret?.devise ?? (d.payload as Record<string, any>)?.devise ?? '';
  const montantUsd = d.seuil.montantUsd;
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <div>
          <h3 className={s.cardTitle}>{code === 'APPRO_PCA' ? 'Mémo d’approbation du Conseil' : 'Conditions à porter au PV du comité'}</h3>
          <p className={s.cardSub}>Pré-remplissez avec la note du copilote ; le document complet reste dans l’onglet Fiches.</p>
        </div>
        {montantUsd != null && code === 'DECISION_COMITE' ? (
          <span className={`${s.chip} ${Number(pv.montant || 0) > d.seuil.seuilConseilUsd ? s.chipAmber : s.chipGreen}`}>
            seuil Conseil {money(d.seuil.seuilConseilUsd)} $
          </span>
        ) : null}
      </div>
      <div className={s.grid3}>
        <div className={s.field}>
          <label className={s.label} htmlFor="pv-m">Montant approuvé {devise ? `(${devise})` : ''}</label>
          <input id="pv-m" className={s.input} inputMode="decimal" value={pv.montant} onChange={(e) => set('montant', e.target.value)} />
        </div>
        <div className={s.field}>
          <label className={s.label} htmlFor="pv-d">Durée (mois)</label>
          <input id="pv-d" className={s.input} inputMode="numeric" value={pv.dureeMois} onChange={(e) => set('dureeMois', e.target.value)} />
        </div>
        <div className={s.field}>
          <label className={s.label} htmlFor="pv-o">Observations</label>
          <input id="pv-o" className={s.input} value={pv.observations} onChange={(e) => set('observations', e.target.value)} />
        </div>
      </div>
      {code === 'APPRO_PCA' ? (
        <div className={s.field}>
          <label className={s.label} htmlFor="pv-c">Conditions du Conseil (reprises dans la lettre et le contrat)</label>
          <input
            id="pv-c"
            className={s.input}
            placeholder="ex. Obligation de faire les versements tous les jours"
            value={pv.conditionsCa ?? ''}
            onChange={(e) => set('conditionsCa', e.target.value)}
          />
        </div>
      ) : null}
    </section>
  );
}

/** Enregistre le PV / mémo avec la décision, juste avant la transition. */
export async function enregistrerPv(
  d: DossierPoste,
  code: 'DECISION_COMITE' | 'APPRO_PCA',
  pv: { montant: string; dureeMois: string; observations: string; conditionsCa?: string },
  decision: 'APPROUVE' | 'REJETE',
  motif: string,
) {
  const f = (d.formulaires?.[code] ?? {}) as Record<string, any>;
  const data =
    code === 'DECISION_COMITE'
      ? {
          ...f,
          decision,
          montantApprouve: decision === 'APPROUVE' ? pv.montant : f.montantApprouve ?? '',
          dureeMois: decision === 'APPROUVE' ? pv.dureeMois : f.dureeMois ?? '',
          observations: pv.observations,
          raisonsRejetReport: decision === 'REJETE' ? motif : f.raisonsRejetReport ?? '',
          dateComite: f.dateComite || new Date().toISOString().slice(0, 10),
        }
      : {
          ...f,
          decision,
          montantApprouve: decision === 'APPROUVE' ? pv.montant : f.montantApprouve ?? '',
          dureeMois: decision === 'APPROUVE' ? pv.dureeMois : f.dureeMois ?? '',
          observationsCa: decision === 'REJETE' ? motif : pv.observations,
          conditionsCa: decision === 'APPROUVE' ? (pv.conditionsCa ?? '').trim() : f.conditionsCa ?? '',
        };
  await enregistrerFormulaire(d.id, code, data);
}
