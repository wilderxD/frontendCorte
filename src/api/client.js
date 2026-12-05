import { gasPost } from './transport.js';
import { ApiError, AUTH_RETRY_CODES, AUTH_FATAL_CODES } from './errors.js';
import {
  deviceId,
  getAccessToken,
  setAccessToken,
  getRefreshToken,
  saveRefresh,
  isPersisted,
  clearSession
} from './session.js';

let refreshing = null;
const expiredHandlers = new Set();

export function onSessionExpired(fn) {
  expiredHandlers.add(fn);
  return () => expiredHandlers.delete(fn);
}

function emitExpired() {
  expiredHandlers.forEach((fn) => {
    try {
      fn();
    } catch (e) {
      /* noop */
    }
  });
}

async function doRefresh() {
  const token = getRefreshToken();
  if (!token) {
    const err = new ApiError('AUTH_REQUIRED', 'No hay sesion activa');
    emitExpired();
    throw err;
  }

  let res;
  try {
    res = await gasPost({
      action: 'auth.refresh',
      payload: { refresh_token: token, device_id: deviceId() }
    });
  } catch (e) {
    clearSession();
    emitExpired();
    throw new ApiError('AUTH_REQUIRED', e.message);
  }

  if (!res.ok) {
    clearSession();
    emitExpired();
    throw new ApiError(res.error?.code, res.error?.message, res.error?.details, res.meta?.requestId);
  }

  setAccessToken(res.data.access_token);
  saveRefresh(res.data.refresh_token, isPersisted());
  return res.data;
}

export function refreshSession() {
  if (!refreshing) {
    refreshing = doRefresh().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

export async function call(action, payload = {}, opts = {}) {
  const withAuth = opts.auth !== false;
  const body = { action, payload, device_id: deviceId() };
  if (withAuth && getAccessToken()) body.token = getAccessToken();

  let res;
  try {
    res = await gasPost(body);
  } catch (e) {
    throw new ApiError('NETWORK', e.message);
  }

  if (res.ok) return res.data;

  const err = new ApiError(
    res.error?.code,
    res.error?.message,
    res.error?.details,
    res.meta?.requestId
  );

  if (withAuth && AUTH_FATAL_CODES.has(err.code)) {
    clearSession();
    emitExpired();
    throw err;
  }

  if (withAuth && AUTH_RETRY_CODES.has(err.code) && getRefreshToken() && !opts._retried) {
    await refreshSession();
    return call(action, payload, { ...opts, _retried: true });
  }

  throw err;
}
