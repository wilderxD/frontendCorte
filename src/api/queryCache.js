/**
 * Cache de consultas del frontend (stale-while-revalidate).
 *
 * - Memoria: instantanea al cambiar de pestaña dentro de la SPA.
 * - sessionStorage: sobrevive F5 y "atras" en la misma pestana.
 * - Nunca guarda mutaciones, errores ni datos de sesion.
 * - La clave incluye el usuario y la version del formato.
 */
const CACHE_VERSION = 1;
const PREFIX = 'ec.qc.';
const SCOPE_KEY = PREFIX + 'scope';
const MAX_ENTRIES = 40;
const MAX_ENTRY_BYTES = 200 * 1024;
const HARD_TTL_MS = 10 * 60 * 1000;

function almacen() {
  try {
    if (typeof sessionStorage === 'undefined' || !sessionStorage) return null;
    return sessionStorage;
  } catch (e) {
    return null;
  }
}

function leerScope() {
  try {
    const store = almacen();
    return (store && store.getItem(SCOPE_KEY)) || 'anon';
  } catch (e) {
    return 'anon';
  }
}

let scope = leerScope();
const memoria = new Map();
const invalidados = new Map();

function serializar(valor) {
  if (valor === null || valor === undefined) return 'null';
  const tipo = typeof valor;
  if (tipo === 'number' || tipo === 'boolean') return String(valor);
  if (tipo === 'string') return JSON.stringify(valor);
  if (Array.isArray(valor)) {
    return '[' + valor.map(serializar).join(',') + ']';
  }
  if (tipo === 'object') {
    const claves = Object.keys(valor).sort().filter((k) => valor[k] !== undefined);
    return '{' + claves.map((k) => JSON.stringify(k) + ':' + serializar(valor[k])).join(',') + '}';
  }
  return JSON.stringify(String(valor));
}

function claveDe(action, payload) {
  return PREFIX + CACHE_VERSION + '|' + scope + '|' + action + '|' + serializar(payload || {});
}

function accionDeClave(key) {
  const partes = String(key || '').split('|');
  return partes.length >= 3 ? partes[2] : '';
}

function tamano(valor) {
  try {
    return JSON.stringify(valor).length;
  } catch (e) {
    return Infinity;
  }
}

function podarMemoria() {
  while (memoria.size > MAX_ENTRIES) {
    const primera = memoria.keys().next().value;
    memoria.delete(primera);
  }
}

function limpiarPersistencia(excepto) {
  const store = almacen();
  if (!store) return;
  try {
    const claves = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.indexOf(PREFIX) === 0 && k !== excepto) claves.push(k);
    }
    claves.forEach((k) => store.removeItem(k));
  } catch (e) {
    /* sin storage no hay nada que limpiar */
  }
}

function vigente(ts) {
  return Number(ts) > 0 && Date.now() - Number(ts) <= HARD_TTL_MS;
}

export const queryCache = {
  VERSION: CACHE_VERSION,

  key: claveDe,

  get(action, payload) {
    const key = claveDe(action, payload);

    const enMemoria = memoria.get(key);
    if (enMemoria) {
      if (!vigente(enMemoria.ts)) {
        memoria.delete(key);
        try { almacen()?.removeItem(key); } catch (e) { /* noop */ }
        return null;
      }
      memoria.delete(key);
      memoria.set(key, enMemoria);
      return { data: enMemoria.data, ts: enMemoria.ts };
    }

    const store = almacen();
    if (!store) return null;

    let raw = null;
    try {
      raw = store.getItem(key);
    } catch (e) {
      return null;
    }
    if (!raw) return null;

    let entrada = null;
    try {
      entrada = JSON.parse(raw);
    } catch (e) {
      entrada = null;
    }

    if (!entrada || entrada.v !== CACHE_VERSION || !vigente(entrada.ts)) {
      try { store.removeItem(key); } catch (e) { /* noop */ }
      return null;
    }

    memoria.set(key, { data: entrada.data, ts: entrada.ts, action });
    podarMemoria();
    return { data: entrada.data, ts: entrada.ts };
  },

  /**
   * @param {Object} [meta] meta.startedAt permite descartar respuestas que
   * salieron antes de una invalidacion (evita recachear datos viejos).
   */
  set(action, payload, data, meta) {
    const startedAt = meta && meta.startedAt ? Number(meta.startedAt) : 0;
    for (const [prefijo, cuando] of invalidados.entries()) {
      if (startedAt && action.indexOf(prefijo) === 0 && startedAt <= cuando) {
        return false;
      }
    }

    const key = claveDe(action, payload);
    const ts = Date.now();
    const entrada = { data, ts, action };

    memoria.set(key, entrada);
    podarMemoria();

    const store = almacen();
    if (!store) return true;

    const serializado = JSON.stringify({ v: CACHE_VERSION, ts, data });
    if (serializado.length > MAX_ENTRY_BYTES) {
      try { store.removeItem(key); } catch (e) { /* noop */ }
      return true;
    }

    try {
      store.setItem(key, serializado);
    } catch (e) {
      // Cuota llena: se descarta la persistencia y se conserva la memoria.
      try {
        limpiarPersistencia(SCOPE_KEY);
        store.setItem(key, serializado);
      } catch (e2) {
        /* solo memoria */
      }
    }

    return true;
  },

  invalidar(prefijo) {
    const p = String(prefijo || '');
    if (!p) return;
    invalidados.set(p, Date.now());

    Array.from(memoria.keys()).forEach((key) => {
      if (accionDeClave(key).indexOf(p) === 0) memoria.delete(key);
    });

    const store = almacen();
    if (!store) return;
    try {
      const claves = [];
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (k && k.indexOf(PREFIX) === 0 && k !== SCOPE_KEY &&
            accionDeClave(k).indexOf(p) === 0) {
          claves.push(k);
        }
      }
      claves.forEach((k) => store.removeItem(k));
    } catch (e) {
      /* noop */
    }
  },

  /**
   * Momento de la ultima invalidacion que afecta a una accion.
   * Permite descartar peticiones que salieron antes de la mutacion.
   */
  invalidadoEn(action) {
    const a = String(action || '');
    let ultimo = 0;
    for (const [prefijo, cuando] of invalidados.entries()) {
      if (a.indexOf(prefijo) === 0 && cuando > ultimo) ultimo = cuando;
    }
    return ultimo;
  },

  limpiarTodo() {
    memoria.clear();
    invalidados.clear();
    limpiarPersistencia(SCOPE_KEY);
  },

  setScope(next) {
    const valor = String(next || 'anon');
    if (valor === scope) return;
    this.limpiarTodo();
    scope = valor;
    try {
      const store = almacen();
      if (store) store.setItem(SCOPE_KEY, scope);
    } catch (e) {
      /* noop */
    }
  },

  getScope() {
    return scope;
  },

  stats() {
    return {
      scope,
      entradas: memoria.size,
      version: CACHE_VERSION
    };
  },

  _reset() {
    memoria.clear();
    invalidados.clear();
    scope = 'anon';
    limpiarPersistencia(null);
  }
};

export default queryCache;
