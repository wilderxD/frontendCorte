<script setup>
import { computed } from 'vue';
import { m3, m3Num, pct } from '../../utils/format';

const props = defineProps({
  balance: { type: Object, default: () => ({}) },
  umbral: { type: Number, default: 3 }
});

const SEGMENTOS = [
  { key: 'volumen_piezas_m3', label: 'Piezas', color: 'bg-emerald-500', text: 'text-emerald-700' },
  { key: 'volumen_merma_m3', label: 'Merma', color: 'bg-amber-500', text: 'text-amber-700' },
  { key: 'volumen_sobrante_m3', label: 'Sobrante', color: 'bg-sky-500', text: 'text-sky-700' },
  { key: 'volumen_libre_m3', label: 'Libre', color: 'bg-blue-300', text: 'text-blue-700' },
  { key: 'volumen_kerf_m3', label: 'Kerf', color: 'bg-slate-400', text: 'text-slate-600' },
  { key: 'faltante_m3', label: 'Faltante', color: 'bg-red-500', text: 'text-red-700' }
];

const total = computed(() => Number(props.balance?.volumen_total_m3) || 0);

const segmentos = computed(() => {
  if (!total.value) return [];
  return SEGMENTOS.map((s) => {
    const value = Number(props.balance?.[s.key]) || 0;
    return { ...s, value, width: Math.max(0, (value / total.value) * 100) };
  }).filter((s) => s.value > 0.00005);
});

const exceso = computed(() => Math.max(0, -(Number(props.balance?.faltante_m3) || 0)));
const alerta = computed(
  () => Number(props.balance?.faltante_m3) > 0 && Number(props.balance?.pct_faltante) > props.umbral
);
</script>

<template>
  <div>
    <div class="flex h-5 w-full overflow-hidden rounded border border-line bg-canvas">
      <div
        v-for="s in segmentos"
        :key="s.key"
        class="h-full transition-all"
        :class="s.color"
        :style="{ width: `${s.width}%` }"
        :title="`${s.label}: ${m3(s.value)}`"
      ></div>
    </div>

    <div class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-6">
      <div v-for="s in segmentos" :key="s.key" class="min-w-0">
        <div class="flex items-center gap-1.5">
          <span class="h-2 w-2 rounded-sm" :class="s.color"></span>
          <span class="text-[10px] font-semibold uppercase tracking-wide text-muted">{{ s.label }}</span>
        </div>
        <p class="num text-sm font-semibold" :class="s.text">{{ m3Num(s.value) }} <span class="text-[10px] font-normal text-muted">m³</span></p>
      </div>
    </div>

    <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-2 text-[11px]">
      <span class="text-muted">
        Faltante:
        <span class="num font-semibold" :class="Number(balance.pct_faltante) > umbral ? 'text-bad' : 'text-ink'">{{ pct(balance.pct_faltante, 2) }}</span>
      </span>
      <span class="text-muted">Umbral: <span class="num font-semibold text-ink">{{ pct(umbral, 2) }}</span></span>
      <span v-if="exceso > 0" class="text-sky-700">Exceso de material: <span class="num font-semibold">{{ m3(exceso) }}</span></span>
      <span v-else-if="alerta" class="font-semibold text-amber-700">Requiere autorizacion para cerrar con faltante.</span>
    </div>
  </div>
</template>
