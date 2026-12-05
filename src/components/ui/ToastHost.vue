<script setup>
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-vue-next';
import { useUiStore } from '../../stores/ui';

const ui = useUiStore();

const tones = {
  success: { box: 'border-emerald-300 bg-emerald-50 text-emerald-800', icon: CheckCircle2 },
  error: { box: 'border-red-300 bg-red-50 text-red-800', icon: AlertTriangle },
  info: { box: 'border-sky-300 bg-sky-50 text-sky-800', icon: Info }
};
</script>

<template>
  <div class="pointer-events-none fixed bottom-4 left-4 z-[90] flex w-[min(92vw,380px)] flex-col gap-2 md:left-[268px]">
    <TransitionGroup name="toast">
      <div
        v-for="t in ui.toasts"
        :key="t.id"
        class="pointer-events-auto flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm shadow-lg"
        :class="(tones[t.tone] || tones.info).box"
      >
        <component :is="(tones[t.tone] || tones.info).icon" class="mt-0.5 h-4 w-4 shrink-0" />
        <p class="min-w-0 flex-1 leading-snug">{{ t.message }}</p>
        <button class="rounded p-0.5 opacity-60 hover:opacity-100" @click="ui.dismiss(t.id)">
          <X class="h-3.5 w-3.5" />
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toast-enter-active,
.toast-leave-active {
  transition: all 0.18s ease;
}
.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
</style>
