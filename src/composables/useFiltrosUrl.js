import { onBeforeUnmount, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

function canon(obj) {
  return Object.keys(obj).sort().map((k) => k + '=' + obj[k]).join('&');
}

function leer(valor, tipo) {
  if (valor === undefined || valor === null) return undefined;
  const s = Array.isArray(valor) ? valor[0] : String(valor);
  if (tipo === 'number') {
    const n = Number(s);
    return Number.isFinite(n) ? n : undefined;
  }
  if (tipo === 'bool') return s === '1' || s === 'true';
  return s;
}

/**
 * Sincroniza filtros con la query string para que sobrevivan a un F5,
 * se puedan compartir por enlace y funcionen con atras/adelante.
 *
 * @param {Object} filtros objeto reactivo de la vista
 * @param {Object} spec clave -> 'string' | 'number' | 'bool'
 * @param {Object} [options] defaults y alCambiar (refetch en back/forward)
 */
export function useFiltrosUrl(filtros, spec, options) {
  const opts = options || {};
  const route = useRoute();
  const router = useRouter();
  const claves = Object.keys(spec);
  const defaults = opts.defaults || {};

  let timer = null;
  let aplicando = false;

  function aplicar(query) {
    let cambio = false;
    claves.forEach((k) => {
      if (query[k] === undefined) {
        if (k in defaults && filtros[k] !== defaults[k]) {
          filtros[k] = defaults[k];
          cambio = true;
        }
        return;
      }
      const valor = leer(query[k], spec[k]);
      if (valor !== undefined && filtros[k] !== valor) {
        filtros[k] = valor;
        cambio = true;
      }
    });
    return cambio;
  }

  aplicar(route.query);

  function queryDeRuta() {
    const out = {};
    claves.forEach((k) => {
      if (route.query[k] !== undefined) {
        out[k] = Array.isArray(route.query[k]) ? route.query[k][0] : route.query[k];
      }
    });
    return out;
  }

  function serializar() {
    const out = {};
    claves.forEach((k) => {
      const valor = filtros[k];
      if (valor === '' || valor === null || valor === undefined) return;
      if (spec[k] === 'bool') {
        if (valor) out[k] = '1';
        return;
      }
      if (defaults[k] !== undefined && String(valor) === String(defaults[k])) return;
      out[k] = String(valor);
    });
    return out;
  }

  watch(filtros, () => {
    if (aplicando) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      const query = serializar();
      if (canon(query) === canon(queryDeRuta())) return;
      aplicando = true;
      router.replace({ query }).finally(() => {
        setTimeout(() => { aplicando = false; }, 0);
      });
    }, 250);
  }, { deep: true });

  watch(() => route.query, (query) => {
    if (aplicando) return;
    const cambio = aplicar(query);
    if (cambio && typeof opts.alCambiar === 'function') opts.alCambiar();
  });

  onBeforeUnmount(() => {
    if (timer) clearTimeout(timer);
  });
}

export default useFiltrosUrl;
