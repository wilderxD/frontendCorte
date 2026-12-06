import { onBeforeUnmount, onMounted, ref } from 'vue';
import { api } from '../api/actions';

const MIN_MS = 1000;
const MAX_MS = 120000;
const DEFAULT_MS = 30000;

function leerIntervalo(cada) {
  const base = Number(cada) > 0 ? Number(cada) : DEFAULT_MS;
  try {
    const override = Number(localStorage.getItem('ec.autoRefreshMs'));
    if (override > 0) return Math.min(Math.max(override, MIN_MS), MAX_MS);
  } catch (e) {
    /* sin storage se usa el valor por defecto */
  }
  return Math.min(Math.max(base, MIN_MS), MAX_MS);
}

/**
 * Sondeo barato de cambios por area.
 *
 * Consulta `sistema.revision` cada N segundos y solo llama a `alCambiar`
 * cuando la huella cambio. Se pausa en segundo plano, con modales abiertos o
 * mientras la vista esta ocupada. Si el sondeo falla, aplica backoff.
 *
 * @param {Object} options
 * @param {string[]} options.areas areas a vigilar
 * @param {Function} options.alCambiar se invoca cuando la revision cambia
 * @param {number} [options.cada=30000] intervalo base
 * @param {boolean|Function} [options.pausar] pausa el sondeo
 */
export function useAutoRefresh(options) {
  const opts = options || {};
  const areas = Array.isArray(opts.areas) ? opts.areas.slice() : [];
  const base = leerIntervalo(opts.cada);
  const soloEnfoque = opts.soloEnfoque === true;

  const revision = ref('');
  const fallos = ref(0);
  const ultimoChequeo = ref(0);

  let timer = null;
  let enVuelo = false;
  let vivo = true;
  let intervaloActual = base;

  function pausado() {
    if (typeof opts.pausar === 'function' && opts.pausar()) return true;
    if (typeof document !== 'undefined' && document.hidden) return true;
    return false;
  }

  function programar(ms) {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!vivo) return;
    timer = setTimeout(tick, Math.max(MIN_MS, ms));
  }

  async function tick() {
    timer = null;
    if (!vivo) return;

    if (pausado() || enVuelo) {
      if (!soloEnfoque) programar(intervaloActual);
      return;
    }

    enVuelo = true;
    try {
      const data = await api.sistema.revision(areas.length ? areas : undefined);
      fallos.value = 0;
      intervaloActual = base;
      ultimoChequeo.value = Date.now();

      const actual = String((data && data.revision) || '');
      if (!actual) {
        if (!soloEnfoque) programar(intervaloActual);
        return;
      }

      if (!revision.value) {
        revision.value = actual;
      } else if (actual !== revision.value) {
        revision.value = actual;
        if (typeof opts.alCambiar === 'function') {
          try {
            await opts.alCambiar();
          } catch (e) {
            /* la vista ya informa sus propios errores */
          }
        }
      }
    } catch (e) {
      fallos.value += 1;
      intervaloActual = Math.min(base * Math.pow(2, Math.min(fallos.value, 3)), MAX_MS);
    } finally {
      enVuelo = false;
      if (!soloEnfoque) programar(intervaloActual);
    }
  }

  function revisarAhora() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    return tick();
  }

  function alVolver() {
    if (typeof document !== 'undefined' && document.hidden) return;
    revisarAhora();
  }

  onMounted(() => {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', alVolver);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', alVolver);
    }
    if (!soloEnfoque) programar(base);
  });

  onBeforeUnmount(() => {
    vivo = false;
    if (timer) clearTimeout(timer);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', alVolver);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', alVolver);
    }
  });

  return {
    revision,
    fallos,
    ultimoChequeo,
    intervalo: intervaloActual,
    revisarAhora
  };
}

export default useAutoRefresh;
