/**
 * Téléphone du client (RDC) : +243 suivi de 9 chiffres. Accepte 0XXXXXXXXX,
 * 243XXXXXXXXX et +243XXXXXXXXX, avec espaces, tirets ou points.
 */
export function normaliserTelephoneRdc(v: string | null | undefined): string | null {
  const brut = String(v ?? '').replace(/[\s.\-()]/g, '');
  const m = /^(?:\+?243|0)(\d{9})$/.exec(brut);
  return m ? `+243${m[1]}` : null;
}

/** Numéro affiché, avec le numéro du CBS quand la réception l'a modifié. */
export function libelleTelephone(payload: Record<string, any> | null | undefined): string {
  const tel = String(payload?.telephone ?? '').trim();
  if (!tel) return '—';
  const cbs = String(payload?.bankingLookup?.telephoneCbs ?? '').trim();
  const meme = (normaliserTelephoneRdc(cbs) ?? cbs) === (normaliserTelephoneRdc(tel) ?? tel);
  return cbs && !meme ? `${tel} (modifié à la réception ; CBS : ${cbs})` : tel;
}
