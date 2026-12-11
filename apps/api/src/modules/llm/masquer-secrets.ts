/**
 * Les messages d'erreur des appels IA sont affichés dans le back-office et
 * enregistrés en base (avis, pronostic, journal d'audit) : ils ne doivent
 * jamais contenir de secret. Une clé mal saisie dans l'environnement peut se
 * retrouver dans le message d'une erreur réseau (ex. en-tête invalide).
 */
const MOTIFS: Array<[RegExp, string]> = [
  // Clés Anthropic (sk-ant-api…, sk-ant-usr…)
  [/\bsk-ant-[A-Za-z0-9_-]+/g, 'sk-ant-***'],
  // En-têtes d'authentification : "Bearer xxx", "x-api-key: xxx"
  [/Bearer\s+[^\s"',]+/gi, 'Bearer ***'],
  [/(x-api-key["']?\s*[:=]\s*["']?)[^\s"',]+/gi, '$1***'],
  // Valeur d'en-tête citée par fetch/undici : Headers.append: "…" is an invalid header value
  [/(Headers\.(?:append|set)\s*:\s*)"[^"]*"/g, '$1"***"'],
];

export function masquerSecrets(texte: string): string {
  return MOTIFS.reduce((t, [re, rempl]) => t.replace(re, rempl), texte);
}

/** Message d'erreur sûr à afficher et à enregistrer (secrets masqués, 500 car. max). */
export function texteErreurSur(e: unknown): string {
  const brut = e instanceof Error ? e.message : String(e);
  return masquerSecrets(brut).slice(0, 500);
}
