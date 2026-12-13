import { Platform } from 'react-native';
import { urlApiDeveloppement } from '@imf/shared';

// Émulateur Android : 10.0.2.2 = localhost du PC.
// Appareil physique : IP LAN du PC dans apps/mobile/.env (EXPO_PUBLIC_API_URL).
// Navigateur (Expo web) : EXPO_PUBLIC_WEB_API_URL, sinon même hôte que la
// page sur le port 3001 — indépendant de l'IP LAN, qui change selon le réseau.
//
// En développement (__DEV__), seule une API locale est acceptée : une URL en
// ligne (ex. https://api.lepasteur.store) est ignorée. Les builds EAS
// (preview/production, eas.json) utilisent l'API en ligne.
function resoudreApiUrl(): string {
  const configuree =
    Platform.OS === 'web'
      ? process.env.EXPO_PUBLIC_WEB_API_URL
      : process.env.EXPO_PUBLIC_API_URL;
  const parDefaut =
    Platform.OS === 'web'
      ? `http://${window.location.hostname}:3001`
      : 'http://10.0.2.2:3001';
  if (!__DEV__) return configuree || parDefaut;
  const { url, ignoree } = urlApiDeveloppement(configuree, parDefaut);
  if (ignoree) {
    console.warn(
      `[dev] API en ligne ${ignoree} ignorée : en local, l'app n'appelle que l'API locale (${url}).`,
    );
  }
  return url;
}

export const API_URL = resoudreApiUrl();
