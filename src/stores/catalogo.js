import { defineStore } from 'pinia';
import { api } from '../api/actions';

let loadPromise = null;

export const useCatalogoStore = defineStore('catalogo', {
  state: () => ({
    enums: {},
    densidades: [],
    version: '',
    loaded: false
  }),

  getters: {
    estadosBloque: (s) => s.enums?.BLOQUES?.estado || ['Ingresado', 'En proceso', 'Procesado', 'Anulado'],
    estadosTaco: (s) => s.enums?.TACOS?.estado || ['Disponible', 'Asignado', 'Cortado', 'Liquidado', 'Scrap'],
    estadosOrden: (s) => s.enums?.ORDENES_CORTE?.estado || ['ASIGNADA', 'EN_CORTE', 'REPORTADA', 'CERRADA', 'ANULADA'],
    estadosPedido: (s) => s.enums?.PEDIDOS_PENDIENTES?.estado_proceso || ['PENDIENTE', 'EN_PROCESO', 'CUBIERTO'],
    tiposPieza: (s) => s.enums?.PEDIDOS_PENDIENTES?.tipo_pieza || ['PLANCHA', 'CABEZAL', 'LARGUERO'],
    categoriasMerma: (s) => s.enums?.REGISTRO_MERMAS?.categoria || [],
    fuentesRendimiento: (s) => s.enums?.RENDIMIENTOS_EMPIRICOS?.fuente || ['MEDIDO', 'ESTIMADO'],
    densidadPorKg: (s) => {
      const map = {};
      (s.densidades || []).forEach((d) => {
        map[Math.round(Number(d.kg_m3))] = d;
      });
      return map;
    }
  },

  actions: {
    async load(force = false) {
      if (this.loaded && !force) return;
      if (!loadPromise || force) {
        loadPromise = api.catalogo.enums().then((data) => {
          this.enums = data.enums || {};
          this.densidades = data.densidades || [];
          this.version = data.version || '';
          this.loaded = true;
          return data;
        }).finally(() => {
          loadPromise = null;
        });
      }
      return loadPromise;
    },

    codigoDensidad(kg) {
      const hit = this.densidadPorKg[Math.round(Number(kg))];
      return hit ? hit.codigo : `D-${Math.round(Number(kg))}`;
    }
  }
});
