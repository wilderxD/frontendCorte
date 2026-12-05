<script setup>
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Factory, ShieldCheck, Boxes, Scale, Eye, EyeOff } from 'lucide-vue-next';
import { useAuthStore } from '../stores/auth';
import { mensajeDeError } from '../api/errors';
import { clearSession } from '../api/session';
import { apiUrlConfigured } from '../api/transport';
import { homePath } from '../router';
import AppButton from '../components/ui/AppButton.vue';

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();

const usuario = ref('');
const password = ref('');
const recordar = ref(false);
const verPassword = ref(false);
const error = ref('');

async function ingresar() {
  error.value = '';
  if (!apiUrlConfigured()) {
    error.value = 'El backend no esta configurado. Define VITE_API_URL en el host.';
    return;
  }

  try {
    const data = await auth.login({
      id_usuario: usuario.value.trim(),
      password: password.value,
      recordar_equipo: recordar.value
    });

    if (data.debe_cambiar_password) {
      router.replace('/cambiar-password');
      return;
    }
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '';
    router.replace(redirect || homePath(auth));
  } catch (e) {
    error.value = mensajeDeError(e);
    if (e?.code === 'FORBIDDEN' && recordar.value) {
      error.value = 'Tu rol no puede recordar el equipo. Desmarca la opcion e intenta de nuevo.';
    }
  }
}

function cerrarSesionLocal() {
  clearSession();
  auth.$reset();
}
</script>

<template>
  <div class="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
    <section class="relative hidden overflow-hidden bg-navy-dark p-10 text-white lg:flex lg:flex-col lg:justify-between">
      <div class="absolute inset-0 opacity-[0.13]" style="background-image: radial-gradient(#fff 1px, transparent 1px); background-size: 22px 22px"></div>
      <div class="relative">
        <div class="flex items-center gap-3">
          <div class="flex h-11 w-11 items-center justify-center rounded bg-white/10 ring-1 ring-white/20">
            <Factory class="h-6 w-6" />
          </div>
          <div>
            <p class="font-display text-xl font-bold leading-tight">EspumaControl Pro</p>
            <p class="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/50">Sistema industrial de corte</p>
          </div>
        </div>

        <h1 class="mt-16 max-w-md font-display text-4xl font-extrabold leading-tight">
          Control volumetrico de bloques, tacos y merma real.
        </h1>
        <p class="mt-4 max-w-md text-sm leading-relaxed text-white/70">
          Trazabilidad completa desde el ingreso del bloque hasta el despacho de piezas, con balance de volumen y rendimiento empirico.
        </p>

        <ul class="mt-10 space-y-4 text-sm">
          <li class="flex items-start gap-3">
            <Boxes class="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
            <span class="text-white/80">Inventario de bloques y tacos con geometria real</span>
          </li>
          <li class="flex items-start gap-3">
            <Scale class="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
            <span class="text-white/80">Balance: piezas + merma + sobrante + libre + kerf + faltante</span>
          </li>
          <li class="flex items-start gap-3">
            <ShieldCheck class="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <span class="text-white/80">Sesiones con refresh rotativo, roles y bloqueo por inactividad</span>
          </li>
        </ul>
      </div>

      <p class="relative text-[11px] text-white/40">
        Los datos se guardan en Google Sheets a traves de Apps Script.
      </p>
    </section>

    <section class="flex items-center justify-center bg-canvas p-5 sm:p-10">
      <div class="w-full max-w-sm">
        <div class="mb-8 lg:hidden">
          <div class="mb-3 flex h-11 w-11 items-center justify-center rounded bg-navy text-white">
            <Factory class="h-6 w-6" />
          </div>
          <p class="font-display text-xl font-bold text-ink">EspumaControl Pro</p>
          <p class="text-xs text-muted">Terminal de produccion</p>
        </div>

        <h2 class="font-display text-2xl font-bold text-ink">Ingreso a planta</h2>
        <p class="mt-1 text-sm text-muted">Usa tu usuario y contrasena asignados.</p>

        <form class="mt-6 space-y-4" @submit.prevent="ingresar">
          <div>
            <label class="label" for="usuario">Usuario</label>
            <input
              id="usuario"
              v-model="usuario"
              class="input"
              autocomplete="username"
              autocapitalize="none"
              spellcheck="false"
              placeholder="ej. jperez"
              required
            />
          </div>

          <div>
            <label class="label" for="password">Contrasena</label>
            <div class="relative">
              <input
                id="password"
                v-model="password"
                class="input pr-10"
                :type="verPassword ? 'text' : 'password'"
                autocomplete="current-password"
                placeholder="••••••••"
                required
              />
              <button
                type="button"
                class="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted hover:text-ink"
                :aria-label="verPassword ? 'Ocultar contrasena' : 'Mostrar contrasena'"
                @click="verPassword = !verPassword"
              >
                <EyeOff v-if="verPassword" class="h-4 w-4" />
                <Eye v-else class="h-4 w-4" />
              </button>
            </div>
          </div>

          <label class="flex items-start gap-2 text-xs text-ink-soft">
            <input v-model="recordar" type="checkbox" class="mt-0.5 h-4 w-4 rounded border-line text-navy focus:ring-navy/30" />
            <span>
              Recordar este equipo
              <span class="block text-[10px] text-muted">Solo jefe de planta y administrador. Mantiene la sesion por mas tiempo.</span>
            </span>
          </label>

          <p v-if="error" class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{{ error }}</p>

          <AppButton type="submit" variant="primary" size="lg" block :loading="auth.loading">
            Ingresar
          </AppButton>
        </form>

        <div v-if="!apiUrlConfigured()" class="mt-6 rounded border border-bad/30 bg-bad-soft px-3 py-2 text-[11px] leading-relaxed text-bad">
          El backend no esta configurado. El administrador debe definir <code class="font-mono">VITE_API_URL</code> en el host y volver a desplegar.
        </div>

        <button class="mt-4 text-[11px] text-muted underline-offset-2 hover:text-ink hover:underline" @click="cerrarSesionLocal">
          Limpiar datos locales
        </button>
      </div>
    </section>
  </div>
</template>
