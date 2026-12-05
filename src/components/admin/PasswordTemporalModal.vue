<script setup>
import { computed } from 'vue';
import { Copy, KeyRound, ShieldAlert } from 'lucide-vue-next';
import AppModal from '../ui/AppModal.vue';
import AppButton from '../ui/AppButton.vue';
import { useUiStore } from '../../stores/ui';

const props = defineProps({
  open: Boolean,
  usuario: String,
  password: String,
  generada: Boolean,
  titulo: { type: String, default: 'Contrasena temporal' }
});
const emit = defineEmits(['close']);

const ui = useUiStore();

const visible = computed(() => Boolean(props.password));

function copiar() {
  navigator.clipboard?.writeText(props.password || '');
  ui.success('Contrasena copiada.');
}
</script>

<template>
  <AppModal :open="open && visible" :title="titulo" size="sm" @close="emit('close')">
    <div class="space-y-3">
      <div class="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
        <ShieldAlert class="mt-0.5 h-4 w-4 shrink-0" />
        <p>Esta contrasena se muestra una sola vez. Entregala al usuario por un canal seguro; debera cambiarla al ingresar.</p>
      </div>

      <div>
        <p class="label">Usuario</p>
        <p class="font-mono text-sm font-semibold text-ink">{{ usuario }}</p>
      </div>

      <div>
        <p class="label">{{ generada ? 'Contrasena generada' : 'Contrasena asignada' }}</p>
        <div class="flex items-center gap-2">
          <code class="min-w-0 flex-1 select-all rounded border border-line bg-canvas px-3 py-2 text-center font-mono text-lg font-bold tracking-wide text-ink">
            {{ password }}
          </code>
          <AppButton variant="secondary" size="md" @click="copiar">
            <Copy class="h-4 w-4" />
          </AppButton>
        </div>
      </div>

      <p class="flex items-center gap-1.5 text-[10px] text-muted">
        <KeyRound class="h-3 w-3" /> El usuario tiene `debe_cambiar_password = true`.
      </p>
    </div>
    <template #footer>
      <div class="flex justify-end">
        <AppButton variant="primary" @click="emit('close')">Entendido</AppButton>
      </div>
    </template>
  </AppModal>
</template>
