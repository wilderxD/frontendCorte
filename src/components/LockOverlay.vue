<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { mensajeDeError } from '../api/errors';
import { iniciales } from '../utils/format';
import AppButton from './ui/AppButton.vue';

const auth = useAuthStore();
const router = useRouter();
const password = ref('');
const error = ref('');
const busy = ref(false);

async function unlock() {
  if (!password.value) return;
  busy.value = true;
  error.value = '';
  try {
    await auth.unlock(password.value);
    password.value = '';
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    busy.value = false;
  }
}

async function salir() {
  await auth.logout();
  router.replace('/login');
}
</script>

<template>
  <div class="fixed inset-0 z-[80] flex items-center justify-center bg-navy-dark/80 p-4 backdrop-blur-sm">
    <div class="w-full max-w-sm rounded-xl border border-white/10 bg-white p-6 shadow-2xl">
      <div class="mb-5 flex items-center gap-3">
        <div class="flex h-11 w-11 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">
          {{ iniciales(auth.nombre) }}
        </div>
        <div class="min-w-0">
          <p class="truncate font-display text-sm font-semibold text-ink">{{ auth.nombre }}</p>
          <p class="text-xs text-muted">Sesion bloqueada por inactividad</p>
        </div>
      </div>

      <form class="space-y-3" @submit.prevent="unlock">
        <div>
          <label class="label" for="lock-pass">Contrasena</label>
          <input
            id="lock-pass"
            v-model="password"
            type="password"
            class="input"
            autocomplete="current-password"
            placeholder="Ingresa tu contrasena"
          />
        </div>
        <p v-if="error" class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">
          {{ error }}
        </p>
        <AppButton type="submit" variant="primary" size="lg" block :loading="busy" :disabled="!password">
          Desbloquear
        </AppButton>
      </form>

      <button class="mt-4 w-full text-center text-xs font-medium text-muted hover:text-ink" @click="salir">
        Cerrar sesion
      </button>
    </div>
  </div>
</template>
