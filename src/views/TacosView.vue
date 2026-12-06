<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ExternalLink, RefreshCw, Search, Trash2 } from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import EstadoBadge from '../components/ui/EstadoBadge.vue';
import DensidadChip from '../components/ui/DensidadChip.vue';
import PaginationBar from '../components/ui/PaginationBar.vue';
import AppButton from '../components/ui/AppButton.vue';
import AppModal from '../components/ui/AppModal.vue';
import ConfirmDialog from '../components/ui/ConfirmDialog.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import AppSpinner from '../components/ui/AppSpinner.vue';
import { api } from '../api/actions';
import { mensajeDeError } from '../api/errors';
import { useAuthStore } from '../stores/auth';
import { useCatalogoStore } from '../stores/catalogo';
import { useUiStore } from '../stores/ui';
import { m3, m3Num } from '../utils/format';
import { useQuery } from '../composables/useQuery';
import { useFiltrosUrl } from '../composables/useFiltrosUrl';

const auth = useAuthStore();
const catalogo = useCatalogoStore();
const ui = useUiStore();
const router = useRouter();

const filtros = reactive({ estado: '', densidad_kg_m3: '', texto: '', limit: 30, offset: 0 });
const detalle = ref(null);
const accion = reactive({ open: false, tipo: '', taco: null, busy: false });
const espesor = reactive({ open: false, value: '', busy: false, error: '' });

let timer = null;

const consultaPayload = computed(() => {
  const payload = { limit: filtros.limit, offset: filtros.offset };
  if (filtros.estado) payload.estado = filtros.estado;
  if (filtros.densidad_kg_m3) payload.densidad_kg_m3 = Number(filtros.densidad_kg_m3);
  if (filtros.texto.trim()) payload.texto = filtros.texto.trim();
  return payload;
});

const consulta = useQuery({
  key: () => ['tacos.list', consultaPayload.value],
  fetcher: () => api.tacos.list(consultaPayload.value),
  maxAge: 45000
});

const lista = computed(() => consulta.data.value || {
  items: [],
  total: 0,
  limit: filtros.limit,
  offset: filtros.offset,
  resumen: { por_estado: {} }
});
const loading = computed(() => consulta.loading.value && !consulta.data.value);
const refreshing = consulta.refreshing;
const error = computed(() => (consulta.error.value ? mensajeDeError(consulta.error.value) : ''));
const cargar = consulta.refrescar;

useFiltrosUrl(
  filtros,
  { estado: 'string', densidad_kg_m3: 'string', texto: 'string', offset: 'number' },
  {
    defaults: { estado: '', densidad_kg_m3: '', texto: '', offset: 0 },
    alCambiar: () => cargar()
  }
);

const resumen = computed(() => lista.value.resumen || { por_estado: {} });

onMounted(async () => {
  await catalogo.load().catch(() => {});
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

async function abrirDetalle(t) {
  detalle.value = t;
  espesor.value = String(t.ancho_taco_m);
}

function abrirAccion(tipo, taco) {
  accion.tipo = tipo;
  accion.taco = taco;
  accion.open = true;
}

async function ejecutarAccion(motivo) {
  accion.busy = true;
  try {
    if (accion.tipo === 'liquidar') {
      await api.tacos.liquidar({ id_taco: accion.taco.id_taco, version: accion.taco.version, motivo });
      ui.success('Taco liquidado.');
    } else {
      await api.tacos.descartar({ id_taco: accion.taco.id_taco, version: accion.taco.version, motivo });
      ui.success('Taco marcado como Scrap.');
    }
    accion.open = false;
    detalle.value = null;
    await cargar();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    accion.busy = false;
  }
}

async function guardarEspesor() {
  espesor.error = '';
  const value = Number(espesor.value);
  if (!(value > 0)) {
    espesor.error = 'El espesor debe ser mayor que cero.';
    return;
  }
  espesor.busy = true;
  try {
    await api.tacos.actualizar({
      id_taco: detalle.value.id_taco,
      version: detalle.value.version,
      espesor_corte_m: value
    });
    ui.success('Taco actualizado. El bloque se recalculo.');
    espesor.open = false;
    detalle.value = null;
    await cargar();
  } catch (e) {
    espesor.error = mensajeDeError(e);
  } finally {
    espesor.busy = false;
  }
}
</script>

<template>
  <AppShell>
    <PageHeader title="Inventario de tacos" subtitle="Sub-bloques disponibles, asignados, cortados y liquidados">
      <template #actions>
        <span v-if="refreshing" class="text-[11px] text-muted">Actualizando…</span>
        <AppButton variant="secondary" size="sm" :loading="loading" @click="cargar">
          <RefreshCw class="h-3.5 w-3.5" /> Actualizar
        </AppButton>
      </template>
    </PageHeader>

    <div class="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Tacos listados</p>
        <p class="num text-xl font-bold text-ink">{{ resumen.total || 0 }}</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Volumen total</p>
        <p class="num text-xl font-bold text-ink">{{ m3Num(resumen.volumen_m3) }} <span class="text-xs font-medium text-muted">m³</span></p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Piezas producidas</p>
        <p class="num text-xl font-bold text-emerald-700">{{ m3Num(resumen.volumen_piezas_m3) }} <span class="text-xs font-medium text-muted">m³</span></p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Merma en tacos</p>
        <p class="num text-xl font-bold text-amber-600">{{ m3Num(resumen.volumen_merma_m3) }} <span class="text-xs font-medium text-muted">m³</span></p>
      </div>
    </div>

    <section class="card overflow-hidden">
      <div class="border-b border-line p-3">
        <div class="flex flex-wrap items-center gap-2">
          <div class="relative min-w-[200px] flex-1">
            <Search class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input v-model="filtros.texto" class="input h-9 pl-8 text-xs" placeholder="Buscar taco, lote o bloque..." @input="buscar" />
          </div>
        </div>
        <div class="mt-2 flex flex-wrap items-center gap-1.5">
          <button class="chip" :class="!filtros.estado ? 'border-navy bg-navy text-white' : 'border-line bg-white text-muted'" @click="toggleEstado('')">
            Todos
          </button>
          <button
            v-for="e in catalogo.estadosTaco"
            :key="e"
            class="chip"
            :class="filtros.estado === e ? 'border-navy bg-navy text-white' : 'border-line bg-white text-muted'"
            @click="toggleEstado(e)"
          >
            {{ e }}
            <span class="num">{{ resumen.por_estado?.[e]?.cantidad || 0 }}</span>
          </button>
          <span class="mx-1 h-4 w-px bg-line"></span>
          <button class="chip px-2 py-0.5 text-[10px]" :class="!filtros.densidad_kg_m3 ? 'border-navy bg-navy text-white' : 'border-line bg-white text-muted'" @click="setDensidad('')">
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
      <EmptyState v-else-if="!lista.items.length" title="Sin tacos" message="El inventario de tacos aparece al confirmar un precorte." />
      <div v-else class="table-wrap">
        <table class="w-full border-collapse">
          <thead class="bg-canvas/60">
            <tr>
              <th class="th">Taco</th>
              <th class="th">Bloque / lote</th>
              <th class="th">Densidad</th>
              <th class="th">Dimensiones</th>
              <th class="th text-right">Volumen</th>
              <th class="th text-right">Producido</th>
              <th class="th text-right">Merma</th>
              <th class="th">Estado</th>
              <th class="th"></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in lista.items" :key="t.id_taco" class="row-hover cursor-pointer" @click="abrirDetalle(t)">
              <td class="td">
                <p class="font-mono text-xs font-semibold text-ink">{{ t.codigo_visible }}</p>
                <p class="text-[10px] text-muted">sec. {{ t.secuencia }} · {{ t.id_taco }}</p>
              </td>
              <td class="td">
                <p class="font-mono text-[11px] text-ink-soft">{{ t.codigo_lote || '—' }}</p>
                <p class="text-[10px] text-muted">{{ t.id_bloque }}</p>
              </td>
              <td class="td"><DensidadChip :kg="t.densidad_kg_m3" :codigo="t.densidad_codigo" compact /></td>
              <td class="td num text-xs">{{ t.largo_taco_m.toFixed(2) }} × {{ t.ancho_taco_m.toFixed(2) }} × {{ t.alto_taco_m.toFixed(2) }} m</td>
              <td class="td text-right num text-xs font-semibold">{{ m3Num(t.volumen_m3) }} <span class="text-[10px] font-normal text-muted">m³</span></td>
              <td class="td text-right num text-xs text-emerald-700">{{ m3Num(t.volumen_producido_m3) }}</td>
              <td class="td text-right num text-xs text-amber-700">{{ m3Num(t.volumen_merma_m3) }}</td>
              <td class="td"><EstadoBadge :estado="t.estado" /></td>
              <td class="td text-right"><ExternalLink class="ml-auto h-4 w-4 text-muted" /></td>
            </tr>
          </tbody>
        </table>
      </div>
      <PaginationBar v-if="lista.total > lista.limit" :total="lista.total" :limit="lista.limit" :offset="lista.offset" @update:offset="setOffset" />
    </section>

    <AppModal :open="Boolean(detalle)" :title="detalle ? `Taco ${detalle.codigo_visible}` : ''" size="md" @close="detalle = null">
      <div v-if="detalle" class="space-y-4">
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="rounded border border-line bg-canvas/60 p-2 text-center">
            <p class="text-[10px] uppercase text-muted">Volumen</p>
            <p class="num text-sm font-bold">{{ m3(detalle.volumen_m3) }}</p>
          </div>
          <div class="rounded border border-line bg-canvas/60 p-2 text-center">
            <p class="text-[10px] uppercase text-muted">Producido</p>
            <p class="num text-sm font-bold text-emerald-700">{{ m3(detalle.volumen_producido_m3) }}</p>
          </div>
          <div class="rounded border border-line bg-canvas/60 p-2 text-center">
            <p class="text-[10px] uppercase text-muted">Merma</p>
            <p class="num text-sm font-bold text-amber-700">{{ m3(detalle.volumen_merma_m3) }}</p>
          </div>
          <div class="rounded border border-line bg-canvas/60 p-2 text-center">
            <p class="text-[10px] uppercase text-muted">Sobrante</p>
            <p class="num text-sm font-bold text-sky-700">{{ m3(detalle.volumen_sobrante_m3) }}</p>
          </div>
        </div>

        <div class="grid gap-2 text-sm sm:grid-cols-2">
          <div class="flex justify-between gap-2 rounded border border-line px-3 py-2">
            <span class="text-muted">Estado</span>
            <EstadoBadge :estado="detalle.estado" />
          </div>
          <div class="flex justify-between gap-2 rounded border border-line px-3 py-2">
            <span class="text-muted">Dimensiones</span>
            <span class="num text-xs">{{ detalle.largo_taco_m.toFixed(2) }} × {{ detalle.ancho_taco_m.toFixed(2) }} × {{ detalle.alto_taco_m.toFixed(2) }} m</span>
          </div>
          <div class="flex justify-between gap-2 rounded border border-line px-3 py-2">
            <span class="text-muted">Bloque</span>
            <button class="font-mono text-xs text-navy hover:underline" @click="router.push(`/bloques/${detalle.id_bloque}`)">{{ detalle.id_bloque }}</button>
          </div>
          <div class="flex justify-between gap-2 rounded border border-line px-3 py-2">
            <span class="text-muted">Precorte</span>
            <span class="font-mono text-xs">{{ detalle.id_precorte || 'manual' }}</span>
          </div>
        </div>

        <div class="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
          <AppButton v-if="auth.can('tacos.actualizar') && detalle.estado === 'Disponible'" variant="secondary" size="sm" @click="espesor.open = true">
            Ajustar espesor
          </AppButton>
          <AppButton
            v-if="auth.can('tacos.liquidar') && ['Disponible', 'Cortado'].includes(detalle.estado)"
            variant="secondary"
            size="sm"
            @click="abrirAccion('liquidar', detalle)"
          >
            Liquidar
          </AppButton>
          <AppButton
            v-if="auth.can('tacos.descartar') && detalle.estado === 'Disponible'"
            variant="danger"
            size="sm"
            @click="abrirAccion('descartar', detalle)"
          >
            <Trash2 class="h-3.5 w-3.5" /> Scrap
          </AppButton>
        </div>
      </div>
    </AppModal>

    <AppModal :open="espesor.open" title="Ajustar espesor de corte" size="sm" @close="espesor.open = false">
      <div class="space-y-3">
        <p class="text-xs text-muted">El ajuste recalcula posiciones, volumen y balance del bloque. Solo aplica antes de producir o si no hay merma registrada.</p>
        <div>
          <label class="label" for="esp">Espesor de corte (m)</label>
          <input id="esp" v-model="espesor.value" type="number" step="0.001" min="0.001" class="input num" />
        </div>
        <p v-if="espesor.error" class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{{ espesor.error }}</p>
      </div>
      <template #footer>
        <div class="flex justify-end gap-2">
          <AppButton variant="secondary" @click="espesor.open = false">Cancelar</AppButton>
          <AppButton variant="primary" :loading="espesor.busy" @click="guardarEspesor">Guardar</AppButton>
        </div>
      </template>
    </AppModal>

    <ConfirmDialog
      :open="accion.open"
      :title="accion.tipo === 'liquidar' ? 'Liquidar taco' : 'Descartar taco'"
      :message="accion.tipo === 'liquidar'
        ? 'El volumen no producido pasara a sobrante y el bloque se recalculara.'
        : 'El taco se marcara como Scrap. Solo es posible sin produccion ni merma.'"
      :confirm-label="accion.tipo === 'liquidar' ? 'Liquidar' : 'Marcar Scrap'"
      :tone="accion.tipo === 'descartar' ? 'danger' : 'primary'"
      :busy="accion.busy"
      require-motivo
      @close="accion.open = false"
      @confirm="ejecutarAccion"
    />
  </AppShell>
</template>
