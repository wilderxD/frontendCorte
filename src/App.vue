<script setup>
import { onMounted, onBeforeUnmount, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from './stores/auth';
import { useUiStore } from './stores/ui';
import { onSessionExpired } from './api/client';
import ToastHost from './components/ui/ToastHost.vue';
import LockOverlay from './components/LockOverlay.vue';

const auth = useAuthStore();
const ui = useUiStore();
const router = useRouter();

let offExpired = null;
let timer = null;
let lastTouch = 0;

function activity() {
  const now = Date.now();
  if (now - lastTouch < 2000) return;
  lastTouch = now;
  if (auth.isAuth && !auth.locked) auth.touch();
}

function onDenied(query) {
  if (query && query.denied) {
    ui.error('No tienes permiso para abrir esa pantalla.');
    router.replace({ path: router.currentRoute.value.path, query: {} });
  }
}

watch(() => router.currentRoute.value.query, onDenied, { immediate: true });

onMounted(() => {
  offExpired = onSessionExpired(() => {
    if (router.currentRoute.value.name !== 'login') {
      ui.error('Tu sesion termino. Vuelve a ingresar.');
      router.replace({ path: '/login' });
    }
  });
  timer = setInterval(() => auth.checkIdle(), 15000);
  ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach((ev) =>
    window.addEventListener(ev, activity, { passive: true })
  );
});

onBeforeUnmount(() => {
  if (offExpired) offExpired();
  if (timer) clearInterval(timer);
  ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach((ev) =>
    window.removeEventListener(ev, activity)
  );
});
</script>

<template>
  <RouterView v-slot="{ Component }">
    <component :is="Component" />
  </RouterView>
  <LockOverlay v-if="auth.isAuth && auth.locked" />
  <ToastHost />
</template>
