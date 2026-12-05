<script setup>
import { computed, ref, watch } from 'vue';
import { AlertTriangle, Check, FileSpreadsheet, RefreshCw } from 'lucide-vue-next';
import AppModal from '../ui/AppModal.vue';
import AppButton from '../ui/AppButton.vue';
import AppSpinner from '../ui/AppSpinner.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { useUiStore } from '../../stores/ui';
import { unidades } from '../../utils/format';

const props = defineProps({ open: Boolean });
const emit = defineEmits(['close', 'synced']);

const ui = useUiStore();
const preview = ref(null);
const loading = ref(false);
const applying = ref(false);
const error = ref('');
const desactivar = ref(true);

const resumen = computed(() => preview.value?.resumen || {});
const sync = computed(() => preview.value?.sincronizacion || null);
const lineas = computed(() => Object.entries(sync.value?.por_linea || {}).sort((a, b) => b[1] - a[1]));

async function cargarVista() {
  loading.value = true;
  error.value = '';
  preview.value = null;
  try {
    preview.value = await api.pedidos.sincronizar({
      modo: 'DRY_RUN',
      desactivar_faltantes: desactivar.value
    });
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    loading.value = false;
  }
}

async function aplicar() {
  applying.value = true;
  error.value = '';
  try {
    const data = await api.pedidos.sincronizar({
      modo: 'MERGE',
      desactivar_faltantes: desactivar.value
    });
    ui.success(
      `Sincronizacion aplicada: ${data.resumen.filas_nuevas} nuevas, ` +
      `${data.resumen.filas_actualizadas} actualizadas, ${data.resumen.filas_desactivadas} bajas.`
    );
    emit('synced', data);
    emit('close');
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    applying.value = false;
  }
}

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    cargarVista();
  }
);
</script>

<template>
  <AppModal
    :open="open"
    title="Sincronizar pedidos desde Google Sheet"
    subtitle="Vista previa antes de aplicar. Solo entran las lineas permitidas (ESPUMA)."
    size="md"
    @close="emit('close')"
  >
    <AppSpinner v-if="loading" :loading="true" />
    <div v-else-if="error && !preview" class="space-y-3">
      <div class="flex items-start gap-2 rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">
        <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0" />
        <p>{{ error }}</p>
      </div>
      <AppButton variant="secondary" :loading="loading" @click="cargarVista">
        <RefreshCw class="h-4 w-4" /> Reintentar
      </AppButton>
    </div>

    <div v-else-if="preview" class="space-y-3">
      <div class="flex flex-wrap items-center gap-2 rounded border border-line bg-canvas/50 px-3 py-2 text-[11px] text-ink-soft">
        <FileSpreadsheet class="h-4 w-4 text-emerald-700" />
        <span class="font-mono">{{ sync?.hoja?.pestana }}</span>
        <span class="text-muted">·</span>
        <span>{{ unidades(sync?.hoja?.filas_hoja) }} filas leidas</span>
        <span class="text-muted">·</span>
        <span>encabezados fila {{ sync?.hoja?.fila_encabezados }}</span>
      </div>

      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div class="rounded border border-line px-2 py-2 text-center">
          <p class="text-[10px] uppercase text-muted">Enviadas</p>
          <p class="num text-lg font-bold text-ink">{{ unidades(sync?.filas_enviadas) }}</p>
        </div>
        <div class="rounded border border-line px-2 py-2 text-center">
          <p class="text-[10px] uppercase text-muted">Ignoradas</p>
          <p class="num text-lg font-bold text-muted">{{ unidades(sync?.filas_ignoradas) }}</p>
        </div>
        <div class="rounded border border-line px-2 py-2 text-center">
          <p class="text-[10px] uppercase text-muted">Incluidas</p>
          <p class="num text-lg font-bold text-emerald-700">{{ unidades(resumen.filas_incluidas) }}</p>
        </div>
        <div class="rounded border border-line px-2 py-2 text-center">
          <p class="text-[10px] uppercase text-muted">Excluidas</p>
          <p class="num text-lg font-bold text-amber-700">{{ unidades(resumen.filas_excluidas) }}</p>
        </div>
      </div>

      <div class="flex flex-wrap gap-1.5">
        <span
          v-for="[linea, total] in lineas"
          :key="linea"
          class="chip px-2 py-0.5 text-[10px]"
          :class="linea === 'ESPUMA' ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-line bg-canvas text-muted'"
        >
          {{ linea }}: {{ total }}
        </span>
      </div>

      <div class="rounded border border-line">
        <div class="grid grid-cols-2 gap-y-1 px-3 py-2 text-xs sm:grid-cols-3">
          <p class="text-muted">Nuevas: <span class="num font-semibold text-ink">{{ resumen.filas_nuevas }}</span></p>
          <p class="text-muted">Actualizadas: <span class="num font-semibold text-ink">{{ resumen.filas_actualizadas }}</span></p>
          <p class="text-muted">Sin cambio: <span class="num font-semibold text-ink">{{ resumen.filas_sin_cambio }}</span></p>
          <p class="text-muted">Bajas: <span class="num font-semibold text-amber-700">{{ resumen.filas_desactivadas }}</span></p>
          <p class="text-muted">Errores: <span class="num font-semibold" :class="resumen.filas_error ? 'text-bad' : 'text-ink'">{{ resumen.filas_error }}</span></p>
          <p class="text-muted">Faltantes: <span class="num font-semibold text-ink">{{ resumen.faltantes_detectadas }}</span></p>
        </div>
      </div>

      <label class="flex items-start gap-2 rounded border border-line bg-canvas/40 px-3 py-2 text-xs text-ink-soft">
        <input v-model="desactivar" type="checkbox" class="mt-0.5 h-4 w-4 rounded border-line text-navy" @change="cargarVista" />
        <span>
          Desactivar pedidos que ya no aparecen en la hoja.
          <span class="block text-[10px] text-muted">Las lineas con orden activa quedan protegidas.</span>
        </span>
      </label>

      <div v-if="preview.errores?.length" class="rounded border border-amber-300 bg-amber-50 px-3 py-2">
        <p class="text-[11px] font-semibold text-amber-800">{{ preview.errores.length }} error(es) de fila</p>
        <p v-for="(e, i) in preview.errores.slice(0, 5)" :key="i" class="text-[10px] text-amber-800">
          Fila {{ e.fila }}: {{ e.error }}
        </p>
      </div>

      <p v-if="error" class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{{ error }}</p>
    </div>

    <template #footer>
      <div class="flex flex-wrap justify-end gap-2">
        <AppButton variant="secondary" :loading="loading" @click="cargarVista">
          <RefreshCw class="h-4 w-4" /> Recalcular
        </AppButton>
        <AppButton variant="primary" :loading="applying" :disabled="!preview || loading" @click="aplicar">
          <Check class="h-4 w-4" /> Aplicar sincronizacion
        </AppButton>
      </div>
    </template>
  </AppModal>
</template>
