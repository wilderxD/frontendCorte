<script setup>
const props = defineProps({
  label: String,
  value: [String, Number],
  unit: String,
  hint: String,
  tone: { type: String, default: 'neutral' },
  extra: String
});

const tones = {
  neutral: 'text-ink',
  ok: 'text-emerald-700',
  warn: 'text-amber-600',
  bad: 'text-bad',
  navy: 'text-navy'
};
</script>

<template>
  <div class="card card-pad flex min-w-0 flex-col gap-1">
    <div class="flex items-start justify-between gap-2">
      <p class="text-[11px] font-semibold uppercase tracking-wide text-muted">{{ label }}</p>
      <span v-if="extra" class="chip border-line bg-canvas text-[10px] text-muted">{{ extra }}</span>
    </div>
    <p class="num text-3xl font-bold leading-none" :class="tones[tone] || tones.neutral">
      {{ value }}<span v-if="unit" class="ml-1 text-base font-medium text-muted">{{ unit }}</span>
    </p>
    <p v-if="hint" class="truncate text-xs text-muted">{{ hint }}</p>
    <slot />
  </div>
</template>
