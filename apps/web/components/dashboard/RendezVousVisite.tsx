'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import {
  controleRendezVous,
  formatMontantSouhaite,
  libelleTelephone,
  montantSouhaiteFromPayload,
} from '@imf/shared';
import { ApiError, apiFetch } from '../../lib/api';
import { dashStyles as styles } from './DashboardShell';
import type { DossierDetailData } from './DossierDetailView';

/** Date du jour au format des champs `date` (fuseau du navigateur). */
function aujourdhui(decalageJours = 0): string {
  const d = new Date(Date.now() + decalageJours * 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const valeur = (v: unknown) => (v == null || String(v).trim() === '' ? '—' : String(v));

/**
 * Crédit AGR : après l'acte d'engagement, l'agent appelle le client puis fixe la
 * date de visite. À gauche le numéro et la date ; à droite un résumé du dossier,
 * en lecture seule, pour préparer l'appel.
 */
export function RendezVousVisite<T extends DossierDetailData>({
  data,
  onFixe,
}: {
  data: T;
  onFixe: (d: T) => void;
}) {
  const p = (data.payload ?? {}) as Record<string, any>;
  const [date, setDate] = useState('');
  const [heure, setHeure] = useState('');
  const [busy, setBusy] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const montant = montantSouhaiteFromPayload(p);
  const duree = p.dureeMois ?? p.pret?.dureeMois ?? p.dureeSemaines;
  const resume: Array<[string, string]> = [
    ['Client', valeur(data.client.fullName)],
    ['N° de compte', valeur(p.numeroCompte)],
    ['Produit', valeur(data.produit?.label ?? data.type)],
    ['Montant sollicité', formatMontantSouhaite(montant.montantSouhaite, montant.devise)],
    ['Durée', duree ? `${duree} ${p.dureeSemaines && !p.dureeMois ? 'semaines' : 'mois'}` : '—'],
    ['Motif du crédit', valeur(p.motifCredit)],
    ['Adresse du domicile', valeur(p.adresseDomicile)],
    ['Commune', valeur(data.client.commune?.name)],
  ];

  async function confirmer(e: FormEvent) {
    e.preventDefault();
    if (!date || !heure) {
      setErreur('Indiquez la date et l’heure de la visite');
      return;
    }
    const visiteAt = new Date(`${date}T${heure}`).toISOString();
    const probleme = controleRendezVous(visiteAt);
    if (probleme) {
      setErreur(probleme);
      return;
    }
    setBusy(true);
    setErreur(null);
    try {
      onFixe(
        await apiFetch<T>(`/agent/dossiers/${data.id}/rendez-vous`, {
          method: 'POST',
          body: JSON.stringify({ visiteAt }),
        }),
      );
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Impossible d’enregistrer la date de visite');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.rdvGrid}>
      <form className={styles.descenteCard} onSubmit={confirmer} aria-labelledby="rdv-titre">
        <h2 id="rdv-titre" className={styles.descenteCardTitle}>
          Fixer la visite
        </h2>
        <p className={styles.descenteCardHint}>
          Vous avez pris ce dossier. Appelez le client pour convenir de la visite terrain, puis indiquez la date
          retenue : le dossier s’ouvre ensuite.
        </p>
        <div className={styles.infoRow}>
          <span className={styles.infoLabel}>Téléphone du client</span>
          <span className={`${styles.infoValue} ${styles.rdvTel}`}>{libelleTelephone(p)}</span>
        </div>
        <div className={styles.rdvChamps}>
          <label className={styles.descenteField}>
            Date de la visite
            <input
              type="date"
              required
              value={date}
              min={aujourdhui()}
              max={aujourdhui(30)}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label className={styles.descenteField}>
            Heure
            <input type="time" required value={heure} onChange={(e) => setHeure(e.target.value)} />
          </label>
        </div>
        {erreur ? (
          <p className={styles.msgErr} role="alert">
            {erreur}
          </p>
        ) : null}
        <div className={styles.descenteFooterActions}>
          <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy}>
            {busy ? 'Enregistrement…' : 'Confirmer la visite'}
          </button>
          <Link href="/agent/dossiers-en-cours" className={`${styles.btn} ${styles.btnSecondary}`}>
            Retour à mes dossiers
          </Link>
        </div>
      </form>

      <section className={styles.descenteCard} aria-labelledby="rdv-resume">
        <h2 id="rdv-resume" className={styles.descenteCardTitle}>
          Dossier n° {data.reference}
        </h2>
        <div>
          {resume.map(([k, v]) => (
            <div key={k} className={styles.infoRow}>
              <span className={styles.infoLabel}>{k}</span>
              <span className={styles.infoValue}>{v}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
