<script setup>
import { computed, ref, watch } from 'vue';
import { AlertTriangle, Scissors } from 'lucide-vue-next';
import AppModal from './AppModal.vue';
import AppButton from './AppButton.vue';

const props = defineProps({
  open: Boolean,
  disponibleM: { type: Number, default: 0 },
  espesorSugerido: { type: Number, default: 1 },
  maxTacos: { type: Number, default: 200 },
  accion: { type: String, default: 'Agregar' },
  busy: Boolean,
  error: { type: String, default: '' }
});
const emit = defineEmits(['close', 'confirm']);

const espesor = ref(1);
const cantidad = ref(1);

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    const sugerido = Number(props.espesorSugerido);
    espesor.value = sugerido > 0 ? sugerido : 1;
    cantidad.value = 1;
  },
  { immediate: true }
);

const disponible = computed(() => Math.max(0, Number(props.disponibleM) || 0));

const maxPosible = computed(() => {
  const e = Number(espesor.value);
  if (!(e > 0)) return 0;
  const max = Math.floor((disponible.value + 1e-9) / e);
  return Math.max(0, Math.min(max, Number(props.maxTacos) || 200));
});

const consumo = computed(() => {
  const e = Number(espesor.value);
  const c = Number(cantidad.value);
  return (e > 0 ? e : 0) * (c > 0 ? c : 0);
});

const sobrante = computed(() => disponible.value - consumo.value);
const excede = computed(() => consumo.value > disponible.value + 1e-6);

const errorLocal = computed(() => {
  const e = Number(espesor.value);
  const c = Number(cantidad.value);
  if (!(e > 0)) return 'El ancho de corte debe ser mayor que cero.';
  if (!Number.isFinite(c) || c < 1 || Math.floor(c) !== c) {
    return 'La cantidad debe ser un entero mayor o igual a 1.';
  }
  if (maxPosible.value <= 0) {
    return 'No queda largo suficiente en el bloque para un corte de ese ancho.';
  }
  if (excede.value) {
    return `Excede en ${(consumo.value - disponible.value).toFixed(3)} m el largo disponible.`;
  }
  return '';
});

const puedeConfirmar = computed(() => !errorLocal.value && !props.busy);
const totalDespues = computed(() => Math.max(0, disponible.value - consumo.value));

function usarTodo() {
  cantidad.value = Math.max(1, maxPosible.value);
}

function confirmar() {
  if (!puedeConfirmar.value) return;
  emit('confirm', {
    espesor_m: Number(Number(espesor.value).toFixed(3)),
    cantidad: Number(cantidad.value)
  });
}
</script>

<template>
  <AppModal
    :open="open"
    title="Agregar cortes"
    subtitle="Define el ancho de cada taco y cuántos quieres generar"
    size="sm"
    @close="emit('close')"
  >
    <div class="space-y-4">
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block">
          <span class="label">Ancho de corte (m)</span>
          <input
            id="corte-espesor"
            v-model.number="espesor"
            type="number"
            step="0.001"
            min="0.001"
            class="input num"
          />
          <span class="mt-1 block text-[10px] text-muted">Avance transversal de cada taco.</span>
        </label>
        <label class="block">
          <span class="label">Cantidad de tacos</span>
          <input
            id="corte-cantidad"
            v-model.number="cantidad"
            type="number"
            step="1"
            min="1"
            :max="maxPosible || 200"
            class="input num"
          />
          <span class="mt-1 block text-[10px] text-muted">Máximo posible: {{ maxPosible }}</span>
        </label>
      </div>

      <div class="rounded border border-line bg-canvas/60 p-3">
        <div class="grid grid-cols-3 gap-2 text-center">
          <div>
            <p class="text-[10px] uppercase text-muted">Disponible</p>
            <p class="num text-sm font-semibold text-ink">{{ disponible.toFixed(3) }} m</p>
          </div>
          <div>
            <p class="text-[10px] uppercase text-muted">Consumo</p>
            <p class="num text-sm font-semibold" :class="excede ? 'text-bad' : 'text-ink'">
              {{ consumo.toFixed(3) }} m
            </p>
          </div>
          <div>
            <p class="text-[10px] uppercase text-muted">Sobrante</p>
            <p class="num text-sm font-semibold" :class="sobrante < 0 ? 'text-bad' : 'text-ink'">
              {{ totalDespues.toFixed(3) }} m
            </p>
          </div>
        </div>
        <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
          <div
            class="h-full rounded-full"
            :class="excede ? 'bg-bad' : 'bg-navy'"
            :style="{ width: `${disponible > 0 ? Math.min(100, (consumo / disponible) * 100) : 0}%` }"
          ></div>
        </div>
        <p class="mt-2 text-[10px] text-muted">
          {{ cantidad }} taco(s) de {{ Number(espesor || 0).toFixed(3) }} m consumen
          {{ consumo.toFixed(3) }} m.
          <span v-if="sobrante > 0 && sobrante < Number(espesor)">Ya no cabe otro taco de este ancho.</span>
        </p>
      </div>

      <div class="flex justify-between gap-2">
        <AppButton variant="secondary" size="sm" @click="usarTodo">
          Usar todo ({{ maxPosible }})
        </AppButton>
      </div>

      <p v-if="errorLocal" class="flex items-start gap-1 rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">
        <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {{ errorLocal }}
      </p>
      <p v-else-if="error" class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">
        {{ error }}
      </p>
    </div>

    <template #footer>
      <div class="flex justify-end gap-2">
        <AppButton variant="secondary" :disabled="busy" @click="emit('close')">Cancelar</AppButton>
        <AppButton variant="primary" :loading="busy" :disabled="!puedeConfirmar" @click="confirmar">
          <Scissors class="h-3.5 w-3.5" /> {{ accion }} {{ cantidad || 0 }} taco(s)
        </AppButton>
      </div>
    </template>
  </AppModal>
</template>
