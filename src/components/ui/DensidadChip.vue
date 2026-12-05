<script setup>
import { computed } from 'vue';

const props = defineProps({
  kg: [Number, String],
  codigo: String,
  color: String,
  compact: Boolean
});

const tono = computed(() => {
  const n = Math.round(Number(props.kg) || 0);
  if (props.color === 'YEMA' || n === 25) return 'border-amber-300 bg-amber-50 text-amber-700';
  if (n <= 16) return 'border-slate-300 bg-slate-100 text-slate-600';
  if (n <= 23) return 'border-sky-300 bg-sky-50 text-sky-700';
  if (n <= 30) return 'border-blue-300 bg-blue-50 text-blue-800';
  return 'border-indigo-300 bg-indigo-50 text-indigo-800';
});

const label = computed(() => {
  const n = Math.round(Number(props.kg) || 0);
  const code = props.codigo || (n ? `D-${n}` : '—');
  if (props.compact) return code;
  return n ? `${code} · ${n} kg/m³` : code;
});
</script>

<template>
  <span class="chip whitespace-nowrap font-mono text-[11px]" :class="tono">{{ label }}</span>
</template>
