<script setup>
import { Wrench } from 'lucide-vue-next';

defineProps({
  modelValue: { type: String, default: '' },
  maquinas: { type: Array, default: () => [] },
  disabled: Boolean,
  compact: Boolean
});
defineEmits(['update:modelValue']);
</script>

<template>
  <label class="flex items-center gap-1.5" :class="compact ? 'text-[11px]' : 'text-xs'">
    <Wrench class="h-3.5 w-3.5 text-muted" />
    <span class="font-semibold uppercase tracking-wide text-muted">Máquina</span>
    <select
      class="select h-8 w-auto max-w-[220px] text-xs"
      :value="modelValue"
      :disabled="disabled || !maquinas.length"
      @change="$emit('update:modelValue', $event.target.value)"
    >
      <option v-if="!maquinas.length" value="">Sin máquinas activas</option>
      <option v-for="m in maquinas" :key="m.id_maquina" :value="m.id_maquina">
        {{ m.nombre }}
      </option>
    </select>
  </label>
</template>
