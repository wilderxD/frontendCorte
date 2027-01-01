<script setup>
import { computed, ref, watch } from 'vue';
import { ChevronDown, ChevronRight, Wand2 } from 'lucide-vue-next';
import AppSpinner from '../ui/AppSpinner.vue';
import EmptyState from '../ui/EmptyState.vue';
import LineasPedidoTabla from './LineasPedidoTabla.vue';
import RequerimientoTacos from './RequerimientoTacos.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { useQuery } from '../../composables/useQuery';
import { useAuthStore } from '../../stores/auth';
import { calcularPlanCliente } from '../../utils/plan';
import { fecha, m3Num, unidades } from '../../utils/format';

const props = defineProps({
  grupo: { type: Object, required: true },
  cliente: { type: String, default: '' },
  abierto: Boolean,
  payloadBase: { type: Object, default: null },
  recarga: { type: Number, default: 0 }
});
const emit = defineEmits(['toggle', 'historial', 'planificar', 'asignar', 'planificar-pedido']);

const auth = useAuthStore();
const LIMIT = 100;
const EPS = 1e-6;
const offset = ref(0);

function r6(v) {
  return Math.round((Number(v) || 0) * 1e6) / 1e6;
}

function densidadKey(kg) {
  return String(Math.round(Number(kg) || 0));
}

function densidadTexto(kg) {
  const d = Number(kg);
  return Number.isFinite(d) && d > 0 ? `D-${Math.round(d)}` : 'S/D';
}

const claveCliente = computed(() => props.cliente || '__SIN_CLIENTE__');
const esSinPedido = computed(() => (
  !props.grupo?.id_pedido || String(props.grupo.id_pedido) === 'SIN_PEDIDO'
));
const panelId = computed(() => (
  'pedido-' + String(props.grupo?.id_pedido || 'sin-pedido').replace(/[^a-zA-Z0-9_-]/g, '_')
));

const puedeBloque = computed(() => (
  auth.can('sugerencias.precorte') && auth.can('precorte.crear')
));

// --- Opciones de planificacion del pedido ---
const payloadOpciones = computed(() => {
  if (!props.abierto) return null;
  const p = { cliente: claveCliente.value, limite: 200 };
  if (!esSinPedido.value) p.id_pedido = String(props.grupo.id_pedido);
  return p;
});

const consultaOpciones = useQuery({
  key: () => ['pedidos.opcionesCliente', payloadOpciones.value || { pedido: 'inactivo' }],
  fetcher: () => api.pedidos.opcionesCliente(payloadOpciones.value),
  maxAge: 30000,
  enabled: () => props.abierto && Boolean(payloadOpciones.value)
});

const opcionesData = computed(() => consultaOpciones.data.value || null);
const errorOpciones = computed(() => (
  consultaOpciones.error.value ? mensajeDeError(consultaOpciones.error.value) : ''
));

const lineasParaPlan = computed(() => {
  const data = opcionesData.value;
  if (!data) return [];
  const lineas = data.lineas || [];
  if (!esSinPedido.value) return lineas;
  return lineas.filter((l) => !l.id_pedido);
});

const plan = computed(() => {
  const data = opcionesData.value;
  if (!data) return null;
  return calcularPlanCliente(lineasParaPlan.value, data.grupos_densidad || [], {
    limite: data.limite,
    tacos_disponibles: data.tacos_disponibles,
    truncado: data.truncado
  });
});

const cargandoReq = computed(() => (
  props.abierto && (
    consultaOpciones.loading.value ||
    (!opcionesData.value && !errorOpciones.value && Boolean(payloadOpciones.value))
  )
));

// --- Sugerencia de cortes por densidad (solo JEFE/ADMIN, sin crear precortes) ---
const sugerencias = ref({});
const sugLoading = ref(false);
let sugSeq = 0;

const faltantesPorDensidad = computed(() => {
  const map = new Map();
  if (!plan.value) return map;
  (plan.value.lineas || []).forEach((l) => {
    if (Number(l.faltante || 0) <= EPS) return;
    const dk = densidadKey(l.densidad_kg_m3);
    if (!map.has(dk)) {
      map.set(dk, {
        densidad: Number(l.densidad_kg_m3) || 0,
        lineas: [],
        cubierto: {}
      });
    }
    const g = map.get(dk);
    g.lineas.push(String(l.id_linea));
    if (Number(l.cubierto || 0) > EPS) g.cubierto[String(l.id_linea)] = Number(l.cubierto);
  });
  return map;
});

async function cargarSugerencias() {
  const seq = ++sugSeq;
  if (!props.abierto || !puedeBloque.value || !plan.value || faltantesPorDensidad.value.size === 0) {
    sugerencias.value = {};
    sugLoading.value = false;
    return;
  }
  sugLoading.value = true;
  const out = {};
  try {
    for (const [dk, g] of faltantesPorDensidad.value.entries()) {
      if (seq !== sugSeq) return;
      try {
        const resp = await api.bloques.list({
          densidad_kg_m3: g.densidad,
          con_restante: true,
          limit: 200
        });
        if (seq !== sugSeq) return;
        const items = (resp?.items || [])
          .filter((b) => {
            const e = String(b.estado || '');
            return e === 'Ingresado' || e === 'En proceso';
          })
          .sort((a, b) => {
            const fa = String(a.fecha_ingreso || '');
            const fb = String(b.fecha_ingreso || '');
            if (fa !== fb) return fa < fb ? -1 : 1;
            return String(a.id_bloque || '').localeCompare(String(b.id_bloque || ''));
          });
        const bloque = items[0];
        if (!bloque) {
          out[dk] = {
            nota: `Sin bloque con largo disponible de ${densidadTexto(g.densidad)}.`
          };
          continue;
        }
        const payload = {
          id_bloque: String(bloque.id_bloque),
          lineas: g.lineas,
          limite_tacos: 200
        };
        if (Object.keys(g.cubierto).length) payload.cobertura_previa = g.cubierto;
        const sug = await api.sugerencias.precorte(payload);
        if (seq !== sugSeq) return;
        out[dk] = { bloque, sug };
      } catch (e) {
        if (seq !== sugSeq) return;
        out[dk] = { error: mensajeDeError(e) };
      }
    }
    if (seq !== sugSeq) return;
    sugerencias.value = out;
  } finally {
    if (seq === sugSeq) sugLoading.value = false;
  }
}

const requerimientoPedidos = computed(() => {
  if (!plan.value) return [];
  const porDensidad = sugerencias.value || {};
  const lineasPorMedida = new Map();
  (plan.value.lineas || []).forEach((l) => {
    const k = densidadKey(l.densidad_kg_m3) + '|' + l.medida_key;
    if (!lineasPorMedida.has(k)) lineasPorMedida.set(k, []);
    lineasPorMedida.get(k).push(l);
  });

  return (plan.value.pedidos || []).map((p) => ({
    ...p,
    medidas: (p.medidas || []).map((m) => {
      const dk = densidadKey(m.densidad_kg_m3);
      const info = porDensidad[dk] || null;
      const lineasMedida = lineasPorMedida.get(dk + '|' + m.medida_key) || [];
      const ids = new Set(lineasMedida.map((l) => String(l.id_linea)));
      const row = {
        ...m,
        tacos_stock: Number(m.tacos_necesarios || 0),
        tacos_por_cortar: null,
        piezas_por_cortar: null,
        sin_cobertura: null,
        tacos: m.tacos || [],
        por_cortar: [],
        nota_por_cortar: ''
      };

      if (!puedeBloque.value) {
        row.nota_por_cortar = 'Requiere planificación (sin permiso para sugerir precorte).';
        return row;
      }
      if (!info) {
        row.nota_por_cortar = sugLoading.value
          ? 'Calculando cortes de bloque…'
          : 'Sin sugerencia de bloque.';
        return row;
      }
      if (info.error) {
        row.nota_por_cortar = info.error;
        return row;
      }
      if (!info.sug) {
        row.tacos_por_cortar = 0;
        row.piezas_por_cortar = 0;
        row.sin_cobertura = r6(m.faltante);
        row.nota_por_cortar = info.nota || 'Sin bloque compatible.';
        return row;
      }

      const sug = info.sug;
      const entradas = (sug.cobertura || []).filter((c) => ids.has(String(c.id_linea)));
      const porCortar = entradas.map((c) => ({
        id_bloque: info.bloque?.id_bloque || '',
        codigo_lote: info.bloque?.codigo_lote || '',
        espesor_m: c.thickness_m,
        tacos: c.tacos,
        pieces_per_taco: c.pieces_per_taco,
        cobertura: c.cobertura_unidades,
        exceso: c.exceso_unidades
      }));
      const tacosPorCortar = porCortar.reduce((acc, c) => acc + Number(c.tacos || 0), 0);
      const piezasPorCortar = r6(porCortar.reduce((acc, c) => acc + Number(c.cobertura || 0), 0));
      row.tacos_por_cortar = tacosPorCortar;
      row.piezas_por_cortar = piezasPorCortar;
      row.por_cortar = porCortar;
      row.sin_cobertura = r6(Math.max(0, Number(m.faltante || 0) - piezasPorCortar));
      if (!porCortar.length) {
        row.nota_por_cortar = 'El bloque seleccionado no cubre esta medida.';
      } else if (sug.plan_valido === false) {
        row.nota_por_cortar = 'Requiere revisión: ' + (sug.plan_error || 'plan inválido');
      }
      return row;
    })
  }));
});

// --- Lineas del pedido ---
const payloadLineas = computed(() => {
  if (!props.payloadBase || !props.abierto) return null;
  const p = {
    ...props.payloadBase,
    cliente: claveCliente.value,
    limit: LIMIT,
    offset: offset.value
  };
  if (!esSinPedido.value) p.id_pedido = String(props.grupo.id_pedido);
  return p;
});

const consultaLineas = useQuery({
  key: () => ['pedidos.list', payloadLineas.value || { pedido: 'inactivo' }],
  fetcher: async () => api.pedidos.list(payloadLineas.value),
  maxAge: 120000,
  enabled: () => props.abierto && Boolean(payloadLineas.value)
});

const itemsLineas = computed(() => {
  const arr = consultaLineas.data.value?.items || [];
  if (!esSinPedido.value) return arr;
  return arr.filter((p) => !p.id_pedido);
});
const totalLineas = computed(() => {
  if (esSinPedido.value) return itemsLineas.value.length;
  return Number(consultaLineas.data.value?.total || 0);
});
const cargandoLineas = computed(() => (
  props.abierto && (
    consultaLineas.loading.value ||
    (!consultaLineas.data.value && !consultaLineas.error.value && Boolean(payloadLineas.value))
  )
));
const errorLineas = computed(() => (
  consultaLineas.error.value ? mensajeDeError(consultaLineas.error.value) : ''
));
const refrescandoLineas = consultaLineas.refreshing;

function reintentarLineas() {
  consultaLineas.refrescar();
}

function reintentarOpciones() {
  consultaOpciones.refrescar();
}

function cambiarOffset(nuevo) {
  offset.value = Math.max(0, Number(nuevo) || 0);
  consultaLineas.cargar();
}

function alternar() {
  emit('toggle');
}

watch(
  () => props.abierto,
  (open) => {
    if (!open) {
      offset.value = 0;
      return;
    }
    offset.value = 0;
    consultaOpciones.cargar();
    consultaLineas.cargar();
  },
  { immediate: true }
);

watch(
  () => props.recarga,
  () => {
    if (!props.abierto) return;
    consultaOpciones.refrescar();
    consultaLineas.refrescar();
  }
);

watch(
  () => [
    props.abierto,
    props.recarga,
    puedeBloque.value,
    plan.value
      ? plan.value.lineas.map((l) => `${l.id_linea}:${l.cubierto}:${l.faltante}`).join('|')
      : ''
  ],
  () => {
    if (!props.abierto) {
      sugSeq += 1;
      sugerencias.value = {};
      sugLoading.value = false;
      return;
    }
    cargarSugerencias();
  }
);
</script>

<template>
  <div class="bg-white" :data-pedido="grupo.id_pedido">
    <div class="flex flex-wrap items-start gap-2 px-3 py-2">
      <button
        type="button"
        class="flex min-w-0 flex-1 items-start gap-2 text-left"
        :aria-expanded="abierto"
        :aria-controls="panelId"
        @click="alternar"
      >
        <component :is="abierto ? ChevronDown : ChevronRight" class="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-1.5">
            <p class="truncate font-mono text-xs font-semibold text-ink" :title="grupo.id_pedido">
              #{{ grupo.etiqueta || grupo.id_pedido || 'Sin pedido' }}
            </p>
            <span v-if="grupo.cliente" class="truncate text-[11px] text-ink-soft">{{ grupo.cliente }}</span>
            <span
              v-if="Number(grupo.dias_atraso_max || 0) > 0"
              class="chip border-red-200 bg-red-50 px-1.5 py-0 text-[10px] font-semibold text-bad"
            >
              +{{ grupo.dias_atraso_max }} d
            </span>
          </div>
          <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
            <span v-if="grupo.fecha_entrega">Entrega {{ fecha(grupo.fecha_entrega) }}</span>
            <span>{{ grupo.lineas || 0 }} línea(s) · {{ grupo.medidas || 0 }} medida(s)</span>
            <span>
              Requerido <span class="num font-medium text-ink">{{ unidades(grupo.piezas_requeridas) }}</span>
            </span>
            <span>
              Producido <span class="num font-medium text-emerald-700">{{ unidades(grupo.piezas_producidas) }}</span>
            </span>
            <span>
              Saldo
              <span
                class="num font-semibold"
                :class="Number(grupo.saldo_pendiente || 0) > 0 ? 'text-amber-700' : 'text-muted'"
              >
                {{ unidades(grupo.saldo_pendiente) }}
              </span>
            </span>
            <span>
              Vol. pendiente <span class="num font-medium text-ink">{{ m3Num(grupo.volumen_pendiente_m3) }} m³</span>
            </span>
          </div>
        </div>
      </button>
      <div v-if="auth.can('ordenes.crear') && Number(grupo.saldo_pendiente || 0) > 0" class="ml-auto shrink-0">
        <button
          type="button"
          class="btn btn-primary btn-sm"
          @click="emit('planificar-pedido', grupo)"
        >
          <Wand2 class="h-3.5 w-3.5" /> Planificar pedido
        </button>
      </div>
    </div>

    <div
      v-if="abierto"
      :id="panelId"
      class="space-y-3 border-t border-line bg-canvas/30 p-3"
    >
      <RequerimientoTacos
        :pedidos="requerimientoPedidos"
        :loading="cargandoReq"
        :error="errorOpciones"
        @reintentar="reintentarOpciones"
      />

      <div class="rounded border border-line bg-white">
        <div class="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
          <p class="text-xs font-semibold text-ink">Líneas del pedido</p>
          <span v-if="refrescandoLineas" class="text-[10px] text-muted">Actualizando…</span>
        </div>
        <AppSpinner v-if="cargandoLineas" :loading="true" />
        <AppSpinner v-else-if="errorLineas && !itemsLineas.length" :error="errorLineas" @retry="reintentarLineas" />
        <EmptyState
          v-else-if="!itemsLineas.length"
          title="Sin líneas"
          message="No hay líneas activas para este pedido con los filtros actuales."
        />
        <LineasPedidoTabla
          v-else
          :items="itemsLineas"
          :total="totalLineas"
          :limit="LIMIT"
          :offset="offset"
          @historial="emit('historial', $event)"
          @planificar="emit('planificar', $event)"
          @asignar="emit('asignar', $event)"
          @paginar="cambiarOffset"
        />
      </div>
    </div>
  </div>
</template>
