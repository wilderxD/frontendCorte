<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  AlertTriangle,
  ArrowRight,
  Download,
  Layers,
  Package,
  Plus,
  Recycle,
  RefreshCw,
  Search,
  Target
} from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import StatCard from '../components/ui/StatCard.vue';
import EstadoBadge from '../components/ui/EstadoBadge.vue';
import DensidadChip from '../components/ui/DensidadChip.vue';
import ProgressBar from '../components/ui/ProgressBar.vue';
import PaginationBar from '../components/ui/PaginationBar.vue';
import AppButton from '../components/ui/AppButton.vue';
import BloqueFormModal from '../components/ui/BloqueFormModal.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import AppSpinner from '../components/ui/AppSpinner.vue';
import FreshnessChip from '../components/ui/FreshnessChip.vue';
import { api } from '../api/actions';
import { mensajeDeError } from '../api/errors';
import { useAuthStore } from '../stores/auth';
import { useCatalogoStore } from '../stores/catalogo';
import { useUiStore } from '../stores/ui';
import { dimensiones, fecha, fechaHora, kg, m3, m3Num, pct, unidades } from '../utils/format';
import { downloadCsv } from '../utils/csv';
import { useQuery } from '../composables/useQuery';
import { useAutoRefresh } from '../composables/useAutoRefresh';

const auth = useAuthStore();
const catalogo = useCatalogoStore();
const ui = useUiStore();
const router = useRouter();

const modalBloque = ref(false);

const filtros = reactive({
  estado: '',
  densidad_kg_m3: '',
  texto: '',
  con_restante: false,
  limit: 8,
  offset: 0
});

let searchTimer = null;

function construirPayload() {
  const payload = {
    limit: filtros.limit,
    offset: filtros.offset,
    con_restante: filtros.con_restante
  };
  if (filtros.estado) payload.estado = filtros.estado;
  if (filtros.densidad_kg_m3) payload.densidad_kg_m3 = Number(filtros.densidad_kg_m3);
  if (filtros.texto.trim()) payload.texto = filtros.texto.trim();
  return payload;
}

const consultaDash = useQuery({
  key: ['dashboard.get', { dias: 7 }],
  fetcher: () => api.dashboard.get({ dias: 7 }),
  maxAge: 60000
});

const consultaLista = useQuery({
  key: () => ['bloques.list', construirPayload()],
  fetcher: () => api.bloques.list(construirPayload()),
  maxAge: 60000
});

const dash = consultaDash.data;
const lista = computed(() => consultaLista.data.value || { items: [], total: 0, resumen: {} });
const loading = consultaDash.loading;
const loadingLista = consultaLista.loading;
const refreshing = computed(() => (
  consultaDash.refreshing.value || consultaLista.refreshing.value
));
const actualizadoEn = computed(() => Math.max(
  consultaDash.actualizadoEn.value || 0,
  consultaLista.actualizadoEn.value || 0
));
const errorLista = computed(() => (
  consultaLista.error.value ? mensajeDeError(consultaLista.error.value) : ''
));

const estados = computed(() => catalogo.estadosBloque.filter((e) => e !== 'Anulado'));

const cobertura = computed(() => {
  const p = dash.value?.pedidos;
  if (!p || !p.piezas_requeridas) return 0;
  return (p.piezas_producidas / p.piezas_requeridas) * 100;
});

const mermaPct = computed(() => {
  const b = dash.value?.bloques;
  if (!b || !b.volumen_total_m3) return 0;
  return (b.volumen_merma_m3 / b.volumen_total_m3) * 100;
});

const demanda = computed(() => {
  const data = dash.value?.pedidos?.por_densidad || {};
  return Object.keys(data)
    .filter((k) => k !== 'SIN_DENSIDAD')
    .map((k) => ({ kg: Number(k), ...data[k] }))
    .sort((a, b) => a.kg - b.kg);
});

const alertas = computed(() => dash.value?.alertas || {});
const ultimaImport = computed(() => dash.value?.importaciones?.ultima || null);

async function cargarDashboard() {
  await consultaDash.refrescar();
}

async function cargarLista() {
  await consultaLista.refrescar();
}

async function cargar() {
  await Promise.all([cargarDashboard(), cargarLista()]);
}

onMounted(async () => {
  await catalogo.load().catch(() => {});
});

useAutoRefresh({
  areas: ['bloques', 'pedidos', 'ordenes', 'mermas'],
  cada: 30000,
  alCambiar: () => cargar(),
  pausar: () => modalBloque.value
});

function setEstado(e) {
  filtros.estado = filtros.estado === e ? '' : e;
  filtros.offset = 0;
  cargarLista();
}

function setDensidad(d) {
  filtros.densidad_kg_m3 = String(filtros.densidad_kg_m3) === String(d) ? '' : d;
  filtros.offset = 0;
  cargarLista();
}

function onBuscar() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    filtros.offset = 0;
    cargarLista();
  }, 320);
}

function setRestante() {
  filtros.offset = 0;
  cargarLista();
}

function setOffset(offset) {
  filtros.offset = offset;
  cargarLista();
}

function verBloque(b) {
  router.push(`/bloques/${b.id_bloque}`);
}

function exportar() {
  const rows = lista.value.items.map((b) => [
    b.codigo_lote,
    b.id_bloque,
    b.densidad_kg_m3,
    b.alto_m,
    b.ancho_m,
    b.largo_m,
    m3Num(b.volumen_total_m3),
    b.largo_restante_m.toFixed(3),
    b.estado,
    m3Num(b.volumen_merma_m3),
    b.pct_faltante.toFixed(2)
  ]);
  downloadCsv(
    `bloques_${new Date().toISOString().slice(0, 10)}.csv`,
    ['Lote', 'ID', 'Densidad kg/m3', 'Alto m', 'Ancho m', 'Largo m', 'Volumen m3', 'Largo restante m', 'Estado', 'Merma m3', '% faltante'],
    rows
  );
}
</script>

<template>
  <AppShell>
    <PageHeader title="Panel de control e inventario" subtitle="Estado volumetrico de bloques, tacos y pedidos">
      <template #actions>
        <FreshnessChip :ts="actualizadoEn" :refreshing="refreshing" />
        <AppButton variant="secondary" size="sm" :loading="loading" @click="cargar()">
          <RefreshCw class="h-3.5 w-3.5" /> Actualizar
        </AppButton>
        <AppButton variant="secondary" size="sm" @click="exportar">
          <Download class="h-3.5 w-3.5" /> Exportar
        </AppButton>
        <AppButton v-if="auth.can('bloques.crear')" variant="primary" size="sm" @click="modalBloque = true">
          <Plus class="h-3.5 w-3.5" /> Ingresar bloque
        </AppButton>
      </template>
    </PageHeader>

    <AppSpinner v-if="loading && !dash" :loading="true" />
    <template v-else-if="dash">
      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Volumen libre"
          :value="m3Num(dash.bloques.volumen_libre_m3)"
          unit="m³"
          tone="navy"
          :hint="`${dash.bloques.total} bloques · ${dash.bloques.cerrables} cerrables`"
        >
          <ProgressBar class="mt-2" :value="dash.bloques.volumen_total_m3 ? (dash.bloques.volumen_libre_m3 / dash.bloques.volumen_total_m3) * 100 : 0" tone="steel" />
        </StatCard>

        <StatCard
          label="Tacos disponibles"
          :value="unidades(dash.tacos?.por_estado?.Disponible?.cantidad || 0)"
          unit="tacos"
          :hint="`${m3(dash.tacos?.volumen_disponible_m3 || 0)} listos para asignar`"
        >
          <div class="mt-2 flex flex-wrap gap-1">
            <span
              v-for="(v, k) in dash.tacos?.por_estado || {}"
              v-show="v.cantidad"
              :key="k"
              class="chip border-line bg-canvas px-1.5 py-0.5 text-[10px] text-muted"
            >
              {{ k }}: <span class="num">{{ v.cantidad }}</span>
            </span>
          </div>
        </StatCard>

        <StatCard
          label="Cobertura de pedidos"
          :value="cobertura.toFixed(1)"
          unit="%"
          tone="ok"
          :hint="`${unidades(dash.pedidos.piezas_producidas)} de ${unidades(dash.pedidos.piezas_requeridas)} piezas`"
        >
          <ProgressBar class="mt-2" :value="cobertura" tone="ok" />
        </StatCard>

        <StatCard
          label="Merma acumulada"
          :value="mermaPct.toFixed(2)"
          unit="%"
          :tone="mermaPct > 8 ? 'bad' : mermaPct > 3 ? 'warn' : 'ok'"
          :hint="`${kg(dash.mermas.peso_kg)} pesados · ${dash.mermas.registradas} registros`"
        >
          <ProgressBar
            class="mt-2"
            :value="dash.bloques.volumen_total_m3 ? (dash.bloques.volumen_merma_m3 / dash.bloques.volumen_total_m3) * 100 : 0"
            :tone="mermaPct > 8 ? 'bad' : mermaPct > 3 ? 'warn' : 'ok'"
          />
        </StatCard>
      </div>

      <div class="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <button class="card flex items-center gap-3 px-3 py-2.5 text-left hover:border-amber-300" @click="router.push('/balance?solo_con_faltante=1')">
          <AlertTriangle class="h-4 w-4 shrink-0 text-amber-500" />
          <span class="min-w-0 flex-1">
            <span class="block text-[10px] font-semibold uppercase tracking-wide text-muted">Bloques con faltante</span>
            <span class="num text-sm font-semibold text-ink">{{ alertas.bloques_con_faltante || 0 }}</span>
          </span>
          <ArrowRight class="h-3.5 w-3.5 text-muted" />
        </button>
        <button class="card flex items-center gap-3 px-3 py-2.5 text-left hover:border-sky-300" @click="auth.can('ordenes.cola') && router.push('/terminal')">
          <Package class="h-4 w-4 shrink-0 text-sky-500" />
          <span class="min-w-0 flex-1">
            <span class="block text-[10px] font-semibold uppercase tracking-wide text-muted">Ordenes en cola</span>
            <span class="num text-sm font-semibold text-ink">{{ alertas.ordenes_cola || 0 }}</span>
          </span>
          <ArrowRight class="h-3.5 w-3.5 text-muted" />
        </button>
        <button class="card flex items-center gap-3 px-3 py-2.5 text-left hover:border-indigo-300" @click="auth.can('precorte.previsualizar') && router.push('/planificador')">
          <Layers class="h-4 w-4 shrink-0 text-indigo-500" />
          <span class="min-w-0 flex-1">
            <span class="block text-[10px] font-semibold uppercase tracking-wide text-muted">Precortes en borrador</span>
            <span class="num text-sm font-semibold text-ink">{{ alertas.precortes_borrador || 0 }}</span>
          </span>
          <ArrowRight class="h-3.5 w-3.5 text-muted" />
        </button>
        <button class="card flex items-center gap-3 px-3 py-2.5 text-left hover:border-red-300" @click="router.push('/pedidos')">
          <Target class="h-4 w-4 shrink-0 text-red-500" />
          <span class="min-w-0 flex-1">
            <span class="block text-[10px] font-semibold uppercase tracking-wide text-muted">Pedidos atrasados</span>
            <span class="num text-sm font-semibold text-ink">{{ alertas.pedidos_atrasados || 0 }}</span>
          </span>
          <ArrowRight class="h-3.5 w-3.5 text-muted" />
        </button>
      </div>

      <div class="mt-4 grid gap-4 xl:grid-cols-[1fr_320px]">
        <section class="card overflow-hidden">
          <div class="border-b border-line p-3">
            <div class="flex flex-wrap items-center gap-2">
              <div class="relative min-w-[180px] flex-1">
                <Search class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                <input
                  v-model="filtros.texto"
                  class="input h-9 pl-8 text-xs"
                  placeholder="Buscar lote, ID o proveedor..."
                  @input="onBuscar"
                />
              </div>
              <label class="flex items-center gap-1.5 text-xs text-ink-soft">
                <input v-model="filtros.con_restante" type="checkbox" class="h-4 w-4 rounded border-line text-navy" @change="setRestante" />
                Solo con restante
              </label>
            </div>

            <div class="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                class="chip"
                :class="!filtros.estado ? 'border-navy bg-navy text-white' : 'border-line bg-white text-muted hover:border-line-strong'"
                @click="setEstado('')"
              >
                Todos <span class="num">{{ dash.bloques.total }}</span>
              </button>
              <button
                v-for="e in estados"
                :key="e"
                class="chip"
                :class="filtros.estado === e ? 'border-navy bg-navy text-white' : 'border-line bg-white text-muted hover:border-line-strong'"
                @click="setEstado(e)"
              >
                {{ e }} <span class="num">{{ dash.bloques.por_estado?.[e] || 0 }}</span>
              </button>
            </div>

            <div class="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span class="text-[10px] font-semibold uppercase tracking-wide text-muted">Densidad</span>
              <button
                class="chip px-2 py-0.5 text-[10px]"
                :class="!filtros.densidad_kg_m3 ? 'border-navy bg-navy text-white' : 'border-line bg-white text-muted'"
                @click="setDensidad('')"
              >
                Todas
              </button>
              <button
                v-for="d in catalogo.densidades"
                :key="d.codigo"
                class="chip px-2 py-0.5 font-mono text-[10px]"
                :class="String(filtros.densidad_kg_m3) === String(d.kg_m3) ? 'border-navy bg-navy text-white' : 'border-line bg-white text-ink-soft'"
                @click="setDensidad(d.kg_m3)"
              >
                {{ d.codigo }}
              </button>
            </div>
          </div>

          <AppSpinner v-if="loadingLista && !lista.items.length" :loading="true" />
          <AppSpinner v-else-if="errorLista && !lista.items.length" :error="errorLista" @retry="cargarLista" />
          <EmptyState
            v-else-if="!lista.items.length"
            title="Sin bloques con esos filtros"
            message="Ajusta los filtros o ingresa un bloque nuevo."
          />
          <div v-else class="table-wrap">
            <table class="w-full border-collapse">
              <thead class="bg-canvas/60">
                <tr>
                  <th class="th">Lote / ID</th>
                  <th class="th">Densidad</th>
                  <th class="th">Dimensiones</th>
                  <th class="th text-right">Volumen</th>
                  <th class="th">Largo restante</th>
                  <th class="th">Estado</th>
                  <th class="th text-right">Faltante</th>
                  <th class="th"></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="b in lista.items" :key="b.id_bloque" class="row-hover cursor-pointer" @click="verBloque(b)">
                  <td class="td">
                    <p class="font-mono text-xs font-semibold text-ink">#{{ b.codigo_lote || 'SIN-LOTE' }}</p>
                    <p class="text-[10px] text-muted">{{ b.id_bloque }} · {{ fecha(b.fecha_ingreso) }}</p>
                  </td>
                  <td class="td"><DensidadChip :kg="b.densidad_kg_m3" :codigo="b.densidad_codigo" compact /></td>
                  <td class="td num text-xs text-ink-soft">{{ dimensiones(b.alto_m, b.ancho_m, b.largo_m) }}</td>
                  <td class="td text-right">
                    <span class="num text-sm font-semibold">{{ m3Num(b.volumen_total_m3) }}</span>
                    <span class="ml-0.5 text-[10px] text-muted">m³</span>
                  </td>
                  <td class="td min-w-[130px]">
                    <div class="flex items-center justify-between gap-1">
                      <span class="num text-xs">{{ b.largo_restante_m.toFixed(2) }} m</span>
                      <span class="text-[10px] text-muted">/ {{ b.largo_m.toFixed(1) }}</span>
                    </div>
                    <ProgressBar class="mt-1" :value="b.largo_m ? (b.largo_restante_m / b.largo_m) * 100 : 0" tone="steel" />
                  </td>
                  <td class="td"><EstadoBadge :estado="b.estado" /></td>
                  <td class="td text-right">
                    <span class="num text-xs" :class="b.pct_faltante > 3 ? 'font-semibold text-bad' : 'text-muted'">
                      {{ pct(b.pct_faltante, 2) }}
                    </span>
                    <p class="text-[10px] text-muted">{{ m3(b.faltante_m3, 3) }}</p>
                  </td>
                  <td class="td text-right">
                    <ArrowRight class="ml-auto h-4 w-4 text-muted" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <PaginationBar
            v-if="lista.total > lista.limit"
            :total="lista.total"
            :limit="lista.limit"
            :offset="lista.offset"
            @update:offset="setOffset"
          />
        </section>

        <aside class="space-y-4">
          <section class="card card-pad">
            <div class="mb-2 flex items-center justify-between">
              <h3 class="section-title text-base">Demanda por densidad</h3>
              <button class="text-[11px] font-medium text-navy hover:underline" @click="router.push('/pedidos')">Ver todo</button>
            </div>
            <p class="mb-3 text-[11px] text-muted">{{ dash.pedidos.pendientes }} lineas pendientes · {{ m3(dash.pedidos.volumen_requerido_m3) }} requeridos</p>
            <div v-if="demanda.length" class="space-y-3">
              <div v-for="d in demanda" :key="d.kg">
                <div class="flex items-center justify-between gap-2">
                  <DensidadChip :kg="d.kg" compact />
                  <span class="num text-[11px] text-muted">{{ unidades(d.producidas) }} / {{ unidades(d.requeridas) }}</span>
                </div>
                <ProgressBar
                  class="mt-1"
                  :value="d.requeridas ? (d.producidas / d.requeridas) * 100 : 0"
                  :tone="d.saldo > 0 ? 'warn' : 'ok'"
                />
                <p class="mt-0.5 text-[10px] text-muted">Saldo: <span class="num text-ink-soft">{{ unidades(d.saldo) }}</span> pzas · {{ d.lineas }} lineas</p>
              </div>
            </div>
            <EmptyState v-else title="Sin pedidos pendientes" message="Importa el reporte de pedidos para activar la demanda." />
          </section>

          <section class="card card-pad">
            <div class="mb-2 flex items-center justify-between">
              <h3 class="section-title text-base">Ultima importacion</h3>
              <Recycle class="h-4 w-4 text-muted" />
            </div>
            <div v-if="ultimaImport">
              <p class="truncate font-mono text-xs text-ink">{{ ultimaImport.archivo }}</p>
              <p class="mt-0.5 text-[11px] text-muted">{{ fechaHora(ultimaImport.fecha) }} · {{ ultimaImport.modo }}</p>
              <div class="mt-2 grid grid-cols-3 gap-2 text-center">
                <div class="rounded border border-line bg-canvas px-1 py-1.5">
                  <p class="num text-sm font-semibold text-ink">{{ ultimaImport.filas_leidas }}</p>
                  <p class="text-[9px] uppercase text-muted">leidas</p>
                </div>
                <div class="rounded border border-line bg-canvas px-1 py-1.5">
                  <p class="num text-sm font-semibold text-emerald-700">{{ ultimaImport.filas_importadas }}</p>
                  <p class="text-[9px] uppercase text-muted">importadas</p>
                </div>
                <div class="rounded border border-line bg-canvas px-1 py-1.5">
                  <p class="num text-sm font-semibold" :class="ultimaImport.filas_error ? 'text-bad' : 'text-muted'">{{ ultimaImport.filas_error }}</p>
                  <p class="text-[9px] uppercase text-muted">errores</p>
                </div>
              </div>
              <AppButton v-if="auth.can('pedidos.importar')" variant="secondary" size="sm" block class="mt-3" @click="router.push('/importar')">
                Importar pedidos
              </AppButton>
            </div>
            <EmptyState v-else title="Sin importaciones" message="Aun no se ha cargado el reporte del ERP." />
          </section>
        </aside>
      </div>
    </template>

    <BloqueFormModal :open="modalBloque" @close="modalBloque = false" @created="cargar(true)" />
  </AppShell>
</template>
