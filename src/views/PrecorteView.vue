<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Scissors,
  Sparkles,
  Trash2,
  Wand2
} from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import DensidadChip from '../components/ui/DensidadChip.vue';
import EstadoBadge from '../components/ui/EstadoBadge.vue';
import AppButton from '../components/ui/AppButton.vue';
import ConfirmDialog from '../components/ui/ConfirmDialog.vue';
import AsignarOrdenModal from '../components/ui/AsignarOrdenModal.vue';
import CorteLoteModal from '../components/ui/CorteLoteModal.vue';
import PlanProduccionModal from '../components/ui/PlanProduccionModal.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import AppSpinner from '../components/ui/AppSpinner.vue';
import { api } from '../api/actions';
import { mensajeDeError } from '../api/errors';
import { useAuthStore } from '../stores/auth';
import { useUiStore } from '../stores/ui';
import { fecha, medidaPieza, m3, numeroPedido, unidades, uuid } from '../utils/format';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const ui = useUiStore();

const idBloque = computed(() => String(route.params.idBloque));
const bloque = ref(null);
const plan = ref(null);
const sugerencia = ref(null);
const cortes = ref([]);
const pedidos = ref([]);
const draft = ref(null);
const tacosGenerados = ref([]);
const loading = ref(true);
const busy = ref(false);
const error = ref('');
const planError = ref('');
const mode = ref('sugerencia');
const observaciones = ref('');
const confirmOpen = ref(false);
const asignar = reactive({ open: false, idLinea: '', idTaco: '', densidad: 0 });
const anularDraft = reactive({ open: false, busy: false });

let previewTimer = null;

const operable = computed(
  () => bloque.value && bloque.value.estado !== 'Procesado' && bloque.value.estado !== 'Anulado'
);

const metricas = computed(() => {
  if (mode.value === 'sugerencia' && sugerencia.value?.precorte) {
    const p = sugerencia.value.precorte;
    return {
      total: p.largo_bloque_m || 0,
      reserva: p.zona_reserva_m || 0,
      util: p.largo_util_m || 0,
      avance: p.avance_existente_m || 0,
      asignado: p.largo_asignado_m || 0,
      reservado: p.reservado_borradores_m || 0,
      libre: p.largo_disponible_restante_m || 0,
      disponible: p.largo_disponible_m || 0,
      numTacos: p.num_tacos || 0,
      sobranteFisico: p.largo_sobrante_fisico_m || 0
    };
  }
  if (plan.value) {
    const p = plan.value;
    return {
      total: p.largo_bloque_m || 0,
      reserva: p.zona_reserva_m || 0,
      util: p.largo_util_m || 0,
      avance: p.avance_existente_m || 0,
      asignado: p.largo_asignado_m || 0,
      reservado: p.reservado_borradores_m || 0,
      libre: p.disponible_util_m || 0,
      disponible: p.disponible_util_m || 0,
      numTacos: p.num_tacos || 0,
      sobranteFisico: p.largo_sobrante_m || 0
    };
  }
  return null;
});

const segmentos = computed(() => {
  const m = metricas.value;
  if (!m || !m.total) return [];
  const total = m.total;
  return [
    { key: 'avance', label: 'Cortado', value: m.avance, color: 'bg-slate-400' },
    { key: 'asignado', label: 'Plan nuevo', value: m.asignado, color: 'bg-navy' },
    { key: 'reservado', label: 'Borradores', value: m.reservado, color: 'bg-amber-400' },
    { key: 'libre', label: 'Libre', value: m.libre, color: 'bg-sky-200' },
    { key: 'reserva', label: 'Reserva', value: m.reserva, color: 'bg-amber-200' }
  ]
    .filter((s) => s.value > 0.0005)
    .map((s) => ({ ...s, width: (s.value / total) * 100 }));
});

const cortesSugeridos = computed(() => {
  const arr = sugerencia.value?.precorte?.cortes_m || [];
  const map = {};
  arr.forEach((v) => {
    const k = Number(v).toFixed(3);
    map[k] = (map[k] || 0) + 1;
  });
  return Object.keys(map)
    .map((k) => ({ thickness: Number(k), count: map[k] }))
    .sort((a, b) => b.thickness - a.thickness);
});

const cobertura = computed(() => sugerencia.value?.precorte?.cobertura || []);
const noCubiertos = computed(() => sugerencia.value?.precorte?.no_cubiertos || []);
const sugerenciasTacos = computed(() => sugerencia.value?.asignacion?.sugerencias || []);
const advertencias = computed(() => sugerencia.value?.precorte?.advertencias || []);

async function cargarBase() {
  const [d, p, prev] = await Promise.all([
    api.bloques.get(idBloque.value),
    api.pedidos.list({ solo_pendientes: true, densidad_kg_m3: undefined, limit: 300 }),
    api.precorte.list({ id_bloque: idBloque.value, estado: 'BORRADOR', limit: 10 })
  ]);
  bloque.value = d.bloque;
  const densidad = Math.round(Number(d.bloque.densidad_kg_m3));
  pedidos.value = (p.items || []).filter((x) => Math.round(Number(x.densidad_kg_m3)) === densidad);
  const borrador = (prev.items || [])[0] || null;
  if (borrador) {
    draft.value = borrador;
    cortes.value = [...(borrador.cortes_m || [])];
    mode.value = 'manual';
    observaciones.value = borrador.observaciones || '';
    await previsualizar();
  }
}

async function cargarSugerencia() {
  try {
    sugerencia.value = await api.sugerencias.plan({ id_bloque: idBloque.value, limite_tacos: 30, limite_pedidos: 200 });
  } catch (e) {
    ui.error(mensajeDeError(e));
  }
}

async function cargar() {
  loading.value = true;
  error.value = '';
  try {
    await cargarBase();
    if (auth.can('sugerencias.precorte')) await cargarSugerencia();
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    loading.value = false;
  }
}

onMounted(cargar);
watch(idBloque, cargar);

async function previsualizar() {
  planError.value = '';
  const clean = cortes.value.map(Number).filter((v) => v > 0);
  if (!clean.length) {
    plan.value = null;
    return;
  }
  try {
    const data = await api.precorte.previsualizar({ id_bloque: idBloque.value, cortes_m: clean });
    plan.value = data.plan;
  } catch (e) {
    plan.value = null;
    planError.value = mensajeDeError(e);
  }
}

function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(previsualizar, 380);
}

watch(cortes, () => {
  if (mode.value === 'manual') schedulePreview();
}, { deep: true });

const corteLote = reactive({ open: false });
const planLote = reactive({ open: false });

const disponibleCorte = computed(() => {
  const p = plan.value;
  if (p && p.disponible_util_m !== undefined) {
    return Math.max(0, Number(p.disponible_util_m) - Number(p.largo_asignado_m || 0));
  }
  const sugerido = sugerencia.value?.precorte;
  if (sugerido && sugerido.largo_disponible_m !== undefined) {
    return Math.max(0, Number(sugerido.largo_disponible_m));
  }
  return Math.max(0, Number(bloque.value?.largo_restante_m || 0));
});

function abrirCorteLote() {
  corteLote.open = true;
}

function confirmarCorteLote({ espesor_m, cantidad }) {
  const valor = Number(espesor_m) || 1;
  const n = Math.max(1, Math.floor(Number(cantidad) || 1));
  for (let i = 0; i < n; i++) cortes.value.push(valor);
  corteLote.open = false;
  mode.value = 'manual';
}

function quitarCorte(i) {
  cortes.value.splice(i, 1);
}

function aplicarSugerencia() {
  const arr = sugerencia.value?.precorte?.cortes_m || [];
  if (!arr.length) {
    ui.info('La sugerencia no propone cortes nuevos para este bloque.');
    return;
  }
  cortes.value = arr.map(Number);
  mode.value = 'manual';
  previsualizar();
}

function cambiarModo(nuevo) {
  mode.value = nuevo;
  if (nuevo === 'manual' && !cortes.value.length) {
    const arr = sugerencia.value?.precorte?.cortes_m || [];
    cortes.value = arr.map(Number);
  }
}

async function guardarBorrador() {
  const clean = cortes.value.map(Number).filter((v) => v > 0);
  if (!clean.length) throw new Error('Agrega al menos un corte antes de guardar.');
  const base = {
    cortes_m: clean,
    observaciones: observaciones.value.trim()
  };
  if (plan.value?.zona_reserva_m !== undefined) base.zona_reserva_m = plan.value.zona_reserva_m;

  if (draft.value) {
    const data = await api.precorte.actualizar({
      ...base,
      id_precorte: draft.value.id_precorte,
      version: draft.value.version
    });
    draft.value = data.precorte;
  } else {
    const data = await api.precorte.crear({
      ...base,
      id_bloque: idBloque.value,
      modo: 'MANUAL'
    });
    draft.value = data.precorte;
  }
  return draft.value;
}

async function guardar(silencioso = false) {
  busy.value = true;
  try {
    await guardarBorrador();
    if (!silencioso) ui.success('Precorte guardado como borrador. Reserva el largo del plan.');
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    busy.value = false;
  }
}

async function alCrearLotePlan(data) {
  const creadas = data?.creadas?.length || 0;
  const exceso = Number(data?.exceso_total || 0);
  ui.success(
    exceso > 0
      ? `${creadas} ordenes creadas. Exceso sobre el saldo: ${exceso} unidades.`
      : `${creadas} ordenes creadas.`
  );
  planLote.open = false;
  tacosGenerados.value = [];
  await cargar();
}

async function confirmarPrecorte() {
  busy.value = true;
  try {
    await guardarBorrador();
    const data = await api.precorte.confirmar({
      id_precorte: draft.value.id_precorte,
      version: draft.value.version
    });
    tacosGenerados.value = data.tacos || [];
    draft.value = null;
    confirmOpen.value = false;
    plan.value = null;
    cortes.value = [];
    mode.value = 'sugerencia';
    ui.success(`Precorte confirmado. ${tacosGenerados.value.length} tacos generados.`);
    await cargar();
    await cargarSugerencia();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    busy.value = false;
  }
}

function abrirAsignacion({ idLinea = '', idTaco = '' }) {
  asignar.idLinea = idLinea;
  asignar.idTaco = idTaco;
  asignar.densidad = Number(bloque.value?.densidad_kg_m3) || 0;
  asignar.open = true;
}

async function crearDesdeSugerencia(s) {
  busy.value = true;
  try {
    const data = await api.tacos.get(s.id_taco);
    const orden = await api.ordenes.crear({
      id_taco: s.id_taco,
      id_linea: s.id_linea,
      version_taco: data.taco.version,
      id_evento: uuid()
    });
    ui.success(`Orden ${orden.orden.codigo || orden.orden.id_orden} creada.`);
    await cargar();
    await cargarSugerencia();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    busy.value = false;
  }
}

async function alCrearOrden() {
  await cargar();
  await cargarSugerencia();
}

async function anularBorrador() {
  if (!draft.value) return;
  anularDraft.busy = true;
  try {
    await api.precorte.anular({
      id_precorte: draft.value.id_precorte,
      version: draft.value.version,
      motivo: 'Anulado desde el planificador'
    });
    draft.value = null;
    cortes.value = [];
    plan.value = null;
    anularDraft.open = false;
    ui.success('Precorte en borrador anulado.');
    await cargar();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    anularDraft.busy = false;
  }
}
</script>

<template>
  <AppShell>
    <AppSpinner v-if="loading && !bloque" :loading="true" />
    <AppSpinner v-else-if="error" :error="error" @retry="cargar" />
    <template v-else-if="bloque">
      <PageHeader :title="`Plan de precorte · #${bloque.codigo_lote || bloque.id_bloque}`" :subtitle="`${bloque.id_bloque} · ${bloque.alto_m.toFixed(2)} × ${bloque.ancho_m.toFixed(2)} × ${bloque.largo_m.toFixed(2)} m`">
        <template #actions>
          <AppButton variant="secondary" size="sm" @click="router.push(`/bloques/${bloque.id_bloque}`)">
            <ArrowLeft class="h-3.5 w-3.5" /> Bloque
          </AppButton>
          <AppButton variant="secondary" size="sm" :loading="loading" @click="cargar">
            <RefreshCw class="h-3.5 w-3.5" /> Actualizar
          </AppButton>
          <div class="flex overflow-hidden rounded border border-line text-xs font-semibold">
            <button class="px-3 py-1.5" :class="mode === 'sugerencia' ? 'bg-navy text-white' : 'bg-white text-muted'" @click="cambiarModo('sugerencia')">
              <Sparkles class="mr-1 inline h-3.5 w-3.5" /> Sugerencia
            </button>
            <button class="px-3 py-1.5" :class="mode === 'manual' ? 'bg-navy text-white' : 'bg-white text-muted'" @click="cambiarModo('manual')">
              <Scissors class="mr-1 inline h-3.5 w-3.5" /> Manual
            </button>
          </div>
        </template>
      </PageHeader>

      <div class="mb-3 flex flex-wrap items-center gap-2">
        <DensidadChip :kg="bloque.densidad_kg_m3" :codigo="bloque.densidad_codigo" />
        <EstadoBadge :estado="bloque.estado" />
        <span class="text-[11px] text-muted">{{ m3(bloque.volumen_total_m3) }} totales · {{ m3(bloque.volumen_libre_m3) }} libres</span>
        <span v-if="draft" class="chip border-amber-300 bg-amber-50 text-amber-800">
          Borrador {{ draft.codigo || draft.id_precorte }} · {{ draft.num_tacos }} tacos reservados
        </span>
        <button
          v-if="draft && auth.can('precorte.anular')"
          class="chip border-line bg-white text-red-600 hover:border-red-300"
          @click="anularDraft.open = true"
        >
          Anular borrador
        </button>
      </div>

      <div v-if="!operable" class="mb-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700">
        El bloque esta {{ bloque.estado.toLowerCase() }} y no admite nuevos precortes. Puedes consultar el plan, pero las acciones de escritura fallaran.
      </div>

      <div v-if="advertencias.length || planError" class="mb-3 space-y-1">
        <p v-for="(w, i) in advertencias" :key="i" class="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0" /> {{ w }}
        </p>
        <p v-if="planError" class="flex items-start gap-2 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700">
          <AlertTriangle class="mt-0.5 h-3.5 w-3.5 shrink-0" /> {{ planError }}
        </p>
      </div>

      <section class="card card-pad">
        <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h3 class="section-title text-base">Proyeccion longitudinal del bloque</h3>
          <p class="text-[11px] text-muted">
            {{ metricas?.numTacos || 0 }} tacos · {{ (metricas?.asignado || 0).toFixed(2) }} m planificados
          </p>
        </div>
        <div v-if="metricas?.total" class="flex h-7 w-full overflow-hidden rounded border border-line bg-canvas">
          <div
            v-for="s in segmentos"
            :key="s.key"
            class="h-full transition-all"
            :class="s.color"
            :style="{ width: `${s.width}%` }"
            :title="`${s.label}: ${s.value.toFixed(3)} m`"
          ></div>
        </div>
        <div v-if="metricas" class="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4">
          <div>
            <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Largo util</p>
            <p class="num font-semibold text-ink">{{ metricas.util.toFixed(3) }} m</p>
          </div>
          <div>
            <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Plan nuevo</p>
            <p class="num font-semibold text-navy">{{ metricas.asignado.toFixed(3) }} m</p>
          </div>
          <div>
            <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Libre</p>
            <p class="num font-semibold text-sky-700">{{ metricas.libre.toFixed(3) }} m</p>
          </div>
          <div>
            <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Reserva</p>
            <p class="num font-semibold text-amber-700">{{ metricas.reserva.toFixed(3) }} m</p>
          </div>
        </div>
      </section>

      <div class="mt-4 grid items-start gap-4 xl:grid-cols-[1fr_340px]">
        <div class="space-y-4">
          <!-- Sugerencia -->
          <section v-if="mode === 'sugerencia'" class="card">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
              <div class="flex items-center gap-2">
                <Wand2 class="h-4 w-4 text-navy" />
                <h3 class="section-title text-base">Sugerencia automatica</h3>
              </div>
              <div class="flex gap-1">
                <AppButton variant="secondary" size="sm" @click="cargarSugerencia">
                  <RefreshCw class="h-3.5 w-3.5" /> Regenerar
                </AppButton>
                <AppButton variant="primary" size="sm" :disabled="!cortesSugeridos.length || sugerencia?.precorte?.plan_valido === false" @click="aplicarSugerencia">
                  <CheckCircle2 class="h-3.5 w-3.5" /> Aplicar plan
                </AppButton>
              </div>
            </div>

            <div class="p-3">
              <div v-if="sugerenciasTacos.length" class="mb-4">
                <p class="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">Tacos disponibles que conviene asignar primero</p>
                <p class="mb-2 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[10px] leading-relaxed text-amber-800">
                  Este plan asume que esos tacos existentes se asignan primero. Si aplicas los cortes sin asignarlos, la cobertura quedara corta.
                </p>
                <div class="space-y-1.5">
                  <div v-for="s in sugerenciasTacos" :key="s.id_taco + s.id_linea" class="flex items-center gap-2 rounded border border-line px-2 py-1.5">
                    <div class="min-w-0 flex-1">
                      <p class="truncate font-mono text-[11px] font-semibold text-ink">{{ s.codigo_visible }} → {{ s.cliente }}</p>
                      <p class="truncate text-[10px] text-muted">{{ s.nombre }} · cubre {{ unidades(s.cantidad_sugerida) }} pzas ({{ s.rendimiento_modo }}, {{ s.confianza }})</p>
                    </div>
                    <button
                      v-if="auth.can('ordenes.crear')"
                      class="btn btn-secondary btn-sm"
                      :disabled="busy"
                      @click="crearDesdeSugerencia(s)"
                    >
                      Asignar
                    </button>
                  </div>
                </div>
              </div>

              <div v-if="cortesSugeridos.length">
                <p class="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">Cortes propuestos ({{ sugerencia?.precorte?.num_tacos || 0 }} tacos)</p>
                <div class="flex flex-wrap gap-1.5">
                  <span v-for="c in cortesSugeridos" :key="c.thickness" class="chip border-navy/20 bg-navy/5 font-mono text-[11px] text-navy">
                    {{ c.thickness.toFixed(3) }} m × {{ c.count }}
                  </span>
                </div>
              </div>
              <EmptyState v-else title="Sin cortes propuestos" message="La demanda puede estar cubierta por tacos existentes o no hay pedidos compatibles." />

              <div v-if="cobertura.length" class="mt-4 overflow-hidden rounded border border-line">
                <table class="w-full border-collapse">
                  <thead class="bg-canvas/60">
                    <tr>
                      <th class="th">Cliente / pedido</th>
                      <th class="th text-right">Tacos</th>
                      <th class="th text-right">Piezas/taco</th>
                      <th class="th text-right">Cobertura</th>
                      <th class="th text-right">Exceso</th>
                      <th class="th">Modo</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="c in cobertura" :key="c.id_linea" class="row-hover">
                      <td class="td">
                        <p class="text-xs font-semibold text-ink">{{ c.cliente }}</p>
                        <p class="truncate text-[10px] text-muted">{{ c.nombre }}</p>
                      </td>
                      <td class="td text-right num text-xs">{{ c.tacos }}</td>
                      <td class="td text-right num text-xs">{{ c.pieces_per_taco }}</td>
                      <td class="td text-right num text-xs font-semibold text-emerald-700">{{ unidades(c.cobertura_unidades) }}</td>
                      <td class="td text-right num text-xs" :class="c.exceso_unidades > 0 ? 'text-warn' : 'text-muted'">{{ unidades(c.exceso_unidades) }}</td>
                      <td class="td">
                        <span class="chip px-1.5 py-0.5 text-[9px]" :class="c.rendimiento_modo === 'EMPIRICO' ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-line bg-canvas text-muted'">
                          {{ c.rendimiento_modo }} · {{ c.confianza }}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
                <p class="border-t border-line bg-canvas/40 px-3 py-2 text-[10px] leading-relaxed text-muted">
                  El rendimiento empirico ajusta esta sugerencia. Al ejecutarla, la orden se crea con proyeccion geometrica y el reporte real vuelve a alimentar el aprendizaje.
                </p>
              </div>

              <div v-if="noCubiertos.length" class="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2">
                <p class="text-[11px] font-semibold text-amber-800">{{ noCubiertos.length }} linea(s) sin cubrir</p>
                <div class="mt-1 max-h-40 space-y-0.5 overflow-y-auto pr-1">
                  <p v-for="n in noCubiertos" :key="n.id_linea" class="text-[10px] text-amber-800">
                    {{ n.cliente }} · saldo {{ unidades(n.saldo_restante) }} · {{ n.motivo }}
                  </p>
                </div>
              </div>
            </div>
          </section>

          <!-- Manual -->
          <section v-else class="card">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
              <h3 class="section-title text-base">Secuencia de cortes</h3>
              <div class="flex gap-1">
                <AppButton variant="secondary" size="sm" @click="abrirCorteLote">
                  <Plus class="h-3.5 w-3.5" /> Agregar corte
                </AppButton>
                <AppButton variant="secondary" size="sm" :loading="busy" @click="guardar()">
                  <Save class="h-3.5 w-3.5" /> Guardar borrador
                </AppButton>
                <AppButton variant="primary" size="sm" :disabled="!cortes.length" @click="confirmOpen = true">
                  <CheckCircle2 class="h-3.5 w-3.5" /> Confirmar y generar
                </AppButton>
              </div>
            </div>

            <div class="p-3">
              <div v-if="!cortes.length" class="rounded border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
                Agrega cortes o aplica una sugerencia.
              </div>
              <div v-else class="space-y-2">
                <div class="grid grid-cols-[36px_1fr_120px_40px] items-center gap-2 px-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
                  <span>#</span>
                  <span>Espesor de corte</span>
                  <span class="text-right">Acumulado</span>
                  <span></span>
                </div>
                <div v-for="(c, i) in cortes" :key="i" class="grid grid-cols-[36px_1fr_120px_40px] items-center gap-2">
                  <span class="num text-xs text-muted">{{ i + 1 }}</span>
                  <div class="flex items-center gap-2">
                    <input v-model.number="cortes[i]" type="number" step="0.001" min="0.001" class="input num h-9" />
                    <span class="text-[11px] text-muted">m</span>
                  </div>
                  <span class="num text-right text-xs text-ink-soft">{{ cortes.slice(0, i + 1).reduce((a, v) => a + (Number(v) || 0), 0).toFixed(3) }} m</span>
                  <button class="rounded p-1.5 text-muted hover:bg-red-50 hover:text-bad" @click="quitarCorte(i)">
                    <Trash2 class="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div v-if="plan" class="mt-4 rounded border border-line bg-canvas/60 p-3">
                <p class="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Validacion del plan</p>
                <div class="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div>
                    <p class="text-[10px] uppercase text-muted">Largo asignado</p>
                    <p class="num font-semibold">{{ (plan.largo_asignado_m || 0).toFixed(3) }} m</p>
                  </div>
                  <div>
                    <p class="text-[10px] uppercase text-muted">Sobrante</p>
                    <p class="num font-semibold">{{ (plan.largo_sobrante_m || 0).toFixed(3) }} m</p>
                  </div>
                  <div>
                    <p class="text-[10px] uppercase text-muted">Disponible util</p>
                    <p class="num font-semibold">{{ (plan.disponible_util_m || 0).toFixed(3) }} m</p>
                  </div>
                  <div>
                    <p class="text-[10px] uppercase text-muted">Tacos</p>
                    <p class="num font-semibold">{{ plan.num_tacos || 0 }}</p>
                  </div>
                </div>
              </div>

              <div class="mt-3">
                <label class="label" for="obs-precorte">Observaciones del plan</label>
                <input id="obs-precorte" v-model="observaciones" class="input text-xs" maxlength="1000" placeholder="Opcional" />
              </div>
            </div>
          </section>

          <!-- Tacos generados -->
          <section v-if="tacosGenerados.length" class="card">
            <div class="flex items-center gap-2 border-b border-line px-3 py-2">
              <Layers class="h-4 w-4 text-emerald-600" />
              <h3 class="section-title text-base">Tacos generados</h3>
              <AppButton
                v-if="auth.can('ordenes.crear')"
                variant="primary"
                size="sm"
                class="ml-2"
                @click="planLote.open = true"
              >
                <Wand2 class="h-3.5 w-3.5" /> Asignar plan
              </AppButton>
              <span class="ml-auto text-[11px] text-muted">{{ tacosGenerados.length }} tacos</span>
            </div>
            <div class="grid gap-2 p-3 sm:grid-cols-2">
              <div v-for="t in tacosGenerados" :key="t.id_taco" class="flex items-center gap-2 rounded border border-line px-2 py-1.5">
                <div class="min-w-0 flex-1">
                  <p class="font-mono text-[11px] font-semibold text-ink">{{ t.codigo_visible }}</p>
                  <p class="text-[10px] text-muted">{{ t.largo_taco_m.toFixed(2) }} × {{ t.ancho_taco_m.toFixed(2) }} × {{ t.alto_taco_m.toFixed(2) }} m · {{ m3(t.volumen_m3) }}</p>
                </div>
                <EstadoBadge :estado="t.estado" size="xs" />
                <button v-if="auth.can('ordenes.crear')" class="btn btn-secondary btn-sm" @click="abrirAsignacion({ idTaco: t.id_taco })">
                  Asignar
                </button>
              </div>
            </div>
          </section>
        </div>

        <aside class="space-y-4">
          <section class="card">
            <div class="flex items-center justify-between border-b border-line px-3 py-2">
              <h3 class="section-title text-base">Demanda compatible</h3>
              <span class="chip border-line bg-canvas px-2 py-0.5 text-[10px] text-muted">{{ pedidos.length }}</span>
            </div>
            <div v-if="!pedidos.length" class="p-3">
              <EmptyState title="Sin pedidos pendientes" message="No hay lineas de esta densidad con saldo." />
            </div>
            <div v-else class="max-h-[560px] space-y-2 overflow-y-auto p-2">
              <div v-for="p in pedidos" :key="p.id_linea" class="rounded border border-line p-2.5">
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0">
                    <p class="truncate text-xs font-semibold text-ink">{{ p.cliente }}</p>
                    <p class="truncate text-[10px] text-muted">{{ p.nombre }}</p>
                  </div>
                  <span v-if="p.dias_atraso > 0" class="chip shrink-0 border-red-200 bg-red-50 px-1.5 py-0.5 text-[9px] text-red-700">+{{ p.dias_atraso }} d</span>
                </div>
                <div class="mt-1 flex items-center justify-between text-[10px] text-muted">
                  <span class="num">{{ medidaPieza(p.largo_m, p.ancho_m, p.espesor_m) }}</span>
                  <span class="font-mono">{{ numeroPedido(p) }} · {{ fecha(p.pedido_fecha) }}</span>
                </div>
                <div class="mt-2 flex items-center justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <div class="flex justify-between text-[10px]">
                      <span class="text-muted">Producido {{ unidades(p.cantidad_producida) }}</span>
                      <span class="num font-semibold text-ink">Saldo {{ unidades(p.saldo_pendiente) }}</span>
                    </div>
                    <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                      <div class="h-full bg-navy" :style="{ width: `${p.cantidad_requerida ? Math.min(100, (p.cantidad_producida / p.cantidad_requerida) * 100) : 0}%` }"></div>
                    </div>
                  </div>
                  <button
                    v-if="auth.can('ordenes.crear')"
                    class="btn btn-secondary btn-sm shrink-0"
                    @click="abrirAsignacion({ idLinea: p.id_linea })"
                  >
                    Asignar
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section class="card card-pad">
            <h3 class="section-title text-base">Como se calcula</h3>
            <p class="mt-1 text-[11px] leading-relaxed text-muted">
              La sugerencia descuenta reserva, tacos existentes, borradores y merma del bloque. Elige la orientacion con menor material por pieza y usa rendimiento empirico si existe y cabe en el taco.
            </p>
            <p class="mt-2 text-[11px] leading-relaxed text-muted">
              Confirmar el precorte genera los tacos y pasa el bloque a <span class="font-semibold text-ink">En proceso</span>. Despues se asignan pedidos uno por taco.
            </p>
          </section>
        </aside>
      </div>

      <ConfirmDialog
        :open="confirmOpen"
        title="Confirmar precorte"
        :message="`Se generaran ${plan?.num_tacos || cortes.length} tacos y el bloque pasara a En proceso. Esta accion no se puede deshacer; solo se puede anular el precorte despues de revisarlo.`"
        confirm-label="Confirmar y generar tacos"
        :busy="busy"
        @close="confirmOpen = false"
        @confirm="confirmarPrecorte"
      />

      <ConfirmDialog
        :open="anularDraft.open"
        title="Anular precorte en borrador"
        message="Se liberara el largo reservado por este borrador. Los tacos aun no se han generado."
        confirm-label="Anular borrador"
        tone="danger"
        :busy="anularDraft.busy"
        @close="anularDraft.open = false"
        @confirm="anularBorrador"
      />

      <AsignarOrdenModal
        :open="asignar.open"
        :id-linea="asignar.idLinea"
        :id-taco="asignar.idTaco"
        :densidad="asignar.densidad"
        @close="asignar.open = false"
        @created="alCrearOrden"
      />
    </template>
    <CorteLoteModal
      :open="corteLote.open"
      :disponible-m="disponibleCorte"
      :espesor-sugerido="1"
      accion="Agregar"
      @close="corteLote.open = false"
      @confirm="confirmarCorteLote"
    />

    <PlanProduccionModal
      :open="planLote.open"
      :pedidos="pedidos"
      :taco-ids="tacosGenerados.map((t) => t.id_taco)"
      titulo="Asignar tacos generados"
      @close="planLote.open = false"
      @created="alCrearLotePlan"
    />
  </AppShell>
</template>
