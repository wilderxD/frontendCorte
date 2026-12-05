<script setup>
import { useRouter } from 'vue-router';
import { ArrowLeft } from 'lucide-vue-next';

const router = useRouter();
</script>

<template>
  <div class="flex min-h-screen flex-col items-center justify-center gap-3 bg-canvas p-6 text-center">
    <p class="font-display text-6xl font-extrabold text-line-strong">404</p>
    <p class="font-display text-lg font-semibold text-ink">Pantalla no encontrada</p>
    <p class="max-w-sm text-sm text-muted">La ruta no existe o fue movida. Vuelve al panel principal.</p>
    <button class="btn btn-primary btn-md mt-2" @click="router.replace('/')">
      <ArrowLeft class="h-4 w-4" /> Volver al panel
    </button>
  </div>
</template>
