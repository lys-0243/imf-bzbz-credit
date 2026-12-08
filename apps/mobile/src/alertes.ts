import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { DossierEtat } from '@imf/shared';

export type Alerte = {
  id: string;
  createdAt: string;
  fromEtat: DossierEtat | null;
  toEtat: DossierEtat;
  comment: string | null;
  dossier: {
    id: string;
    reference: string;
    etat: DossierEtat;
    clientName: string;
  };
  actor: { id: string; displayName: string; role: string } | null;
};

// Le « lu / non lu » reste sur l'appareil : date de la dernière alerte vue.
const keyFor = (userId: string) => `imf_alertes_vues_${userId}`;
const isWeb = Platform.OS === 'web';

export async function getAlertesVuesJusqua(userId: string) {
  if (isWeb) return localStorage.getItem(keyFor(userId));
  return SecureStore.getItemAsync(keyFor(userId));
}

export async function setAlertesVuesJusqua(userId: string, iso: string) {
  if (isWeb) {
    localStorage.setItem(keyFor(userId), iso);
    return;
  }
  await SecureStore.setItemAsync(keyFor(userId), iso);
}

export function isNonLue(a: Alerte, vuesJusqua: string | null) {
  return !vuesJusqua || a.createdAt > vuesJusqua;
}
