export class ApiError extends Error {
  constructor(code, message, details, requestId) {
    super(message || code || 'Error');
    this.name = 'ApiError';
    this.code = code || 'INTERNAL';
    this.details = details || null;
    this.requestId = requestId || null;
  }
}

export const AUTH_RETRY_CODES = new Set(['AUTH_REQUIRED', 'TOKEN_EXPIRED', 'TOKEN_INVALID']);
export const AUTH_FATAL_CODES = new Set(['TOKEN_REVOKED', 'DEVICE_MISMATCH', 'CUENTA_BLOQUEADA']);

const MENSAJES = {
  VALIDATION: 'Revisa los datos ingresados.',
  NOT_FOUND: 'No se encontro el registro.',
  CONFLICT: 'La operacion choca con el estado actual.',
  AUTH_REQUIRED: 'Tu sesion termino. Vuelve a ingresar.',
  TOKEN_EXPIRED: 'Tu sesion expiro. Vuelve a ingresar.',
  TOKEN_INVALID: 'Token invalido. Vuelve a ingresar.',
  TOKEN_REVOKED: 'La sesion fue revocada. Vuelve a ingresar.',
  DEVICE_MISMATCH: 'Esta sesion pertenece a otro equipo.',
  CREDENCIALES_INVALIDAS: 'Usuario o contrasena incorrectos.',
  FORBIDDEN: 'Tu rol no tiene permiso para esta accion.',
  DEBE_CAMBIAR_PASSWORD: 'Debes cambiar la contrasena antes de continuar.',
  RATE_LIMITED: 'Demasiados intentos. Espera unos minutos.',
  CUENTA_BLOQUEADA: 'La cuenta esta bloqueada temporalmente.',
  LOCK_TIMEOUT: 'El sistema esta ocupado. Intenta nuevamente.',
  QUOTA: 'Se alcanzo un limite de Google. Intenta mas tarde.',
  INTERNAL: 'Error interno del servidor.'
};

export function mensajeDeError(err) {
  if (!err) return MENSAJES.INTERNAL;
  if (err instanceof ApiError) {
    if (err.code === 'VALIDATION' && err.message) return err.message;
    if (err.code === 'CONFLICT' && err.message) return err.message;
    if (err.code === 'NOT_FOUND' && err.message) return err.message;
    if (err.code === 'FORBIDDEN' && err.message) return err.message;
    return MENSAJES[err.code] || err.message || MENSAJES.INTERNAL;
  }
  return err.message || MENSAJES.INTERNAL;
}
