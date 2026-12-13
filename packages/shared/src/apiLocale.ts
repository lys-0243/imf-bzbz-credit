/**
 * Séparation des environnements : en développement, le web et le mobile
 * n'appellent que l'API locale (machine ou réseau local). Une URL d'API en
 * ligne laissée dans l'environnement (ex. EXPO_PUBLIC_API_URL de production)
 * est ignorée, pour ne jamais lire ni écrire dans les données de production
 * depuis un poste de développement.
 */

function estIpv4Privee(hote: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hote);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 127 || // boucle locale
    a === 10 || // réseau privé (dont 10.0.2.2 : l'hôte vu de l'émulateur Android)
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31)
  );
}

/** Vrai si l'URL désigne la machine de développement ou le réseau local. */
export function estUrlApiLocale(url: string): boolean {
  let hote: string;
  try {
    hote = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return (
    hote === 'localhost' ||
    hote === '[::1]' ||
    hote === '::1' ||
    hote.endsWith('.local') ||
    hote.endsWith('.localhost') ||
    estIpv4Privee(hote)
  );
}

/**
 * URL d'API à utiliser en développement : celle configurée si elle est
 * locale, sinon `parDefaut` (toujours locale). `ignoree` rapporte l'URL en
 * ligne écartée, pour l'avertir dans la console.
 */
export function urlApiDeveloppement(
  configuree: string | undefined,
  parDefaut: string,
): { url: string; ignoree: string | null } {
  const valeur = configuree?.trim();
  if (!valeur) return { url: parDefaut, ignoree: null };
  if (estUrlApiLocale(valeur)) return { url: valeur, ignoree: null };
  return { url: parDefaut, ignoree: valeur };
}
