<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps({
  ts: { type: Number, default: 0 },
  refreshing: Boolean
});

const ahora = ref(Date.now());
let timer = null;

onMounted(() => {
  timer = setInterval(() => {
    ahora.value = Date.now();
  }, 10000);
});

onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});

const texto = computed(() => {
  if (props.refreshing) return 'Actualizando…';
  if (!props.ts) return '';

  const seg = Math.max(0, Math.floor((ahora.value - props.ts) / 1000));
  if (seg < 5) return 'Actualizado ahora';
  if (seg < 60) return `Actualizado hace ${seg} s`;

  const min = Math.floor(seg / 60);
  if (min < 60) return `Actualizado hace ${min} min`;

  return `Actualizado hace ${Math.floor(min / 60)} h`;
});
</script>

<template>
  <span
    v-if="texto"
    class="hidden whitespace-nowrap text-[11px] text-muted sm:inline"
    aria-live="polite"
  >{{ texto }}</span>
</template>
