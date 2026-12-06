<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { AlertTriangle, Layers, Wand2 } from 'lucide-vue-next';
import AppModal from './AppModal.vue';
import AppButton from './AppButton.vue';
import AppSpinner from './AppSpinner.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { useOpcionesPedido } from '../../composables/useOpcionesPedido';
import { calcularPlan } from '../../utils/plan';
import { fecha, numeroPedido, unidades, uuid } from '../../utils/format';

const props = defineProps({
  open: Boolean,
  idLinea: { type: String, default: '' },
  tacoIds: { type: Array, default: () => [] },
  pedidos: { type: Array, default: () => [] },
  titulo: { type: String, default: 'Plan de produccion' }
});
const emit = defineEmits(['close', 'created']);

const linea = ref('');
const busy = ref(false);
const formError = ref('');
const seleccion = reactive({});
const evento = ref('');

const { data: opciones, loading, error, cargar: cargarOpciones } = useOpcionesPedido(linea, {
  limite: 100,
  tacos: computed(() => props.tacoIds)
});

const errorMsg = computed(() => (error.value ? mensajeDeError(error.value) : ''));

const plan = computed(() => {
  const data = opciones.value;
  if (!data || !data.pedido) return null;
  if (String(data.pedido.id_linea) !== String(linea.value)) return null;

  const calculado = calcularPlan(data.tacos, data.saldo_objetivo, {
    limite: data.limite,
    tacos_disponibles: data.tacos_disponibles,
    truncado: data.truncado
  });

  return {
    ...calculado,
    pedido: data.pedido,
    comprometido: data.comprometido
  };
});

const cargando = computed(() => (
  loading.value || (Boolean(linea.value) && !plan.value && !errorMsg.value)
));

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    linea.value = props.idLinea || '';
    formError.value = '';
    evento.value = uuid();
    if (linea.value) cargar();
  },
  { immediate: true }
);

watch(
  () => (plan.value ? plan.value.asignaciones.map((a) => a.id_taco).join('|') : ''),
  () => {
    const actuales = new Set(
      plan.value ? plan.value.asignaciones.map((a) => a.id_taco) : []
    );
    Object.keys(seleccion).forEach((id) => {
      if (!actuales.has(id)) delete seleccion[id];
    });
    actuales.forEach((id) => {
      if (seleccion[id] === undefined) seleccion[id] = true;
    });
  },
  { immediate: true }
);

async function cargar() {
  if (!linea.value) return;
  formError.value = '';
  await cargarOpciones();
}

function elegirLinea() {
  if (!linea.value) return;
  cargar();
}

const seleccionadas = computed(() => (
  plan.value ? plan.value.asignaciones.filter((a) => seleccion[a.id_taco]) : []
));

const cubreSeleccion = computed(() => (
  seleccionadas.value.reduce((acc, a) => acc + Number(a.cubre || 0), 0)
));

const excesoSeleccion = computed(() => (
  seleccionadas.value.reduce((acc, a) => acc + Number(a.exceso || 0), 0)
));

const todasMarcadas = computed(() => {
  if (!plan.value || !plan.value.asignaciones.length) return false;
  return plan.value.asignaciones.every((a) => seleccion[a.id_taco]);
});

const puedeAsignar = computed(() => (
  Boolean(plan.value) && seleccionadas.value.length > 0 && !busy.value
));

function alternarTodas() {
  if (!plan.value) return;
  const marcar = !todasMarcadas.value;
  plan.value.asignaciones.forEach((a) => {
    seleccion[a.id_taco] = marcar;
  });
}

async function asignar() {
  if (!puedeAsignar.value) return;
  busy.value = true;
  formError.value = '';
  try {
    const data = await api.ordenes.crearLote({
      id_linea: linea.value,
      tacos: seleccionadas.value.map((a) => a.id_taco),
      id_evento: evento.value,
      permitir_exceso: true
    });
    emit('created', data);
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
    :title="titulo"
    subtitle="Tacos FIFO por fecha de ingreso del bloque"
    size="lg"
    @close="emit('close')"
  >
    <div class="space-y-4">
      <div v-if="!idLinea" class="rounded border border-line bg-canvas/60 p-3">
        <p class="mb-2 text-[10px] font-semibold uppercase tracking-wide text-muted">Pedido a cubrir</p>
        <div class="flex flex-wrap items-end gap-2">
          <label class="min-w-[220px] flex-1">
            <span class="mb-1 block text-[10px] text-muted">Linea de pedido</span>
            <select v-model="linea" class="input text-xs">
              <option value="">Selecciona un pedido</option>
              <option v-for="p in pedidos" :key="p.id_linea" :value="p.id_linea">
                {{ numeroPedido(p) }} · {{ p.cliente }} · saldo {{ unidades(p.saldo_pendiente) }}
              </option>
            </select>
          </label>
          <AppButton variant="secondary" size="sm" :disabled="!linea" @click="elegirLinea">
            <Wand2 class="h-3.5 w-3.5" /> Calcular plan
          </AppButton>
        </div>
      </div>

      <AppSpinner v-if="cargando" :loading="true" />
      <AppSpinner v-else-if="errorMsg" :error="errorMsg" @retry="cargar" />

      <div v-else-if="plan" class="space-y-4">
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div class="rounded border border-line bg-canvas/60 p-2">
            <p class="text-[10px] uppercase text-muted">Saldo objetivo</p>
            <p class="num text-lg font-bold text-ink">{{ unidades(plan.saldo_objetivo) }}</p>
            <p class="text-[10px] text-muted">{{ numeroPedido(plan.pedido) }}</p>
          </div>
          <div class="rounded border border-line bg-canvas/60 p-2">
            <p class="text-[10px] uppercase text-muted">Rinde por taco</p>
            <p class="num text-lg font-bold text-ink">{{ unidades(plan.piezas_por_taco.promedio) }}</p>
            <p class="text-[10px] text-muted">{{ plan.piezas_por_taco.minimo }}–{{ plan.piezas_por_taco.maximo }}</p>
          </div>
          <div class="rounded border border-line bg-canvas/60 p-2">
            <p class="text-[10px] uppercase text-muted">Tacos / bloques</p>
            <p class="num text-lg font-bold text-ink">{{ plan.tacos_necesarios }} / {{ plan.bloques }}</p>
            <p class="text-[10px] text-muted">{{ plan.tacos_disponibles }}{{ plan.truncado ? '+' : '' }} disponibles</p>
          </div>
          <div class="rounded border p-2" :class="plan.faltante > 0 ? 'border-amber-300 bg-amber-50' : 'border-emerald-300 bg-emerald-50'">
            <p class="text-[10px] uppercase text-muted">Faltante</p>
            <p class="num text-lg font-bold" :class="plan.faltante > 0 ? 'text-amber-700' : 'text-emerald-700'">
              {{ unidades(plan.faltante) }}
            </p>
            <p class="text-[10px] text-muted">
              {{ plan.faltante > 0 ? plan.tacos_estimados_faltantes + ' tacos estimados' : 'Cobertura completa' }}
            </p>
          </div>
        </div>

        <div
          v-if="plan.advertencias.length"
          class="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-800"
        >
          <p class="flex items-center gap-1 font-semibold">
            <AlertTriangle class="h-3.5 w-3.5" /> Advertencias
          </p>
          <p v-for="a in plan.advertencias" :key="a">· {{ a }}</p>
        </div>

        <div class="flex items-center justify-between gap-2">
          <p class="text-[11px] text-muted">
            {{ seleccionadas.length }} de {{ plan.asignaciones.length }} tacos seleccionados ·
            cubren {{ unidades(cubreSeleccion) }} unidades
            <span v-if="excesoSeleccion > 0" class="font-semibold text-amber-700">
              · exceso {{ unidades(excesoSeleccion) }}
            </span>
          </p>
          <button class="text-[11px] font-semibold text-navy hover:underline" @click="alternarTodas">
            {{ todasMarcadas ? 'Quitar todos' : 'Seleccionar todos' }}
          </button>
        </div>

        <div v-if="!plan.asignaciones.length" class="rounded border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
          No hay tacos compatibles para este pedido.
        </div>

        <div v-else class="max-h-72 overflow-y-auto rounded border border-line">
          <table class="w-full border-collapse">
            <thead class="sticky top-0 bg-canvas/95">
              <tr>
                <th class="th w-8"></th>
                <th class="th">Taco</th>
                <th class="th">Bloque</th>
                <th class="th">Ingreso</th>
                <th class="th text-right">Rinde</th>
                <th class="th text-right">Cubre</th>
                <th class="th text-right">Exceso</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="a in plan.asignaciones" :key="a.id_taco" class="row-hover">
                <td class="td">
                  <input v-model="seleccion[a.id_taco]" type="checkbox" class="h-4 w-4 rounded border-line text-navy" />
                </td>
                <td class="td font-mono text-[11px] text-ink-soft">{{ a.codigo }}</td>
                <td class="td font-mono text-[11px] text-ink-soft">{{ a.codigo_lote || a.id_bloque }}</td>
                <td class="td num text-[11px] text-muted">{{ fecha(a.fecha_ingreso) }}</td>
                <td class="td text-right num text-[11px]">{{ unidades(a.rinde) }}</td>
                <td class="td text-right num text-[11px] font-semibold">{{ unidades(a.cubre) }}</td>
                <td class="td text-right num text-[11px]" :class="a.exceso > 0 ? 'text-amber-700' : 'text-muted'">
                  {{ a.exceso > 0 ? '+' + unidades(a.exceso) : '—' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <p v-if="formError" class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">
          {{ formError }}
        </p>
      </div>

      <div v-else-if="!idLinea" class="rounded border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
        Selecciona un pedido para calcular el plan.
      </div>
    </div>

    <template #footer>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p v-if="plan" class="text-[11px] text-muted">
          Se crearán {{ seleccionadas.length }} ordenes.
        </p>
        <div class="ml-auto flex gap-2">
          <AppButton variant="secondary" :disabled="busy" @click="emit('close')">Cancelar</AppButton>
          <AppButton variant="primary" :loading="busy" :disabled="!puedeAsignar" @click="asignar">
            <Layers class="h-3.5 w-3.5" /> Asignar {{ seleccionadas.length }} taco(s)
          </AppButton>
        </div>
      </div>
    </template>
  </AppModal>
</template>
