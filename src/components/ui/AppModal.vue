<script setup>
import { onMounted, onBeforeUnmount, watch } from 'vue';
import { X } from 'lucide-vue-next';

const props = defineProps({
  open: Boolean,
  title: String,
  subtitle: String,
  size: { type: String, default: 'md' }
});
const emit = defineEmits(['close']);

const sizes = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl' };

function onKey(e) {
  if (e.key === 'Escape' && props.open) emit('close');
}

watch(
  () => props.open,
  (open) => {
    document.body.style.overflow = open ? 'hidden' : '';
  }
);

onMounted(() => window.addEventListener('keydown', onKey));
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  document.body.style.overflow = '';
});
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="fixed inset-0 z-50 flex items-end justify-center bg-navy-dark/50 p-0 sm:items-center sm:p-4" @click.self="emit('close')">
      <div class="flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-xl border border-line bg-white shadow-2xl sm:rounded-xl" :class="sizes[size] || sizes.md">
        <header class="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div class="min-w-0">
            <h2 class="truncate font-display text-lg font-semibold text-ink">{{ title }}</h2>
            <p v-if="subtitle" class="mt-0.5 text-xs text-muted">{{ subtitle }}</p>
          </div>
          <button class="rounded p-1 text-muted hover:bg-canvas hover:text-ink" aria-label="Cerrar" @click="emit('close')">
            <X class="h-5 w-5" />
          </button>
        </header>
        <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <slot />
        </div>
        <footer v-if="$slots.footer" class="border-t border-line bg-canvas/60 px-5 py-3">
          <slot name="footer" />
        </footer>
      </div>
    </div>
  </Teleport>
</template>
