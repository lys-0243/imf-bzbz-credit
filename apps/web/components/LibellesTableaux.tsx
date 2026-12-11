'use client';

import { useEffect } from 'react';

const CHAMPS = 'input:not([type="hidden"]), select, textarea';

function texte(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function aUnNom(el: HTMLElement): boolean {
  if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return true;
  if (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) return true;
  return el.closest('label') !== null;
}

/** En-tête de colonne (dernière ligne du thead) à l'index de la cellule, colspan compris. */
function enTeteColonne(cell: HTMLTableCellElement): string {
  const table = cell.closest('table');
  const ligneEnTete = table?.tHead?.rows[table.tHead.rows.length - 1];
  if (!ligneEnTete || !cell.parentElement) return '';
  let position = 0;
  for (const c of (cell.parentElement as HTMLTableRowElement).cells) {
    if (c === cell) break;
    position += c.colSpan || 1;
  }
  let cumul = 0;
  for (const th of ligneEnTete.cells) {
    cumul += th.colSpan || 1;
    if (cumul > position) return texte(th);
  }
  return '';
}

/** Libellé de ligne : première cellule de la ligne si elle ne contient pas de champ. */
function enTeteLigne(cell: HTMLTableCellElement): string {
  const first = (cell.parentElement as HTMLTableRowElement | null)?.cells[0];
  if (!first || first === cell || first.querySelector(CHAMPS)) return '';
  return texte(first);
}

function nommer(racine: ParentNode) {
  racine.querySelectorAll<HTMLElement>(`td ${CHAMPS.split(', ').join(', td ')}`).forEach((champ) => {
    if (champ.dataset.libelleAuto === undefined && aUnNom(champ)) return;
    const cell = champ.closest('td') as HTMLTableCellElement | null;
    if (!cell) return;
    const libelle = [enTeteLigne(cell), enTeteColonne(cell)]
      .filter((t, i, all) => t && all.indexOf(t) === i)
      .join(', ');
    if (!libelle) return;
    if (champ.getAttribute('aria-label') !== libelle) champ.setAttribute('aria-label', libelle);
    champ.dataset.libelleAuto = '';
  });
}

/**
 * Donne un nom accessible aux champs saisis dans des tableaux (fiches CF, grilles) qui
 * n'en ont pas : « libellé de ligne, en-tête de colonne ». Les champs déjà nommés
 * (label, aria-label, aria-labelledby) ne sont pas touchés.
 */
export function LibellesTableaux() {
  useEffect(() => {
    let prevu = 0;
    const planifier = () => {
      if (prevu) return;
      prevu = window.requestAnimationFrame(() => {
        prevu = 0;
        nommer(document);
      });
    };
    planifier();
    const obs = new MutationObserver(planifier);
    obs.observe(document.body, { childList: true, subtree: true });
    return () => {
      obs.disconnect();
      if (prevu) window.cancelAnimationFrame(prevu);
    };
  }, []);
  return null;
}
