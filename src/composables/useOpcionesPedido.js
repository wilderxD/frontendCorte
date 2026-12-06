import { unref } from 'vue';
import { api } from '../api/actions';
import { useQuery } from './useQuery';

function listaTacos(valor) {
  const lista = unref(valor);
  if (!Array.isArray(lista)) return [];
  return Array.from(new Set(
    lista.map((id) => String(id || '').trim()).filter(Boolean)
  )).sort();
}

/**
 * Opciones de tacos para una linea de pedido, con cache SWR de 30 s.
 *
 * El backend devuelve disponibilidad + rinde por taco; el componente hace
 * FIFO y cobertura. La clave se normaliza (tacos ordenados) para reutilizar
 * la cache entre aperturas con el mismo filtro.
 *
 * @param {string|import('vue').Ref<string>} idLinea
 * @param {Object} [opciones]
 * @param {number|import('vue').Ref<number>} [opciones.limite]
 * @param {string[]|import('vue').Ref<string[]>} [opciones.tacos]
 */
export function useOpcionesPedido(idLinea, opciones = {}) {
  function opcionesActuales() {
    return unref(opciones) || {};
  }

  function idActual() {
    return String(unref(idLinea) || '').trim();
  }

  function payloadActual() {
    const opts = opcionesActuales();
    const payload = { id_linea: idActual() };
    const limite = Number(unref(opts.limite));

    if (Number.isFinite(limite) && limite > 0) payload.limite = limite;

    const tacos = listaTacos(opts.tacos);
    if (tacos.length) payload.tacos = tacos;

    return payload;
  }

  return useQuery({
    key: () => ['pedidos.opciones', payloadActual()],
    fetcher: () => {
      const payload = payloadActual();
      return api.pedidos.opciones(payload.id_linea, {
        limite: payload.limite,
        tacos: payload.tacos
      });
    },
    maxAge: 30000,
    enabled: () => Boolean(idActual())
  });
}

export default useOpcionesPedido;
