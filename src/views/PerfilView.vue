<script setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { KeyRound, Lock, LogOut, Monitor, ShieldCheck, Settings2 } from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import AppButton from '../components/ui/AppButton.vue';
import { useAuthStore } from '../stores/auth';
import { useUiStore } from '../stores/ui';
import { deviceId } from '../api/session';
import { getApiUrl } from '../api/transport';
import { ROLE_LABEL } from '../utils/permisos';
import { fechaHora, iniciales } from '../utils/format';

const auth = useAuthStore();
const ui = useUiStore();
const router = useRouter();

const permisos = computed(() => auth.permisos || []);
const config = computed(() => auth.config || {});

async function salir() {
  await auth.logout();
  router.replace('/login');
}

function bloquear() {
  auth.lock();
}

function copiarDevice() {
  navigator.clipboard?.writeText(deviceId());
  ui.success('Identificador del equipo copiado.');
}
</script>

<template>
  <AppShell>
    <PageHeader title="Mi cuenta" subtitle="Sesion, permisos y parametros activos">
      <template #actions>
        <AppButton variant="secondary" size="sm" @click="bloquear">
          <Lock class="h-3.5 w-3.5" /> Bloquear
        </AppButton>
        <AppButton variant="secondary" size="sm" @click="router.push('/cambiar-password')">
          <KeyRound class="h-3.5 w-3.5" /> Cambiar contrasena
        </AppButton>
        <AppButton variant="danger" size="sm" @click="salir">
          <LogOut class="h-3.5 w-3.5" /> Salir
        </AppButton>
      </template>
    </PageHeader>

    <div class="grid gap-4 lg:grid-cols-3">
      <section class="card card-pad lg:col-span-1">
        <div class="flex items-center gap-3">
          <div class="flex h-14 w-14 items-center justify-center rounded-full bg-navy text-lg font-bold text-white">
            {{ iniciales(auth.nombre) }}
          </div>
          <div class="min-w-0">
            <p class="truncate font-display text-lg font-semibold text-ink">{{ auth.nombre }}</p>
            <p class="text-xs text-muted">{{ ROLE_LABEL[auth.rol] || auth.rol }}</p>
          </div>
        </div>

        <dl class="mt-5 space-y-3 text-sm">
          <div class="flex items-center justify-between gap-3">
            <dt class="text-muted">Usuario</dt>
            <dd class="num font-medium text-ink">{{ auth.user?.id_usuario }}</dd>
          </div>
          <div class="flex items-center justify-between gap-3">
            <dt class="text-muted">Correo</dt>
            <dd class="truncate font-medium text-ink">{{ auth.user?.email || '—' }}</dd>
          </div>
          <div class="flex items-center justify-between gap-3">
            <dt class="text-muted">Turno</dt>
            <dd class="font-medium text-ink">{{ auth.user?.turno || '—' }}</dd>
          </div>
          <div class="flex items-center justify-between gap-3">
            <dt class="text-muted">Ultimo ingreso</dt>
            <dd class="num text-xs font-medium text-ink">{{ fechaHora(auth.user?.ultimo_login) }}</dd>
          </div>
          <div class="flex items-center justify-between gap-3">
            <dt class="text-muted">Cambio obligatorio</dt>
            <dd>
              <span class="chip" :class="auth.mustChange ? 'border-amber-300 bg-amber-50 text-amber-700' : 'border-emerald-300 bg-emerald-50 text-emerald-700'">
                {{ auth.mustChange ? 'Pendiente' : 'Al dia' }}
              </span>
            </dd>
          </div>
        </dl>
      </section>

      <section class="card card-pad lg:col-span-2">
        <div class="mb-3 flex items-center gap-2">
          <ShieldCheck class="h-4 w-4 text-navy" />
          <h3 class="section-title text-base">Permisos efectivos</h3>
        </div>
        <p class="mb-3 text-xs text-muted">El backend valida cada accion con esta misma matriz. La interfaz solo oculta lo que no corresponde.</p>
        <div class="flex flex-wrap gap-1.5">
          <span v-for="p in permisos" :key="p" class="chip border-line bg-canvas font-mono text-[10px] text-ink-soft">{{ p }}</span>
          <span v-if="!permisos.length" class="text-xs text-muted">Sin permisos listados.</span>
        </div>
      </section>

      <section class="card card-pad">
        <div class="mb-3 flex items-center gap-2">
          <Settings2 class="h-4 w-4 text-navy" />
          <h3 class="section-title text-base">Parametros de sesion</h3>
        </div>
        <dl class="space-y-2 text-sm">
          <div class="flex items-center justify-between">
            <dt class="text-muted">Merma estimada</dt>
            <dd class="num">{{ config.merma_estimada_m ?? '—' }} m</dd>
          </div>
          <div class="flex items-center justify-between">
            <dt class="text-muted">Reserva precorte</dt>
            <dd class="num">{{ ((config.reserva_precorte_pct ?? 0) * 100).toFixed(1) }}%</dd>
          </div>
          <div class="flex items-center justify-between">
            <dt class="text-muted">Bloqueo por inactividad</dt>
            <dd class="num">{{ config.idle_lock_min ?? 0 }} min</dd>
          </div>
        </dl>
      </section>

      <section class="card card-pad lg:col-span-2">
        <div class="mb-3 flex items-center gap-2">
          <Monitor class="h-4 w-4 text-navy" />
          <h3 class="section-title text-base">Equipo y conexion</h3>
        </div>
        <div class="space-y-3">
          <div>
            <p class="label">Identificador de este equipo</p>
            <div class="flex items-center gap-2">
              <code class="min-w-0 flex-1 truncate rounded border border-line bg-canvas px-2 py-1.5 font-mono text-[11px] text-ink-soft">{{ deviceId() }}</code>
              <button class="btn btn-secondary btn-sm" @click="copiarDevice">Copiar</button>
            </div>
            <p class="mt-1 text-[10px] text-muted">El backend amarra la sesion a este identificador.</p>
          </div>
          <div>
            <p class="label">Backend configurado</p>
            <code class="block truncate rounded border border-line bg-canvas px-2 py-1.5 font-mono text-[11px] text-ink-soft">{{ getApiUrl() || 'sin configurar' }}</code>
          </div>
        </div>
      </section>
    </div>
  </AppShell>
</template>
