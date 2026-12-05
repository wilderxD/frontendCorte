<script setup>
defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: '' }
});
</script>

<template>
  <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
    <div class="min-w-0">
      <h2 class="font-display text-xl font-bold leading-tight text-ink md:text-2xl">{{ title }}</h2>
      <p v-if="subtitle" class="mt-0.5 text-xs text-muted md:text-sm">{{ subtitle }}</p>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <slot name="actions" />
    </div>
  </div>
</template>
