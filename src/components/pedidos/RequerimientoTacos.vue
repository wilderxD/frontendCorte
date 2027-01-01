<script setup>
import { reactive } from 'vue';
import { ChevronDown, ChevronRight, RefreshCw } from 'lucide-vue-next';
import DensidadChip from '../ui/DensidadChip.vue';
import { fecha, medidaPieza, unidades } from '../../utils/format';

const props = defineProps({
  pedidos: { type: Array, default: () => [] },
  loading: Boolean,
  error: { type: String, default: '' },
  aviso: { type: String, default: 'Vista previa estimada: no reserva tacos ni crea precortes.' }
});
const emit = defineEmits(['reintentar']);

const abiertos = reactive({});

function clave(pi, mi) {
  return `${pi}-${mi}`;
}

function alternar(pi, mi) {
  const k = clave(pi, mi);
  abiertos[k] = !abiertos[k];
}

function densidadTexto(kg) {
  const d = Number(kg);
  return Number.isFinite(d) && d > 0 ? `D-${Math.round(d)}` : 'S/D';
}

function sumaPedido(p, campo) {
  let total = 0;
  let hay = false;
  (p.medidas || []).forEach((m) => {
    if (m[campo] === null || m[campo] === undefined) return;
    hay = true;
    total += Number(m[campo]) || 0;
  });
  return hay ? Math.round(total * 1e6) / 1e6 : null;
}
</script>

<template>
  <section class="rounded border border-line bg-white">
    <header class="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-canvas/40 px-3 py-2">
      <div>
        <p class="text-xs font-semibold text-ink">Tacos requeridos</p>
        <p class="text-[10px] text-muted">{{ props.aviso }}</p>
      </div>
    </header>

    <div v-if="props.loading" class="flex items-center gap-2 px-3 py-3 text-[11px] text-muted">
      <RefreshCw class="h-3.5 w-3.5 animate-spin" /> Calculando tacos requeridos…
    </div>
    <div v-else-if="props.error" class="flex flex-wrap items-center gap-2 px-3 py-3 text-[11px] text-bad">
      <span>{{ props.error }}</span>
      <button type="button" class="btn btn-secondary btn-sm" @click="emit('reintentar')">
        Reintentar
      </button>
    </div>
    <div v-else-if="!props.pedidos.length" class="px-3 py-3 text-[11px] text-muted">
      Sin pendientes planificables para este pedido.
    </div>

    <div v-else class="divide-y divide-line">
      <div v-for="(p, pi) in props.pedidos" :key="p.id_pedido || pi">
        <div
          v-if="p.id_pedido"
          class="flex flex-wrap items-center gap-x-3 gap-y-1 bg-canvas/30 px-3 py-1.5 text-[11px]"
        >
          <span class="font-mono text-xs font-semibold text-ink">#{{ p.id_pedido }}</span>
          <span v-if="p.cliente" class="text-ink-soft">{{ p.cliente }}</span>
          <span class="text-muted">
            Saldo <span class="num font-medium text-ink">{{ unidades(p.saldo_objetivo) }}</span>
          </span>
          <span class="text-muted">
            Cubierto <span class="num font-medium text-emerald-700">{{ unidades(p.cubierto) }}</span>
          </span>
          <span class="text-muted">
            Falta
            <span class="num font-semibold" :class="p.faltante > 0 ? 'text-amber-700' : 'text-muted'">
              {{ unidades(p.faltante) }}
            </span>
          </span>
        </div>

        <div class="table-wrap">
          <table class="w-full border-collapse">
            <thead class="bg-canvas/60">
              <tr>
                <th class="th">Medida (pieza)</th>
                <th class="th">Densidad / tipo</th>
                <th class="th text-right">Piezas por cubrir</th>
                <th class="th text-right">Tacos stock</th>
                <th class="th text-right">Por cortar</th>
                <th class="th text-right">Sin cobertura</th>
                <th class="th w-8"></th>
              </tr>
            </thead>
            <tbody>
              <template v-for="(m, mi) in p.medidas || []" :key="m.medida_key + '-' + mi">
                <tr class="row-hover">
                  <td class="td num text-[11px] font-medium text-ink">
                    {{ medidaPieza(m.largo_m, m.ancho_m, m.espesor_m) }}
                  </td>
                  <td class="td">
                    <div class="flex flex-wrap items-center gap-1">
                      <DensidadChip
                        :kg="m.densidad_kg_m3"
                        :codigo="densidadTexto(m.densidad_kg_m3)"
                        compact
                      />
                      <span class="font-mono text-[10px] text-muted">{{ m.tipo_pieza || '—' }}</span>
                    </div>
                  </td>
                  <td class="td text-right num text-xs">{{ unidades(m.piezas_faltantes) }}</td>
                  <td class="td text-right num text-xs text-ink">{{ m.tacos_stock }}</td>
                  <td class="td text-right num text-xs">
                    <span v-if="m.tacos_por_cortar === null || m.tacos_por_cortar === undefined" class="text-muted">—</span>
                    <span v-else class="font-semibold text-amber-700">{{ m.tacos_por_cortar }}</span>
                  </td>
                  <td class="td text-right num text-xs">
                    <span v-if="m.sin_cobertura === null || m.sin_cobertura === undefined" class="text-muted">—</span>
                    <span v-else :class="m.sin_cobertura > 0 ? 'font-semibold text-bad' : 'text-muted'">
                      {{ unidades(m.sin_cobertura) }}
                    </span>
                  </td>
                  <td class="td">
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      :aria-expanded="Boolean(abiertos[clave(pi, mi)])"
                      :title="abiertos[clave(pi, mi)] ? 'Ocultar detalle' : 'Ver detalle de tacos'"
                      @click="alternar(pi, mi)"
                    >
                      <component :is="abiertos[clave(pi, mi)] ? ChevronDown : ChevronRight" class="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
                <tr v-if="abiertos[clave(pi, mi)]" class="bg-canvas/20">
                  <td colspan="7" class="td">
                    <div class="grid gap-3 sm:grid-cols-2">
                      <div>
                        <p class="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
                          Tacos en stock
                        </p>
                        <div v-if="m.tacos && m.tacos.length" class="space-y-1">
                          <p
                            v-for="t in m.tacos"
                            :key="t.id_taco"
                            class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]"
                          >
                            <span class="font-mono font-semibold text-ink">{{ t.codigo || t.id_taco }}</span>
                            <span class="text-muted">Lote {{ t.codigo_lote || t.id_bloque }}</span>
                            <span class="text-muted">Ingreso {{ fecha(t.fecha_ingreso) }}</span>
                            <span class="num">rinde {{ t.rinde }}</span>
                            <span class="num">cubre {{ unidades(t.cubre) }}</span>
                            <span v-if="t.exceso > 0" class="num text-amber-700">exceso {{ unidades(t.exceso) }}</span>
                          </p>
                        </div>
                        <p v-else class="text-[11px] text-muted">Sin tacos asignados en stock.</p>
                      </div>
                      <div>
                        <p class="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
                          Cortes de bloque (por cortar)
                        </p>
                        <div v-if="m.por_cortar && m.por_cortar.length" class="space-y-1">
                          <p
                            v-for="(c, ci) in m.por_cortar"
                            :key="ci"
                            class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]"
                          >
                            <span class="font-mono font-semibold text-ink">{{ c.codigo_lote || c.id_bloque }}</span>
                            <span class="num">{{ c.tacos }} taco(s) × {{ c.espesor_m }} m</span>
                            <span class="num text-muted">{{ c.pieces_per_taco }} pzs/taco</span>
                            <span class="num">cubre {{ unidades(c.cobertura) }}</span>
                            <span v-if="c.exceso > 0" class="num text-amber-700">exceso {{ unidades(c.exceso) }}</span>
                          </p>
                        </div>
                        <p v-else class="text-[11px] text-muted">
                          {{ m.nota_por_cortar || 'Sin cortes sugeridos.' }}
                        </p>
                      </div>
                    </div>
                  </td>
                </tr>
              </template>
            </tbody>
            <tfoot v-if="(p.medidas || []).length > 1" class="bg-canvas/40">
              <tr>
                <td class="td text-[11px] font-semibold text-ink" colspan="2">Total del pedido</td>
                <td class="td text-right num text-xs font-semibold">{{ unidades(p.saldo_objetivo) }}</td>
                <td class="td text-right num text-xs font-semibold">{{ sumaPedido(p, 'tacos_stock') }}</td>
                <td class="td text-right num text-xs font-semibold text-amber-700">
                  {{ sumaPedido(p, 'tacos_por_cortar') === null ? '—' : sumaPedido(p, 'tacos_por_cortar') }}
                </td>
                <td class="td text-right num text-xs font-semibold">
                  {{ sumaPedido(p, 'sin_cobertura') === null ? '—' : unidades(sumaPedido(p, 'sin_cobertura')) }}
                </td>
                <td class="td"></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  </section>
</template>
