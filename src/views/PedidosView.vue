<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  ArrowRight,
  ChevronRight,
  FileSpreadsheet,
  History,
  List,
  RefreshCw,
  Ruler,
  Search,
  Upload,
  Users,
  Wand2
} from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import DensidadChip from '../components/ui/DensidadChip.vue';
import EstadoBadge from '../components/ui/EstadoBadge.vue';
import EstadoErpBadge from '../components/ui/EstadoErpBadge.vue';
import PaginationBar from '../components/ui/PaginationBar.vue';
import AppButton from '../components/ui/AppButton.vue';
import AsignarOrdenModal from '../components/ui/AsignarOrdenModal.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import AppSpinner from '../components/ui/AppSpinner.vue';
import EstadosErpChecklist from '../components/pedidos/EstadosErpChecklist.vue';
import SincronizarSheetModal from '../components/pedidos/SincronizarSheetModal.vue';
import HistorialPedidoModal from '../components/pedidos/HistorialPedidoModal.vue';
import GrupoPedidos from '../components/pedidos/GrupoPedidos.vue';
import PlanProduccionModal from '../components/ui/PlanProduccionModal.vue';
import PlanMedidaModal from '../components/pedidos/PlanMedidaModal.vue';
import PlanClienteModal from '../components/pedidos/PlanClienteModal.vue';
import { api } from '../api/actions';
import { mensajeDeError } from '../api/errors';
import { useAuthStore } from '../stores/auth';
import { useCatalogoStore } from '../stores/catalogo';
import { useUiStore } from '../stores/ui';
import { fecha, medidaPieza, m3Num, numeroPedido, unidades } from '../utils/format';
import { useQuery } from '../composables/useQuery';
import { useFiltrosUrl } from '../composables/useFiltrosUrl';

const auth = useAuthStore();
const catalogo = useCatalogoStore();
const ui = useUiStore();
const router = useRouter();

const ESTADOS_ERP_KEY = 'ec.pedidosEstadosErp';
const ESTADOS_ERP = [
  'AUTORIZADO',
  'DESPACHO PARCIAL',
  'DESPACHO TOTAL',
  'SIN AUTORIZAR',
  'OBSERVADO',
  'REPROGRAMAR',
  'SIN_ESTADO'
];
const ESTADOS_DEFAULT = ESTADOS_ERP.filter((e) => e !== 'DESPACHO TOTAL');
const VISTAS = [
  { id: 'lista', label: 'Lista', icon: List },
  { id: 'cliente', label: 'Por cliente', icon: Users },
  { id: 'medida', label: 'Por medida', icon: Ruler }
];

function leerEstados() {
  try {
    const raw = localStorage.getItem(ESTADOS_ERP_KEY);
    if (raw === null) return ESTADOS_DEFAULT.slice();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : ESTADOS_DEFAULT.slice();
  } catch (e) {
    return ESTADOS_DEFAULT.slice();
  }
}

const asignar = reactive({ open: false, idLinea: '', densidad: 0 });
const planModal = reactive({ open: false, idLinea: '' });
const planMedida = reactive({ open: false, grupo: null });
const planCliente = reactive({ open: false, objetivo: null });
const recarga = ref(0);
const syncOpen = ref(false);
const historial = reactive({ open: false, idLinea: '', pedido: null });

const filtros = reactive({
  texto: '',
  densidad_kg_m3: '',
  tipo_pieza: '',
  solo_pendientes: true,
  estadosErp: leerEstados(),
  vista: 'lista',
  grupo: '',
  pedido: '',
  limit: 30,
  offset: 0
});

let timer = null;
let countsErpCache = {};

const resumen = computed(() => lista.value.resumen || {});
const estadosCounts = computed(() => resumen.value.por_estado_erp || {});

function construirFiltros() {
  const payload = {
    solo_pendientes: filtros.solo_pendientes
  };
  if (filtros.texto.trim()) payload.texto = filtros.texto.trim();
  if (filtros.densidad_kg_m3) payload.densidad_kg_m3 = Number(filtros.densidad_kg_m3);
  if (filtros.tipo_pieza) payload.tipo_pieza = filtros.tipo_pieza;

  const seleccion = filtros.estadosErp.map((e) => String(e).toUpperCase());
  const todos = ESTADOS_ERP.every((e) => seleccion.includes(e)) &&
    Object.keys(countsErpCache).every((e) => seleccion.includes(e));

  if (seleccion.length && !todos) payload.estados_erp = seleccion;
  return payload;
}

function construirPayload() {
  const agrupado = filtros.vista !== 'lista';
  return {
    ...construirFiltros(),
    limit: agrupado ? 1 : filtros.limit,
    offset: agrupado ? 0 : filtros.offset
  };
}

const payloadBase = computed(() => (
  filtros.estadosErp.length ? construirFiltros() : null
));

const gruposCliente = computed(() => resumen.value.por_cliente || []);
const gruposMedida = computed(() => resumen.value.por_medida || []);
const gruposPedido = computed(() => resumen.value.por_pedido || []);

function claveCliente(grupo) {
  return grupo.cliente || '__SIN_CLIENTE__';
}

function pedidosDeCliente(grupo) {
  const clave = String(grupo?.cliente || '');
  return gruposPedido.value.filter((p) => String(p.cliente || '') === clave);
}

function toggleGrupo(key) {
  const abrir = filtros.grupo !== key;
  filtros.grupo = abrir ? key : '';
  if (!abrir) filtros.pedido = '';
}

function togglePedido(id) {
  const clave = String(id || '');
  filtros.pedido = filtros.pedido === clave ? '' : clave;
}

function verPedido(p) {
  filtros.vista = 'cliente';
  filtros.grupo = claveCliente({ cliente: p.cliente || '' });
  filtros.pedido = String(p.id_pedido || 'SIN_PEDIDO');
  filtros.offset = 0;
  cargar();
}

function cambiarVista(vista) {
  if (filtros.vista === vista) return;
  filtros.vista = vista;
  filtros.offset = 0;
  filtros.grupo = '';
  filtros.pedido = '';
  cargar();
}

function mapearRespuesta(data) {
  countsErpCache = (data && data.resumen && data.resumen.por_estado_erp) || {};
  const seleccion = filtros.estadosErp.map((e) => String(e).toUpperCase());
  if (seleccion.length) return data;

  return {
    items: [],
    total: 0,
    limit: data.limit,
    offset: data.offset,
    resumen: {
      ...data.resumen,
      total: 0,
      piezas_requeridas: 0,
      piezas_producidas: 0,
      saldo_pendiente: 0,
      volumen_requerido_m3: 0
    }
  };
}

const consulta = useQuery({
  key: () => ['pedidos.list', construirPayload()],
  fetcher: async () => {
    const data = await api.pedidos.list(construirPayload());
    return mapearRespuesta(data);
  },
  maxAge: 120000
});

const lista = computed(() => consulta.data.value || {
  items: [],
  total: 0,
  limit: filtros.limit,
  offset: filtros.offset,
  resumen: {}
});

const loading = computed(() => consulta.loading.value && !consulta.data.value);
const refreshing = consulta.refreshing;
const error = computed(() => (consulta.error.value ? mensajeDeError(consulta.error.value) : ''));
const cargar = consulta.refrescar;

useFiltrosUrl(
  filtros,
  {
    texto: 'string',
    densidad_kg_m3: 'string',
    tipo_pieza: 'string',
    solo_pendientes: 'bool',
    vista: 'string',
    grupo: 'string',
    pedido: 'string',
    offset: 'number'
  },
  {
    defaults: {
      texto: '',
      densidad_kg_m3: '',
      tipo_pieza: '',
      solo_pendientes: true,
      vista: 'lista',
      grupo: '',
      pedido: '',
      offset: 0
    },
    alCambiar: () => cargar()
  }
);

if (!VISTAS.some((v) => v.id === filtros.vista)) filtros.vista = 'lista';

watch(
  () => [resumen.value.por_pedido, filtros.vista, filtros.grupo, filtros.pedido],
  () => {
    if (filtros.vista !== 'cliente' || !filtros.grupo) {
      if (filtros.pedido) filtros.pedido = '';
      return;
    }
    if (!filtros.pedido) return;
    const pedidos = pedidosDeCliente({ cliente: filtros.grupo === '__SIN_CLIENTE__' ? '' : filtros.grupo });
    if (!Array.isArray(resumen.value.por_pedido) || !pedidos.length) return;
    if (!pedidos.some((p) => String(p.id_pedido) === String(filtros.pedido))) {
      filtros.pedido = '';
    }
  }
);

onMounted(async () => {
  await catalogo.load().catch(() => {});
});

function buscar() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    filtros.offset = 0;
    filtros.grupo = '';
    filtros.pedido = '';
    cargar();
  }, 320);
}

function setDensidad(d) {
  filtros.densidad_kg_m3 = String(filtros.densidad_kg_m3) === String(d) ? '' : d;
  filtros.offset = 0;
  filtros.grupo = '';
  filtros.pedido = '';
  cargar();
}

function setOffset(offset) {
  filtros.offset = offset;
  cargar();
}

function alCambiarEstados(estados) {
  filtros.estadosErp = estados;
  localStorage.setItem(ESTADOS_ERP_KEY, JSON.stringify(estados));
  filtros.offset = 0;
  filtros.grupo = '';
  filtros.pedido = '';
  cargar();
}

function abrirAsignacion(p) {
  asignar.idLinea = p.id_linea;
  asignar.densidad = Number(p.densidad_kg_m3) || 0;
  asignar.open = true;
}

function abrirPlan(p) {
  planModal.idLinea = p.id_linea;
  planModal.open = true;
}

function alCrearLote(data) {
  const creadas = data?.creadas?.length || 0;
  const exceso = Number(data?.exceso_total || 0);
  ui.success(
    exceso > 0
      ? `${creadas} ordenes creadas. Exceso sobre el saldo: ${exceso} unidades.`
      : `${creadas} ordenes creadas.`
  );
  planModal.open = false;
  cargar();
  recarga.value += 1;
}

function abrirPlanMedida(grupo) {
  planMedida.grupo = grupo;
  planMedida.open = true;
}

function alCrearGrupo(data) {
  if (data && data.precorte) {
    cargar();
    recarga.value += 1;
    return;
  }
  planMedida.open = false;
  planMedida.grupo = null;
  cargar();
  recarga.value += 1;
}

function abrirPlanCliente(grupo) {
  planCliente.objetivo = {
    tipo: 'cliente',
    cliente: grupo.cliente || '__SIN_CLIENTE__',
    id_pedido: '',
    etiqueta: grupo.etiqueta || 'Sin cliente'
  };
  planCliente.open = true;
}

function abrirPlanPedido(evt) {
  const p = evt?.pedido || {};
  const cliente = evt?.cliente || '';
  planCliente.objetivo = {
    tipo: 'pedido',
    cliente: cliente || '__SIN_CLIENTE__',
    id_pedido: p.id_pedido && p.id_pedido !== 'SIN_PEDIDO' ? String(p.id_pedido) : '',
    etiqueta: p.etiqueta || p.id_pedido || 'Sin pedido'
  };
  planCliente.open = true;
}

function alCrearCliente(data) {
  if (data && data.precorte) {
    cargar();
    recarga.value += 1;
    return;
  }
  planCliente.open = false;
  planCliente.objetivo = null;
  cargar();
  recarga.value += 1;
}

function abrirHistorial(p) {
  historial.idLinea = p.id_linea;
  historial.pedido = p;
  historial.open = true;
}

async function alCrear() {
  await cargar();
  recarga.value += 1;
}
</script>

<template>
  <AppShell>
    <PageHeader title="Pedidos pendientes" subtitle="Demanda importada del ERP y su avance de produccion">
      <template #actions>
        <span v-if="refreshing" class="text-[11px] text-muted">Actualizando…</span>
        <AppButton variant="secondary" size="sm" :loading="loading" @click="cargar">
          <RefreshCw class="h-3.5 w-3.5" /> Actualizar
        </AppButton>
        <AppButton
          v-if="auth.can('pedidos.importar')"
          variant="secondary"
          size="sm"
          @click="syncOpen = true"
        >
          <FileSpreadsheet class="h-3.5 w-3.5" /> Sincronizar Sheet
        </AppButton>
        <AppButton v-if="auth.can('pedidos.importar')" variant="primary" size="sm" @click="router.push('/importar')">
          <Upload class="h-3.5 w-3.5" /> Importar
        </AppButton>
      </template>
    </PageHeader>

    <div class="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Lineas</p>
        <p class="num text-xl font-bold text-ink">{{ resumen.total || 0 }}</p>
        <p class="text-[10px] text-muted">{{ resumen.por_estado ? Object.keys(resumen.por_estado).length : 0 }} estados</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Piezas requeridas</p>
        <p class="num text-xl font-bold text-ink">{{ unidades(resumen.piezas_requeridas || 0) }}</p>
        <p class="text-[10px] text-muted">{{ m3Num(resumen.volumen_requerido_m3) }} m³</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Producidas</p>
        <p class="num text-xl font-bold text-emerald-700">{{ unidades(resumen.piezas_producidas || 0) }}</p>
        <p class="text-[10px] text-muted">Sobre lo requerido</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Saldo pendiente</p>
        <p class="num text-xl font-bold text-amber-600">{{ unidades(resumen.saldo_pendiente || 0) }}</p>
        <p class="text-[10px] text-muted">Piezas por producir</p>
      </div>
    </div>

    <section class="card overflow-hidden">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-canvas/40 px-3 py-2">
        <div
          class="flex overflow-hidden rounded border border-line text-xs font-semibold"
          role="tablist"
          aria-label="Vista de pedidos"
        >
          <button
            v-for="v in VISTAS"
            :key="v.id"
            type="button"
            role="tab"
            :aria-selected="filtros.vista === v.id"
            class="inline-flex items-center gap-1.5 px-3 py-1.5"
            :class="filtros.vista === v.id ? 'bg-navy text-white' : 'bg-white text-muted hover:text-ink'"
            @click="cambiarVista(v.id)"
          >
            <component :is="v.icon" class="h-3.5 w-3.5" /> {{ v.label }}
          </button>
        </div>
        <span v-if="filtros.vista !== 'lista'" class="text-[11px] text-muted">
          {{ filtros.vista === 'cliente' ? gruposCliente.length : gruposMedida.length }} grupo(s) ·
          totales sobre los filtros actuales
        </span>
      </div>
      <div class="border-b border-line p-3">
        <div class="flex flex-wrap items-center gap-2">
          <div class="relative min-w-[220px] flex-1">
            <Search class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input v-model="filtros.texto" class="input h-9 pl-8 text-xs" placeholder="Buscar pedido, cliente o codigo..." @input="buscar" />
          </div>
          <select v-model="filtros.tipo_pieza" class="select h-9 w-auto text-xs" @change="filtros.offset = 0; filtros.grupo = ''; cargar()">
            <option value="">Todo tipo</option>
            <option v-for="t in catalogo.tiposPieza" :key="t" :value="t">{{ t }}</option>
          </select>
          <EstadosErpChecklist :model-value="filtros.estadosErp" :counts="estadosCounts" @update:model-value="alCambiarEstados" />
          <label class="flex items-center gap-1.5 text-xs text-ink-soft">
            <input v-model="filtros.solo_pendientes" type="checkbox" class="h-4 w-4 rounded border-line text-navy" @change="filtros.offset = 0; filtros.grupo = ''; cargar()" />
            Solo pendientes
          </label>
        </div>
        <div class="mt-2 flex flex-wrap items-center gap-1.5">
          <button class="chip px-2 py-0.5 text-[10px]" :class="!filtros.densidad_kg_m3 ? 'border-navy bg-navy text-white' : 'border-line bg-white text-muted'" @click="setDensidad('')">Toda densidad</button>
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

      <AppSpinner v-if="loading && !lista.items.length" :loading="true" />
      <AppSpinner v-else-if="error && !lista.items.length" :error="error" @retry="cargar" />
      <EmptyState
        v-else-if="!lista.items.length"
        title="Sin pedidos"
        :message="filtros.estadosErp.length
          ? 'Importa el reporte del ERP o revisa el checklist de estados.'
          : 'No hay estados ERP seleccionados. Activa alguno en el checklist.'"
      />
      <template v-else>
      <div v-if="filtros.vista === 'lista'" class="table-wrap">
        <table class="w-full border-collapse">
          <thead class="bg-canvas/60">
            <tr>
              <th class="th">Pedido / cliente</th>
              <th class="th">Producto</th>
              <th class="th">Densidad</th>
              <th class="th">Medida</th>
              <th class="th text-right">Requerida</th>
              <th class="th text-right">Producida</th>
              <th class="th text-right">Saldo</th>
              <th class="th">Estado ERP</th>
              <th class="th">Produccion</th>
              <th class="th"></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in lista.items" :key="p.id_linea" class="row-hover">
              <td class="td">
                <p class="font-mono text-xs font-semibold text-ink" :title="p.id_pedido">{{ numeroPedido(p) }}</p>
                <p class="truncate text-[11px] text-ink-soft">{{ p.cliente }}</p>
                <p class="text-[10px] text-muted">Pedido: {{ fecha(p.pedido_fecha) }}</p>
                <p class="text-[10px] text-muted">
                  Entrega: {{ fecha(p.fecha_entrega) }}
                  <span v-if="p.dias_atraso > 0" class="font-semibold text-bad">· +{{ p.dias_atraso }} d</span>
                </p>
                <button
                  type="button"
                  class="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-semibold text-navy hover:underline"
                  title="Ver pedido y tacos requeridos"
                  @click="verPedido(p)"
                >
                  Ver pedido <ChevronRight class="h-3 w-3" />
                </button>
              </td>
              <td class="td max-w-[260px]">
                <p class="truncate text-xs text-ink-soft">{{ p.nombre }}</p>
                <p class="font-mono text-[10px] text-muted">{{ p.codigo }} · {{ p.tipo_pieza }}</p>
              </td>
              <td class="td"><DensidadChip :kg="p.densidad_kg_m3" :codigo="p.densidad_kg_m3 ? `D-${Math.round(p.densidad_kg_m3)}` : 'S/D'" :color="p.color_produccion" compact /></td>
              <td class="td num text-[11px] text-ink-soft">{{ medidaPieza(p.largo_m, p.ancho_m, p.espesor_m) }}</td>
              <td class="td text-right num text-xs">{{ unidades(p.cantidad_requerida) }}</td>
              <td class="td text-right num text-xs text-emerald-700">{{ unidades(p.cantidad_producida) }}</td>
              <td class="td text-right num text-xs font-semibold" :class="p.saldo_pendiente > 0 ? 'text-amber-700' : 'text-muted'">{{ unidades(p.saldo_pendiente) }}</td>
              <td class="td"><EstadoErpBadge :estado="p.pedido_estado" size="xs" /></td>
              <td class="td"><EstadoBadge :estado="p.estado_proceso" size="xs" /></td>
              <td class="td">
                <div class="flex justify-end gap-1">
                  <button
                    class="btn btn-secondary btn-sm"
                    title="Fechas de corte"
                    @click="abrirHistorial(p)"
                  >
                    <History class="h-3.5 w-3.5" />
                  </button>
                  <button
                    v-if="auth.can('ordenes.crear') && p.saldo_pendiente > 0"
                    class="btn btn-primary btn-sm"
                    @click="abrirPlan(p)"
                  >
                    <Wand2 class="h-3.5 w-3.5" /> Planificar
                  </button>
                  <button
                    v-if="auth.can('ordenes.crear') && p.saldo_pendiente > 0"
                    class="btn btn-secondary btn-sm"
                    @click="abrirAsignacion(p)"
                  >
                    Asignar <ArrowRight class="h-3.5 w-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else-if="filtros.vista === 'cliente'" class="divide-y divide-line">
        <GrupoPedidos
          v-for="g in gruposCliente"
          :key="'c-' + claveCliente(g)"
          :grupo="g"
          tipo="cliente"
          :abierto="filtros.grupo === claveCliente(g)"
          :payload-base="payloadBase"
          :recarga="recarga"
          :pedidos="pedidosDeCliente(g)"
          :pedido-abierto="filtros.pedido"
          @toggle="toggleGrupo(claveCliente(g))"
          @toggle-pedido="togglePedido"
          @historial="abrirHistorial"
          @planificar="abrirPlan"
          @asignar="abrirAsignacion"
          @planificar-cliente="abrirPlanCliente"
          @planificar-pedido="abrirPlanPedido"
        />
      </div>
      <div v-else class="divide-y divide-line">
        <GrupoPedidos
          v-for="g in gruposMedida"
          :key="'m-' + g.key"
          :grupo="g"
          tipo="medida"
          :abierto="filtros.grupo === g.key"
          :payload-base="payloadBase"
          :recarga="recarga"
          @toggle="toggleGrupo(g.key)"
          @historial="abrirHistorial"
          @planificar="abrirPlan"
          @asignar="abrirAsignacion"
          @planificar-medida="abrirPlanMedida"
        />
      </div>
      </template>
      <PaginationBar
        v-if="filtros.vista === 'lista' && lista.total > lista.limit"
        :total="lista.total"
        :limit="lista.limit"
        :offset="lista.offset"
        @update:offset="setOffset"
      />
    </section>

    <AsignarOrdenModal
      :open="asignar.open"
      :id-linea="asignar.idLinea"
      :densidad="asignar.densidad"
      titulo="Asignar taco disponible"
      @close="asignar.open = false"
      @created="alCrear"
    />

    <PlanProduccionModal
      :open="planModal.open"
      :id-linea="planModal.idLinea"
      @close="planModal.open = false"
      @created="alCrearLote"
    />

    <PlanMedidaModal
      :open="planMedida.open"
      :grupo="planMedida.grupo"
      @close="planMedida.open = false"
      @created="alCrearGrupo"
    />

    <PlanClienteModal
      :open="planCliente.open"
      :objetivo="planCliente.objetivo"
      @close="planCliente.open = false"
      @created="alCrearCliente"
    />

    <SincronizarSheetModal
      :open="syncOpen"
      @close="syncOpen = false"
      @synced="cargar"
    />

    <HistorialPedidoModal
      :open="historial.open"
      :id-linea="historial.idLinea"
      :pedido="historial.pedido"
      @close="historial.open = false"
    />
  </AppShell>
</template>
