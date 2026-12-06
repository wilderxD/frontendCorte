<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Download, Plus, RefreshCw, Search, Scissors } from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import EstadoBadge from '../components/ui/EstadoBadge.vue';
import DensidadChip from '../components/ui/DensidadChip.vue';
import ProgressBar from '../components/ui/ProgressBar.vue';
import PaginationBar from '../components/ui/PaginationBar.vue';
import AppButton from '../components/ui/AppButton.vue';
import BloqueFormModal from '../components/ui/BloqueFormModal.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import AppSpinner from '../components/ui/AppSpinner.vue';
import { api } from '../api/actions';
import { mensajeDeError } from '../api/errors';
import { useAuthStore } from '../stores/auth';
import { useCatalogoStore } from '../stores/catalogo';
import { useUiStore } from '../stores/ui';
import { dimensiones, fecha, m3, m3Num, pct } from '../utils/format';
import { downloadCsv } from '../utils/csv';
import { useQuery } from '../composables/useQuery';
import { useAutoRefresh } from '../composables/useAutoRefresh';
import { useFiltrosUrl } from '../composables/useFiltrosUrl';

const auth = useAuthStore();
const catalogo = useCatalogoStore();
const ui = useUiStore();
const router = useRouter();

const modal = ref(false);

const filtros = reactive({
  estado: '',
  densidad_kg_m3: '',
  texto: '',
  con_restante: false,
  incluir_anulados: false,
  limit: 20,
  offset: 0
});

let timer = null;

const estados = computed(() => catalogo.estadosBloque);

function construirPayload() {
  const payload = {
    limit: filtros.limit,
    offset: filtros.offset,
    con_restante: filtros.con_restante,
    incluir_anulados: filtros.incluir_anulados
  };
  if (filtros.estado) payload.estado = filtros.estado;
  if (filtros.densidad_kg_m3) payload.densidad_kg_m3 = Number(filtros.densidad_kg_m3);
  if (filtros.texto.trim()) payload.texto = filtros.texto.trim();
  return payload;
}

const consulta = useQuery({
  key: () => ['bloques.list', construirPayload()],
  fetcher: () => api.bloques.list(construirPayload()),
  maxAge: 60000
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
    estado: 'string',
    densidad_kg_m3: 'string',
    texto: 'string',
    con_restante: 'bool',
    incluir_anulados: 'bool',
    offset: 'number'
  },
  {
    defaults: {
      estado: '',
      densidad_kg_m3: '',
      texto: '',
      con_restante: false,
      incluir_anulados: false,
      offset: 0
    },
    alCambiar: () => cargar()
  }
);

onMounted(async () => {
  await catalogo.load().catch(() => {});
});

useAutoRefresh({
  areas: ['bloques', 'tacos'],
  cada: 60000,
  alCambiar: () => cargar(),
  pausar: () => modal.value
});

function buscar() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    filtros.offset = 0;
    cargar();
  }, 320);
}

function toggleEstado(e) {
  filtros.estado = filtros.estado === e ? '' : e;
  filtros.offset = 0;
  cargar();
}

function setDensidad(d) {
  filtros.densidad_kg_m3 = String(filtros.densidad_kg_m3) === String(d) ? '' : d;
  filtros.offset = 0;
  cargar();
}

function setOffset(offset) {
  filtros.offset = offset;
  cargar();
}

function exportar() {
  downloadCsv(
    `inventario_bloques_${new Date().toISOString().slice(0, 10)}.csv`,
    ['Lote', 'ID', 'Densidad', 'Alto', 'Ancho', 'Largo', 'Volumen m3', 'Producido m3', 'Merma m3', 'Libre m3', 'Restante m', 'Estado'],
    lista.value.items.map((b) => [
      b.codigo_lote,
      b.id_bloque,
      b.densidad_kg_m3,
      b.alto_m,
      b.ancho_m,
      b.largo_m,
      m3Num(b.volumen_total_m3),
      m3Num(b.volumen_producido_m3),
      m3Num(b.volumen_merma_m3),
      m3Num(b.volumen_libre_m3),
      b.largo_restante_m.toFixed(3),
      b.estado
    ])
  );
}

function planificar(b) {
  router.push(`/precorte/${b.id_bloque}`);
}
</script>

<template>
  <AppShell>
    <PageHeader title="Bloques de espuma" subtitle="Inventario fisico y avance de consumo por bloque">
      <template #actions>
        <span v-if="refreshing" class="text-[11px] text-muted">Actualizando…</span>
        <AppButton variant="secondary" size="sm" :loading="loading" @click="cargar">
          <RefreshCw class="h-3.5 w-3.5" /> Actualizar
        </AppButton>
        <AppButton variant="secondary" size="sm" @click="exportar">
          <Download class="h-3.5 w-3.5" /> Exportar
        </AppButton>
        <AppButton v-if="auth.can('bloques.crear')" variant="primary" size="sm" @click="modal = true">
          <Plus class="h-3.5 w-3.5" /> Nuevo bloque
        </AppButton>
      </template>
    </PageHeader>

    <div class="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Bloques listados</p>
        <p class="num text-xl font-bold text-ink">{{ lista.resumen.bloques || 0 }}</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Volumen total</p>
        <p class="num text-xl font-bold text-ink">{{ m3Num(lista.resumen.volumen_total_m3) }} <span class="text-xs font-medium text-muted">m³</span></p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Producido</p>
        <p class="num text-xl font-bold text-emerald-700">{{ m3Num(lista.resumen.volumen_producido_m3) }} <span class="text-xs font-medium text-muted">m³</span></p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Merma registrada</p>
        <p class="num text-xl font-bold text-amber-600">{{ m3Num(lista.resumen.volumen_merma_m3) }} <span class="text-xs font-medium text-muted">m³</span></p>
      </div>
    </div>

    <section class="card overflow-hidden">
      <div class="border-b border-line p-3">
        <div class="flex flex-wrap items-center gap-2">
          <div class="relative min-w-[200px] flex-1">
            <Search class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input v-model="filtros.texto" class="input h-9 pl-8 text-xs" placeholder="Buscar lote, ID o proveedor..." @input="buscar" />
          </div>
          <label class="flex items-center gap-1.5 text-xs text-ink-soft">
            <input v-model="filtros.con_restante" type="checkbox" class="h-4 w-4 rounded border-line text-navy" @change="filtros.offset = 0; cargar()" />
            Solo con restante
          </label>
          <label class="flex items-center gap-1.5 text-xs text-ink-soft">
            <input v-model="filtros.incluir_anulados" type="checkbox" class="h-4 w-4 rounded border-line text-navy" @change="filtros.offset = 0; cargar()" />
            Incluir anulados
          </label>
        </div>

        <div class="mt-2 flex flex-wrap items-center gap-1.5">
          <button
            class="chip"
            :class="!filtros.estado ? 'border-navy bg-navy text-white' : 'border-line bg-white text-muted'"
            @click="toggleEstado('')"
          >
            Todos
          </button>
          <button
            v-for="e in estados"
            :key="e"
            class="chip"
            :class="filtros.estado === e ? 'border-navy bg-navy text-white' : 'border-line bg-white text-muted'"
            @click="toggleEstado(e)"
          >
            {{ e }}
          </button>
          <span class="mx-1 h-4 w-px bg-line"></span>
          <button
            class="chip px-2 py-0.5 text-[10px]"
            :class="!filtros.densidad_kg_m3 ? 'border-navy bg-navy text-white' : 'border-line bg-white text-muted'"
            @click="setDensidad('')"
          >
            Toda densidad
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

      <AppSpinner v-if="loading && !lista.items.length" :loading="true" />
      <AppSpinner v-else-if="error && !lista.items.length" :error="error" @retry="cargar" />
      <EmptyState v-else-if="!lista.items.length" title="Sin bloques" message="No hay bloques que coincidan con los filtros." />
      <div v-else class="table-wrap">
        <table class="w-full border-collapse">
          <thead class="bg-canvas/60">
            <tr>
              <th class="th">Lote / ID</th>
              <th class="th">Densidad</th>
              <th class="th">Dimensiones brutas</th>
              <th class="th text-right">Volumen</th>
              <th class="th">Consumo longitudinal</th>
              <th class="th">Estado</th>
              <th class="th text-right">Balance</th>
              <th class="th text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in lista.items" :key="b.id_bloque" class="row-hover">
              <td class="td">
                <p class="font-mono text-xs font-semibold text-ink">#{{ b.codigo_lote || 'SIN-LOTE' }}</p>
                <p class="text-[10px] text-muted">{{ b.id_bloque }} · ingreso {{ fecha(b.fecha_ingreso) }}</p>
              </td>
              <td class="td"><DensidadChip :kg="b.densidad_kg_m3" :codigo="b.densidad_codigo" /></td>
              <td class="td num text-xs text-ink-soft">{{ dimensiones(b.alto_m, b.ancho_m, b.largo_m) }}</td>
              <td class="td text-right">
                <span class="num text-sm font-semibold">{{ m3Num(b.volumen_total_m3) }}</span>
                <span class="ml-0.5 text-[10px] text-muted">m³</span>
              </td>
              <td class="td min-w-[160px]">
                <div class="flex items-center justify-between text-[11px]">
                  <span class="num">{{ b.largo_restante_m.toFixed(2) }} m restantes</span>
                  <span class="num text-muted">{{ b.largo_precortado_m.toFixed(2) }} m cortados</span>
                </div>
                <ProgressBar class="mt-1" :value="b.largo_m ? (b.largo_precortado_m / b.largo_m) * 100 : 0" tone="steel" />
              </td>
              <td class="td"><EstadoBadge :estado="b.estado" /></td>
              <td class="td text-right">
                <p class="num text-xs font-semibold" :class="b.pct_faltante > 3 ? 'text-bad' : 'text-ink-soft'">
                  {{ pct(b.pct_faltante, 2) }}
                </p>
                <p class="text-[10px] text-muted">{{ m3(b.faltante_m3, 3) }} faltante</p>
              </td>
              <td class="td">
                <div class="flex justify-end gap-1">
                  <button class="btn btn-secondary btn-sm" @click="router.push(`/bloques/${b.id_bloque}`)">Ver</button>
                  <button
                    v-if="auth.can('precorte.previsualizar') && b.estado !== 'Procesado' && b.estado !== 'Anulado'"
                    class="btn btn-secondary btn-sm"
                    title="Planificar precorte"
                    @click="planificar(b)"
                  >
                    <Scissors class="h-3.5 w-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PaginationBar v-if="lista.total > lista.limit" :total="lista.total" :limit="lista.limit" :offset="lista.offset" @update:offset="setOffset" />
    </section>

    <BloqueFormModal :open="modal" @close="modal = false" @created="cargar" />
  </AppShell>
</template>
