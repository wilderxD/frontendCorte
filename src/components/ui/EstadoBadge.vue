<script setup>
import { computed } from 'vue';

const props = defineProps({
  estado: { type: String, default: '' },
  size: { type: String, default: 'sm' }
});

const MAP = {
  Ingresado: 'border-slate-300 bg-slate-100 text-slate-700',
  'En proceso': 'border-steel/30 bg-steel-soft text-steel',
  Procesado: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  Anulado: 'border-red-300 bg-red-50 text-red-700',
  Disponible: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  Asignado: 'border-sky-300 bg-sky-50 text-sky-700',
  Cortado: 'border-teal-300 bg-teal-50 text-teal-700',
  Liquidado: 'border-slate-300 bg-slate-100 text-slate-600',
  Scrap: 'border-red-300 bg-red-50 text-red-700',
  ASIGNADA: 'border-sky-300 bg-sky-50 text-sky-700',
  EN_CORTE: 'border-indigo-300 bg-indigo-50 text-indigo-700',
  REPORTADA: 'border-teal-300 bg-teal-50 text-teal-700',
  CERRADA: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  ANULADA: 'border-red-300 bg-red-50 text-red-700',
  BORRADOR: 'border-amber-300 bg-amber-50 text-amber-700',
  CONFIRMADO: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  PENDIENTE: 'border-slate-300 bg-slate-100 text-slate-700',
  EN_PROCESO: 'border-sky-300 bg-sky-50 text-sky-700',
  CUBIERTO: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  EXCLUIDO: 'border-red-200 bg-red-50 text-red-600',
  REGISTRADA: 'border-slate-300 bg-slate-100 text-slate-700'
};

const label = computed(() => String(props.estado || '').replace(/_/g, ' '));
const classes = computed(() => MAP[props.estado] || MAP[String(props.estado || '').replace(/\s+/g, '_')] || 'border-line bg-canvas text-muted');
</script>

<template>
  <span class="chip whitespace-nowrap" :class="[classes, size === 'xs' ? 'px-2 py-0.5 text-[10px]' : '']">
    <span class="h-1.5 w-1.5 rounded-full bg-current opacity-70"></span>
    {{ label }}
  </span>
</template>
