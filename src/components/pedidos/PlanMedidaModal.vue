<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Layers,
  RefreshCw,
  Scissors
} from 'lucide-vue-next';
import AppModal from '../ui/AppModal.vue';
import AppButton from '../ui/AppButton.vue';
import AppSpinner from '../ui/AppSpinner.vue';
import DensidadChip from '../ui/DensidadChip.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { useQuery } from '../../composables/useQuery';
import { useAuthStore } from '../../stores/auth';
import { useUiStore } from '../../stores/ui';
import { calcularPlanGrupo } from '../../utils/plan';
import {
  dimensiones,
  fecha,
  medidaPieza,
  metros,
  numeroPedido,
  unidades,
  uuid
} from '../../utils/format';

const props = defineProps({
  open: Boolean,
  grupo: { type: Object, default: null }
});
const emit = defineEmits(['close', 'created']);

const auth = useAuthStore();
const ui = useUiStore();
const router = useRouter();

const EPS = 1e-6;

function r6(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 1e6) / 1e6 : 0;
}

const seleccion = reactive({});
const busy = ref(false);
const formError = ref('');
const evento = ref('');
const cargandoOpciones = ref(false);

const bloqueSel = ref('');
const bloques = ref([]);
const bloquesLoading = ref(false);
const bloquesError = ref('');
const bloquesListos = ref(false);

const sug = ref(null);
const sugLoading = ref(false);
const sugError = ref('');
const creandoPrecorte = ref(false);
const precorteError = ref('');
const precorteCreado = ref(null);

let sugTimer = null;
let sugSeq = 0;

const payloadOpciones = computed(() => (
  props.grupo && props.grupo.key
    ? { medida: props.grupo.key, limite: 200 }
    : null
));

const consulta = useQuery({
  key: () => ['pedidos.opcionesGrupo', payloadOpciones.value || { medida: 'inactiva' }],
  fetcher: () => api.pedidos.opcionesGrupo(payloadOpciones.value),
  maxAge: 30000,
  enabled: () => props.open && Boolean(payloadOpciones.value)
});

const opciones = computed(() => consulta.data.value || null);
const errorMsg = computed(() => (
  consulta.error.value ? mensajeDeError(consulta.error.value) : ''
));

const plan = computed(() => {
  const data = opciones.value;
  if (!data || !props.grupo || !props.grupo.key) return null;
  if (!data.medida || String(data.medida.key) !== String(props.grupo.key)) return null;
  return calcularPlanGrupo(data.lineas, data.tacos, {
    limite: data.limite,
    tacos_disponibles: data.tacos_disponibles,
    truncado: data.truncado
  });
});

const cargando = computed(() => {
  if (!props.open) return false;
  if (cargandoOpciones.value) return true;
  if (consulta.loading.value) return true;
  if (!plan.value && !errorMsg.value && Boolean(payloadOpciones.value)) return true;
  return false;
});

const titulo = computed(() => {
  const medida = props.grupo
    ? medidaPieza(props.grupo.largo_m, props.grupo.ancho_m, props.grupo.espesor_m)
    : '';
  return medida ? `Planificar medida · ${medida}` : 'Planificar medida';
});

const subtitulo = computed(() => {
  if (!props.grupo) return 'Cobertura con tacos disponibles y sugerencia de bloque';
  const d = Number(props.grupo.densidad_kg_m3);
  const cod = Number.isFinite(d) && d > 0 ? `D-${Math.round(d)}` : 'S/D';
  return `${props.grupo.tipo_pieza || 'PLANCHA'} · ${cod} · ${props.grupo.clientes || 0} cliente(s)`;
});

const ADVERTENCIAS = {
  SIN_TACOS: 'No hay tacos disponibles para esta medida.',
  FALTANTE: 'Falta cubrir parte del saldo; puede sugerirse un bloque en almacén.',
  LIMITE_ALCANZADO: 'Se alcanzó el límite de tacos del plan.',
  SOBREPRODUCCION_ULTIMO_TACO: 'El último taco del plan genera exceso sobre el saldo.'
};

function textoAdvertencia(codigo) {
  return ADVERTENCIAS[codigo] || codigo;
}

function limpiarSeleccion() {
  Object.keys(seleccion).forEach((k) => delete seleccion[k]);
  if (plan.value) {
    plan.value.asignaciones.forEach((a) => {
      seleccion[a.id_taco] = true;
    });
  }
}

function limpiarBloque() {
  if (sugTimer) {
    clearTimeout(sugTimer);
    sugTimer = null;
  }
  sugSeq += 1;
  bloqueSel.value = '';
  bloques.value = [];
  bloquesError.value = '';
  bloquesLoading.value = false;
  bloquesListos.value = false;
  sug.value = null;
  sugLoading.value = false;
  sugError.value = '';
  creandoPrecorte.value = false;
  precorteError.value = '';
  precorteCreado.value = null;
}

function cargarOpciones() {
  if (!payloadOpciones.value) return;
  formError.value = '';
  return consulta.cargar();
}

function recargarOpciones() {
  formError.value = '';
  consulta.invalidar();
  return consulta.refrescar();
}

watch(
  () => props.open,
  (open) => {
    if (!open) {
      if (sugTimer) {
        clearTimeout(sugTimer);
        sugTimer = null;
      }
      return;
    }
    formError.value = '';
    precorteError.value = '';
    evento.value = uuid();
    limpiarBloque();
    limpiarSeleccion();
    cargandoOpciones.value = true;
    Promise.resolve(cargarOpciones()).finally(() => {
      cargandoOpciones.value = false;
    });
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

const seleccionadas = computed(() => (
  plan.value ? plan.value.asignaciones.filter((a) => seleccion[a.id_taco]) : []
));

const coberturaPorLinea = computed(() => {
  const map = {};
  if (plan.value) {
    plan.value.lineas.forEach((l) => {
      map[String(l.id_linea)] = {
        ...l,
        cubierto_seleccionado: 0,
        exceso_seleccionado: 0,
        tacos_seleccionados: 0,
        faltante_seleccionado: r6(l.saldo_objetivo)
      };
    });
  }
  seleccionadas.value.forEach((a) => {
    const l = map[String(a.id_linea)];
    if (!l) return;
    l.cubierto_seleccionado = r6(l.cubierto_seleccionado + Number(a.cubre || 0));
    l.exceso_seleccionado = r6(l.exceso_seleccionado + Number(a.exceso || 0));
    l.tacos_seleccionados += 1;
  });
  Object.keys(map).forEach((k) => {
    const l = map[k];
    l.faltante_seleccionado = r6(Math.max(0, l.saldo_objetivo - l.cubierto_seleccionado));
  });
  return map;
});

const lineasResumen = computed(() => {
  if (!plan.value) return [];
  return plan.value.lineas.map((l) => coberturaPorLinea.value[String(l.id_linea)]);
});

const totalesSeleccion = computed(() => {
  let cubre = 0;
  let exceso = 0;
  let faltante = 0;
  lineasResumen.value.forEach((l) => {
    cubre += l.cubierto_seleccionado;
    exceso += l.exceso_seleccionado;
    faltante += l.faltante_seleccionado;
  });
  return {
    cubre: r6(cubre),
    exceso: r6(exceso),
    faltante: r6(faltante)
  };
});

const todasMarcadas = computed(() => {
  if (!plan.value || !plan.value.asignaciones.length) return false;
  return plan.value.asignaciones.every((a) => seleccion[a.id_taco]);
});

const puedeAsignar = computed(() => (
  Boolean(plan.value) &&
  seleccionadas.value.length > 0 &&
  auth.can('ordenes.crear') &&
  !busy.value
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
    const porLinea = new Map();
    seleccionadas.value.forEach((a) => {
      const id = String(a.id_linea);
      if (!porLinea.has(id)) porLinea.set(id, []);
      porLinea.get(id).push(a.id_taco);
    });
    const asignaciones = Array.from(porLinea.entries()).map(([id_linea, tacos]) => ({
      id_linea,
      tacos
    }));
    const data = await api.ordenes.crearLoteGrupo({
      asignaciones,
      permitir_exceso: true,
      id_evento: evento.value
    });
    const creadas = data?.creadas?.length || 0;
    const exceso = Number(data?.exceso_total || 0);
    ui.success(
      exceso > 0
        ? `${creadas} ordenes creadas. Exceso sobre el saldo: ${exceso} unidades.`
        : `${creadas} ordenes creadas.`
    );
    emit('created', data);
  } catch (e) {
    formError.value = mensajeDeError(e);
  } finally {
    busy.value = false;
  }
}

// --- Seccion B: bloque en almacen + precorte BORRADOR ---

const puedeBloque = computed(() => (
  auth.can('sugerencias.precorte') && auth.can('precorte.crear')
));

const necesitaBloque = computed(() => (
  Boolean(plan.value) &&
  puedeBloque.value &&
  totalesSeleccion.value.faltante > EPS
));

const lineasFaltantes = computed(() => (
  lineasResumen.value.filter((l) => l.faltante_seleccionado > EPS)
));

const payloadSugerencia = computed(() => {
  if (!props.open || !bloqueSel.value || !necesitaBloque.value) return null;
  const lineas = lineasFaltantes.value;
  if (!lineas.length) return null;
  const cobertura = {};
  lineas.forEach((l) => {
    if (l.cubierto_seleccionado > EPS) {
      cobertura[String(l.id_linea)] = l.cubierto_seleccionado;
    }
  });
  const payload = {
    id_bloque: bloqueSel.value,
    lineas: lineas.map((l) => String(l.id_linea)),
    limite_tacos: 200
  };
  if (Object.keys(cobertura).length) payload.cobertura_previa = cobertura;
  return payload;
});

const bloqueSeleccionado = computed(() => (
  bloques.value.find((b) => String(b.id_bloque) === String(bloqueSel.value)) || null
));

async function cargarBloques() {
  if (!props.grupo) return;
  bloquesLoading.value = true;
  bloquesError.value = '';
  bloquesListos.value = true;
  try {
    const densidad = Number(props.grupo.densidad_kg_m3);
    const data = await api.bloques.list({
      densidad_kg_m3: Number.isFinite(densidad) && densidad > 0 ? densidad : undefined,
      con_restante: true,
      limit: 200
    });
    const items = (data?.items || [])
      .filter((b) => {
        const e = String(b.estado || '');
        return e === 'Ingresado' || e === 'En proceso';
      })
      .sort((a, b) => {
        const fa = String(a.fecha_ingreso || '');
        const fb = String(b.fecha_ingreso || '');
        if (fa !== fb) return fa < fb ? -1 : 1;
        return String(a.id_bloque || '').localeCompare(String(b.id_bloque || ''));
      });
    bloques.value = items;
    if (!items.length) {
      bloqueSel.value = '';
    } else if (!items.some((b) => String(b.id_bloque) === String(bloqueSel.value))) {
      bloqueSel.value = String(items[0].id_bloque);
    }
  } catch (e) {
    bloquesError.value = mensajeDeError(e);
    bloquesListos.value = true;
  } finally {
    bloquesLoading.value = false;
  }
}

function reintentarBloques() {
  bloquesListos.value = false;
  cargarBloques();
}

watch(
  () => [props.open, necesitaBloque.value],
  ([open, necesita]) => {
    if (!open) {
      if (sugTimer) {
        clearTimeout(sugTimer);
        sugTimer = null;
      }
      return;
    }
    if (necesita && !bloquesListos.value && !bloquesLoading.value) {
      cargarBloques();
    }
  }
);

async function cargarSugerencia() {
  const payload = payloadSugerencia.value;
  if (!payload) {
    sug.value = null;
    sugLoading.value = false;
    return;
  }
  const seq = ++sugSeq;
  sugLoading.value = true;
  sugError.value = '';
  try {
    const data = await api.sugerencias.precorte(payload);
    if (seq !== sugSeq) return;
    sug.value = data;
  } catch (e) {
    if (seq !== sugSeq) return;
    sug.value = null;
    sugError.value = mensajeDeError(e);
  } finally {
    if (seq === sugSeq) sugLoading.value = false;
  }
}

watch(
  () => JSON.stringify(payloadSugerencia.value),
  () => {
    if (sugTimer) {
      clearTimeout(sugTimer);
      sugTimer = null;
    }
    sugError.value = '';
    precorteError.value = '';
    if (!payloadSugerencia.value) {
      sugSeq += 1;
      sugLoading.value = false;
      sug.value = null;
      return;
    }
    precorteCreado.value = null;
    sugLoading.value = true;
    sugTimer = setTimeout(() => {
      sugTimer = null;
      cargarSugerencia();
    }, 300);
  }
);

function reintentarSugerencia() {
  if (sugTimer) {
    clearTimeout(sugTimer);
    sugTimer = null;
  }
  cargarSugerencia();
}

const cortesResumen = computed(() => {
  const arr = sug.value?.cortes_m || [];
  const map = new Map();
  arr.forEach((v) => {
    const key = Number(v).toFixed(4);
    map.set(key, (map.get(key) || 0) + 1);
  });
  return Array.from(map.entries()).map(([key, tacos]) => ({
    espesor_m: Number(key),
    tacos
  }));
});

const cubreSugerencia = computed(() => (
  (sug.value?.cobertura || []).reduce(
    (acc, c) => acc + Number(c.cobertura_unidades || 0),
    0
  )
));

const puedeCrearPrecorte = computed(() => (
  Boolean(sug.value) &&
  Boolean(sug.value.plan_valido) &&
  Number(sug.value.num_tacos || 0) > 0 &&
  Array.isArray(sug.value.cortes_m) &&
  sug.value.cortes_m.length > 0 &&
  !creandoPrecorte.value &&
  !precorteCreado.value
));

async function crearPrecorte() {
  if (!puedeCrearPrecorte.value) return;
  creandoPrecorte.value = true;
  precorteError.value = '';
  try {
    const data = await api.precorte.crear({
      id_bloque: bloqueSel.value,
      modo: 'MANUAL',
      cortes_m: sug.value.cortes_m,
      observaciones: 'Plan por medida ' + (props.grupo?.key || '')
    });
    precorteCreado.value = data?.precorte || null;
    ui.success(`Precorte ${data?.precorte?.codigo || ''} creado en BORRADOR.`);
    emit('created', data);
  } catch (e) {
    precorteError.value = mensajeDeError(e);
  } finally {
    creandoPrecorte.value = false;
  }
}

function abrirPrecorte() {
  emit('close');
  if (bloqueSel.value) {
    router.push('/precorte/' + encodeURIComponent(bloqueSel.value));
  }
}

function cerrar() {
  emit('close');
}

onBeforeUnmount(() => {
  if (sugTimer) clearTimeout(sugTimer);
});
</script>

<template>
  <AppModal
    :open="open"
    :title="titulo"
    :subtitle="subtitulo"
    size="xl"
    @close="cerrar"
  >
    <div class="space-y-4">
      <AppSpinner v-if="cargando" :loading="true" />
      <AppSpinner v-else-if="errorMsg" :error="errorMsg" @retry="recargarOpciones" />

      <template v-else-if="plan">
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div class="rounded border border-line bg-canvas/60 p-2">
            <p class="text-[10px] uppercase text-muted">Saldo del grupo</p>
            <p class="num text-lg font-bold text-ink">{{ unidades(plan.saldo_objetivo) }}</p>
            <p class="text-[10px] text-muted">{{ plan.lineas.length }} línea(s) en prioridad</p>
          </div>
          <div class="rounded border border-line bg-canvas/60 p-2">
            <p class="text-[10px] uppercase text-muted">Tacos disponibles</p>
            <p class="num text-lg font-bold text-ink">{{ plan.tacos_disponibles }}{{ plan.truncado ? '+' : '' }}</p>
            <p class="text-[10px] text-muted">
              Rinde {{ plan.piezas_por_taco.minimo }}–{{ plan.piezas_por_taco.maximo }}
            </p>
          </div>
          <div class="rounded border border-line bg-canvas/60 p-2">
            <p class="text-[10px] uppercase text-muted">Seleccionados</p>
            <p class="num text-lg font-bold text-ink">{{ seleccionadas.length }}</p>
            <p class="text-[10px] text-muted">
              cubren {{ unidades(totalesSeleccion.cubre) }}
              <span v-if="totalesSeleccion.exceso > 0" class="font-semibold text-amber-700">
                · exceso {{ unidades(totalesSeleccion.exceso) }}
              </span>
            </p>
          </div>
          <div
            class="rounded border p-2"
            :class="totalesSeleccion.faltante > EPS
              ? 'border-amber-300 bg-amber-50'
              : 'border-emerald-300 bg-emerald-50'"
          >
            <p class="text-[10px] uppercase text-muted">Faltante seleccionado</p>
            <p
              class="num text-lg font-bold"
              :class="totalesSeleccion.faltante > EPS ? 'text-amber-700' : 'text-emerald-700'"
            >
              {{ unidades(totalesSeleccion.faltante) }}
            </p>
            <p class="text-[10px] text-muted">
              {{ totalesSeleccion.faltante > EPS ? 'Requiere bloque en almacén' : 'Cobertura completa' }}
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
          <p v-for="a in plan.advertencias" :key="a">· {{ textoAdvertencia(a) }}</p>
        </div>

        <!-- Seccion A: cobertura por linea seleccionada -->
        <div>
          <p class="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
            Cobertura por línea (tacos disponibles)
          </p>
          <div class="overflow-x-auto rounded border border-line">
            <table class="w-full border-collapse">
              <thead class="bg-canvas/60">
                <tr>
                  <th class="th">Línea / cliente</th>
                  <th class="th text-right">Saldo</th>
                  <th class="th text-right">Cubierto</th>
                  <th class="th text-right">Faltante</th>
                  <th class="th text-right">Exceso</th>
                  <th class="th text-right">Tacos</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="l in lineasResumen" :key="l.id_linea" class="row-hover">
                  <td class="td">
                    <p class="font-mono text-[11px] font-semibold text-ink">{{ numeroPedido({ id_pedido: l.id_pedido }) }}</p>
                    <p class="truncate text-[11px] text-ink-soft">{{ l.cliente || 'Sin cliente' }}</p>
                  </td>
                  <td class="td text-right num text-xs">{{ unidades(l.saldo_objetivo) }}</td>
                  <td class="td text-right num text-xs font-semibold text-emerald-700">
                    {{ unidades(l.cubierto_seleccionado) }}
                  </td>
                  <td
                    class="td text-right num text-xs font-semibold"
                    :class="l.faltante_seleccionado > EPS ? 'text-amber-700' : 'text-muted'"
                  >
                    {{ unidades(l.faltante_seleccionado) }}
                  </td>
                  <td
                    class="td text-right num text-xs"
                    :class="l.exceso_seleccionado > 0 ? 'text-amber-700' : 'text-muted'"
                  >
                    {{ l.exceso_seleccionado > 0 ? '+' + unidades(l.exceso_seleccionado) : '—' }}
                  </td>
                  <td class="td text-right num text-xs">{{ l.tacos_seleccionados }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-[11px] text-muted">
            {{ seleccionadas.length }} de {{ plan.asignaciones.length }} tacos seleccionados ·
            FIFO con menor exceso
          </p>
          <button
            v-if="plan.asignaciones.length"
            type="button"
            class="text-[11px] font-semibold text-navy hover:underline"
            @click="alternarTodas"
          >
            {{ todasMarcadas ? 'Quitar todos' : 'Seleccionar todos' }}
          </button>
        </div>

        <div
          v-if="!plan.asignaciones.length"
          class="rounded border border-dashed border-line px-4 py-8 text-center text-sm text-muted"
        >
          No hay tacos compatibles para esta medida.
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
                <th class="th">Línea destino</th>
                <th class="th text-right">Cubre</th>
                <th class="th text-right">Exceso</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="a in plan.asignaciones" :key="a.id_taco" class="row-hover">
                <td class="td">
                  <input
                    v-model="seleccion[a.id_taco]"
                    type="checkbox"
                    class="h-4 w-4 rounded border-line text-navy"
                    :aria-label="'Seleccionar taco ' + a.codigo"
                  />
                </td>
                <td class="td font-mono text-[11px] text-ink-soft">{{ a.codigo }}</td>
                <td class="td font-mono text-[11px] text-ink-soft">{{ a.codigo_lote || a.id_bloque }}</td>
                <td class="td num text-[11px] text-muted">{{ fecha(a.fecha_ingreso) }}</td>
                <td class="td text-right num text-[11px]">{{ unidades(a.rinde) }}</td>
                <td class="td">
                  <p class="font-mono text-[11px] text-ink-soft">{{ numeroPedido({ id_pedido: a.id_pedido }) }}</p>
                  <p class="truncate text-[10px] text-muted">{{ a.cliente || 'Sin cliente' }}</p>
                </td>
                <td class="td text-right num text-[11px] font-semibold">{{ unidades(a.cubre) }}</td>
                <td
                  class="td text-right num text-[11px]"
                  :class="a.exceso > 0 ? 'text-amber-700' : 'text-muted'"
                >
                  {{ a.exceso > 0 ? '+' + unidades(a.exceso) : '—' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <p
          v-if="formError"
          class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad"
        >
          {{ formError }}
        </p>

        <!-- Seccion B: bloque en almacen y precorte BORRADOR -->
        <section
          v-if="necesitaBloque"
          class="space-y-3 rounded border border-line bg-canvas/40 p-3"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p class="text-xs font-semibold text-ink">Cobertura con bloque en almacén</p>
              <p class="text-[11px] text-muted">
                Sugerencia de tacos a cortar para el faltante seleccionado.
              </p>
            </div>
            <DensidadChip
              :kg="grupo?.densidad_kg_m3"
              :codigo="Number(grupo?.densidad_kg_m3) > 0 ? 'D-' + Math.round(Number(grupo.densidad_kg_m3)) : 'S/D'"
              compact
            />
          </div>

          <div v-if="bloquesLoading" class="flex items-center gap-2 text-xs text-muted">
            <span class="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-line border-t-navy"></span>
            Buscando bloques con largo disponible…
          </div>

          <div
            v-else-if="bloquesError"
            class="flex flex-wrap items-center justify-between gap-2 rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad"
          >
            <span>{{ bloquesError }}</span>
            <button type="button" class="btn btn-secondary btn-sm" @click="reintentarBloques">
              <RefreshCw class="h-3.5 w-3.5" /> Reintentar
            </button>
          </div>

          <div
            v-else-if="!bloques.length"
            class="rounded border border-dashed border-line px-3 py-4 text-center text-xs text-muted"
          >
            <p>No hay bloques con largo disponible de esta densidad.</p>
            <router-link
              to="/planificador"
              class="mt-1 inline-flex items-center gap-1 font-semibold text-navy hover:underline"
              @click="cerrar"
            >
              Ir al planificador <ArrowRight class="h-3.5 w-3.5" />
            </router-link>
          </div>

          <template v-else>
            <div>
              <p class="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
                Bloque candidato (FIFO por ingreso)
              </p>
              <div class="max-h-40 space-y-1 overflow-y-auto rounded border border-line bg-white p-1">
                <button
                  v-for="b in bloques"
                  :key="b.id_bloque"
                  type="button"
                  class="flex w-full flex-wrap items-center justify-between gap-2 rounded border px-2 py-1.5 text-left text-[11px] transition-colors"
                  :class="String(bloqueSel) === String(b.id_bloque)
                    ? 'border-navy bg-navy/5'
                    : 'border-transparent hover:bg-canvas'"
                  :aria-pressed="String(bloqueSel) === String(b.id_bloque)"
                  @click="bloqueSel = String(b.id_bloque)"
                >
                  <span class="min-w-0">
                    <span class="font-mono font-semibold text-ink">{{ b.codigo_lote || b.id_bloque }}</span>
                    <span class="ml-2 text-muted">{{ dimensiones(b.alto_m, b.ancho_m, b.largo_m) }}</span>
                  </span>
                  <span class="flex flex-wrap items-center gap-2 text-muted">
                    <span>Ingreso {{ fecha(b.fecha_ingreso) }}</span>
                    <span class="num font-medium text-ink">Restante {{ metros(b.largo_restante_m) }}</span>
                    <span class="chip border-line bg-canvas px-1.5 py-0 text-[10px]">{{ b.estado }}</span>
                  </span>
                </button>
              </div>
            </div>

            <div v-if="bloqueSeleccionado" class="text-[11px] text-muted">
              Bloque seleccionado:
              <span class="font-mono font-semibold text-ink">{{ bloqueSeleccionado.codigo_lote || bloqueSeleccionado.id_bloque }}</span>
              · largo disponible en el bloque {{ metros(bloqueSeleccionado.largo_restante_m) }}
            </div>

            <div v-if="sugLoading" class="flex items-center gap-2 text-xs text-muted">
              <span class="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-line border-t-navy"></span>
              Calculando sugerencia de tacos…
            </div>

            <div
              v-else-if="sugError"
              class="flex flex-wrap items-center justify-between gap-2 rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad"
            >
              <span>{{ sugError }}</span>
              <button type="button" class="btn btn-secondary btn-sm" @click="reintentarSugerencia">
                <RefreshCw class="h-3.5 w-3.5" /> Reintentar
              </button>
            </div>

            <template v-else-if="sug">
              <div class="grid gap-2 sm:grid-cols-2">
                <div class="rounded border border-line bg-white px-3 py-2">
                  <p class="text-[10px] uppercase text-muted">Sugerencia</p>
                  <p class="text-xs font-semibold text-ink">
                    Cortar {{ sug.num_tacos }} taco(s)
                    <span v-for="c in cortesResumen" :key="c.espesor_m" class="num font-medium text-ink-soft">
                      · {{ c.tacos }} × {{ c.espesor_m.toFixed(4) }} m
                    </span>
                  </p>
                  <p class="text-[10px] text-muted">
                    Cubre {{ unidades(cubreSugerencia) }} · largo asignado {{ metros(sug.largo_asignado_m) }}
                    de {{ metros(sug.largo_disponible_m) }} disponibles
                  </p>
                </div>
                <div class="rounded border border-line bg-white px-3 py-2">
                  <p class="text-[10px] uppercase text-muted">Reserva y sobrante</p>
                  <p class="text-[11px] text-ink-soft">
                    Reserva {{ metros(sug.zona_reserva_m) }} · borradores {{ metros(sug.reservado_borradores_m) }}
                  </p>
                  <p class="text-[10px] text-muted">
                    Disponible restante {{ metros(sug.largo_disponible_restante_m) }}
                    <span v-if="sug.merma_largo_equivalente_m > 0">
                      · merma bloque {{ metros(sug.merma_largo_equivalente_m) }}
                    </span>
                  </p>
                </div>
              </div>

              <div
                v-if="sug.advertencias && sug.advertencias.length"
                class="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-800"
              >
                <p v-for="a in sug.advertencias" :key="a">· {{ a }}</p>
              </div>

              <div
                v-if="!sug.plan_valido"
                class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-[11px] text-bad"
              >
                {{ sug.plan_error || 'El plan sugerido no es válido.' }}
              </div>

              <div v-if="sug.cobertura && sug.cobertura.length" class="overflow-x-auto rounded border border-line bg-white">
                <table class="w-full border-collapse">
                  <thead class="bg-canvas/60">
                    <tr>
                      <th class="th">Línea / cliente</th>
                      <th class="th text-right">Espesor</th>
                      <th class="th text-right">Tacos</th>
                      <th class="th text-right">Pzas/taco</th>
                      <th class="th text-right">Cobertura</th>
                      <th class="th text-right">Exceso</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="c in sug.cobertura" :key="c.id_linea" class="row-hover">
                      <td class="td">
                        <p class="font-mono text-[11px] font-semibold text-ink">{{ numeroPedido({ id_pedido: c.id_pedido }) }}</p>
                        <p class="truncate text-[11px] text-ink-soft">{{ c.cliente || 'Sin cliente' }}</p>
                      </td>
                      <td class="td text-right num text-[11px]">{{ Number(c.thickness_m).toFixed(4) }} m</td>
                      <td class="td text-right num text-[11px]">{{ c.tacos }}</td>
                      <td class="td text-right num text-[11px]">{{ unidades(c.pieces_per_taco) }}</td>
                      <td class="td text-right num text-[11px] font-semibold">{{ unidades(c.cobertura_unidades) }}</td>
                      <td class="td text-right num text-[11px]" :class="c.exceso_unidades > 0 ? 'text-amber-700' : 'text-muted'">
                        {{ c.exceso_unidades > 0 ? '+' + unidades(c.exceso_unidades) : '—' }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div
                v-if="sug.no_cubiertos && sug.no_cubiertos.length"
                class="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-800"
              >
                <p class="font-semibold">Líneas sin cubrir por el bloque</p>
                <p v-for="nc in sug.no_cubiertos" :key="nc.id_linea + nc.motivo">
                  · {{ numeroPedido({ id_pedido: nc.id_pedido }) }} {{ nc.cliente || '' }} —
                  {{ unidades(nc.saldo_restante) }} pzas ({{ nc.motivo }})
                </p>
              </div>

              <div
                v-if="precorteCreado"
                class="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
              >
                <p class="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 class="h-4 w-4" />
                  Precorte {{ precorteCreado.codigo || precorteCreado.id_precorte }} creado en BORRADOR
                </p>
                <p class="mt-0.5 text-[11px]">
                  Los tacos de este corte estarán disponibles cuando lo confirmes en el precorte.
                </p>
                <div class="mt-2 flex flex-wrap gap-2">
                  <button type="button" class="btn btn-primary btn-sm" @click="abrirPrecorte">
                    Abrir precorte <ArrowRight class="h-3.5 w-3.5" />
                  </button>
                  <button type="button" class="btn btn-secondary btn-sm" @click="cerrar">
                    Cerrar
                  </button>
                </div>
              </div>

              <div v-else class="flex flex-wrap items-center gap-2">
                <AppButton
                  variant="secondary"
                  size="sm"
                  :loading="creandoPrecorte"
                  :disabled="!puedeCrearPrecorte"
                  @click="crearPrecorte"
                >
                  <Scissors class="h-3.5 w-3.5" /> Crear precorte (BORRADOR)
                </AppButton>
                <span class="text-[11px] text-muted">
                  Queda en borrador para revisión; no genera tacos aún.
                </span>
              </div>

              <p
                v-if="precorteError"
                class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad"
              >
                {{ precorteError }}
              </p>
            </template>
          </template>
        </section>
      </template>

      <div
        v-else
        class="rounded border border-dashed border-line px-4 py-8 text-center text-sm text-muted"
      >
        No se pudo calcular el plan de esta medida.
      </div>
    </div>

    <template #footer>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p v-if="plan" class="text-[11px] text-muted">
          <template v-if="auth.can('ordenes.crear')">
            Se crearán {{ seleccionadas.length }} orden(es) en {{ plan.lineas.length }} línea(s).
          </template>
          <template v-else>
            Modo solo lectura.
          </template>
        </p>
        <div class="ml-auto flex gap-2">
          <AppButton variant="secondary" :disabled="busy" @click="cerrar">
            {{ precorteCreado ? 'Cerrar' : 'Cancelar' }}
          </AppButton>
          <AppButton
            v-if="plan && auth.can('ordenes.crear')"
            variant="primary"
            :loading="busy"
            :disabled="!puedeAsignar"
            @click="asignar"
          >
            <Layers class="h-3.5 w-3.5" /> Asignar {{ seleccionadas.length }} taco(s)
          </AppButton>
        </div>
      </div>
    </template>
  </AppModal>
</template>
