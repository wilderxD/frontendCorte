<script setup>
import { computed, ref, watch } from 'vue';
import { ChevronDown, ChevronRight, Users, Wand2 } from 'lucide-vue-next';
import DensidadChip from '../ui/DensidadChip.vue';
import AppSpinner from '../ui/AppSpinner.vue';
import EmptyState from '../ui/EmptyState.vue';
import LineasPedidoTabla from './LineasPedidoTabla.vue';
import PedidoGrupo from './PedidoGrupo.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { useQuery } from '../../composables/useQuery';
import { useAuthStore } from '../../stores/auth';
import { medidaPieza, m3Num, unidades } from '../../utils/format';

const props = defineProps({
  grupo: { type: Object, required: true },
  tipo: { type: String, default: 'medida' },
  abierto: Boolean,
  payloadBase: { type: Object, default: null },
  recarga: { type: Number, default: 0 },
  pedidos: { type: Array, default: () => [] },
  pedidoAbierto: { type: String, default: '' }
});
const emit = defineEmits([
  'toggle',
  'historial',
  'planificar',
  'asignar',
  'planificar-medida',
  'planificar-cliente',
  'toggle-pedido',
  'planificar-pedido'
]);

const auth = useAuthStore();
const LIMIT = 100;
const offset = ref(0);

const esMedida = computed(() => props.tipo === 'medida');
const usaPedidos = computed(() => (
  !esMedida.value && Array.isArray(props.pedidos) && props.pedidos.length > 0
));

const etiqueta = computed(() => {
  if (esMedida.value) {
    return medidaPieza(props.grupo.largo_m, props.grupo.ancho_m, props.grupo.espesor_m);
  }
  return props.grupo.etiqueta || props.grupo.cliente || 'Sin cliente';
});

const densidadCodigo = computed(() => {
  const d = Number(props.grupo.densidad_kg_m3);
  return Number.isFinite(d) && d > 0 ? `D-${Math.round(d)}` : 'S/D';
});

const sinDatos = computed(() => {
  if (!esMedida.value) return false;
  const l = Number(props.grupo.largo_m);
  const a = Number(props.grupo.ancho_m);
  const e = Number(props.grupo.espesor_m);
  const d = Number(props.grupo.densidad_kg_m3);
  return (
    Number(props.grupo.lineas_sin_datos || 0) > 0 ||
    !(Number.isFinite(l) && l > 0) ||
    !(Number.isFinite(a) && a > 0) ||
    !(Number.isFinite(e) && e > 0) ||
    !(Number.isFinite(d) && d > 0)
  );
});

const puedePlanificarMedida = computed(() => (
  esMedida.value &&
  auth.can('ordenes.crear') &&
  Boolean(props.grupo.planificable) &&
  Number(props.grupo.saldo_pendiente || 0) > 0
));

const puedePlanificarCliente = computed(() => (
  !esMedida.value &&
  auth.can('ordenes.crear') &&
  Number(props.grupo.saldo_pendiente || 0) > 0
));

const panelId = computed(() => {
  const raw = esMedida.value
    ? props.grupo.key
    : (props.grupo.cliente || '__SIN_CLIENTE__');
  return 'grupo-' + props.tipo + '-' + String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_');
});

const payloadLineas = computed(() => {
  if (!props.payloadBase) return null;
  const filtro = esMedida.value
    ? { medida: props.grupo.key }
    : { cliente: props.grupo.cliente || '__SIN_CLIENTE__' };
  return {
    ...props.payloadBase,
    ...filtro,
    limit: LIMIT,
    offset: offset.value
  };
});

const consulta = useQuery({
  key: () => ['pedidos.list', payloadLineas.value || { grupo: 'inactivo', tipo: props.tipo }],
  fetcher: async () => api.pedidos.list(payloadLineas.value),
  maxAge: 120000,
  enabled: () => props.abierto && Boolean(payloadLineas.value) && !usaPedidos.value
});

const items = computed(() => consulta.data.value?.items || []);
const total = computed(() => Number(consulta.data.value?.total || 0));
const cargando = computed(() => (
  props.abierto && !usaPedidos.value && (
    consulta.loading.value ||
    (!consulta.data.value && !consulta.error.value && Boolean(payloadLineas.value))
  )
));
const errorMsg = computed(() => (
  consulta.error.value ? mensajeDeError(consulta.error.value) : ''
));
const refrescando = computed(() => consulta.refreshing.value);

watch(
  () => props.abierto,
  (abierto) => {
    if (!abierto) return;
    offset.value = 0;
    if (!usaPedidos.value && payloadLineas.value) consulta.cargar();
  },
  { immediate: true }
);

watch(
  () => props.recarga,
  () => {
    if (!props.abierto) return;
    if (!usaPedidos.value) consulta.refrescar();
  }
);

function alternar() {
  emit('toggle');
}

function cambiarOffset(nuevo) {
  offset.value = Math.max(0, Number(nuevo) || 0);
  consulta.cargar();
}

function reintentar() {
  consulta.refrescar();
}

function planificarMedida() {
  if (!puedePlanificarMedida.value) return;
  emit('planificar-medida', props.grupo);
}

function planificarCliente() {
  if (!puedePlanificarCliente.value) return;
  emit('planificar-cliente', props.grupo);
}
</script>

<template>
  <div class="bg-white">
    <div class="flex flex-wrap items-start gap-2 px-3 py-2.5">
      <button
        type="button"
        class="flex min-w-0 flex-1 items-start gap-2 text-left"
        :aria-expanded="abierto"
        :aria-controls="panelId"
        @click="alternar"
      >
        <component
          :is="abierto ? ChevronDown : ChevronRight"
          class="mt-0.5 h-4 w-4 shrink-0 text-muted"
        />
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-1.5">
            <p
              class="truncate text-sm font-semibold text-ink"
              :class="esMedida ? 'num' : ''"
              :title="etiqueta"
            >
              {{ etiqueta }}
            </p>
            <template v-if="esMedida">
              <DensidadChip :kg="grupo.densidad_kg_m3" :codigo="densidadCodigo" compact />
              <span class="font-mono text-[10px] text-muted">{{ grupo.tipo_pieza || '—' }}</span>
              <span
                v-if="sinDatos"
                class="chip border-amber-300 bg-amber-50 px-1.5 py-0 text-[10px] font-semibold text-amber-800"
              >
                Sin datos
              </span>
            </template>
          </div>

          <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
            <span v-if="esMedida">
              <Users class="mr-0.5 inline h-3 w-3" />
              {{ grupo.clientes || 0 }} cliente(s)
            </span>
            <span>{{ grupo.lineas || 0 }} línea(s) · {{ grupo.pedidos || 0 }} pedido(s)</span>
            <span>
              Requerido
              <span class="num font-medium text-ink">{{ unidades(grupo.piezas_requeridas) }}</span>
            </span>
            <span>
              Producido
              <span class="num font-medium text-emerald-700">{{ unidades(grupo.piezas_producidas) }}</span>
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
              Vol. pendiente
              <span class="num font-medium text-ink">{{ m3Num(grupo.volumen_pendiente_m3) }} m³</span>
            </span>
            <span v-if="Number(grupo.dias_atraso_max || 0) > 0" class="font-semibold text-bad">
              Atraso máx. +{{ grupo.dias_atraso_max }} d
            </span>
          </div>
        </div>
      </button>

      <div v-if="puedePlanificarMedida || puedePlanificarCliente" class="ml-auto shrink-0">
        <button
          v-if="puedePlanificarMedida"
          type="button"
          class="btn btn-primary btn-sm"
          @click="planificarMedida"
        >
          <Wand2 class="h-3.5 w-3.5" /> Planificar medida
        </button>
        <button
          v-if="puedePlanificarCliente"
          type="button"
          class="btn btn-primary btn-sm"
          @click="planificarCliente"
        >
          <Wand2 class="h-3.5 w-3.5" /> Planificar cliente
        </button>
      </div>
    </div>

    <div
      v-if="abierto"
      :id="panelId"
      class="border-t border-line bg-canvas/30"
    >
      <div v-if="usaPedidos" class="divide-y divide-line">
        <PedidoGrupo
          v-for="p in pedidos"
          :key="(p.id_pedido || 'SIN_PEDIDO') + '|' + (p.cliente || '')"
          :grupo="p"
          :cliente="grupo.cliente || ''"
          :abierto="pedidoAbierto === p.id_pedido"
          :payload-base="payloadBase"
          :recarga="recarga"
          @toggle="emit('toggle-pedido', p.id_pedido)"
          @historial="emit('historial', $event)"
          @planificar="emit('planificar', $event)"
          @asignar="emit('asignar', $event)"
          @planificar-pedido="emit('planificar-pedido', { pedido: $event, cliente: grupo.cliente || '' })"
        />
      </div>

      <template v-else>
        <div v-if="refrescando" class="px-3 pt-2 text-[10px] text-muted">Actualizando…</div>
        <AppSpinner v-if="cargando" :loading="true" />
        <AppSpinner
          v-else-if="errorMsg && !items.length"
          :error="errorMsg"
          @retry="reintentar"
        />
        <EmptyState
          v-else-if="!items.length"
          title="Sin líneas"
          message="No hay líneas activas para este grupo con los filtros actuales."
        />
        <LineasPedidoTabla
          v-else
          :items="items"
          :total="total"
          :limit="LIMIT"
          :offset="offset"
          @historial="emit('historial', $event)"
          @planificar="emit('planificar', $event)"
          @asignar="emit('asignar', $event)"
          @paginar="cambiarOffset"
        />
      </template>
    </div>
  </div>
</template>
