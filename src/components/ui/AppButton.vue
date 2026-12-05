<script setup>
import { Loader2 } from 'lucide-vue-next';

const props = defineProps({
  variant: { type: String, default: 'primary' },
  size: { type: String, default: 'md' },
  loading: Boolean,
  disabled: Boolean,
  block: Boolean,
  type: { type: String, default: 'button' }
});

const variants = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  danger: 'btn-danger',
  ghost: 'btn-ghost'
};
const sizes = { sm: 'btn-sm', md: 'btn-md', lg: 'btn-lg' };
</script>

<template>
  <button
    :type="props.type"
    class="btn"
    :class="[variants[props.variant] || variants.primary, sizes[props.size] || sizes.md, block && 'w-full']"
    :disabled="props.disabled || props.loading"
  >
    <Loader2 v-if="props.loading" class="h-4 w-4 animate-spin" />
    <slot />
  </button>
</template>
