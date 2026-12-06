<script setup>
import { computed, ref, watch } from 'vue';
import { AlertTriangle, CheckCircle2 } from 'lucide-vue-next';
import AppModal from './AppModal.vue';
import AppButton from './AppButton.vue';
import AppSpinner from './AppSpinner.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { kg, pct } from '../../utils/format';

const props = defineProps({
  open: Boolean,
  idBloque: { type: String, default: '' }
});
const emit = defineEmits(['close', 'closed']);

const preview = ref(null);
const loading = ref(false);
const error = ref('');
const busy = ref(false);
const confirmar = ref(false);
const formError = ref('');

watch(
  () => props.open,
  async (open) => {
    if (!open) return;
    confirmar.value = false;
    formError.value = '';
    await cargar();
  },
  { immediate: true }
);

async function cargar() {
  if (!props.idBloque) return;
  loading.value = true;
  error.value = '';
  preview.value = null;
  try {
    preview.value = await api.bloques.cierrePreview(props.idBloque);
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    loading.value = false;
  }
}

const bloqueado = computed(() => {
  const p = preview.value;
  if (!p) return true;
  return p.motivos.some((m) => (
    m === 'TACOS_ABIERTOS' ||
    m === 'PRECORTE_BORRADOR'
  ));
});

const requiereConfirmacion = computed(() => {
  const p = preview.value;
  if (!p) return false;
  return p.faltante_pct > p.umbral_faltante_pct ||
    p.sobrante_final_kg > 0.0005 ||
    p.motivos.indexOf('BLOQUE_NO_CONSUMIDO') !== -1 ||
    p.motivos.indexOf('TACO_ESTADO_INVALIDO') !== -1;
});

const puedeCerrar = computed(() => (
  Boolean(preview.value) && !bloqueado.value && (!requiereConfirmacion.value || confirmar.value)
));

const avisos = computed(() => {
  const p = preview.value;
  if (!p) return [];
  const out = [];
  if (!p.merma_global_activa) {
    out.push('La asignación de merma global está desactivada en CONFIG.');
  }
  if (p.sobrante_final_kg > 0.0005) {
    out.push(`Quedarán ${kg(p.sobrante_final_kg)} de sobrante en los tacos.`);
  }
  if (p.faltante_pct > p.umbral_faltante_pct) {
    out.push(`El faltante es ${kg(p.faltante_kg)} (${pct(p.faltante_pct, 2)}), sobre el umbral de ${pct(p.umbral_faltante_pct, 2)}.`);
  }
  if (p.motivos.indexOf('TACOS_ABIERTOS') !== -1) {
    out.push('Hay tacos Disponibles o Asignados.');
  }
  if (p.motivos.indexOf('PRECORTE_BORRADOR') !== -1) {
    out.push('Hay precortes en borrador.');
  }
  if (p.motivos.indexOf('BLOQUE_NO_CONSUMIDO') !== -1) {
    out.push('El bloque todavía tiene largo sin cortar.');
  }
  if (p.motivos.indexOf('TACO_ESTADO_INVALIDO') !== -1) {
    out.push('Hay tacos en un estado inesperado.');
  }
  return out;
});

async function cerrar() {
  if (!puedeCerrar.value) return;
  busy.value = true;
  formError.value = '';
  try {
    const data = await api.balance.cerrar({
      id_bloque: props.idBloque,
      version: preview.value.version,
      permitir_faltante: confirmar.value,
      usar_merma_global: true
    });
    emit('closed', data);
  } catch (e) {
    formError.value = mensajeDeError(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AppModal
    :open="open"
    title="Cerrar bloque"
    subtitle="Vista previa de sobrante, merma global y faltante"
    size="md"
    @close="emit('close')"
  >
    <AppSpinner v-if="loading" :loading="true" />
    <AppSpinner v-else-if="error" :error="error" @retry="cargar" />

    <div v-else-if="preview" class="space-y-4">
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div class="rounded border border-line bg-canvas/60 p-2 text-center">
          <p class="text-[10px] uppercase text-muted">Sobrante</p>
          <p class="num text-sm font-bold text-ink">{{ kg(preview.sobrante_kg) }}</p>
        </div>
        <div class="rounded border border-line bg-canvas/60 p-2 text-center">
          <p class="text-[10px] uppercase text-muted">Saldo global</p>
          <p class="num text-sm font-bold text-ink">{{ kg(preview.saldo_global_kg) }}</p>
        </div>
        <div class="rounded border border-emerald-300 bg-emerald-50 p-2 text-center">
          <p class="text-[10px] uppercase text-muted">Se asignará</p>
          <p class="num text-sm font-bold text-emerald-700">{{ kg(preview.asignable_kg) }}</p>
        </div>
        <div class="rounded border border-line bg-canvas/60 p-2 text-center">
          <p class="text-[10px] uppercase text-muted">Faltante</p>
          <p class="num text-sm font-bold text-ink">{{ kg(preview.faltante_kg) }}</p>
        </div>
      </div>

      <div class="rounded border border-line bg-canvas/60 p-3 text-xs text-ink-soft">
        <p v-if="preview.asignable_kg > 0">
          Se asignarán <span class="num font-semibold text-ink">{{ kg(preview.asignable_kg) }}</span>
          de merma global (<span class="font-semibold">Ajuste de cierre</span>) al bloque.
          Saldo restante: <span class="num font-semibold text-ink">{{ kg(preview.saldo_restante_kg) }}</span>.
        </p>
        <p v-else>
          No hay saldo de merma global para asignar. El sobrante del bloque no cambiará.
        </p>
        <p class="mt-1 text-[11px] text-muted">
          Sobrante final: {{ kg(preview.sobrante_final_kg) }} · Faltante final:
          {{ kg(preview.faltante_kg) }} ({{ pct(preview.faltante_pct, 2) }})
        </p>
      </div>

      <div v-if="preview.tacos.length" class="max-h-44 overflow-y-auto rounded border border-line">
        <div
          v-for="t in preview.tacos"
          :key="t.id_taco"
          class="flex items-center justify-between gap-2 border-b border-line px-3 py-1.5 text-[11px] last:border-b-0"
        >
          <span class="font-mono text-ink-soft">{{ t.codigo }}</span>
          <span class="num text-muted">
            {{ kg(t.sobrante_m3 * preview.densidad_kg_m3) }} → {{ kg(t.sobrante_final_m3 * preview.densidad_kg_m3) }}
            ({{ pct(t.pct_final, 2) }})
          </span>
        </div>
      </div>

      <div
        v-if="avisos.length"
        class="space-y-1 rounded border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-800"
      >
        <p class="flex items-center gap-1 font-semibold">
          <AlertTriangle class="h-3.5 w-3.5" /> Revisa antes de cerrar
        </p>
        <p v-for="a in avisos" :key="a">· {{ a }}</p>
      </div>

      <label
        v-if="requiereConfirmacion"
        class="flex items-start gap-2 rounded border border-amber-300 bg-white p-3 text-xs text-ink-soft"
      >
        <input v-model="confirmar" type="checkbox" class="mt-0.5 h-4 w-4 rounded border-line text-navy" />
        <span>
          Confirmo cerrar el bloque con sobrante o faltante pendiente. Un bloque cerrado ya no admite ajustes.
        </span>
      </label>

      <p v-if="formError" class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">
        {{ formError }}
      </p>
    </div>

    <template #footer>
      <div class="flex justify-end gap-2">
        <AppButton variant="secondary" :disabled="busy" @click="emit('close')">Cancelar</AppButton>
        <AppButton variant="primary" :loading="busy" :disabled="!puedeCerrar" @click="cerrar">
          <CheckCircle2 class="h-3.5 w-3.5" /> Cerrar bloque
        </AppButton>
      </div>
    </template>
  </AppModal>
</template>
