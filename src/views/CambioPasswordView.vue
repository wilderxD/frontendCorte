<script setup>
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { KeyRound, LogOut } from 'lucide-vue-next';
import { useAuthStore } from '../stores/auth';
import { useUiStore } from '../stores/ui';
import { mensajeDeError } from '../api/errors';
import { homePath } from '../router';
import AppButton from '../components/ui/AppButton.vue';

const auth = useAuthStore();
const ui = useUiStore();
const router = useRouter();

const actual = ref('');
const nueva = ref('');
const confirmar = ref('');
const error = ref('');
const busy = ref(false);

async function guardar() {
  error.value = '';
  if (nueva.value !== confirmar.value) {
    error.value = 'La confirmacion no coincide con la nueva contrasena.';
    return;
  }
  busy.value = true;
  try {
    await auth.cambiarPassword(actual.value, nueva.value);
    ui.success('Contrasena actualizada. Sesion reiniciada.');
    router.replace(homePath(auth));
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
  <div class="flex min-h-screen items-center justify-center bg-canvas p-4">
    <div class="w-full max-w-md">
      <div class="mb-5 flex items-center gap-3">
        <div class="flex h-11 w-11 items-center justify-center rounded bg-navy text-white">
          <KeyRound class="h-5 w-5" />
        </div>
        <div>
          <p class="font-display text-lg font-bold text-ink">Cambio de contrasena</p>
          <p class="text-xs text-muted">Obligatorio en el primer ingreso</p>
        </div>
      </div>

      <div class="card card-pad">
        <p class="mb-4 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Debes definir una contrasena propia antes de operar el sistema.
        </p>

        <form class="space-y-4" @submit.prevent="guardar">
          <div>
            <label class="label" for="actual">Contrasena actual</label>
            <input id="actual" v-model="actual" type="password" class="input" autocomplete="current-password" required />
          </div>
          <div>
            <label class="label" for="nueva">Nueva contrasena</label>
            <input id="nueva" v-model="nueva" type="password" class="input" autocomplete="new-password" required />
            <p class="mt-1 text-[10px] text-muted">Minimo 8 caracteres, con letras y numeros. No puede ser igual al usuario.</p>
          </div>
          <div>
            <label class="label" for="confirmar">Confirmar nueva contrasena</label>
            <input id="confirmar" v-model="confirmar" type="password" class="input" autocomplete="new-password" required />
          </div>

          <p v-if="error" class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{{ error }}</p>

          <AppButton type="submit" variant="primary" size="lg" block :loading="busy">
            Guardar y reiniciar sesion
          </AppButton>
        </form>
      </div>

      <button class="mt-4 flex w-full items-center justify-center gap-1.5 text-xs text-muted hover:text-ink" @click="salir">
        <LogOut class="h-3.5 w-3.5" /> Cerrar sesion
      </button>
    </div>
  </div>
</template>
