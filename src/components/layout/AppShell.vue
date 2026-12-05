<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  LayoutDashboard,
  Boxes,
  Layers,
  MonitorSmartphone,
  ClipboardList,
  ClipboardCheck,
  Scale,
  Gauge,
  Scissors,
  Menu,
  X,
  LogOut,
  Lock,
  ChevronRight,
  Factory,
  ShieldCheck,
  History,
  UserRound
} from 'lucide-vue-next';
import { useAuthStore } from '../../stores/auth';
import { useUiStore } from '../../stores/ui';
import { iniciales } from '../../utils/format';
import { ROLE_LABEL } from '../../utils/permisos';

const auth = useAuthStore();
const ui = useUiStore();
const route = useRoute();
const router = useRouter();

const drawer = ref(false);
const ahora = ref(new Date());
let clock = null;

onMounted(() => {
  clock = setInterval(() => (ahora.value = new Date()), 30000);
});
onBeforeUnmount(() => {
  if (clock) clearInterval(clock);
});

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard.get' },
  { to: '/bloques', label: 'Bloques de espuma', icon: Boxes, perm: 'bloques.list' },
  { to: '/planificador', label: 'Planificador precorte', icon: Scissors, perm: 'precorte.previsualizar' },
  { to: '/tacos', label: 'Inventario de tacos', icon: Layers, perm: 'tacos.list' },
  { to: '/terminal', label: 'Terminal de planta', icon: MonitorSmartphone, perm: 'ordenes.cola' },
  { to: '/pedidos', label: 'Pedidos pendientes', icon: ClipboardList, perm: 'pedidos.list' },
  { to: '/por-entregar', label: 'Por entregar', icon: ClipboardCheck, perm: 'ordenes.cerrar' },
  { to: '/historial', label: 'Historial de cortes', icon: History, perm: 'ordenes.list', roles: ['ADMIN', 'JEFE', 'CONSULTA'] },
  { to: '/mis-cortes', label: 'Mis cortes', icon: UserRound, perm: 'ordenes.list', roles: ['OPERARIO'] },
  { to: '/balance', label: 'Mermas y balance', icon: Scale, perm: 'balance.get' },
  { to: '/rendimientos', label: 'Rendimientos', icon: Gauge, perm: 'rendimientos.list' },
  { to: '/admin', label: 'Administracion', icon: ShieldCheck, perm: 'admin.usuarios.list' }
];

const nav = computed(() => {
  const items = NAV.filter(
    (item) => auth.can(item.perm) && (!item.roles || item.roles.includes(auth.rol))
  );
  if (!ui.modoPlanta) return items;
  const planta = ['/terminal', '/tacos', '/mis-cortes'];
  return items.filter((i) => planta.includes(i.to));
});

const title = computed(() => route.meta.title || 'EspumaControl Pro');

const fechaLarga = computed(() =>
  new Intl.DateTimeFormat('es-PE', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(ahora.value)
);

const hora = computed(() =>
  new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit' }).format(ahora.value)
);

function go(item) {
  drawer.value = false;
  router.push(item.to);
}

function activo(item) {
  if (item.to === '/') return route.path === '/';
  if (item.to === '/planificador' && route.path.startsWith('/precorte')) return true;
  return route.path.startsWith(item.to);
}

async function logout() {
  await auth.logout();
  router.replace('/login');
}
</script>

<template>
  <div class="min-h-screen bg-canvas">
    <!-- Sidebar desktop -->
    <aside class="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-line bg-white lg:flex">
      <div class="flex items-center gap-2 border-b border-line px-4 py-4">
        <div class="flex h-9 w-9 items-center justify-center rounded bg-navy text-white">
          <Factory class="h-5 w-5" />
        </div>
        <div class="min-w-0">
          <p class="font-display text-[15px] font-bold leading-tight text-ink">EspumaControl</p>
          <p class="text-[10px] font-semibold uppercase tracking-widest text-muted">Pro · v1.0</p>
        </div>
      </div>

      <div class="border-b border-line px-4 py-3">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Operacion</p>
        <p class="mt-0.5 text-xs font-medium text-ink">Bloques · tacos · pedidos</p>
      </div>

      <nav class="flex-1 space-y-0.5 overflow-y-auto px-2 py-3">
        <button
          v-for="item in nav"
          :key="item.to"
          class="flex w-full items-center gap-2.5 rounded px-2.5 py-2 text-left text-[13px] font-medium transition-colors"
          :class="activo(item) ? 'bg-navy text-white' : 'text-ink-soft hover:bg-canvas'"
          @click="go(item)"
        >
          <component :is="item.icon" class="h-4 w-4 shrink-0" />
          <span class="truncate">{{ item.label }}</span>
          <ChevronRight v-if="activo(item)" class="ml-auto h-3.5 w-3.5 opacity-70" />
        </button>
      </nav>

      <div class="border-t border-line p-3">
        <div v-if="auth.can('ordenes.cola')" class="mb-2 flex items-center justify-between rounded border border-line px-2 py-1.5">
          <span class="text-[10px] font-semibold uppercase text-muted">Modo</span>
          <div class="flex overflow-hidden rounded border border-line text-[10px] font-semibold">
            <button
              class="px-2 py-1"
              :class="!ui.modoPlanta ? 'bg-navy text-white' : 'bg-white text-muted'"
              @click="ui.setModoPlanta(false)"
            >
              Jefe
            </button>
            <button
              class="px-2 py-1"
              :class="ui.modoPlanta ? 'bg-navy text-white' : 'bg-white text-muted'"
              @click="ui.setModoPlanta(true)"
            >
              Planta
            </button>
          </div>
        </div>

        <div class="flex items-center gap-2 rounded px-1 py-1">
          <div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-canvas text-xs font-bold text-ink">
            {{ iniciales(auth.nombre) }}
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-xs font-semibold text-ink">{{ auth.nombre }}</p>
            <p class="truncate text-[10px] text-muted">{{ ROLE_LABEL[auth.rol] || auth.rol }}</p>
          </div>
          <button class="rounded p-1.5 text-muted hover:bg-canvas hover:text-ink" title="Bloquear" @click="auth.lock()">
            <Lock class="h-3.5 w-3.5" />
          </button>
          <button class="rounded p-1.5 text-muted hover:bg-canvas hover:text-bad" title="Salir" @click="logout">
            <LogOut class="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </aside>

    <!-- Drawer movil -->
    <div v-if="drawer" class="fixed inset-0 z-40 lg:hidden">
      <div class="absolute inset-0 bg-navy-dark/50" @click="drawer = false"></div>
      <aside class="absolute inset-y-0 left-0 flex w-[270px] flex-col bg-white shadow-xl">
        <div class="flex items-center justify-between border-b border-line px-4 py-3">
          <p class="font-display text-sm font-bold text-ink">EspumaControl Pro</p>
          <button class="rounded p-1 text-muted" @click="drawer = false"><X class="h-5 w-5" /></button>
        </div>
        <nav class="flex-1 space-y-0.5 overflow-y-auto p-2">
          <button
            v-for="item in nav"
            :key="item.to"
            class="flex w-full items-center gap-2.5 rounded px-3 py-2.5 text-left text-sm font-medium"
            :class="activo(item) ? 'bg-navy text-white' : 'text-ink-soft hover:bg-canvas'"
            @click="go(item)"
          >
            <component :is="item.icon" class="h-4 w-4" />
            {{ item.label }}
          </button>
        </nav>
        <div class="border-t border-line p-3">
          <button class="btn btn-secondary btn-md w-full" @click="go({ to: '/perfil' })">Mi cuenta</button>
          <button class="btn btn-ghost btn-md mt-1 w-full" @click="logout">Cerrar sesion</button>
        </div>
      </aside>
    </div>

    <!-- Contenido -->
    <div class="lg:pl-[248px]">
      <header class="sticky top-0 z-20 border-b border-line bg-white/95 backdrop-blur">
        <div class="flex h-14 items-center gap-3 px-3 md:px-6">
          <button class="rounded p-2 text-ink-soft hover:bg-canvas lg:hidden" @click="drawer = true">
            <Menu class="h-5 w-5" />
          </button>
          <div class="min-w-0 flex-1">
            <h1 class="truncate font-display text-base font-semibold text-ink">{{ title }}</h1>
            <p class="hidden text-[10px] uppercase tracking-wide text-muted sm:block">
              {{ ui.modoPlanta ? 'Vista de planta' : 'Gestion de produccion' }}
            </p>
          </div>
          <div class="hidden items-center gap-3 md:flex">
            <div class="text-right">
              <p class="text-[11px] font-medium text-ink">{{ fechaLarga }}</p>
              <p class="num text-[11px] text-muted">{{ hora }}</p>
            </div>
          </div>
          <router-link
            to="/perfil"
            class="flex h-8 w-8 items-center justify-center rounded-full bg-navy text-[11px] font-bold text-white"
            :title="auth.nombre"
          >
            {{ iniciales(auth.nombre) }}
          </router-link>
        </div>
        <div v-if="ui.modoPlanta" class="border-t border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-[11px] font-medium text-amber-800">
          Modo planta: navegacion reducida a terminal e inventario. Los permisos reales siguen vigentes.
        </div>
      </header>

      <main class="mx-auto w-full max-w-[1500px] p-3 md:p-6">
        <slot />
      </main>
    </div>
  </div>
</template>
