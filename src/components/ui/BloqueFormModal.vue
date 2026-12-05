<script setup>
import { computed, reactive, ref, watch } from 'vue';
import AppModal from './AppModal.vue';
import AppButton from './AppButton.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { useCatalogoStore } from '../../stores/catalogo';
import { useUiStore } from '../../stores/ui';
import { fechaInput } from '../../utils/format';

const props = defineProps({ open: Boolean });
const emit = defineEmits(['close', 'created']);

const ui = useUiStore();
const catalogo = useCatalogoStore();

const form = reactive({
  codigo_lote: '',
  proveedor: '',
  fecha_ingreso: fechaInput(new Date()),
  densidad_kg_m3: '',
  alto_m: '',
  ancho_m: '',
  largo_m: '',
  observaciones: ''
});
const error = ref('');
const busy = ref(false);

const densidadSel = computed(() =>
  catalogo.densidades.find((d) => Number(d.kg_m3) === Number(form.densidad_kg_m3))
);

watch(
  () => props.open,
  async (open) => {
    if (!open) return;
    error.value = '';
    try {
      await catalogo.load();
    } catch (e) {
      error.value = mensajeDeError(e);
    }
  }
);

async function guardar() {
  error.value = '';
  if (!form.densidad_kg_m3) {
    error.value = 'Selecciona la densidad del bloque.';
    return;
  }
  const alto = Number(form.alto_m);
  const ancho = Number(form.ancho_m);
  const largo = Number(form.largo_m);
  if (!(alto > 0 && ancho > 0 && largo > 0)) {
    error.value = 'Alto, ancho y largo deben ser mayores que cero.';
    return;
  }

  busy.value = true;
  try {
    const payload = {
      codigo_lote: form.codigo_lote.trim(),
      proveedor: form.proveedor.trim(),
      fecha_ingreso: form.fecha_ingreso || undefined,
      densidad_codigo: densidadSel.value?.codigo || `D-${form.densidad_kg_m3}`,
      densidad_kg_m3: Number(form.densidad_kg_m3),
      alto_m: alto,
      ancho_m: ancho,
      largo_m: largo,
      observaciones: form.observaciones.trim()
    };
    const data = await api.bloques.crear(payload);
    ui.success(`Bloque ${data.bloque.codigo_lote || data.bloque.id_bloque} ingresado.`);
    emit('created', data.bloque);
    emit('close');
    form.codigo_lote = '';
    form.proveedor = '';
    form.densidad_kg_m3 = '';
    form.alto_m = '';
    form.ancho_m = '';
    form.largo_m = '';
    form.observaciones = '';
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AppModal :open="open" title="Ingresar nuevo bloque" subtitle="Alta manual del bloque de espuma" size="md" @close="emit('close')">
    <form class="grid gap-4 sm:grid-cols-2" @submit.prevent="guardar">
      <div>
        <label class="label" for="lote">Codigo de lote</label>
        <input id="lote" v-model="form.codigo_lote" class="input" placeholder="LOTE-2026-001" maxlength="60" />
      </div>
      <div>
        <label class="label" for="proveedor">Proveedor</label>
        <input id="proveedor" v-model="form.proveedor" class="input" placeholder="Opcional" maxlength="80" />
      </div>
      <div>
        <label class="label" for="fecha">Fecha de ingreso</label>
        <input id="fecha" v-model="form.fecha_ingreso" type="date" class="input" />
      </div>
      <div>
        <label class="label" for="densidad">Densidad</label>
        <select id="densidad" v-model="form.densidad_kg_m3" class="select" required>
          <option value="">Selecciona...</option>
          <option v-for="d in catalogo.densidades" :key="d.codigo" :value="d.kg_m3">
            {{ d.codigo }} · {{ d.kg_m3 }} kg/m³
          </option>
        </select>
      </div>

      <div class="sm:col-span-2">
        <p class="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">Dimensiones brutas del bloque</p>
        <div class="grid grid-cols-3 gap-2">
          <div>
            <label class="label" for="alto">Alto (m)</label>
            <input id="alto" v-model="form.alto_m" type="number" step="0.001" min="0.01" class="input num" placeholder="1.200" required />
          </div>
          <div>
            <label class="label" for="ancho">Ancho (m)</label>
            <input id="ancho" v-model="form.ancho_m" type="number" step="0.001" min="0.01" class="input num" placeholder="2.080" required />
          </div>
          <div>
            <label class="label" for="largo">Largo (m)</label>
            <input id="largo" v-model="form.largo_m" type="number" step="0.001" min="0.01" class="input num" placeholder="50.000" required />
          </div>
        </div>
        <p class="mt-1 text-[10px] text-muted">Se guardan en metros. El volumen total se calcula en el backend.</p>
      </div>

      <div class="sm:col-span-2">
        <label class="label" for="obs">Observaciones</label>
        <textarea id="obs" v-model="form.observaciones" class="textarea" rows="2" maxlength="1000" placeholder="Opcional"></textarea>
      </div>

      <p v-if="error" class="sm:col-span-2 rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{{ error }}</p>

      <div class="sm:col-span-2 flex justify-end gap-2 border-t border-line pt-3">
        <AppButton variant="secondary" @click="emit('close')">Cancelar</AppButton>
        <AppButton type="submit" variant="primary" :loading="busy">Ingresar bloque</AppButton>
      </div>
    </form>
  </AppModal>
</template>
