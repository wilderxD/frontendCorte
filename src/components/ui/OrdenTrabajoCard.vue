<script setup>
import { computed, ref, watch } from 'vue';
import { AlertTriangle, CheckCircle2, Minus, Play, Plus } from 'lucide-vue-next';
import EstadoBadge from './EstadoBadge.vue';
import DensidadChip from './DensidadChip.vue';
import AppButton from './AppButton.vue';
import { fecha, medidaPieza, m3, numeroPedido, unidades } from '../../utils/format';

const props = defineProps({
  orden: { type: Object, required: true },
  busy: Boolean,
  puedeOperar: { type: Boolean, default: true },
  puedeCerrarOrden: { type: Boolean, default: true }
});
const emit = defineEmits(['iniciar', 'reportar', 'cerrar']);

const cantidad = ref(0);
const observaciones = ref('');

watch(
  () => [props.orden?.id_orden, props.orden?.estado, props.orden?.cantidad_proyectada],
  () => {
    const o = props.orden;
    if (!o) return;
    cantidad.value = o.estado === 'REPORTADA' ? o.cantidad_reportada : o.cantidad_proyectada;
    observaciones.value = '';
  },
  { immediate: true }
);

const estado = computed(() => String(props.orden?.estado || ''));
const puedeIniciar = computed(() => estado.value === 'ASIGNADA');
const puedeReportar = computed(() => estado.value === 'ASIGNADA' || estado.value === 'EN_CORTE');
const puedeCerrar = computed(() => estado.value === 'REPORTADA');

const proyectada = computed(() => Number(props.orden?.cantidad_proyectada) || 0);
const reportada = computed(() => Number(props.orden?.cantidad_reportada) || 0);
const aprovechamiento = computed(() => {
  const v = Number(props.orden?.rendimiento_detalle?.aprovechamiento_pct);
  return Number.isFinite(v) && v > 0 ? v : null;
});

const diferencia = computed(() => Number(cantidad.value || 0) - proyectada.value);
const faltan = computed(() => Math.max(0, proyectada.value - Number(cantidad.value || 0)));

function step(delta) {
  const next = Number(cantidad.value || 0) + delta;
  cantidad.value = Math.max(0, next);
}

function reportar() {
  emit('reportar', {
    cantidad: Number(cantidad.value) || 0,
    observaciones: observaciones.value.trim()
  });
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-center gap-2">
      <EstadoBadge :estado="orden.estado" />
      <span class="font-mono text-xs font-semibold text-ink">{{ orden.taco?.codigo_visible || orden.id_taco }}</span>
      <span class="text-[11px] text-muted">{{ orden.bloque?.codigo_lote }} · orden {{ orden.codigo || orden.id_orden }}</span>
      <span v-if="orden.maquina" class="chip border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[9px] text-emerald-800">
        {{ orden.maquina }}
      </span>
      <span v-if="!puedeOperar" class="chip border-line bg-canvas px-1.5 py-0.5 text-[9px] text-muted">Solo consulta</span>
      <DensidadChip class="ml-auto" :kg="orden.densidad_kg_m3" :codigo="orden.bloque?.densidad_codigo" compact />
    </div>

    <div class="grid gap-3 sm:grid-cols-2">
      <div class="rounded border border-line bg-canvas/60 p-3">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Taco en corte</p>
        <p class="mt-1 num text-lg font-bold text-ink">
          {{ (orden.taco?.largo_taco_m || 0).toFixed(2) }} × {{ (orden.taco?.ancho_taco_m || 0).toFixed(2) }} m
        </p>
        <p class="text-[11px] text-muted">Alto {{ (orden.taco?.alto_taco_m || 0).toFixed(2) }} m · volumen {{ m3(orden.taco?.volumen_m3) }}</p>
        <p v-if="aprovechamiento" class="mt-1 text-[11px] text-muted">
          Aprovechamiento del layout: <span class="num font-semibold text-ink">{{ aprovechamiento.toFixed(1) }}%</span>
        </p>
      </div>

      <div class="rounded border border-line bg-canvas/60 p-3">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Cliente y pedido</p>
        <p class="mt-1 truncate text-sm font-semibold text-ink">{{ orden.pedido?.cliente || '—' }}</p>
        <p class="truncate text-[11px] text-muted">{{ orden.pedido?.nombre || '' }}</p>
        <p class="mt-1 num text-[11px] text-ink-soft">{{ medidaPieza(orden.largo_pieza_m, orden.ancho_pieza_m, orden.espesor_m) }}</p>
        <p class="text-[10px] text-muted">
          {{ numeroPedido(orden.pedido) || orden.id_pedido }} · {{ fecha(orden.pedido?.pedido_fecha) }} · saldo {{ unidades(orden.pedido?.saldo_pendiente) }}
        </p>
      </div>
    </div>

    <div class="grid gap-3 sm:grid-cols-2">
      <div class="rounded border border-line p-3">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Plan maestro</p>
        <p class="num mt-1 text-3xl font-bold leading-none text-ink">{{ unidades(proyectada) }}</p>
        <p class="mt-1 text-[11px] text-muted">piezas proyectadas</p>
        <p class="mt-2 text-[10px] text-muted">
          Reportado: <span class="num font-semibold text-ink">{{ unidades(reportada) }}</span>
          · {{ (orden.rendimiento_modo || 'GEOMETRICO') }}
        </p>
      </div>

      <div class="rounded border border-line p-3">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Unidades reales obtenidas</p>
        <div class="mt-2 flex items-center gap-2">
          <button
            class="btn btn-secondary h-11 w-11 rounded text-lg"
            :disabled="!puedeOperar || !puedeReportar || busy"
            @click="step(-1)"
          >
            <Minus class="h-4 w-4" />
          </button>
          <input
            v-model.number="cantidad"
            type="number"
            min="0"
            max="1000000"
            class="input num h-11 w-full text-center text-xl font-bold"
            :disabled="!puedeOperar || !puedeReportar || busy"
          />
          <button
            class="btn btn-secondary h-11 w-11 rounded text-lg"
            :disabled="!puedeOperar || !puedeReportar || busy"
            @click="step(1)"
          >
            <Plus class="h-4 w-4" />
          </button>
        </div>
        <p class="mt-1 text-center text-[11px] text-muted">
          <span v-if="diferencia === 0">Igual al plan</span>
          <span v-else-if="diferencia < 0" class="text-amber-700">Faltan {{ unidades(-diferencia) }} piezas</span>
          <span v-else class="text-sky-700">Excede el plan en {{ unidades(diferencia) }}</span>
        </p>
      </div>
    </div>

    <p v-if="diferencia > 0" class="flex items-start gap-2 rounded border border-sky-300 bg-sky-50 px-3 py-2 text-xs text-sky-800">
      <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0" />
      Se registrara sobreproduccion sobre el saldo del pedido. El backend lo permite y lo deja marcado.
    </p>
    <p v-if="cantidad === 0 && puedeReportar" class="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
      <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0" />
      Si reportas 0 piezas, el taco cerrara sin produccion. Registra la merma real por separado.
    </p>

    <div v-if="puedeReportar && puedeOperar">
      <label class="label" for="orden-obs">Observaciones del corte</label>
      <input id="orden-obs" v-model="observaciones" class="input text-xs" maxlength="1000" placeholder="Opcional" />
    </div>

    <div class="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
      <AppButton v-if="puedeOperar && puedeIniciar" variant="secondary" :loading="busy" @click="emit('iniciar')">
        <Play class="h-4 w-4" /> Iniciar corte
      </AppButton>
      <AppButton v-if="puedeOperar && puedeReportar" variant="primary" :loading="busy" @click="reportar">
        <CheckCircle2 class="h-4 w-4" /> Reportar corte
      </AppButton>
      <AppButton v-if="puedeOperar && puedeCerrar && puedeCerrarOrden" variant="primary" :loading="busy" @click="emit('cerrar')">
        <CheckCircle2 class="h-4 w-4" /> Cerrar orden
      </AppButton>
    </div>
  </div>
</template>
