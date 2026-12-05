<script setup>
import { Loader2, AlertTriangle } from 'lucide-vue-next';

defineProps({
  loading: Boolean,
  error: { type: String, default: '' },
  message: { type: String, default: 'No se pudieron cargar los datos.' }
});
const emit = defineEmits(['retry']);
</script>

<template>
  <div v-if="loading" class="flex items-center justify-center gap-2 py-12 text-sm text-muted">
    <Loader2 class="h-4 w-4 animate-spin" />
    Cargando...
  </div>
  <div v-else-if="error" class="flex flex-col items-center justify-center gap-3 py-10 text-center">
    <AlertTriangle class="h-6 w-6 text-warn" />
    <p class="max-w-md text-sm text-ink-soft">{{ error || message }}</p>
    <button class="btn btn-secondary btn-sm" @click="emit('retry')">Reintentar</button>
  </div>
</template>
