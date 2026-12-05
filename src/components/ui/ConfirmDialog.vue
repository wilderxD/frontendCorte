<script setup>
import { ref, watch } from 'vue';
import AppModal from './AppModal.vue';
import AppButton from './AppButton.vue';

const props = defineProps({
  open: Boolean,
  title: { type: String, default: 'Confirmar accion' },
  message: { type: String, default: '' },
  confirmLabel: { type: String, default: 'Confirmar' },
  tone: { type: String, default: 'primary' },
  requireMotivo: Boolean,
  motivoLabel: { type: String, default: 'Motivo' },
  busy: Boolean
});
const emit = defineEmits(['close', 'confirm']);

const motivo = ref('');

watch(
  () => props.open,
  (open) => {
    if (open) motivo.value = '';
  }
);

function confirmar() {
  if (props.requireMotivo && !motivo.value.trim()) return;
  emit('confirm', motivo.value.trim());
}
</script>

<template>
  <AppModal :open="open" :title="title" size="sm" @close="emit('close')">
    <p v-if="message" class="text-sm leading-relaxed text-ink-soft">{{ message }}</p>
    <slot />
    <div v-if="requireMotivo" class="mt-3">
      <label class="label" for="confirm-motivo">{{ motivoLabel }}</label>
      <input id="confirm-motivo" v-model="motivo" class="input" maxlength="500" placeholder="Obligatorio" />
    </div>
    <template #footer>
      <div class="flex justify-end gap-2">
        <AppButton variant="secondary" @click="emit('close')">Cancelar</AppButton>
        <AppButton
          :variant="tone === 'danger' ? 'danger' : 'primary'"
          :loading="busy"
          :disabled="requireMotivo && !motivo.trim()"
          @click="confirmar"
        >
          {{ confirmLabel }}
        </AppButton>
      </div>
    </template>
  </AppModal>
</template>
