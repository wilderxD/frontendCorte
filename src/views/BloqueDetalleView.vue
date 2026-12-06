<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Plus,
  RefreshCw,
  RotateCcw,
  Scissors,
  Trash2
} from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import EstadoBadge from '../components/ui/EstadoBadge.vue';
import DensidadChip from '../components/ui/DensidadChip.vue';
import AppButton from '../components/ui/AppButton.vue';
import AppModal from '../components/ui/AppModal.vue';
import ConfirmDialog from '../components/ui/ConfirmDialog.vue';
import MermaForm from '../components/ui/MermaForm.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import AppSpinner from '../components/ui/AppSpinner.vue';
import { api } from '../api/actions';
import { mensajeDeError } from '../api/errors';
import { useAuthStore } from '../stores/auth';
import { useUiStore } from '../stores/ui';
import { dimensiones, fecha, fechaHora, kg, m3, m3Num, pct } from '../utils/format';
import { useQuery } from '../composables/useQuery';
import { useAutoRefresh } from '../composables/useAutoRefresh';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const ui = useUiStore();

const idBloque = computed(() => String(route.params.id));
const tab = ref('tacos');

const accionTaco = reactive({ open: false, tipo: '', taco: null, message: '', busy: false });
const cierre = reactive({ open: false, info: null, busy: false });
const reabrir = reactive({ open: false, busy: false });
const anular = reactive({ open: false, busy: false });
const crearTaco = reactive({ open: false, cantidad: 1, espesor: '', busy: false, error: '' });
const mermaAnular = reactive({ open: false, merma: null, busy: false });
const precorteAccion = reactive({ open: false, tipo: '', item: null, busy: false });

const consulta = useQuery({
  key: () => ['bloqueDetalle', { id: idBloque.value }],
  fetcher: async () => {
    const [detalle, mermas, precortes, resumenGlobal] = await Promise.all([
      api.bloques.get(idBloque.value),
      api.mermas.list({ id_bloque: idBloque.value, limit: 200 }),
      auth.can('precorte.list')
        ? api.precorte.list({ id_bloque: idBloque.value, limit: 50 })
        : Promise.resolve({ items: [] }),
      api.balance.get({ id_bloque: idBloque.value, limit: 1 })
    ]);

    return {
      detalle,
      mermas: mermas.items || [],
      precortes: precortes.items || [],
      resumenGlobal
    };
  },
  maxAge: 45000
});

const detalle = computed(() => consulta.data.value?.detalle || null);
const mermas = computed(() => consulta.data.value?.mermas || []);
const precortes = computed(() => consulta.data.value?.precortes || []);
const resumenGlobal = computed(() => consulta.data.value?.resumenGlobal || null);
const loading = computed(() => consulta.loading.value && !consulta.data.value);
const refreshing = consulta.refreshing;
const error = computed(() => (consulta.error.value ? mensajeDeError(consulta.error.value) : ''));
const cargar = consulta.refrescar;

const b = computed(() => detalle.value?.bloque || null);
const saldo = computed(() => detalle.value?.balance || {});
const tacos = computed(() => detalle.value?.tacos || []);
const umbralPct = computed(() => Number(resumenGlobal.value?.umbral_pct ?? 3));

const SEGMENTOS = [
  { key: 'volumen_piezas_m3', label: 'Piezas', color: 'bg-emerald-500', text: 'text-emerald-700' },
  { key: 'volumen_merma_m3', label: 'Merma', color: 'bg-amber-500', text: 'text-amber-700' },
  { key: 'volumen_sobrante_m3', label: 'Sobrante', color: 'bg-sky-500', text: 'text-sky-700' },
  { key: 'volumen_libre_m3', label: 'Libre', color: 'bg-blue-300', text: 'text-blue-700' },
  { key: 'volumen_kerf_m3', label: 'Kerf', color: 'bg-slate-400', text: 'text-slate-600' },
  { key: 'faltante_m3', label: 'Faltante', color: 'bg-red-500', text: 'text-red-700' }
];

const segmentos = computed(() => {
  const total = Number(saldo.value.volumen_total_m3) || 0;
  if (!total) return [];
  return SEGMENTOS.map((s) => {
    const value = Number(saldo.value[s.key]) || 0;
    return { ...s, value, width: Math.max(0, (value / total) * 100) };
  }).filter((s) => s.value > 0.00005);
});

const mermasRegistradas = computed(() => mermas.value.filter((m) => m.estado === 'REGISTRADA'));
const mermasAnuladas = computed(() => mermas.value.filter((m) => m.estado === 'ANULADA'));

watch(idBloque, () => cargar());

useAutoRefresh({
  areas: ['bloques', 'tacos', 'mermas', 'ordenes'],
  cada: 45000,
  alCambiar: () => cargar(),
  pausar: () => (
    accionTaco.open || accionTaco.busy || cierre.open || cierre.busy ||
    reabrir.open || anular.open || crearTaco.open || crearTaco.busy ||
    mermaAnular.open || mermaAnular.busy || precorteAccion.open || precorteAccion.busy
  )
});

function abrirAccionTaco(tipo, taco) {
  accionTaco.tipo = tipo;
  accionTaco.taco = taco;
  accionTaco.message =
    tipo === 'liquidar'
      ? `Se liquidara ${taco.codigo_visible}. El volumen no producido pasara a sobrante del taco y el bloque se recalculara.`
      : `Se marcara ${taco.codigo_visible} como Scrap. Solo es posible si no tiene produccion ni merma registrada.`;
  accionTaco.open = true;
}

async function ejecutarAccionTaco(motivo) {
  accionTaco.busy = true;
  try {
    if (accionTaco.tipo === 'liquidar') {
      await api.tacos.liquidar({
        id_taco: accionTaco.taco.id_taco,
        version: accionTaco.taco.version,
        motivo
      });
      ui.success('Taco liquidado.');
    } else {
      await api.tacos.descartar({
        id_taco: accionTaco.taco.id_taco,
        version: accionTaco.taco.version,
        motivo
      });
      ui.success('Taco descartado como Scrap.');
    }
    accionTaco.open = false;
    await cargar();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    accionTaco.busy = false;
  }
}

async function crearTacoManual() {
  crearTaco.error = '';
  const espesor = Number(crearTaco.espesor);
  if (!(espesor > 0)) {
    crearTaco.error = 'Ingresa el espesor de corte en metros.';
    return;
  }
  crearTaco.busy = true;
  try {
    await api.tacos.crear({
      id_bloque: idBloque.value,
      cantidad: Number(crearTaco.cantidad) || 1,
      espesor_corte_m: espesor,
      largo_taco_m: b.value.ancho_m,
      alto_taco_m: b.value.alto_m
    });
    ui.success('Taco creado manualmente.');
    crearTaco.open = false;
    crearTaco.espesor = '';
    crearTaco.cantidad = 1;
    await cargar();
  } catch (e) {
    crearTaco.error = mensajeDeError(e);
  } finally {
    crearTaco.busy = false;
  }
}

async function cerrarBloque(permitir = false) {
  cierre.busy = true;
  try {
    const data = await api.balance.cerrar({
      id_bloque: idBloque.value,
      version: b.value.version,
      permitir_faltante: permitir
    });
    ui.success(
      data.alerta_faltante
        ? `Bloque cerrado con faltante de ${m3(data.balance.faltante_m3)} (${pct(data.balance.pct_faltante, 2)}).`
        : 'Bloque cerrado correctamente.'
    );
    cierre.open = false;
    await cargar();
  } catch (e) {
    if (e.code === 'CONFLICT' && e.details?.balance) {
      cierre.info = e.details;
      cierre.open = true;
    } else {
      ui.error(mensajeDeError(e));
    }
  } finally {
    cierre.busy = false;
  }
}

async function reabrirBloque(motivo) {
  reabrir.busy = true;
  try {
    await api.bloques.reabrir({ id_bloque: idBloque.value, motivo });
    ui.success('Bloque reabierto.');
    reabrir.open = false;
    await cargar();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    reabrir.busy = false;
  }
}

async function anularBloque(motivo) {
  anular.busy = true;
  try {
    await api.bloques.anular({ id_bloque: idBloque.value, version: b.value.version, motivo });
    ui.success('Bloque anulado.');
    anular.open = false;
    await cargar();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    anular.busy = false;
  }
}

async function anularMerma(motivo) {
  mermaAnular.busy = true;
  try {
    await api.mermas.anular({ id_merma: mermaAnular.merma.id_merma, motivo });
    ui.success('Merma anulada. El bloque se recalculo.');
    mermaAnular.open = false;
    await cargar();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    mermaAnular.busy = false;
  }
}

function abrirPrecorte(tipo, item) {
  precorteAccion.tipo = tipo;
  precorteAccion.item = item;
  precorteAccion.open = true;
}

async function ejecutarPrecorte(motivo) {
  precorteAccion.busy = true;
  try {
    if (precorteAccion.tipo === 'confirmar') {
      const data = await api.precorte.confirmar({
        id_precorte: precorteAccion.item.id_precorte,
        version: precorteAccion.item.version
      });
      ui.success(`Precorte confirmado. ${data.tacos?.length || 0} tacos generados.`);
    } else {
      await api.precorte.anular({
        id_precorte: precorteAccion.item.id_precorte,
        version: precorteAccion.item.version,
        motivo
      });
      ui.success('Precorte anulado.');
    }
    precorteAccion.open = false;
    await cargar();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    precorteAccion.busy = false;
  }
}

const puedeCerrar = computed(
  () => b.value && auth.can('bloques.cerrar') && b.value.estado !== 'Procesado' && b.value.estado !== 'Anulado'
);
const puedeReabrir = computed(
  () => b.value && auth.can('admin.bloques.reabrir') && b.value.estado === 'Procesado'
);
const puedeAnular = computed(
  () => b.value && auth.can('bloques.anular') && b.value.estado !== 'Procesado' && b.value.estado !== 'Anulado'
);
</script>

<template>
  <AppShell>
    <AppSpinner v-if="loading && !detalle" :loading="true" />
    <AppSpinner v-else-if="error && !detalle" :error="error" @retry="cargar" />
    <template v-else-if="detalle && b">
      <PageHeader :title="`Bloque #${b.codigo_lote || b.id_bloque}`" :subtitle="`${b.id_bloque} · ${dimensiones(b.alto_m, b.ancho_m, b.largo_m)}`">
        <template #actions>
          <AppButton variant="secondary" size="sm" @click="router.push('/bloques')">
            <ArrowLeft class="h-3.5 w-3.5" /> Volver
          </AppButton>
          <span v-if="refreshing" class="text-[11px] text-muted">Actualizando…</span>
          <AppButton variant="secondary" size="sm" :loading="loading" @click="cargar">
            <RefreshCw class="h-3.5 w-3.5" /> Actualizar
          </AppButton>
          <AppButton
            v-if="auth.can('precorte.previsualizar') && b.estado !== 'Procesado' && b.estado !== 'Anulado'"
            variant="primary"
            size="sm"
            @click="router.push(`/precorte/${b.id_bloque}`)"
          >
            <Scissors class="h-3.5 w-3.5" /> Planificar precorte
          </AppButton>
          <AppButton v-if="puedeCerrar" variant="primary" size="sm" @click="cerrarBloque(false)">
            <CheckCircle2 class="h-3.5 w-3.5" /> Cerrar bloque
          </AppButton>
          <AppButton v-if="puedeReabrir" variant="secondary" size="sm" @click="reabrir.open = true">
            <RotateCcw class="h-3.5 w-3.5" /> Reabrir
          </AppButton>
          <AppButton v-if="puedeAnular" variant="danger" size="sm" @click="anular.open = true">
            <Ban class="h-3.5 w-3.5" /> Anular
          </AppButton>
        </template>
      </PageHeader>

      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div class="card px-3 py-2">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Estado</p>
          <div class="mt-1"><EstadoBadge :estado="b.estado" /></div>
        </div>
        <div class="card px-3 py-2">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Densidad</p>
          <div class="mt-1"><DensidadChip :kg="b.densidad_kg_m3" :codigo="b.densidad_codigo" /></div>
        </div>
        <div class="card px-3 py-2">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Volumen total</p>
          <p class="num text-xl font-bold text-ink">{{ m3Num(saldo.volumen_total_m3) }} <span class="text-xs font-medium text-muted">m³</span></p>
        </div>
        <div class="card px-3 py-2">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Largo restante</p>
          <p class="num text-xl font-bold text-ink">{{ b.largo_restante_m.toFixed(2) }} <span class="text-xs font-medium text-muted">m</span></p>
        </div>
      </div>

      <section class="card card-pad mt-3">
        <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h3 class="section-title text-base">Balance volumetrico</h3>
          <p class="text-[11px] text-muted">
            Faltante <span class="num font-semibold" :class="Number(saldo.pct_faltante) > umbralPct ? 'text-bad' : 'text-ink'">{{ pct(saldo.pct_faltante, 2) }}</span>
            · umbral {{ pct(umbralPct, 2) }}
          </p>
        </div>
        <div class="flex h-5 w-full overflow-hidden rounded border border-line bg-canvas">
          <div
            v-for="s in segmentos"
            :key="s.key"
            :class="s.color"
            class="h-full transition-all"
            :style="{ width: `${s.width}%` }"
            :title="`${s.label}: ${m3(s.value)}`"
          ></div>
        </div>
        <div class="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3 lg:grid-cols-6">
          <div v-for="s in segmentos" :key="s.key" class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="h-2 w-2 rounded-sm" :class="s.color"></span>
              <span class="text-[10px] font-semibold uppercase tracking-wide text-muted">{{ s.label }}</span>
            </div>
            <p class="num text-sm font-semibold" :class="s.text">{{ m3Num(s.value) }} <span class="text-[10px] font-normal text-muted">m³</span></p>
          </div>
        </div>
      </section>

      <div class="mt-4 flex gap-1 border-b border-line">
        <button
          class="border-b-2 px-3 py-2 text-xs font-semibold"
          :class="tab === 'tacos' ? 'border-navy text-navy' : 'border-transparent text-muted hover:text-ink'"
          @click="tab = 'tacos'"
        >
          Tacos ({{ tacos.length }})
        </button>
        <button
          class="border-b-2 px-3 py-2 text-xs font-semibold"
          :class="tab === 'mermas' ? 'border-navy text-navy' : 'border-transparent text-muted hover:text-ink'"
          @click="tab = 'mermas'"
        >
          Mermas ({{ mermasRegistradas.length }})
        </button>
        <button
          v-if="auth.can('precorte.list')"
          class="border-b-2 px-3 py-2 text-xs font-semibold"
          :class="tab === 'precortes' ? 'border-navy text-navy' : 'border-transparent text-muted hover:text-ink'"
          @click="tab = 'precortes'"
        >
          Precortes ({{ precortes.length }})
        </button>
      </div>

      <!-- Tacos -->
      <section v-if="tab === 'tacos'" class="card mt-3 overflow-hidden">
        <div class="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
          <p class="text-[11px] text-muted">Estados: Disponible → Asignado → Cortado → Liquidado · Scrap es terminal</p>
          <AppButton v-if="auth.can('tacos.crear') && b.estado !== 'Procesado'" variant="secondary" size="sm" @click="crearTaco.open = true">
            <Plus class="h-3.5 w-3.5" /> Taco manual
          </AppButton>
        </div>
        <EmptyState v-if="!tacos.length" title="Sin tacos" message="Confirma un precorte o crea un taco manual." />
        <div v-else class="table-wrap">
          <table class="w-full border-collapse">
            <thead class="bg-canvas/60">
              <tr>
                <th class="th">Taco</th>
                <th class="th text-right">Sec.</th>
                <th class="th">Dimensiones</th>
                <th class="th text-right">Volumen</th>
                <th class="th text-right">Producido</th>
                <th class="th text-right">Merma</th>
                <th class="th text-right">Sobrante</th>
                <th class="th">Estado</th>
                <th class="th text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="t in tacos" :key="t.id_taco" class="row-hover">
                <td class="td font-mono text-xs font-semibold text-ink">{{ t.codigo_visible }}</td>
                <td class="td text-right num text-xs text-muted">{{ t.secuencia }}</td>
                <td class="td num text-xs">{{ t.largo_taco_m.toFixed(2) }} × {{ t.ancho_taco_m.toFixed(2) }} × {{ t.alto_taco_m.toFixed(2) }} m</td>
                <td class="td text-right num text-xs font-semibold">{{ m3Num(t.volumen_m3) }}</td>
                <td class="td text-right num text-xs text-emerald-700">{{ m3Num(t.volumen_producido_m3) }}</td>
                <td class="td text-right num text-xs text-amber-700">{{ m3Num(t.volumen_merma_m3) }}</td>
                <td class="td text-right num text-xs text-sky-700">{{ m3Num(t.volumen_sobrante_m3) }}</td>
                <td class="td"><EstadoBadge :estado="t.estado" /></td>
                <td class="td">
                  <div class="flex justify-end gap-1">
                    <button
                      v-if="t.id_orden_actual && auth.can('ordenes.get')"
                      class="btn btn-secondary btn-sm"
                      @click="router.push(`/sierra/${t.id_orden_actual}`)"
                    >
                      Orden
                    </button>
                    <button
                      v-if="auth.can('tacos.liquidar') && (t.estado === 'Disponible' || t.estado === 'Cortado')"
                      class="btn btn-secondary btn-sm"
                      @click="abrirAccionTaco('liquidar', t)"
                    >
                      Liquidar
                    </button>
                    <button
                      v-if="auth.can('tacos.descartar') && t.estado === 'Disponible'"
                      class="btn btn-ghost btn-sm text-bad"
                      @click="abrirAccionTaco('descartar', t)"
                    >
                      <Trash2 class="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- Mermas -->
      <div v-else-if="tab === 'mermas'" class="mt-3 grid gap-4 xl:grid-cols-[1fr_340px]">
        <section class="card overflow-hidden">
          <div class="flex items-center justify-between border-b border-line px-3 py-2">
            <h3 class="section-title text-base">Bitacora de pesajes</h3>
            <span class="text-[11px] text-muted">{{ kg(mermasRegistradas.reduce((a, m) => a + m.peso_kg, 0)) }} · {{ m3(mermasRegistradas.reduce((a, m) => a + m.merma_m3, 0)) }}</span>
          </div>
          <EmptyState v-if="!mermas.length" title="Sin mermas registradas" message="Registra un pesaje en el panel derecho." />
          <div v-else class="table-wrap">
            <table class="w-full border-collapse">
              <thead class="bg-canvas/60">
                <tr>
                  <th class="th">Fecha</th>
                  <th class="th">Categoria</th>
                  <th class="th">Origen</th>
                  <th class="th text-right">Peso</th>
                  <th class="th text-right">Volumen</th>
                  <th class="th">Estado</th>
                  <th class="th"></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="m in mermas" :key="m.id_merma" class="row-hover" :class="m.estado === 'ANULADA' ? 'opacity-50' : ''">
                  <td class="td num text-xs">
                    {{ fechaHora(m.fecha_hora) }}
                    <p class="text-[10px] text-muted">{{ m.id_usuario }}</p>
                  </td>
                  <td class="td text-xs">{{ m.categoria }}</td>
                  <td class="td text-[11px] text-muted">
                    <span v-if="m.taco_codigo_visible">{{ m.taco_codigo_visible }}</span>
                    <span v-else>Bloque</span>
                    <p v-if="m.orden_codigo" class="font-mono text-[10px]">{{ m.orden_codigo }}</p>
                  </td>
                  <td class="td text-right num text-xs">{{ m.peso_kg.toFixed(3) }} kg</td>
                  <td class="td text-right num text-xs font-semibold">{{ m.merma_m3.toFixed(3) }} m³</td>
                  <td class="td"><EstadoBadge :estado="m.estado" size="xs" /></td>
                  <td class="td text-right">
                    <button
                      v-if="m.estado === 'REGISTRADA' && auth.can('mermas.anular') && b.estado !== 'Procesado' && b.estado !== 'Anulado'"
                      class="btn btn-ghost btn-sm text-bad"
                      @click="mermaAnular.merma = m; mermaAnular.open = true"
                    >
                      Anular
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="mermasAnuladas.length" class="border-t border-line px-3 py-2 text-[10px] text-muted">
            {{ mermasAnuladas.length }} registros anulados no afectan el balance.
          </p>
        </section>

        <aside class="card card-pad h-fit">
          <MermaForm
            :id-bloque="b.id_bloque"
            :densidad="b.densidad_kg_m3"
            :disabled="!auth.can('mermas.crear') || b.estado === 'Procesado' || b.estado === 'Anulado'"
            @saved="cargar"
          />
        </aside>
      </div>

      <!-- Precortes -->
      <section v-else-if="tab === 'precortes'" class="card mt-3 overflow-hidden">
        <div class="flex items-center justify-between border-b border-line px-3 py-2">
          <h3 class="section-title text-base">Precortes del bloque</h3>
          <AppButton variant="secondary" size="sm" @click="router.push(`/precorte/${b.id_bloque}`)">
            <Scissors class="h-3.5 w-3.5" /> Nuevo plan
          </AppButton>
        </div>
        <EmptyState v-if="!precortes.length" title="Sin precortes" message="Genera un plan para crear tacos." />
        <div v-else class="table-wrap">
          <table class="w-full border-collapse">
            <thead class="bg-canvas/60">
              <tr>
                <th class="th">Precorte</th>
                <th class="th">Modo</th>
                <th class="th text-right">Largo asignado</th>
                <th class="th text-right">Tacos</th>
                <th class="th">Estado</th>
                <th class="th">Fecha</th>
                <th class="th text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in precortes" :key="p.id_precorte" class="row-hover">
                <td class="td font-mono text-xs font-semibold">{{ p.codigo || p.id_precorte }}</td>
                <td class="td text-xs">{{ p.modo }}</td>
                <td class="td text-right num text-xs">{{ p.largo_asignado_m.toFixed(3) }} m</td>
                <td class="td text-right num text-xs">{{ p.num_tacos }}</td>
                <td class="td"><EstadoBadge :estado="p.estado" size="xs" /></td>
                <td class="td num text-[11px] text-muted">{{ fechaHora(p.fecha) }}</td>
                <td class="td">
                  <div class="flex justify-end gap-1">
                    <button
                      v-if="p.estado === 'BORRADOR' && auth.can('precorte.confirmar')"
                      class="btn btn-primary btn-sm"
                      @click="abrirPrecorte('confirmar', p)"
                    >
                      Confirmar
                    </button>
                    <button
                      v-if="p.estado === 'BORRADOR' && auth.can('precorte.anular')"
                      class="btn btn-ghost btn-sm text-bad"
                      @click="abrirPrecorte('anular', p)"
                    >
                      Anular
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>

    <ConfirmDialog
      :open="accionTaco.open"
      :title="accionTaco.tipo === 'liquidar' ? 'Liquidar taco' : 'Descartar taco'"
      :message="accionTaco.message"
      :confirm-label="accionTaco.tipo === 'liquidar' ? 'Liquidar' : 'Marcar Scrap'"
      :tone="accionTaco.tipo === 'descartar' ? 'danger' : 'primary'"
      :busy="accionTaco.busy"
      require-motivo
      @close="accionTaco.open = false"
      @confirm="ejecutarAccionTaco"
    />

    <AppModal :open="crearTaco.open" title="Crear taco manual" subtitle="Corte transversal sin plan de precorte" size="sm" @close="crearTaco.open = false">
      <div class="space-y-3">
        <div>
          <label class="label" for="taco-cant">Cantidad de tacos</label>
          <input id="taco-cant" v-model.number="crearTaco.cantidad" type="number" min="1" max="200" class="input num" />
        </div>
        <div>
          <label class="label" for="taco-esp">Espesor de corte (m)</label>
          <input id="taco-esp" v-model="crearTaco.espesor" type="number" step="0.001" min="0.001" class="input num" placeholder="1.000" />
          <p class="mt-1 text-[10px] text-muted">El largo y alto del taco se toman del bloque: {{ b?.ancho_m?.toFixed(2) }} × {{ b?.alto_m?.toFixed(2) }} m.</p>
        </div>
        <p v-if="crearTaco.error" class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{{ crearTaco.error }}</p>
      </div>
      <template #footer>
        <div class="flex justify-end gap-2">
          <AppButton variant="secondary" @click="crearTaco.open = false">Cancelar</AppButton>
          <AppButton variant="primary" :loading="crearTaco.busy" @click="crearTacoManual">Crear taco</AppButton>
        </div>
      </template>
    </AppModal>

    <AppModal :open="cierre.open" title="Faltante superior al umbral" size="md" @close="cierre.open = false">
      <div v-if="cierre.info" class="space-y-3">
        <p class="text-sm text-ink-soft">
          El cierre estricto detecto un faltante inexplicado mayor al umbral permitido. Puedes revisar los pesajes o autorizar el cierre con faltante.
        </p>
        <div class="grid grid-cols-3 gap-2 text-center">
          <div class="rounded border border-line bg-canvas p-2">
            <p class="text-[10px] uppercase text-muted">Faltante</p>
            <p class="num text-lg font-bold text-bad">{{ m3Num(cierre.info.balance?.faltante_m3) }}</p>
            <p class="text-[9px] text-muted">m³</p>
          </div>
          <div class="rounded border border-line bg-canvas p-2">
            <p class="text-[10px] uppercase text-muted">% del bloque</p>
            <p class="num text-lg font-bold text-bad">{{ pct(cierre.info.balance?.pct_faltante, 2) }}</p>
          </div>
          <div class="rounded border border-line bg-canvas p-2">
            <p class="text-[10px] uppercase text-muted">Umbral</p>
            <p class="num text-lg font-bold text-ink">{{ pct(cierre.info.umbral_pct, 2) }}</p>
          </div>
        </div>
        <p class="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Al autorizar, el bloque quedara Procesado con una alerta de faltante registrada en el balance.
        </p>
      </div>
      <template #footer>
        <div class="flex justify-end gap-2">
          <AppButton variant="secondary" @click="cierre.open = false">Revisar pesajes</AppButton>
          <AppButton variant="danger" :loading="cierre.busy" @click="cerrarBloque(true)">Cerrar con faltante</AppButton>
        </div>
      </template>
    </AppModal>

    <ConfirmDialog
      :open="reabrir.open"
      title="Reabrir bloque"
      message="La reapertura es exclusiva de ADMIN y solo aplica a bloques Procesados. El bloque volvera a En proceso o Ingresado segun sus tacos."
      confirm-label="Reabrir"
      :busy="reabrir.busy"
      require-motivo
      @close="reabrir.open = false"
      @confirm="reabrirBloque"
    />

    <ConfirmDialog
      :open="anular.open"
      title="Anular bloque"
      message="El bloque quedara fuera de operacion. No se puede anular si tiene tacos abiertos o ya esta procesado."
      confirm-label="Anular bloque"
      tone="danger"
      :busy="anular.busy"
      require-motivo
      @close="anular.open = false"
      @confirm="anularBloque"
    />

    <ConfirmDialog
      :open="mermaAnular.open"
      title="Anular merma"
      :message="mermaAnular.merma ? `Se anulara el pesaje de ${mermaAnular.merma.peso_kg.toFixed(3)} kg (${mermaAnular.merma.merma_m3.toFixed(3)} m³).` : ''"
      confirm-label="Anular merma"
      tone="danger"
      :busy="mermaAnular.busy"
      require-motivo
      @close="mermaAnular.open = false"
      @confirm="anularMerma"
    />

    <ConfirmDialog
      :open="precorteAccion.open"
      :title="precorteAccion.tipo === 'confirmar' ? 'Confirmar precorte' : 'Anular precorte'"
      :message="precorteAccion.tipo === 'confirmar'
        ? 'Se generaran los tacos del plan y el bloque pasara a En proceso. Esta accion no se puede deshacer.'
        : 'El precorte en borrador se anulara y liberara el largo reservado.'"
      :confirm-label="precorteAccion.tipo === 'confirmar' ? 'Confirmar y generar tacos' : 'Anular precorte'"
      :tone="precorteAccion.tipo === 'anular' ? 'danger' : 'primary'"
      :require-motivo="precorteAccion.tipo === 'anular'"
      :busy="precorteAccion.busy"
      @close="precorteAccion.open = false"
      @confirm="ejecutarPrecorte"
    />
  </AppShell>
</template>
