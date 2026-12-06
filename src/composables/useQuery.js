import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { queryCache } from '../api/queryCache';

// Deduplicacion entre instancias que piden la misma clave a la vez.
const pendientes = new Map();

/**
 * Consulta con cache y revalidacion en segundo plano (SWR).
 *
 * Con cache: `data` queda disponible en el primer render y `loading` es false.
 * Sin cache: `loading` es true hasta la primera respuesta.
 *
 * `key` puede ser un arreglo [accion, payload] o una funcion que lo devuelva,
 * para claves que dependen de filtros. Las vistas con filtros deben llamar a
 * `cargar()` cuando cambien; asi el debounce de busqueda sigue funcionando.
 *
 * @param {Object} options
 * @param {[string, Object]|Function} options.key accion + payload
 * @param {Function} options.fetcher promesa que devuelve los datos
 * @param {number} [options.maxAge=60000] frescura antes de revalidar
 * @param {boolean|Function} [options.enabled=true] permite pausar la consulta
 */
export function useQuery(options) {
  const opts = options || {};
  const maxAge = Number(opts.maxAge) > 0 ? Number(opts.maxAge) : 60000;

  const data = shallowRef(null);
  const loading = ref(false);
  const refreshing = ref(false);
  const error = ref(null);
  const desdeCache = ref(false);
  const actualizadoEn = ref(0);

  let vivo = true;

  function parActual() {
    const raw = typeof opts.key === 'function' ? opts.key() : opts.key;
    const arr = Array.isArray(raw) ? raw : [raw, {}];
    return { action: String(arr[0] || ''), payload: arr[1] || {} };
  }

  function habilitado() {
    if (typeof opts.enabled === 'function') return opts.enabled() !== false;
    return opts.enabled !== false;
  }

  function aplicar(hit) {
    data.value = hit.data;
    actualizadoEn.value = hit.ts;
    desdeCache.value = true;
  }

  async function ejecutar(flags) {
    const forzar = Boolean(flags && flags.forzar);
    const silencioso = Boolean(flags && flags.silencioso);
    const par = parActual();

    if (!habilitado() || !par.action) return data.value;
    error.value = null;

    const hit = queryCache.get(par.action, par.payload);

    if (hit) {
      aplicar(hit);
      if (!forzar && Date.now() - hit.ts < maxAge) return hit.data;
    }

    const hayDatos = data.value !== null;
    if (silencioso || hayDatos) refreshing.value = true;
    else loading.value = true;

    const startedAt = Date.now();
    try {
      const res = await ejecutarFetcher(par, startedAt);
      if (!vivo) return res;
      data.value = res;
      actualizadoEn.value = Date.now();
      desdeCache.value = false;
      return res;
    } catch (e) {
      if (vivo) error.value = e;
      return undefined;
    } finally {
      if (vivo) {
        loading.value = false;
        refreshing.value = false;
      }
    }
  }

  function ejecutarFetcher(par, startedAt) {
    const cacheKey = queryCache.key(par.action, par.payload);
    const invalidadoEn = queryCache.invalidadoEn(par.action);
    const enVuelo = pendientes.get(cacheKey);

    // No reutilizar una peticion que salio antes de una mutacion.
    if (enVuelo && enVuelo.startedAt > invalidadoEn) return enVuelo.promise;

    const entrada = { startedAt };
    entrada.promise = Promise.resolve()
      .then(() => opts.fetcher())
      .then((res) => {
        queryCache.set(par.action, par.payload, res, { startedAt });
        return res;
      })
      .finally(() => {
        const actual = pendientes.get(cacheKey);
        if (actual === entrada) pendientes.delete(cacheKey);
      });

    pendientes.set(cacheKey, entrada);
    return entrada.promise;
  }

  const inicial = parActual();
  if (inicial.action) {
    const hit = queryCache.get(inicial.action, inicial.payload);
    if (hit) aplicar(hit);
  }

  onMounted(() => {
    if (!habilitado()) return;
    if (data.value === null) {
      ejecutar();
      return;
    }
    // Con cache: se pinta al instante y se revalida en segundo plano.
    ejecutar({ forzar: true, silencioso: true });
  });

  onBeforeUnmount(() => {
    vivo = false;
  });

  return {
    data,
    loading,
    refreshing,
    error,
    desdeCache,
    actualizadoEn,
    // Usa la cache si sigue fresca; si no, revalida.
    cargar: () => ejecutar(),
    // Fuerza la revalidacion (boton Actualizar, despues de una mutacion).
    refrescar: () => ejecutar({ forzar: true, silencioso: true }),
    invalidar: () => {
      const par = parActual();
      queryCache.invalidar(par.action);
    }
  };
}

export default useQuery;
