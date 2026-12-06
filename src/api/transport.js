import { queryCache } from './queryCache.js';

const URL_KEY = 'ec.apiUrl';

function envUrl() {
  let env = (import.meta.env?.VITE_API_URL || '').trim();
  if (env.includes('TU_DEPLOYMENT_ID')) env = '';
  return env;
}

export function getApiUrl() {
  const env = envUrl();
  if (env) {
    // La variable de entorno del host es la fuente de verdad.
    localStorage.removeItem(URL_KEY);
    return env;
  }
  return (localStorage.getItem(URL_KEY) || '').trim();
}

export function setApiUrl(url) {
  const clean = String(url || '').trim();
  const antes = (localStorage.getItem(URL_KEY) || '').trim();
  if (clean) localStorage.setItem(URL_KEY, clean);
  else localStorage.removeItem(URL_KEY);
  if (antes !== clean) queryCache.limpiarTodo();
}

export function apiUrlConfigured() {
  return Boolean(getApiUrl());
}

/**
 * Transporte unico hacia el Web App de Google Apps Script.
 * Se usa text/plain para que el navegador no dispare preflight CORS.
 */
export async function gasPost(body) {
  const url = getApiUrl();
  if (!url) {
    throw new Error('Falta configurar la URL del backend (/exec).');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal
    });
  } catch (e) {
    if (e && e.name === 'AbortError') {
      throw new Error('El servidor tardo mas de 60 segundos. Intenta nuevamente.');
    }
    throw new Error('No se pudo conectar con el backend. Revisa la red o la URL del Web App.');
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();

  if (/^\s*</.test(text)) {
    if (text.includes('accounts.google.com') || text.includes('Sign in')) {
      throw new Error('El Web App pide iniciar sesion de Google. Cambia el acceso del deployment a "Cualquier persona".');
    }
    throw new Error('El backend respondio HTML en lugar de JSON. Verifica que la URL termine en /exec.');
  }

  let json;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new Error('Respuesta invalida del backend.');
  }

  if (!json || typeof json !== 'object' || !('ok' in json)) {
    throw new Error('El backend no devolvio el sobre esperado (ok/data/error).');
  }
  return json;
}
