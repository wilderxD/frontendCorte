<script setup>
import { ArrowRight, History, Wand2 } from 'lucide-vue-next';
import DensidadChip from '../ui/DensidadChip.vue';
import EstadoBadge from '../ui/EstadoBadge.vue';
import EstadoErpBadge from '../ui/EstadoErpBadge.vue';
import PaginationBar from '../ui/PaginationBar.vue';
import { useAuthStore } from '../../stores/auth';
import { fecha, medidaPieza, numeroPedido, unidades } from '../../utils/format';

const props = defineProps({
  items: { type: Array, default: () => [] },
  total: { type: Number, default: 0 },
  limit: { type: Number, default: 100 },
  offset: { type: Number, default: 0 }
});
const emit = defineEmits(['historial', 'planificar', 'asignar', 'paginar']);

const auth = useAuthStore();
</script>

<template>
  <div>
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
          <tr v-for="p in props.items" :key="p.id_linea" class="row-hover">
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
      v-if="props.total > props.limit"
      :total="props.total"
      :limit="props.limit"
      :offset="props.offset"
      @update:offset="emit('paginar', $event)"
    />
  </div>
</template>
