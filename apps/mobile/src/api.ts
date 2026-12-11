import { Platform } from 'react-native';
import { API_URL } from './config';
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'imf_access_token';

// SecureStore n'existe pas sur le web : on se rabat sur localStorage.
const isWeb = Platform.OS === 'web';

export async function getToken() {
  if (isWeb) return localStorage.getItem(TOKEN_KEY);
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setToken(token: string | null) {
  if (isWeb) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
    return;
  }
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

/** Délai maximal d'un appel : l'API de production peut mettre ~15 s à démarrer. */
const DELAI_MS = 45_000;

export type ApiErrorKind = 'reseau' | 'delai' | 'session' | 'serveur' | 'requete';

/** Erreur d'appel avec un message en français, lisible par le guichet. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly kind: ApiErrorKind,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  const isFormData =
    typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (!isFormData && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DELAI_MS);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
      signal: options.signal ?? controller.signal,
    });
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      throw new ApiError(
        'Le serveur ne répond pas. Vérifiez la connexion puis réessayez.',
        'delai',
      );
    }
    throw new ApiError(
      'Pas de connexion au serveur. Vérifiez le réseau puis réessayez.',
      'reseau',
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }
  if (!res.ok) {
    if (res.status === 401) {
      throw new ApiError(
        typeof data?.message === 'string' && path.startsWith('/auth/')
          ? data.message
          : 'Votre session a expiré. Reconnectez-vous.',
        'session',
        401,
      );
    }
    if (res.status >= 500) {
      throw new ApiError(
        'Le serveur a rencontré un problème. Réessayez dans un instant.',
        'serveur',
        res.status,
      );
    }
    let msg = `La demande a été refusée (${res.status}).`;
    if (typeof data?.message === 'string') msg = data.message;
    else if (Array.isArray(data?.message)) msg = data.message.join(' ; ');
    else if (Array.isArray(data?.issues)) {
      msg = data.issues
        .map((i: any) => i?.message || i?.path?.join?.('.') || '')
        .filter(Boolean)
        .join(' ; ') || msg;
    }
    throw new ApiError(msg, 'requete', res.status);
  }
  return data as T;
}
