<script setup>
import { computed, ref } from 'vue';
import { Check, Filter, X } from 'lucide-vue-next';

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  counts: { type: Object, default: () => ({}) }
});
const emit = defineEmits(['update:modelValue']);

const abierto = ref(false);

const CONOCIDOS = [
  'AUTORIZADO',
  'DESPACHO PARCIAL',
  'DESPACHO TOTAL',
  'SIN AUTORIZAR',
  'OBSERVADO',
  'REPROGRAMAR',
  'SIN_ESTADO'
];

const estados = computed(() => {
  const set = new Set(CONOCIDOS);
  Object.keys(props.counts || {}).forEach((k) => {
    if (k) set.add(k);
  });
  return Array.from(set);
});

function activo(estado) {
  return props.modelValue.map((s) => String(s).toUpperCase()).includes(estado);
}

function toggle(estado) {
  const actual = props.modelValue.map((s) => String(s).toUpperCase());
  const next = actual.includes(estado)
    ? actual.filter((s) => s !== estado)
    : actual.concat(estado);
  emit('update:modelValue', next);
}

function todos() {
  emit('update:modelValue', estados.value.slice());
}

function ninguno() {
  emit('update:modelValue', []);
}

function label(estado) {
  return estado === 'SIN_ESTADO' ? 'Sin estado' : estado;
}
</script>

<template>
  <div class="relative">
    <button class="btn btn-secondary btn-sm" type="button" @click="abierto = !abierto">
      <Filter class="h-3.5 w-3.5" />
      Estados ERP
      <span class="chip border-line bg-canvas px-1.5 py-0 text-[10px]">{{ modelValue.length }}</span>
    </button>

    <div v-if="abierto" class="fixed inset-0 z-20" @click="abierto = false"></div>
    <div v-if="abierto" class="absolute right-0 z-30 mt-1 w-72 rounded border border-line bg-white p-3 shadow-xl">
      <div class="mb-2 flex items-center justify-between">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Mostrar estados</p>
        <button class="rounded p-1 text-muted hover:bg-canvas" @click="abierto = false">
          <X class="h-3.5 w-3.5" />
        </button>
      </div>

      <div class="space-y-1">
        <label
          v-for="e in estados"
          :key="e"
          class="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-canvas"
        >
          <span
            class="flex h-4 w-4 items-center justify-center rounded border"
            :class="activo(e) ? 'border-navy bg-navy text-white' : 'border-line bg-white'"
          >
            <Check v-if="activo(e)" class="h-3 w-3" />
          </span>
          <input class="sr-only" type="checkbox" :checked="activo(e)" @change="toggle(e)" />
          <span class="min-w-0 flex-1 truncate text-ink-soft">{{ label(e) }}</span>
          <span class="num text-[10px] text-muted">{{ counts[e] || 0 }}</span>
        </label>
      </div>

      <div class="mt-2 flex gap-1 border-t border-line pt-2">
        <button class="btn btn-ghost btn-sm flex-1" @click="todos">Todos</button>
        <button class="btn btn-ghost btn-sm flex-1" @click="ninguno">Ninguno</button>
      </div>
    </div>
  </div>
</template>
