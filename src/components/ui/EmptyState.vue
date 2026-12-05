<script setup>
defineProps({
  title: { type: String, default: 'Sin datos' },
  message: { type: String, default: '' },
  icon: { type: String, default: 'box' }
});
</script>

<template>
  <div class="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
    <div class="flex h-12 w-12 items-center justify-center rounded-full border border-line bg-canvas text-muted">
      <slot name="icon"><span class="text-lg">∅</span></slot>
    </div>
    <p class="font-display text-sm font-semibold text-ink">{{ title }}</p>
    <p v-if="message" class="max-w-sm text-xs text-muted">{{ message }}</p>
    <slot />
  </div>
</template>
