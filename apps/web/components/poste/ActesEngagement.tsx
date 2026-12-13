'use client';

import { useState } from 'react';
import { docStyles } from '../documents/DocumentKit';
import { dateHeure, type DossierPoste } from '../../lib/poste';
import s from './poste.module.css';

/** Agents successifs du dossier et leurs actes d'engagement (signature, retrait par le RC). */
export function ActesEngagement({ d }: { d: DossierPoste }) {
  const [ouvert, setOuvert] = useState<string | null>(null);
  const actes = d.actesEngagement ?? [];
  if (!actes.length) return null;
  return (
    <div className={`${s.card} imf-mb-12`}>
      <h3 className={`${s.cardTitle} imf-mb-12`}>Actes d’engagement des agents</h3>
      <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {actes.map((a) => (
          <li key={a.id} style={{ padding: '12px 0', borderBottom: '1px solid var(--imf-border-subtle)' }}>
            <div className={s.chips}>
              <strong>{a.agent.displayName}</strong>
              {a.retireAt ? <span className={`${s.chip} ${s.chipRed}`}>Retiré</span> : null}
            </div>
            <p className={`${s.hint} imf-mt-4`}>
              Signé le {dateHeure(a.signeAt)}
              {a.retireAt ? ` — retiré le ${dateHeure(a.retireAt)}` : ''}
            </p>
            {a.motifRetrait ? <p className={`${s.itemFix} imf-mt-4`}>Motif du retrait : {a.motifRetrait}</p> : null}
            <button
              type="button"
              className={`${s.btn} ${s.btnGhost} imf-mt-4`}
              onClick={() => setOuvert(ouvert === a.id ? null : a.id)}
              aria-expanded={ouvert === a.id}
            >
              {ouvert === a.id ? 'Masquer l’acte' : 'Voir l’acte'}
            </button>
            {ouvert === a.id ? (
              // HTML figé à la signature, produit par le serveur avec valeurs échappées.
              <div className={`${docStyles.docContent} imf-mt-4`} dangerouslySetInnerHTML={{ __html: a.contenuHtml }} />
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
