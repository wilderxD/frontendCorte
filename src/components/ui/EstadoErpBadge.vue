<script setup>
import { computed } from 'vue';

const props = defineProps({
  estado: { type: String, default: '' },
  size: { type: String, default: 'sm' }
});

const MAP = {
  AUTORIZADO: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  'DESPACHO PARCIAL': 'border-amber-300 bg-amber-50 text-amber-800',
  'DESPACHO TOTAL': 'border-slate-300 bg-slate-100 text-slate-600',
  'SIN AUTORIZAR': 'border-red-300 bg-red-50 text-red-700',
  OBSERVADO: 'border-orange-300 bg-orange-50 text-orange-700',
  REPROGRAMAR: 'border-violet-300 bg-violet-50 text-violet-700',
  SIN_ESTADO: 'border-line bg-canvas text-muted'
};

const label = computed(() => String(props.estado || 'SIN ESTADO').replace(/_/g, ' '));
const classes = computed(
  () => MAP[String(props.estado || '').toUpperCase()] || 'border-line bg-canvas text-muted'
);
</script>

<template>
  <span class="chip whitespace-nowrap" :class="[classes, size === 'xs' ? 'px-2 py-0.5 text-[10px]' : '']">
    {{ label }}
  </span>
</template>
