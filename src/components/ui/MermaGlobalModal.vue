<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { Plus, Scale, Trash2 } from 'lucide-vue-next';
import AppModal from './AppModal.vue';
import AppButton from './AppButton.vue';
import AppSpinner from './AppSpinner.vue';
import ConfirmDialog from './ConfirmDialog.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { useAuthStore } from '../../stores/auth';
import { useUiStore } from '../../stores/ui';
import { fecha, kg } from '../../utils/format';

const props = defineProps({
  open: Boolean
});
const emit = defineEmits(['close', 'changed']);

const auth = useAuthStore();
const ui = useUiStore();

function isoLocal(date) {
  const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 10);
}

const items = ref([]);
const total = ref(0);
const saldoTotal = ref(0);
const loading = ref(false);
const error = ref('');

const form = reactive({ peso: '', fecha: isoLocal(new Date()), observaciones: '' });
const busy = ref(false);
const formError = ref('');

const anular = reactive({ open: false, aporte: null, motivo: '', busy: false });

const puedeAnular = (a) => (
  auth.can('mermas.global.anular') &&
  a.estado !== 'ANULADO' &&
  Number(a.asignado_kg || 0) <= 0
);
const saldoDisponible = computed(() => Number(saldoTotal.value) || 0);

async function cargar() {
  loading.value = true;
  error.value = '';
  try {
    const data = await api.mermas.global.list({ limit: 100 });
    items.value = data.items || [];
    total.value = data.total || 0;
    saldoTotal.value = data.saldo_total_kg || 0;
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      form.peso = '';
      formError.value = '';
      cargar();
    }
  }
);

async function registrar() {
  formError.value = '';
  const peso = Number(form.peso);
  if (!(peso > 0)) {
    formError.value = 'Ingresa un peso mayor que cero.';
    return;
  }
  busy.value = true;
  try {
    await api.mermas.global.crear({
      peso_kg: peso,
      fecha: form.fecha || undefined,
      observaciones: form.observaciones.trim() || undefined
    });
    ui.success(`Aporte de ${kg(peso)} registrado.`);
    form.peso = '';
    form.observaciones = '';
    await cargar();
    emit('changed');
  } catch (e) {
    formError.value = mensajeDeError(e);
  } finally {
    busy.value = false;
  }
}

function abrirAnulacion(aporte) {
  anular.aporte = aporte;
  anular.motivo = '';
  anular.open = true;
}

async function confirmarAnulacion(motivo) {
  if (!anular.aporte) return;
  anular.busy = true;
  try {
    await api.mermas.global.anular({
      id_aporte: anular.aporte.id_aporte,
      motivo: motivo || 'Anulacion manual'
    });
    ui.success('Aporte anulado.');
    anular.open = false;
    await cargar();
    emit('changed');
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    anular.busy = false;
  }
}
</script>

<template>
  <AppModal
    :open="open"
    title="Merma global"
    subtitle="Aportes de merma pesada para asignar al cerrar bloques"
    size="lg"
    @close="emit('close')"
  >
    <div class="space-y-4">
      <div class="grid gap-2 sm:grid-cols-3">
        <div class="rounded border border-line bg-canvas/60 p-3">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Saldo disponible</p>
          <p class="num mt-1 text-2xl font-bold text-ink">{{ kg(saldoDisponible) }}</p>
          <p class="text-[10px] text-muted">{{ total }} aportes registrados</p>
        </div>
        <div
          v-if="auth.can('mermas.global.crear')"
          class="rounded border border-line bg-canvas/60 p-3 sm:col-span-2"
        >
          <p class="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
            <Scale class="h-3.5 w-3.5" /> Nuevo aporte
          </p>
          <div class="mt-2 flex flex-wrap items-end gap-2">
            <label class="min-w-[110px] flex-1">
              <span class="mb-1 block text-[10px] text-muted">Peso (kg)</span>
              <input v-model="form.peso" type="number" min="0.001" step="0.001" class="input text-xs" placeholder="60.000" />
            </label>
            <label class="min-w-[130px] flex-1">
              <span class="mb-1 block text-[10px] text-muted">Fecha</span>
              <input v-model="form.fecha" type="date" class="input text-xs" />
            </label>
            <label class="min-w-[160px] flex-[2]">
              <span class="mb-1 block text-[10px] text-muted">Observaciones</span>
              <input v-model="form.observaciones" type="text" maxlength="1000" class="input text-xs" placeholder="Turno, bascula..." />
            </label>
            <AppButton variant="primary" size="sm" :loading="busy" @click="registrar">
              <Plus class="h-3.5 w-3.5" /> Registrar
            </AppButton>
          </div>
          <p v-if="formError" class="mt-2 rounded border border-bad/30 bg-bad-soft px-2 py-1 text-[11px] text-bad">
            {{ formError }}
          </p>
        </div>
      </div>

      <AppSpinner v-if="loading" :loading="true" />
      <AppSpinner v-else-if="error" :error="error" @retry="cargar" />

      <div v-else class="table-wrap rounded border border-line">
        <table class="w-full border-collapse">
          <thead class="bg-canvas/60">
            <tr>
              <th class="th">Aporte</th>
              <th class="th">Fecha</th>
              <th class="th text-right">Peso</th>
              <th class="th text-right">Asignado</th>
              <th class="th text-right">Saldo</th>
              <th class="th">Estado</th>
              <th class="th"></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="a in items" :key="a.id_aporte" class="row-hover">
              <td class="td font-mono text-[11px] text-ink-soft">{{ a.id_aporte }}</td>
              <td class="td num text-[11px] text-ink-soft">{{ fecha(a.fecha) }}</td>
              <td class="td text-right num text-[11px]">{{ kg(a.peso_kg) }}</td>
              <td class="td text-right num text-[11px] text-muted">{{ kg(a.asignado_kg) }}</td>
              <td class="td text-right num text-[11px] font-semibold">{{ kg(a.saldo_kg) }}</td>
              <td class="td">
                <span
                  class="chip px-1.5 py-0 text-[10px]"
                  :class="a.estado === 'ABIERTO'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    : a.estado === 'AGOTADO'
                      ? 'border-line bg-canvas text-muted'
                      : 'border-bad/30 bg-bad-soft text-bad'"
                >{{ a.estado }}</span>
              </td>
              <td class="td text-right">
                <button
                  v-if="puedeAnular(a)"
                  class="btn btn-ghost btn-sm text-bad"
                  @click="abrirAnulacion(a)"
                >
                  <Trash2 class="h-3.5 w-3.5" /> Anular
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <p v-if="!loading && !error && !items.length" class="py-6 text-center text-xs text-muted">
        Todavía no hay aportes de merma global.
      </p>
    </div>

    <template #footer>
      <div class="flex justify-end">
        <AppButton variant="secondary" @click="emit('close')">Cerrar</AppButton>
      </div>
    </template>
  </AppModal>

  <ConfirmDialog
    :open="anular.open"
    title="Anular aporte de merma"
    :message="anular.aporte
      ? `Se anulará el aporte ${anular.aporte.id_aporte} de ${kg(anular.aporte.peso_kg)}. Solo es posible si no tiene asignaciones.`
      : ''"
    confirm-label="Anular"
    tone="danger"
    :busy="anular.busy"
    require-motivo
    @close="anular.open = false"
    @confirm="confirmarAnulacion"
  />
</template>
