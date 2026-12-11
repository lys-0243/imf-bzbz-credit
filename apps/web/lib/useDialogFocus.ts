'use client';

import { useEffect, useRef } from 'react';

const FOCUSABLES =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLES)].filter(
    (el) => el.offsetParent !== null || el === document.activeElement,
  );
}

/**
 * Gestion du focus d'une fenêtre modale : place le focus dans la fenêtre à l'ouverture
 * (élément marqué `data-autofocus`, sinon premier champ, sinon premier bouton qui n'est pas
 * un fond « Fermer »), garde Tab / Maj+Tab à l'intérieur, ferme sur Échap et rend le focus
 * à l'élément qui avait ouvert la fenêtre.
 */
export function useDialogFocus<T extends HTMLElement = HTMLDivElement>(
  open: boolean,
  onClose?: () => void,
) {
  const ref = useRef<T>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const root = ref.current;
    if (!root) return;
    const opener = document.activeElement as HTMLElement | null;

    const premier = window.setTimeout(() => {
      if (root.contains(document.activeElement)) return;
      const liste = focusables(root).filter((el) => !el.hasAttribute('data-dialog-backdrop'));
      const cible =
        root.querySelector<HTMLElement>('[data-autofocus]') ??
        liste.find((el) => el.matches('input, select, textarea')) ??
        liste[0] ??
        root;
      if (cible === root && !root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1');
      cible.focus();
    }, 0);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onCloseRef.current) {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const liste = focusables(root).filter((el) => !el.hasAttribute('data-dialog-backdrop'));
      if (liste.length === 0) {
        e.preventDefault();
        return;
      }
      const first = liste[0];
      const last = liste[liste.length - 1];
      const actif = document.activeElement as HTMLElement | null;
      if (!actif || !root.contains(actif)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && actif === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && actif === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      window.clearTimeout(premier);
      document.removeEventListener('keydown', onKey, true);
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [open]);

  return ref;
}
