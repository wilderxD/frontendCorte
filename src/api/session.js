const REFRESH_KEY = 'ec.refresh';
const DEVICE_KEY = 'ec.device';
const PERSIST_KEY = 'ec.persist';

let accessToken = null;

export function deviceId() {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

export function getAccessToken() {
  return accessToken;
}

export function setAccessToken(token) {
  accessToken = token || null;
}

export function getRefreshToken() {
  return sessionStorage.getItem(REFRESH_KEY) || localStorage.getItem(REFRESH_KEY) || '';
}

export function isPersisted() {
  return localStorage.getItem(PERSIST_KEY) === '1';
}

export function saveRefresh(token, persist) {
  clearRefresh();
  if (!token) return;
  if (persist) {
    localStorage.setItem(REFRESH_KEY, token);
    localStorage.setItem(PERSIST_KEY, '1');
  } else {
    sessionStorage.setItem(REFRESH_KEY, token);
    localStorage.removeItem(PERSIST_KEY);
  }
}

export function clearRefresh() {
  sessionStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(PERSIST_KEY);
}

export function clearSession() {
  accessToken = null;
  clearRefresh();
}
