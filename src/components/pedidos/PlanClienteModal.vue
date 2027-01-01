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
import RequerimientoTacos from './RequerimientoTacos.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { useQuery } from '../../composables/useQuery';
import { useAuthStore } from '../../stores/auth';
import { useUiStore } from '../../stores/ui';
import { calcularPlanCliente } from '../../utils/plan';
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
  objetivo: { type: Object, default: null }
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

function densidadKey(kg) {
  return String(Math.round(Number(kg) || 0));
}

function densidadCodigo(kg) {
  const d = Number(kg);
  return Number.isFinite(d) && d > 0 ? `D-${Math.round(d)}` : 'S/D';
}

const ADVERTENCIAS = {
  SIN_TACOS: 'No hay tacos disponibles para las medidas de este alcance.',
  FALTANTE: 'Falta cubrir parte del saldo; puede sugerirse un bloque en almacén.',
  LIMITE_ALCANZADO: 'Se alcanzó el límite de tacos del plan.',
  SOBREPRODUCCION_ULTIMO_TACO: 'El último taco del plan genera exceso sobre el saldo.'
};

function textoAdvertencia(codigo) {
  return ADVERTENCIAS[codigo] || codigo;
}

const seleccion = reactive({});
const busy = ref(false);
const formError = ref('');
const evento = ref('');
const cargandoOpciones = ref(false);

const bloquesEstado = reactive({});
const sugerencias = ref({});
const sugLoading = ref(false);
const sugError = ref('');
const precortesCreados = reactive({});
const precorteErrores = reactive({});
const creandoPorDensidad = reactive({});

let sugTimer = null;
let sugSeq = 0;

const payloadOpciones = computed(() => {
  const o = props.objetivo;
  if (!o) return null;
  const payload = { limite: 200 };
  if (o.cliente !== undefined && o.cliente !== null && o.cliente !== '') {
    payload.cliente = String(o.cliente);
  }
  if (o.id_pedido) payload.id_pedido = String(o.id_pedido);
  if (!payload.cliente && !payload.id_pedido) return null;
  return payload;
});

const consulta = useQuery({
  key: () => ['pedidos.opcionesCliente', payloadOpciones.value || { alcance: 'inactivo' }],
  fetcher: () => api.pedidos.opcionesCliente(payloadOpciones.value),
  maxAge: 30000,
  enabled: () => props.open && Boolean(payloadOpciones.value)
});

const opciones = computed(() => consulta.data.value || null);
const errorMsg = computed(() => (
  consulta.error.value ? mensajeDeError(consulta.error.value) : ''
));

const plan = computed(() => {
  const data = opciones.value;
  if (!data) return null;
  return calcularPlanCliente(data.lineas || [], data.grupos_densidad || [], {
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
  const o = props.objetivo;
  if (!o) return 'Planificar';
  return o.tipo === 'pedido'
    ? `Planificar pedido · #${o.etiqueta || o.id_pedido || ''}`
    : `Planificar cliente · ${o.etiqueta || o.cliente || 'Sin cliente'}`;
});

const subtitulo = computed(() => {
  const data = opciones.value;
  if (!data) return 'Cobertura con tacos disponibles y sugerencia de bloque';
  const nPedidos = new Set((data.lineas || []).map((l) => l.id_pedido || 'SIN_PEDIDO')).size;
  return `${nPedidos} pedido(s) · ${(data.lineas || []).length} línea(s) · ${(data.medidas || []).length} medida(s)`;
});

function limpiarSeleccion() {
  Object.keys(seleccion).forEach((k) => delete seleccion[k]);
  if (plan.value) {
    plan.value.asignaciones.forEach((a) => {
      seleccion[a.id_taco] = true;
    });
  }
}

function limpiarBloques() {
  if (sugTimer) {
    clearTimeout(sugTimer);
    sugTimer = null;
  }
  sugSeq += 1;
  Object.keys(bloquesEstado).forEach((k) => delete bloquesEstado[k]);
  Object.keys(precortesCreados).forEach((k) => delete precortesCreados[k]);
  Object.keys(precorteErrores).forEach((k) => delete precorteErrores[k]);
  Object.keys(creandoPorDensidad).forEach((k) => delete creandoPorDensidad[k]);
  sugerencias.value = {};
  sugLoading.value = false;
  sugError.value = '';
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
    evento.value = uuid();
    limpiarBloques();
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
    const actuales = new Set(plan.value ? plan.value.asignaciones.map((a) => a.id_taco) : []);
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
  return { cubre: r6(cubre), exceso: r6(exceso), faltante: r6(faltante) };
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

// --- Seccion B: bloques y precortes por densidad ---

const puedeBloque = computed(() => (
  auth.can('sugerencias.precorte') && auth.can('precorte.crear')
));

const faltantesPorDensidad = computed(() => {
  const map = new Map();
  if (!plan.value) return map;
  lineasResumen.value.forEach((l) => {
    if (l.faltante_seleccionado <= EPS) return;
    const dk = densidadKey(l.densidad_kg_m3);
    if (!map.has(dk)) {
      map.set(dk, {
        densidad: Number(l.densidad_kg_m3) || 0,
        lineas: [],
        cubierto: {}
      });
    }
    const g = map.get(dk);
    g.lineas.push(String(l.id_linea));
    if (l.cubierto_seleccionado > EPS) g.cubierto[String(l.id_linea)] = l.cubierto_seleccionado;
  });
  return map;
});

const necesitaBloque = computed(() => (
  Boolean(plan.value) &&
  puedeBloque.value &&
  faltantesPorDensidad.value.size > 0
));

const densidadesFaltantes = computed(() => (
  Array.from(faltantesPorDensidad.value.entries()).map(([dk, g]) => ({
    dk,
    ...g
  }))
));

async function cargarBloques(dk, densidad) {
  if (bloquesEstado[dk] && (bloquesEstado[dk].loading || bloquesEstado[dk].items)) return;
  const estado = bloquesEstado[dk] || (bloquesEstado[dk] = {
    loading: false,
    error: '',
    items: null,
    sel: ''
  });
  estado.loading = true;
  estado.error = '';
  try {
    const data = await api.bloques.list({
      densidad_kg_m3: densidad,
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
    estado.items = items;
    if (!items.length) {
      estado.sel = '';
    } else if (!items.some((b) => String(b.id_bloque) === String(estado.sel))) {
      estado.sel = String(items[0].id_bloque);
    }
  } catch (e) {
    estado.error = mensajeDeError(e);
    estado.items = [];
    estado.sel = '';
  } finally {
    estado.loading = false;
  }
}

function reintentarBloques(dk, densidad) {
  delete bloquesEstado[dk];
  cargarBloques(dk, densidad);
}

const faltantesFirma = computed(() => (
  densidadesFaltantes.value
    .map((g) => `${g.dk}:${g.lineas.join(',')}:${JSON.stringify(g.cubierto)}`)
    .join('|')
));

watch(
  () => [props.open, necesitaBloque.value, faltantesFirma.value],
  () => {
    if (!props.open) return;
    densidadesFaltantes.value.forEach((g) => {
      cargarBloques(g.dk, g.densidad);
    });
  },
  { immediate: true }
);

const payloadsSugerencia = computed(() => {
  if (!props.open || !necesitaBloque.value) return {};
  const out = {};
  densidadesFaltantes.value.forEach((g) => {
    const estado = bloquesEstado[g.dk];
    if (!estado || !estado.sel) return;
    const payload = {
      id_bloque: String(estado.sel),
      lineas: g.lineas.slice(),
      limite_tacos: 200
    };
    if (Object.keys(g.cubierto).length) payload.cobertura_previa = g.cubierto;
    out[g.dk] = payload;
  });
  return out;
});

const firmaPayloadsSugerencia = computed(() => JSON.stringify(payloadsSugerencia.value));

async function cargarSugerencias() {
  const payloads = payloadsSugerencia.value;
  const seq = ++sugSeq;
  sugError.value = '';
  const dks = Object.keys(payloads);
  if (!dks.length) {
    sugerencias.value = {};
    sugLoading.value = false;
    return;
  }
  sugLoading.value = true;
  sugerencias.value = {};
  const out = {};
  try {
    for (const dk of dks) {
      if (seq !== sugSeq) return;
      try {
        const data = await api.sugerencias.precorte(payloads[dk]);
        if (seq !== sugSeq) return;
        out[dk] = data;
      } catch (e) {
        if (seq !== sugSeq) return;
        out[dk] = { error: mensajeDeError(e) };
      }
    }
    if (seq !== sugSeq) return;
    sugerencias.value = out;
  } finally {
    if (seq === sugSeq) sugLoading.value = false;
  }
}

watch(
  () => [props.open, firmaPayloadsSugerencia.value],
  () => {
    if (sugTimer) {
      clearTimeout(sugTimer);
      sugTimer = null;
    }
    if (!props.open) {
      sugSeq += 1;
      sugLoading.value = false;
      return;
    }
    if (!firmaPayloadsSugerencia.value || firmaPayloadsSugerencia.value === '{}') {
      sugSeq += 1;
      sugerencias.value = {};
      sugLoading.value = false;
      return;
    }
    Object.keys(precorteErrores).forEach((k) => delete precorteErrores[k]);
    sugLoading.value = true;
    sugTimer = setTimeout(() => {
      sugTimer = null;
      cargarSugerencias();
    }, 300);
  }
);

function reintentarSugerencia() {
  if (sugTimer) {
    clearTimeout(sugTimer);
    sugTimer = null;
  }
  cargarSugerencias();
}

function cortesResumen(sug) {
  const arr = sug?.cortes_m || [];
  const map = new Map();
  arr.forEach((v) => {
    const key = Number(v).toFixed(4);
    map.set(key, (map.get(key) || 0) + 1);
  });
  return Array.from(map.entries()).map(([key, tacos]) => ({
    espesor_m: Number(key),
    tacos
  }));
}

function cubreSugerencia(sug) {
  return (sug?.cobertura || []).reduce(
    (acc, c) => acc + Number(c.cobertura_unidades || 0),
    0
  );
}

function bloqueSeleccionadoDe(dk) {
  const estado = bloquesEstado[dk];
  if (!estado || !estado.items) return null;
  return estado.items.find((b) => String(b.id_bloque) === String(estado.sel)) || null;
}

function puedeCrearPrecorte(dk) {
  const sug = sugerencias.value[dk];
  return (
    Boolean(sug) &&
    Boolean(sug.plan_valido) &&
    Number(sug.num_tacos || 0) > 0 &&
    Array.isArray(sug.cortes_m) &&
    sug.cortes_m.length > 0 &&
    !creandoPorDensidad[dk] &&
    !precortesCreados[dk]
  );
}

async function crearPrecorte(dk) {
  if (!puedeCrearPrecorte(dk)) return;
  const sug = sugerencias.value[dk];
  const estado = bloquesEstado[dk];
  if (!estado?.sel) return;
  creandoPorDensidad[dk] = true;
  precorteErrores[dk] = '';
  try {
    const o = props.objetivo || {};
    const referencia = o.tipo === 'pedido'
      ? 'pedido ' + (o.etiqueta || o.id_pedido || '')
      : 'cliente ' + (o.etiqueta || o.cliente || '');
    const data = await api.precorte.crear({
      id_bloque: estado.sel,
      modo: 'MANUAL',
      cortes_m: sug.cortes_m,
      observaciones: 'Plan por ' + referencia
    });
    precortesCreados[dk] = data?.precorte || null;
    ui.success(`Precorte ${data?.precorte?.codigo || ''} creado en BORRADOR.`);
    emit('created', data);
  } catch (e) {
    precorteErrores[dk] = mensajeDeError(e);
  } finally {
    creandoPorDensidad[dk] = false;
  }
}

function abrirPrecorte(dk) {
  const estado = bloquesEstado[dk];
  emit('close');
  if (estado?.sel) {
    router.push('/precorte/' + encodeURIComponent(estado.sel));
  }
}

function cerrar() {
  emit('close');
}

// --- Panel Requerimiento en vivo ---

const requerimientoPedidos = computed(() => {
  if (!plan.value) return [];
  const selPorClave = new Map();
  seleccionadas.value.forEach((a) => {
    const k = (a.id_pedido || 'SIN_PEDIDO') + '|' + a.medida_key;
    if (!selPorClave.has(k)) selPorClave.set(k, { tacos: [], cubierto: 0, exceso: 0 });
    const e = selPorClave.get(k);
    e.tacos.push({
      id_taco: a.id_taco,
      codigo: a.codigo,
      id_bloque: a.id_bloque,
      codigo_lote: a.codigo_lote,
      fecha_ingreso: a.fecha_ingreso,
      secuencia: a.secuencia,
      rinde: a.rinde,
      cubre: a.cubre,
      exceso: a.exceso
    });
    e.cubierto = r6(e.cubierto + Number(a.cubre || 0));
    e.exceso = r6(e.exceso + Number(a.exceso || 0));
  });

  return (plan.value.pedidos || []).map((p) => ({
    ...p,
    medidas: (p.medidas || []).map((m) => {
      const k = (p.id_pedido || 'SIN_PEDIDO') + '|' + m.medida_key;
      const sel = selPorClave.get(k) || { tacos: [], cubierto: 0, exceso: 0 };
      const lineasMedida = lineasResumen.value.filter((l) => (
        (l.id_pedido || 'SIN_PEDIDO') === (p.id_pedido || 'SIN_PEDIDO') &&
        l.medida_key === m.medida_key
      ));
      const ids = new Set(lineasMedida.map((l) => String(l.id_linea)));
      const faltante = r6(lineasMedida.reduce((acc, l) => acc + l.faltante_seleccionado, 0));
      const primera = lineasMedida[0];
      const dk = densidadKey(primera ? primera.densidad_kg_m3 : m.densidad_kg_m3);
      const sug = sugerencias.value[dk];
      const bloque = bloqueSeleccionadoDe(dk);
      const row = {
        ...m,
        piezas_faltantes: r6(lineasMedida.reduce((acc, l) => acc + Number(l.saldo_objetivo || 0), 0)),
        cubierto: sel.cubierto,
        faltante,
        exceso: sel.exceso,
        tacos_stock: sel.tacos.length,
        tacos_por_cortar: null,
        piezas_por_cortar: null,
        sin_cobertura: null,
        tacos: sel.tacos,
        por_cortar: [],
        nota_por_cortar: ''
      };

      if (faltante <= EPS) {
        row.tacos_por_cortar = 0;
        row.piezas_por_cortar = 0;
        row.sin_cobertura = 0;
        row.nota_por_cortar = 'Cobertura completa con los tacos seleccionados.';
        return row;
      }
      if (!puedeBloque.value) {
        row.nota_por_cortar = 'Requiere planificación (sin permiso para sugerir precorte).';
        return row;
      }
      if (!sug) {
        row.nota_por_cortar = sugLoading.value
          ? 'Calculando cortes de bloque…'
          : 'Sin sugerencia de bloque.';
        return row;
      }
      if (sug.error) {
        row.nota_por_cortar = sug.error;
        return row;
      }
      const entradas = (sug.cobertura || []).filter((c) => ids.has(String(c.id_linea)));
      const porCortar = entradas.map((c) => ({
        id_bloque: bloque?.id_bloque || '',
        codigo_lote: bloque?.codigo_lote || '',
        espesor_m: c.thickness_m,
        tacos: c.tacos,
        pieces_per_taco: c.pieces_per_taco,
        cobertura: c.cobertura_unidades,
        exceso: c.exceso_unidades
      }));
      const tacosPorCortar = porCortar.reduce((acc, c) => acc + Number(c.tacos || 0), 0);
      const piezasPorCortar = r6(porCortar.reduce((acc, c) => acc + Number(c.cobertura || 0), 0));
      row.tacos_por_cortar = tacosPorCortar;
      row.piezas_por_cortar = piezasPorCortar;
      row.por_cortar = porCortar;
      row.sin_cobertura = r6(Math.max(0, faltante - piezasPorCortar));
      if (!porCortar.length) {
        row.nota_por_cortar = 'El bloque seleccionado no cubre esta medida.';
      } else if (sug.plan_valido === false) {
        row.nota_por_cortar = 'Requiere revisión: ' + (sug.plan_error || 'plan inválido');
      }
      return row;
    })
  }));
});

const advertenciasPrioridad = computed(() => {
  const arr = opciones.value?.advertencia_prioridad || [];
  if (!arr.length) return [];
  const medidas = new Map((opciones.value?.medidas || []).map((m) => [m.key, m]));
  return arr.map((a) => {
    const m = medidas.get(a.medida_key);
    return {
      ...a,
      texto: m
        ? `${medidaPieza(m.largo_m, m.ancho_m, m.espesor_m)} ${densidadCodigo(m.densidad_kg_m3)}`
        : a.medida_key
    };
  });
});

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
            <p class="text-[10px] uppercase text-muted">Saldo objetivo</p>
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
          v-if="advertenciasPrioridad.length"
          class="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-800"
        >
          <p class="flex items-center gap-1 font-semibold">
            <AlertTriangle class="h-3.5 w-3.5" /> Advertencia de prioridad
          </p>
          <p v-for="a in advertenciasPrioridad" :key="a.medida_key">
            · Hay {{ a.lineas_ajenas_mayor_prioridad }} línea(s) de otros clientes con mayor prioridad
            para {{ a.texto }} (saldo ajeno {{ unidades(a.saldo_ajeno_objetivo) }} pzs).
          </p>
          <p class="mt-0.5 text-[10px]">Puedes continuar; el planificador decide.</p>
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

        <RequerimientoTacos
          :pedidos="requerimientoPedidos"
          :loading="false"
          :error="''"
          aviso="Requerimiento en vivo según la selección actual. Vista previa: no reserva stock."
        />

        <!-- Seccion A: tacos disponibles -->
        <div>
          <p class="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
            Tacos disponibles (pool compartido entre medidas)
          </p>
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
            class="mt-2 rounded border border-dashed border-line px-4 py-8 text-center text-sm text-muted"
          >
            No hay tacos compatibles para las medidas de este alcance.
          </div>

          <div v-else class="mt-2 max-h-72 overflow-y-auto rounded border border-line">
            <table class="w-full border-collapse">
              <thead class="sticky top-0 bg-canvas/95">
                <tr>
                  <th class="th w-8"></th>
                  <th class="th">Taco</th>
                  <th class="th">Bloque</th>
                  <th class="th">Ingreso</th>
                  <th class="th">Pedido / medida</th>
                  <th class="th text-right">Rinde</th>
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
                  <td class="td">
                    <p class="font-mono text-[11px] text-ink-soft">{{ numeroPedido({ id_pedido: a.id_pedido }) }}</p>
                    <p class="truncate text-[10px] text-muted">
                      {{ medidaPieza(a.largo_m, a.ancho_m, a.espesor_m) }} · {{ a.cliente || 'Sin cliente' }}
                    </p>
                  </td>
                  <td class="td text-right num text-[11px]">{{ unidades(a.rinde) }}</td>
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
            class="mt-2 rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad"
          >
            {{ formError }}
          </p>
        </div>

        <!-- Seccion B: faltante por densidad -->
        <section
          v-if="necesitaBloque"
          class="space-y-3 rounded border border-line bg-canvas/40 p-3"
        >
          <div>
            <p class="text-xs font-semibold text-ink">Cobertura con bloque en almacén</p>
            <p class="text-[11px] text-muted">
              Un bloque por densidad con faltante; se preselecciona el más antiguo FIFO.
            </p>
          </div>

          <div
            v-for="g in densidadesFaltantes"
            :key="g.dk"
            class="space-y-3 rounded border border-line bg-white p-3"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <DensidadChip :kg="g.densidad" :codigo="densidadCodigo(g.densidad)" compact />
                <span class="text-[11px] text-muted">
                  {{ g.lineas.length }} línea(s) con faltante
                </span>
              </div>
              <span class="text-[11px] text-muted">Precorte independiente por densidad</span>
            </div>

            <div v-if="!bloquesEstado[g.dk] || bloquesEstado[g.dk].loading" class="flex items-center gap-2 text-xs text-muted">
              <span class="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-line border-t-navy"></span>
              Buscando bloques con largo disponible…
            </div>

            <div
              v-else-if="bloquesEstado[g.dk].error"
              class="flex flex-wrap items-center justify-between gap-2 rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad"
            >
              <span>{{ bloquesEstado[g.dk].error }}</span>
              <button type="button" class="btn btn-secondary btn-sm" @click="reintentarBloques(g.dk, g.densidad)">
                <RefreshCw class="h-3.5 w-3.5" /> Reintentar
              </button>
            </div>

            <div
              v-else-if="!bloquesEstado[g.dk].items || !bloquesEstado[g.dk].items.length"
              class="rounded border border-dashed border-line px-3 py-4 text-center text-xs text-muted"
            >
              <p>No hay bloques con largo disponible de {{ densidadCodigo(g.densidad) }}.</p>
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
                <div class="max-h-40 space-y-1 overflow-y-auto rounded border border-line bg-canvas/20 p-1">
                  <button
                    v-for="b in bloquesEstado[g.dk].items"
                    :key="b.id_bloque"
                    type="button"
                    class="flex w-full flex-wrap items-center justify-between gap-2 rounded border px-2 py-1.5 text-left text-[11px] transition-colors"
                    :class="String(bloquesEstado[g.dk].sel) === String(b.id_bloque)
                      ? 'border-navy bg-navy/5'
                      : 'border-transparent hover:bg-canvas'"
                    :aria-pressed="String(bloquesEstado[g.dk].sel) === String(b.id_bloque)"
                    @click="bloquesEstado[g.dk].sel = String(b.id_bloque)"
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

              <div v-if="sugLoading || !sugerencias[g.dk]" class="flex items-center gap-2 text-xs text-muted">
                <span class="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-line border-t-navy"></span>
                Calculando sugerencia de tacos…
              </div>

              <template v-else>
                <div
                  v-if="sugerencias[g.dk].error"
                  class="flex flex-wrap items-center justify-between gap-2 rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad"
                >
                  <span>{{ sugerencias[g.dk].error }}</span>
                  <button type="button" class="btn btn-secondary btn-sm" @click="reintentarSugerencia">
                    <RefreshCw class="h-3.5 w-3.5" /> Reintentar
                  </button>
                </div>

                <template v-else>
                  <div class="grid gap-2 sm:grid-cols-2">
                    <div class="rounded border border-line bg-canvas/30 px-3 py-2">
                      <p class="text-[10px] uppercase text-muted">Sugerencia</p>
                      <p class="text-xs font-semibold text-ink">
                        Cortar {{ sugerencias[g.dk].num_tacos }} taco(s)
                        <span
                          v-for="c in cortesResumen(sugerencias[g.dk])"
                          :key="c.espesor_m"
                          class="num font-medium text-ink-soft"
                        >
                          · {{ c.tacos }} × {{ c.espesor_m.toFixed(4) }} m
                        </span>
                      </p>
                      <p class="text-[10px] text-muted">
                        Cubre {{ unidades(cubreSugerencia(sugerencias[g.dk])) }} ·
                        largo asignado {{ metros(sugerencias[g.dk].largo_asignado_m) }}
                        de {{ metros(sugerencias[g.dk].largo_disponible_m) }} disponibles
                      </p>
                    </div>
                    <div class="rounded border border-line bg-canvas/30 px-3 py-2">
                      <p class="text-[10px] uppercase text-muted">Reserva y sobrante</p>
                      <p class="text-[11px] text-ink-soft">
                        Reserva {{ metros(sugerencias[g.dk].zona_reserva_m) }} ·
                        borradores {{ metros(sugerencias[g.dk].reservado_borradores_m) }}
                      </p>
                      <p class="text-[10px] text-muted">
                        Disponible restante {{ metros(sugerencias[g.dk].largo_disponible_restante_m) }}
                      </p>
                    </div>
                  </div>

                  <div
                    v-if="sugerencias[g.dk].advertencias && sugerencias[g.dk].advertencias.length"
                    class="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-800"
                  >
                    <p v-for="a in sugerencias[g.dk].advertencias" :key="a">· {{ a }}</p>
                  </div>

                  <div
                    v-if="!sugerencias[g.dk].plan_valido"
                    class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-[11px] text-bad"
                  >
                    {{ sugerencias[g.dk].plan_error || 'El plan sugerido no es válido.' }}
                  </div>

                  <div
                    v-if="sugerencias[g.dk].cobertura && sugerencias[g.dk].cobertura.length"
                    class="overflow-x-auto rounded border border-line"
                  >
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
                        <tr v-for="c in sugerencias[g.dk].cobertura" :key="c.id_linea" class="row-hover">
                          <td class="td">
                            <p class="font-mono text-[11px] font-semibold text-ink">
                              {{ numeroPedido({ id_pedido: c.id_pedido }) }}
                            </p>
                            <p class="truncate text-[11px] text-ink-soft">{{ c.cliente || 'Sin cliente' }}</p>
                          </td>
                          <td class="td text-right num text-[11px]">{{ Number(c.thickness_m).toFixed(4) }} m</td>
                          <td class="td text-right num text-[11px]">{{ c.tacos }}</td>
                          <td class="td text-right num text-[11px]">{{ unidades(c.pieces_per_taco) }}</td>
                          <td class="td text-right num text-[11px] font-semibold">{{ unidades(c.cobertura_unidades) }}</td>
                          <td
                            class="td text-right num text-[11px]"
                            :class="c.exceso_unidades > 0 ? 'text-amber-700' : 'text-muted'"
                          >
                            {{ c.exceso_unidades > 0 ? '+' + unidades(c.exceso_unidades) : '—' }}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div
                    v-if="sugerencias[g.dk].no_cubiertos && sugerencias[g.dk].no_cubiertos.length"
                    class="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-800"
                  >
                    <p class="font-semibold">Líneas sin cubrir por el bloque</p>
                    <p v-for="nc in sugerencias[g.dk].no_cubiertos" :key="nc.id_linea + nc.motivo">
                      · {{ numeroPedido({ id_pedido: nc.id_pedido }) }} {{ nc.cliente || '' }} —
                      {{ unidades(nc.saldo_restante) }} pzas ({{ nc.motivo }})
                    </p>
                  </div>

                  <div
                    v-if="precortesCreados[g.dk]"
                    class="rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
                  >
                    <p class="flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 class="h-4 w-4" />
                      Precorte {{ precortesCreados[g.dk].codigo || precortesCreados[g.dk].id_precorte }} creado en BORRADOR
                    </p>
                    <p class="mt-0.5 text-[11px]">
                      Los tacos de este corte estarán disponibles cuando lo confirmes en el precorte.
                    </p>
                    <div class="mt-2 flex flex-wrap gap-2">
                      <button type="button" class="btn btn-primary btn-sm" @click="abrirPrecorte(g.dk)">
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
                      :loading="Boolean(creandoPorDensidad[g.dk])"
                      :disabled="!puedeCrearPrecorte(g.dk)"
                      @click="crearPrecorte(g.dk)"
                    >
                      <Scissors class="h-3.5 w-3.5" /> Crear precorte (BORRADOR)
                    </AppButton>
                    <span class="text-[11px] text-muted">
                      Queda en borrador para revisión; no genera tacos aún.
                    </span>
                  </div>

                  <p
                    v-if="precorteErrores[g.dk]"
                    class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad"
                  >
                    {{ precorteErrores[g.dk] }}
                  </p>
                </template>
              </template>
            </template>
          </div>

          <p v-if="sugError" class="text-xs text-bad">{{ sugError }}</p>
        </section>
      </template>

      <div
        v-else
        class="rounded border border-dashed border-line px-4 py-8 text-center text-sm text-muted"
      >
        No se pudo calcular el plan para este alcance.
      </div>
    </div>

    <template #footer>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p v-if="plan" class="text-[11px] text-muted">
          Se crearán {{ seleccionadas.length }} orden(es) en {{ plan.lineas.length }} línea(s).
        </p>
        <div class="ml-auto flex gap-2">
          <AppButton variant="secondary" :disabled="busy" @click="cerrar">
            Cancelar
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
