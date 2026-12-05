<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  ArrowLeft,
  CheckCircle2,
  RefreshCw,
  Scale,
  TriangleAlert,
  WalletCards
} from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import EstadoBadge from '../components/ui/EstadoBadge.vue';
import DensidadChip from '../components/ui/DensidadChip.vue';
import BalanceBar from '../components/ui/BalanceBar.vue';
import PaginationBar from '../components/ui/PaginationBar.vue';
import AppButton from '../components/ui/AppButton.vue';
import AppModal from '../components/ui/AppModal.vue';
import ConfirmDialog from '../components/ui/ConfirmDialog.vue';
import MermaForm from '../components/ui/MermaForm.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import AppSpinner from '../components/ui/AppSpinner.vue';
import { api } from '../api/actions';
import { mensajeDeError } from '../api/errors';
import { useAuthStore } from '../stores/auth';
import { useCatalogoStore } from '../stores/catalogo';
import { useUiStore } from '../stores/ui';
import { dimensiones, fechaHora, kg, m3, m3Num, pct } from '../utils/format';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const catalogo = useCatalogoStore();
const ui = useUiStore();

const idBloque = computed(() => (route.params.id ? String(route.params.id) : ''));
const esDetalle = computed(() => Boolean(idBloque.value));

const loading = ref(true);
const error = ref('');

const resumen = ref({ items: [], total: 0, resumen: {}, umbral_pct: 3 });
const filtros = reactive({
  estado: '',
  densidad_kg_m3: '',
  solo_con_faltante: route.query.solo_con_faltante === '1',
  limit: 30,
  offset: 0
});

const detalle = ref(null);
const mermas = ref([]);
const cierre = reactive({ open: false, info: null, busy: false });
const mermaAnular = reactive({ open: false, merma: null, busy: false });

const umbral = computed(() => Number(detalle.value?.umbral_pct ?? resumen.value.umbral_pct ?? 3));
const bloque = computed(() => detalle.value?.bloque || null);
const balance = computed(() => detalle.value?.balance || {});

const mermasRegistradas = computed(() => mermas.value.filter((m) => m.estado === 'REGISTRADA'));
const categorias = computed(() => {
  const raw = detalle.value?.mermas?.por_categoria || {};
  const total = Object.values(raw).reduce((a, b) => a + Number(b || 0), 0);
  return Object.keys(raw)
    .map((k) => ({ nombre: k, value: Number(raw[k]) || 0, pct: total ? (Number(raw[k]) / total) * 100 : 0 }))
    .sort((a, b) => b.value - a.value);
});

async function cargarGlobal() {
  loading.value = true;
  error.value = '';
  try {
    const payload = {
      limit: filtros.limit,
      offset: filtros.offset,
      solo_con_faltante: filtros.solo_con_faltante
    };
    if (filtros.estado) payload.estado = filtros.estado;
    if (filtros.densidad_kg_m3) payload.densidad_kg_m3 = Number(filtros.densidad_kg_m3);
    resumen.value = await api.balance.get(payload);
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    loading.value = false;
  }
}

async function cargarDetalle() {
  loading.value = true;
  error.value = '';
  try {
    const [c, m] = await Promise.all([
      api.mermas.conciliacion(idBloque.value),
      api.mermas.list({ id_bloque: idBloque.value, limit: 300 })
    ]);
    detalle.value = c;
    mermas.value = m.items || [];
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    loading.value = false;
  }
}

async function cargar() {
  if (esDetalle.value) await cargarDetalle();
  else await cargarGlobal();
}

onMounted(async () => {
  await catalogo.load().catch(() => {});
  await cargar();
});

watch(idBloque, cargar);

function setEstado(e) {
  filtros.estado = filtros.estado === e ? '' : e;
  filtros.offset = 0;
  cargarGlobal();
}

function setDensidad(d) {
  filtros.densidad_kg_m3 = String(filtros.densidad_kg_m3) === String(d) ? '' : d;
  filtros.offset = 0;
  cargarGlobal();
}

function setOffset(offset) {
  filtros.offset = offset;
  cargarGlobal();
}

async function cerrarBloque(permitir = false) {
  cierre.busy = true;
  try {
    const data = await api.balance.cerrar({
      id_bloque: idBloque.value,
      version: bloque.value.version,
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

async function anularMerma(motivo) {
  mermaAnular.busy = true;
  try {
    await api.mermas.anular({ id_merma: mermaAnular.merma.id_merma, motivo });
    ui.success('Merma anulada y balance recalculado.');
    mermaAnular.open = false;
    await cargar();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    mermaAnular.busy = false;
  }
}
</script>

<template>
  <AppShell>
    <!-- Global -->
    <template v-if="!esDetalle">
      <PageHeader title="Mermas y balance" subtitle="Conciliacion volumetrica y estado de cierre por bloque">
        <template #actions>
          <AppButton variant="secondary" size="sm" :loading="loading" @click="cargarGlobal">
            <RefreshCw class="h-3.5 w-3.5" /> Actualizar
          </AppButton>
        </template>
      </PageHeader>

      <AppSpinner v-if="loading && !resumen.items.length" :loading="true" />
      <AppSpinner v-else-if="error" :error="error" @retry="cargarGlobal" />

      <template v-else>
        <div class="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <div class="card px-3 py-2">
            <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Volumen auditado</p>
            <p class="num text-xl font-bold text-ink">{{ m3Num(resumen.resumen.volumen_total_m3) }} <span class="text-xs font-medium text-muted">m³</span></p>
            <p class="text-[10px] text-muted">{{ resumen.resumen.bloques || 0 }} bloques</p>
          </div>
          <div class="card px-3 py-2">
            <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Util producido</p>
            <p class="num text-xl font-bold text-emerald-700">{{ m3Num(resumen.resumen.volumen_producido_m3) }} <span class="text-xs font-medium text-muted">m³</span></p>
            <p class="text-[10px] text-muted">Sobrante {{ m3Num(resumen.resumen.volumen_sobrante_m3) }} m³</p>
          </div>
          <div class="card px-3 py-2">
            <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Merma real</p>
            <p class="num text-xl font-bold text-amber-600">{{ m3Num(resumen.resumen.volumen_merma_m3) }} <span class="text-xs font-medium text-muted">m³</span></p>
            <p class="text-[10px] text-muted">Pesada en bascula</p>
          </div>
          <div class="card px-3 py-2">
            <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Faltante positivo</p>
            <p class="num text-xl font-bold" :class="resumen.resumen.faltante_positivo_m3 > 0 ? 'text-bad' : 'text-ink'">
              {{ m3Num(resumen.resumen.faltante_positivo_m3) }} <span class="text-xs font-medium text-muted">m³</span>
            </p>
            <p class="text-[10px] text-muted">Umbral {{ pct(resumen.umbral_pct, 2) }} · {{ resumen.resumen.bloques_con_alerta || 0 }} con alerta</p>
          </div>
        </div>

        <div class="mb-3 flex flex-wrap items-center gap-1.5">
          <label class="flex items-center gap-1.5 rounded border border-line bg-white px-2 py-1 text-xs text-ink-soft">
            <input v-model="filtros.solo_con_faltante" type="checkbox" class="h-4 w-4 rounded border-line text-navy" @change="filtros.offset = 0; cargarGlobal()" />
            Solo con faltante
          </label>
          <span class="mx-1 h-4 w-px bg-line"></span>
          <button class="chip" :class="!filtros.estado ? 'border-navy bg-navy text-white' : 'border-line bg-white text-muted'" @click="setEstado('')">Todos</button>
          <button
            v-for="e in catalogo.estadosBloque"
            :key="e"
            class="chip"
            :class="filtros.estado === e ? 'border-navy bg-navy text-white' : 'border-line bg-white text-muted'"
            @click="setEstado(e)"
          >
            {{ e }}
          </button>
          <span class="mx-1 h-4 w-px bg-line"></span>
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

        <section class="card overflow-hidden">
          <EmptyState v-if="!resumen.items.length" title="Sin bloques" message="No hay bloques que coincidan con el filtro." />
          <div v-else class="table-wrap">
            <table class="w-full border-collapse">
              <thead class="bg-canvas/60">
                <tr>
                  <th class="th">Bloque</th>
                  <th class="th">Densidad</th>
                  <th class="th text-right">Total</th>
                  <th class="th text-right">Producido</th>
                  <th class="th text-right">Merma</th>
                  <th class="th text-right">Libre</th>
                  <th class="th">Balance</th>
                  <th class="th">Estado</th>
                  <th class="th"></th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="i in resumen.items" :key="i.bloque.id_bloque" class="row-hover cursor-pointer" @click="router.push(`/balance/${i.bloque.id_bloque}`)">
                  <td class="td">
                    <p class="font-mono text-xs font-semibold text-ink">#{{ i.bloque.codigo_lote || i.bloque.id_bloque }}</p>
                    <p class="text-[10px] text-muted">{{ i.bloque.id_bloque }} · {{ i.tacos.total }} tacos</p>
                  </td>
                  <td class="td"><DensidadChip :kg="i.bloque.densidad_kg_m3" :codigo="i.bloque.densidad_codigo" compact /></td>
                  <td class="td text-right num text-xs">{{ m3Num(i.balance.volumen_total_m3) }}</td>
                  <td class="td text-right num text-xs text-emerald-700">{{ m3Num(i.balance.volumen_piezas_m3) }}</td>
                  <td class="td text-right num text-xs text-amber-700">{{ m3Num(i.balance.volumen_merma_m3) }}</td>
                  <td class="td text-right num text-xs text-sky-700">{{ m3Num(i.balance.volumen_libre_m3) }}</td>
                  <td class="td">
                    <div class="flex items-center gap-2">
                      <span class="num text-xs font-semibold" :class="i.alerta_faltante ? 'text-bad' : 'text-ink-soft'">{{ pct(i.balance.pct_faltante, 2) }}</span>
                      <span v-if="i.cerrable" class="chip border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[9px] text-emerald-700">cerrable</span>
                      <span v-if="i.alerta_faltante" class="chip border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[9px] text-amber-800">faltante</span>
                    </div>
                  </td>
                  <td class="td"><EstadoBadge :estado="i.bloque.estado" size="xs" /></td>
                  <td class="td text-right"><WalletCards class="ml-auto h-4 w-4 text-muted" /></td>
                </tr>
              </tbody>
            </table>
          </div>
          <PaginationBar v-if="resumen.total > resumen.limit" :total="resumen.total" :limit="resumen.limit" :offset="resumen.offset" @update:offset="setOffset" />
        </section>
      </template>
    </template>

    <!-- Detalle -->
    <template v-else>
      <AppSpinner v-if="loading && !detalle" :loading="true" />
      <AppSpinner v-else-if="error" :error="error" @retry="cargarDetalle" />
      <template v-else-if="detalle && bloque">
        <PageHeader
          :title="`Balance · #${bloque.codigo_lote || bloque.id_bloque}`"
          :subtitle="`${bloque.id_bloque} · ${dimensiones(bloque.alto_m, bloque.ancho_m, bloque.largo_m)}`"
        >
          <template #actions>
            <AppButton variant="secondary" size="sm" @click="router.push('/balance')">
              <ArrowLeft class="h-3.5 w-3.5" /> Balance
            </AppButton>
            <AppButton variant="secondary" size="sm" :loading="loading" @click="cargarDetalle">
              <RefreshCw class="h-3.5 w-3.5" /> Actualizar
            </AppButton>
            <AppButton v-if="auth.can('bloques.get')" variant="secondary" size="sm" @click="router.push(`/bloques/${bloque.id_bloque}`)">
              Ver bloque
            </AppButton>
            <AppButton
              v-if="auth.can('balance.cerrar') && bloque.estado !== 'Procesado' && bloque.estado !== 'Anulado'"
              variant="primary"
              size="sm"
              @click="cerrarBloque(false)"
            >
              <CheckCircle2 class="h-3.5 w-3.5" /> Cerrar bloque
            </AppButton>
          </template>
        </PageHeader>

        <div class="mb-3 flex flex-wrap items-center gap-2">
          <DensidadChip :kg="bloque.densidad_kg_m3" :codigo="bloque.densidad_codigo" />
          <EstadoBadge :estado="bloque.estado" />
          <span class="chip border-line bg-white text-muted">Peso pesado: <span class="num font-semibold text-ink">{{ kg(detalle.mermas.peso_kg) }}</span></span>
          <span class="chip border-line bg-white text-muted">{{ detalle.mermas.registros }} registros</span>
          <span v-if="detalle.alerta_faltante" class="chip border-red-300 bg-red-50 text-red-700">
            <TriangleAlert class="h-3.5 w-3.5" /> Faltante sobre umbral
          </span>
        </div>

        <div class="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <div class="card px-3 py-2">
            <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Volumen total</p>
            <p class="num text-xl font-bold text-ink">{{ m3Num(balance.volumen_total_m3) }} <span class="text-xs font-medium text-muted">m³</span></p>
          </div>
          <div class="card px-3 py-2">
            <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Piezas</p>
            <p class="num text-xl font-bold text-emerald-700">{{ m3Num(balance.volumen_piezas_m3) }} <span class="text-xs font-medium text-muted">m³</span></p>
          </div>
          <div class="card px-3 py-2">
            <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Merma real</p>
            <p class="num text-xl font-bold text-amber-600">{{ m3Num(detalle.mermas.merma_total_m3) }} <span class="text-xs font-medium text-muted">m³</span></p>
          </div>
          <div class="card px-3 py-2">
            <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Faltante</p>
            <p class="num text-xl font-bold" :class="detalle.alerta_faltante ? 'text-bad' : 'text-ink'">
              {{ m3Num(balance.faltante_m3) }} <span class="text-xs font-medium text-muted">m³</span>
            </p>
          </div>
        </div>

        <section class="card card-pad mt-3">
          <div class="mb-2 flex items-center justify-between gap-2">
            <h3 class="section-title text-base">Conciliacion volumetrica</h3>
            <span class="text-[11px] text-muted">Umbral de faltante {{ pct(umbral, 2) }}</span>
          </div>
          <BalanceBar :balance="balance" :umbral="umbral" />
        </section>

        <div class="mt-4 grid items-start gap-4 xl:grid-cols-[1fr_340px]">
          <div class="space-y-4">
            <section class="card card-pad">
              <h3 class="section-title mb-3 text-base">Conciliacion de merma</h3>
              <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <div class="rounded border border-line bg-canvas/60 p-2">
                  <p class="text-[10px] uppercase text-muted">Merma total</p>
                  <p class="num text-sm font-bold text-ink">{{ m3Num(detalle.mermas.merma_total_m3) }} m³</p>
                </div>
                <div class="rounded border border-line bg-canvas/60 p-2">
                  <p class="text-[10px] uppercase text-muted">Merma en tacos (campo)</p>
                  <p class="num text-sm font-bold text-ink">{{ m3Num(detalle.mermas.taco_merma_campo_m3) }} m³</p>
                </div>
                <div class="rounded border border-line bg-canvas/60 p-2">
                  <p class="text-[10px] uppercase text-muted">Merma en tacos (pesajes)</p>
                  <p class="num text-sm font-bold text-ink">{{ m3Num(detalle.mermas.taco_merma_ledger_m3) }} m³</p>
                </div>
                <div class="rounded border border-line bg-canvas/60 p-2">
                  <p class="text-[10px] uppercase text-muted">Merma de bloque</p>
                  <p class="num text-sm font-bold text-ink">{{ m3Num(detalle.mermas.bloque_merma_m3) }} m³</p>
                </div>
                <div class="rounded border border-line bg-canvas/60 p-2">
                  <p class="text-[10px] uppercase text-muted">Sin registro de pesaje</p>
                  <p class="num text-sm font-bold" :class="detalle.mermas.merma_taco_sin_registro_m3 > 0.0005 ? 'text-amber-700' : 'text-ink'">
                    {{ m3Num(detalle.mermas.merma_taco_sin_registro_m3) }} m³
                  </p>
                </div>
                <div class="rounded border border-line bg-canvas/60 p-2">
                  <p class="text-[10px] uppercase text-muted">Peso total</p>
                  <p class="num text-sm font-bold text-ink">{{ kg(detalle.mermas.peso_kg) }}</p>
                </div>
              </div>
              <p v-if="detalle.mermas.merma_taco_sin_registro_m3 > 0.0005" class="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                Hay merma registrada en el campo del taco que no tiene un pesaje asociado. El balance la usa, pero conviene documentarla con una bascula.
              </p>
            </section>

            <section v-if="categorias.length" class="card card-pad">
              <h3 class="section-title mb-3 text-base">Merma por categoria</h3>
              <div class="space-y-2">
                <div v-for="c in categorias" :key="c.nombre">
                  <div class="flex items-center justify-between text-[11px]">
                    <span class="text-ink-soft">{{ c.nombre }}</span>
                    <span class="num text-muted">{{ m3(c.value) }} · {{ c.pct.toFixed(0) }}%</span>
                  </div>
                  <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                    <div class="h-full bg-amber-500" :style="{ width: `${c.pct}%` }"></div>
                  </div>
                </div>
              </div>
            </section>

            <section class="card overflow-hidden">
              <div class="flex items-center justify-between border-b border-line px-3 py-2">
                <h3 class="section-title text-base">Bitacora de pesajes</h3>
                <span class="text-[11px] text-muted">{{ mermasRegistradas.length }} vigentes</span>
              </div>
              <EmptyState v-if="!mermas.length" title="Sin pesajes" message="Registra la merma real en el panel derecho." />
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
                      <td class="td num text-xs">{{ fechaHora(m.fecha_hora) }}</td>
                      <td class="td text-xs">{{ m.categoria }}</td>
                      <td class="td text-[11px] text-muted">
                        <span v-if="m.taco_codigo_visible">{{ m.taco_codigo_visible }}</span>
                        <span v-else>Bloque</span>
                        <p v-if="m.cliente" class="truncate text-[10px]">{{ m.cliente }}</p>
                      </td>
                      <td class="td text-right num text-xs">{{ m.peso_kg.toFixed(3) }} kg</td>
                      <td class="td text-right num text-xs font-semibold">{{ m.merma_m3.toFixed(3) }} m³</td>
                      <td class="td"><EstadoBadge :estado="m.estado" size="xs" /></td>
                      <td class="td text-right">
                        <button
                          v-if="m.estado === 'REGISTRADA' && auth.can('mermas.anular') && bloque.estado !== 'Procesado' && bloque.estado !== 'Anulado'"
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
            </section>
          </div>

          <aside class="card card-pad h-fit">
            <div class="mb-3 flex items-center gap-2">
              <Scale class="h-4 w-4 text-navy" />
              <h3 class="section-title text-base">Nuevo pesaje real</h3>
            </div>
            <MermaForm
              :id-bloque="bloque.id_bloque"
              :densidad="bloque.densidad_kg_m3"
              :disabled="!auth.can('mermas.crear') || bloque.estado === 'Procesado' || bloque.estado === 'Anulado'"
              @saved="cargarDetalle"
            />
          </aside>
        </div>
      </template>
    </template>

    <AppModal :open="cierre.open" title="Faltante superior al umbral" size="md" @close="cierre.open = false">
      <div v-if="cierre.info" class="space-y-3">
        <p class="text-sm text-ink-soft">
          El cierre estricto rechazo el bloque porque el faltante inexplicado supera el umbral. Revisa la bitacora o autoriza el cierre.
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
      </div>
      <template #footer>
        <div class="flex justify-end gap-2">
          <AppButton variant="secondary" @click="cierre.open = false">Revisar pesajes</AppButton>
          <AppButton variant="danger" :loading="cierre.busy" @click="cerrarBloque(true)">Cerrar con faltante</AppButton>
        </div>
      </template>
    </AppModal>

    <ConfirmDialog
      :open="mermaAnular.open"
      title="Anular merma"
      :message="mermaAnular.merma ? `Se anulara el pesaje de ${mermaAnular.merma.peso_kg.toFixed(3)} kg.` : ''"
      confirm-label="Anular"
      tone="danger"
      :busy="mermaAnular.busy"
      require-motivo
      @close="mermaAnular.open = false"
      @confirm="anularMerma"
    />
  </AppShell>
</template>
