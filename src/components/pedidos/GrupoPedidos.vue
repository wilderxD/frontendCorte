<script setup>
import { computed, ref, watch } from 'vue';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  History,
  Users,
  Wand2
} from 'lucide-vue-next';
import DensidadChip from '../ui/DensidadChip.vue';
import EstadoBadge from '../ui/EstadoBadge.vue';
import EstadoErpBadge from '../ui/EstadoErpBadge.vue';
import PaginationBar from '../ui/PaginationBar.vue';
import EmptyState from '../ui/EmptyState.vue';
import AppSpinner from '../ui/AppSpinner.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { useQuery } from '../../composables/useQuery';
import { useAuthStore } from '../../stores/auth';
import { fecha, medidaPieza, m3Num, numeroPedido, unidades } from '../../utils/format';

const props = defineProps({
  grupo: { type: Object, required: true },
  tipo: { type: String, default: 'medida' },
  abierto: Boolean,
  payloadBase: { type: Object, default: null },
  recarga: { type: Number, default: 0 }
});
const emit = defineEmits([
  'toggle',
  'historial',
  'planificar',
  'asignar',
  'planificar-medida'
]);

const auth = useAuthStore();
const LIMIT = 100;
const offset = ref(0);

const esMedida = computed(() => props.tipo === 'medida');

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
  enabled: () => props.abierto && Boolean(payloadLineas.value)
});

const items = computed(() => consulta.data.value?.items || []);
const total = computed(() => Number(consulta.data.value?.total || 0));
const cargando = computed(() => (
  props.abierto && (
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
    if (payloadLineas.value) consulta.cargar();
  },
  { immediate: true }
);

watch(
  () => props.recarga,
  () => {
    if (!props.abierto) return;
    consulta.refrescar();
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

      <div v-if="puedePlanificarMedida" class="ml-auto shrink-0">
        <button
          type="button"
          class="btn btn-primary btn-sm"
          @click="planificarMedida"
        >
          <Wand2 class="h-3.5 w-3.5" /> Planificar medida
        </button>
      </div>
    </div>

    <div
      v-if="abierto"
      :id="panelId"
      class="border-t border-line bg-canvas/30"
    >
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
      <template v-else>
        <div class="table-wrap">
          <table class="w-full border-collapse">
            <thead class="bg-canvas/60">
              <tr>
                <th class="th">Pedido / cliente</th>
                <th class="th">Producto</th>
                <th class="th">Medida</th>
                <th class="th text-right">Requerida</th>
                <th class="th text-right">Producida</th>
                <th class="th text-right">Saldo</th>
                <th class="th">Estado ERP</th>
                <th class="th">Producción</th>
                <th class="th"></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in items" :key="p.id_linea" class="row-hover">
                <td class="td">
                  <p class="font-mono text-xs font-semibold text-ink" :title="p.id_pedido">
                    {{ numeroPedido(p) }}
                  </p>
                  <p class="truncate text-[11px] text-ink-soft">{{ p.cliente || 'Sin cliente' }}</p>
                  <p class="text-[10px] text-muted">
                    Entrega: {{ fecha(p.fecha_entrega) }}
                    <span v-if="p.dias_atraso > 0" class="font-semibold text-bad">
                      · +{{ p.dias_atraso }} d
                    </span>
                  </p>
                </td>
                <td class="td max-w-[240px]">
                  <p class="truncate text-xs text-ink-soft">{{ p.nombre }}</p>
                  <p class="font-mono text-[10px] text-muted">{{ p.codigo }} · {{ p.tipo_pieza }}</p>
                </td>
                <td class="td num text-[11px] text-ink-soft">
                  {{ medidaPieza(p.largo_m, p.ancho_m, p.espesor_m) }}
                </td>
                <td class="td text-right num text-xs">{{ unidades(p.cantidad_requerida) }}</td>
                <td class="td text-right num text-xs text-emerald-700">{{ unidades(p.cantidad_producida) }}</td>
                <td
                  class="td text-right num text-xs font-semibold"
                  :class="p.saldo_pendiente > 0 ? 'text-amber-700' : 'text-muted'"
                >
                  {{ unidades(p.saldo_pendiente) }}
                </td>
                <td class="td"><EstadoErpBadge :estado="p.pedido_estado" size="xs" /></td>
                <td class="td"><EstadoBadge :estado="p.estado_proceso" size="xs" /></td>
                <td class="td">
                  <div class="flex justify-end gap-1">
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      title="Fechas de corte"
                      @click="emit('historial', p)"
                    >
                      <History class="h-3.5 w-3.5" />
                    </button>
                    <button
                      v-if="auth.can('ordenes.crear') && p.saldo_pendiente > 0"
                      type="button"
                      class="btn btn-primary btn-sm"
                      @click="emit('planificar', p)"
                    >
                      <Wand2 class="h-3.5 w-3.5" /> Planificar
                    </button>
                    <button
                      v-if="auth.can('ordenes.crear') && p.saldo_pendiente > 0"
                      type="button"
                      class="btn btn-secondary btn-sm"
                      @click="emit('asignar', p)"
                    >
                      Asignar <ArrowRight class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <PaginationBar
          v-if="total > LIMIT"
          :total="total"
          :limit="LIMIT"
          :offset="offset"
          @update:offset="cambiarOffset"
        />
      </template>
    </div>
  </div>
</template>
