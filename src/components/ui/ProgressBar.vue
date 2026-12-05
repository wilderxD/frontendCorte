<script setup>
import { computed } from 'vue';

const props = defineProps({
  value: { type: Number, default: 0 },
  tone: { type: String, default: 'navy' },
  height: { type: String, default: 'h-1.5' }
});

const tones = {
  navy: 'bg-navy',
  ok: 'bg-ok',
  warn: 'bg-warn',
  bad: 'bg-bad',
  steel: 'bg-steel',
  teal: 'bg-teal'
};

const width = computed(() => `${Math.max(0, Math.min(100, Number(props.value) || 0))}%`);
</script>

<template>
  <div class="w-full overflow-hidden rounded-full bg-line" :class="height">
    <div class="h-full rounded-full transition-all" :class="tones[tone] || tones.navy" :style="{ width }"></div>
  </div>
</template>
