<script setup>
import { computed, ref, watch } from 'vue';
import { Delete, Scale } from 'lucide-vue-next';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { useCatalogoStore } from '../../stores/catalogo';
import { useUiStore } from '../../stores/ui';
import { uuid } from '../../utils/format';
import AppButton from './AppButton.vue';

const props = defineProps({
  idBloque: String,
  idTaco: String,
  idOrden: String,
  densidad: [Number, String],
  versionTaco: [Number, String],
  disabled: Boolean
});
const emit = defineEmits(['saved']);

const catalogo = useCatalogoStore();
const ui = useUiStore();

const categoria = ref('');
const peso = ref('');
const observaciones = ref('');
const busy = ref(false);
const error = ref('');

const claves = ['7', '8', '9', '4', '5', '6', '1', '2', '3', 'C', '0', '.'];

const densidadNum = computed(() => Number(props.densidad) || 0);
const pesoNum = computed(() => Number(peso.value) || 0);
const volumen = computed(() => (densidadNum.value > 0 ? pesoNum.value / densidadNum.value : 0));

watch(
  () => catalogo.categoriasMerma,
  (cats) => {
    if (!categoria.value && cats?.length) categoria.value = cats[0];
  },
  { immediate: true }
);

catalogo.load().catch(() => {});

function press(k) {
  if (props.disabled) return;
  if (k === 'C') {
    peso.value = '';
    return;
  }
  if (k === '.') {
    if (!peso.value.includes('.')) peso.value = peso.value ? `${peso.value}.` : '0.';
    return;
  }
  if (peso.value.replace('.', '').length >= 6) return;
  peso.value = peso.value === '0' ? k : `${peso.value}${k}`;
}

async function guardar() {
  error.value = '';
  if (!categoria.value) {
    error.value = 'Selecciona la categoria de merma.';
    return;
  }
  if (!(pesoNum.value > 0)) {
    error.value = 'Ingresa el peso pesado en kg.';
    return;
  }
  if (!(densidadNum.value > 0)) {
    error.value = 'El bloque no tiene una densidad valida.';
    return;
  }

  busy.value = true;
  try {
    const payload = {
      peso_kg: pesoNum.value,
      categoria: categoria.value,
      observaciones: observaciones.value.trim(),
      id_evento: uuid()
    };
    if (props.idOrden) payload.id_orden = props.idOrden;
    if (props.idTaco) payload.id_taco = props.idTaco;
    if (props.idBloque) payload.id_bloque = props.idBloque;
    if (props.versionTaco) payload.version_taco = Number(props.versionTaco);

    const data = await api.mermas.crear(payload);
    ui.success(
      data.idempotente
        ? 'Este pesaje ya estaba registrado.'
        : `Merma registrada: ${pesoNum.value.toFixed(3)} kg · ${data.merma.merma_m3.toFixed(3)} m³`
    );
    peso.value = '';
    observaciones.value = '';
    emit('saved', data.merma);
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="space-y-3">
    <div class="flex items-center gap-2">
      <Scale class="h-4 w-4 text-navy" />
      <h3 class="section-title text-base">Pesaje de merma</h3>
      <span v-if="densidadNum" class="ml-auto font-mono text-[11px] text-muted">D-{{ Math.round(densidadNum) }}</span>
    </div>

    <div>
      <p class="label">Categoria fisica</p>
      <div class="grid grid-cols-2 gap-1.5">
        <button
          v-for="c in catalogo.categoriasMerma"
          :key="c"
          type="button"
          class="rounded border px-2 py-1.5 text-left text-[11px] font-medium leading-tight transition-colors"
          :class="categoria === c ? 'border-navy bg-navy text-white' : 'border-line bg-white text-ink-soft hover:border-line-strong'"
          :disabled="disabled"
          @click="categoria = c"
        >
          {{ c }}
        </button>
      </div>
    </div>

    <div class="rounded border border-line bg-canvas/60 p-3">
      <p class="label">Peso en bascula</p>
      <div class="flex items-end justify-between gap-2">
        <p class="num text-3xl font-bold leading-none text-ink">
          {{ peso || '0' }}<span class="ml-1 text-sm font-medium text-muted">kg</span>
        </p>
        <p class="text-right text-[11px] text-muted">
          Volumen<br />
          <span class="num text-sm font-semibold text-navy">{{ volumen.toFixed(3) }} m³</span>
        </p>
      </div>
      <p class="mt-1 text-[10px] text-muted">El volumen se calcula como peso / densidad del bloque.</p>
    </div>

    <div class="grid grid-cols-3 gap-1.5">
      <button
        v-for="k in claves"
        :key="k"
        type="button"
        class="flex h-12 items-center justify-center rounded border border-line bg-white font-mono text-lg font-semibold text-ink transition-colors hover:border-navy hover:bg-navy/5 active:bg-navy/10 disabled:opacity-50"
        :disabled="disabled"
        @click="press(k)"
      >
        <Delete v-if="k === 'C'" class="h-4 w-4" />
        <span v-else>{{ k }}</span>
      </button>
    </div>

    <div>
      <label class="label" for="merma-obs">Observaciones</label>
      <input id="merma-obs" v-model="observaciones" class="input text-xs" maxlength="1000" placeholder="Opcional: operario, turno, detalle" />
    </div>

    <p v-if="error" class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{{ error }}</p>

    <AppButton variant="primary" block :loading="busy" :disabled="disabled || !peso" @click="guardar">
      Registrar pesaje
    </AppButton>
  </div>
</template>
