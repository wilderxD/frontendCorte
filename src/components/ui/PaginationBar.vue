<script setup>
import { computed } from 'vue';
import { ChevronLeft, ChevronRight } from 'lucide-vue-next';

const props = defineProps({
  total: { type: Number, default: 0 },
  limit: { type: Number, default: 50 },
  offset: { type: Number, default: 0 }
});
const emit = defineEmits(['update:offset']);

const desde = computed(() => (props.total === 0 ? 0 : props.offset + 1));
const hasta = computed(() => Math.min(props.offset + props.limit, props.total));
const puedePrev = computed(() => props.offset > 0);
const puedeNext = computed(() => props.offset + props.limit < props.total);

function prev() {
  emit('update:offset', Math.max(0, props.offset - props.limit));
}
function next() {
  emit('update:offset', props.offset + props.limit);
}
</script>

<template>
  <div class="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2">
    <p class="text-xs text-muted">
      Mostrando <span class="num font-medium text-ink">{{ desde }}–{{ hasta }}</span> de
      <span class="num font-medium text-ink">{{ total }}</span>
    </p>
    <div class="flex items-center gap-1">
      <button class="btn btn-secondary btn-sm" :disabled="!puedePrev" @click="prev">
        <ChevronLeft class="h-4 w-4" /> Anterior
      </button>
      <button class="btn btn-secondary btn-sm" :disabled="!puedeNext" @click="next">
        Siguiente <ChevronRight class="h-4 w-4" />
      </button>
    </div>
  </div>
</template>
