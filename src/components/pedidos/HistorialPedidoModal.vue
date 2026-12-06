<script setup>
import { ref, watch } from 'vue';
import { CalendarClock, Factory, User } from 'lucide-vue-next';
import AppModal from '../ui/AppModal.vue';
import AppSpinner from '../ui/AppSpinner.vue';
import EmptyState from '../ui/EmptyState.vue';
import EstadoBadge from '../ui/EstadoBadge.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { fecha, fechaHora, medidaPieza, numeroPedido, unidades } from '../../utils/format';

const props = defineProps({
  open: Boolean,
  idLinea: { type: String, default: '' },
  pedido: { type: Object, default: null }
});
const emit = defineEmits(['close']);

const items = ref([]);
const loading = ref(false);
const error = ref('');

async function cargar() {
  if (!props.idLinea) return;
  loading.value = true;
  error.value = '';
  try {
    const data = await api.ordenes.list({
      id_linea: props.idLinea,
      solo_con_reporte: true,
      incluir_anuladas: true,
      limit: 200
    });
    items.value = data.items || [];
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.open, props.idLinea],
  ([open]) => {
    if (!open) return;
    items.value = [];
    cargar();
  }
);
</script>

<template>
  <AppModal
    :open="open"
    :title="`Fechas de corte · ${numeroPedido(pedido) || idLinea}`"
    :subtitle="pedido ? `${pedido.cliente || ''} · pedido ${fecha(pedido.pedido_fecha)}` : 'Historial de produccion del pedido'"
    size="md"
    @close="emit('close')"
  >
    <AppSpinner v-if="loading" :loading="true" />
    <AppSpinner v-else-if="error" :error="error" @retry="cargar" />
    <EmptyState
      v-else-if="!items.length"
      title="Sin cortes registrados"
      message="Este pedido aun no tiene ordenes reportadas."
    />
    <div v-else class="space-y-2">
      <div
        v-for="o in items"
        :key="o.id_orden"
        class="rounded border border-line bg-canvas/40 px-3 py-2"
      >
        <div class="flex flex-wrap items-center gap-2">
          <CalendarClock class="h-4 w-4 text-navy" />
          <span class="num text-xs font-semibold text-ink">{{ fechaHora(o.fecha_reporte) }}</span>
          <EstadoBadge :estado="o.estado" size="xs" />
          <span class="ml-auto num text-xs font-semibold text-emerald-700">
            {{ unidades(o.cantidad_reportada) }} pzas
          </span>
        </div>
        <div class="mt-1 grid gap-x-3 gap-y-0.5 text-[11px] text-muted sm:grid-cols-2">
          <p class="num">{{ medidaPieza(o.largo_pieza_m, o.ancho_pieza_m, o.espesor_m) }}</p>
          <p class="flex items-center gap-1">
            <Factory class="h-3 w-3" /> {{ o.maquina || 'Sin maquina' }}
          </p>
          <p class="flex items-center gap-1">
            <User class="h-3 w-3" /> {{ o.usuario_reporte_nombre || o.id_usuario_reporte || 'Sin operador' }}
          </p>
          <p class="num">Proyectado: {{ unidades(o.cantidad_proyectada) }}</p>
        </div>
      </div>
    </div>
    <template #footer>
      <div class="flex justify-end">
        <button class="btn btn-secondary" @click="emit('close')">Cerrar</button>
      </div>
    </template>
  </AppModal>
</template>
