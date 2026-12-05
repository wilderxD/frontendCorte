<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { AlertTriangle, ArrowLeft, Layers, RefreshCw } from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import OrdenTrabajoCard from '../components/ui/OrdenTrabajoCard.vue';
import MermaForm from '../components/ui/MermaForm.vue';
import EstadoBadge from '../components/ui/EstadoBadge.vue';
import DensidadChip from '../components/ui/DensidadChip.vue';
import AppButton from '../components/ui/AppButton.vue';
import AppSpinner from '../components/ui/AppSpinner.vue';
import MaquinaSelector from '../components/ui/MaquinaSelector.vue';
import { api } from '../api/actions';
import { mensajeDeError } from '../api/errors';
import { useAuthStore } from '../stores/auth';
import { useUiStore } from '../stores/ui';
import { useMaquina } from '../composables/useMaquina';
import { m3, unidades } from '../utils/format';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const ui = useUiStore();
const { maquinas, id: maquinaId, requerida: maquinaRequerida } = useMaquina();

const idOrden = computed(() => String(route.params.idOrden));
const orden = ref(null);
const tacos = ref([]);
const loading = ref(true);
const busy = ref(false);
const error = ref('');

const tacoActual = computed(() =>
  tacos.value.find((t) => String(t.id_taco) === String(orden.value?.id_taco)) || orden.value?.taco || null
);

const timeline = computed(() => {
  if (!tacos.value.length) return null;
  const finMax = Math.max(...tacos.value.map((t) => Number(t.posicion_fin_m) || 0), 0);
  const restante = Number(orden.value?.bloque?.largo_restante_m) || 0;
  const total = finMax + restante;
  if (!total) return null;
  const segmentos = tacos.value
    .slice()
    .sort((a, b) => a.posicion_inicio_m - b.posicion_inicio_m)
    .map((t) => ({
      ...t,
      width: ((Number(t.posicion_fin_m) - Number(t.posicion_inicio_m)) / total) * 100,
      actual: String(t.id_taco) === String(orden.value?.id_taco)
    }));
  if (restante > 0.0005) {
    segmentos.push({
      id_taco: '__libre',
      estado: 'Libre',
      width: (restante / total) * 100,
      actual: false,
      codigo_visible: 'Libre'
    });
  }
  return { total, segmentos };
});

const costra = computed(() => Number(auth.config?.merma_estimada_m || 0));

async function cargar() {
  loading.value = true;
  error.value = '';
  try {
    const data = await api.ordenes.get(idOrden.value);
    orden.value = data.orden;
    if (auth.can('tacos.list')) {
      const t = await api.tacos.list({ id_bloque: data.orden.id_bloque, limit: 200 });
      tacos.value = t.items || [];
    }
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    loading.value = false;
  }
}

onMounted(cargar);
watch(idOrden, cargar);

async function iniciar() {
  if (maquinaRequerida.value && !maquinaId.value) {
    ui.error('Selecciona la maquina antes de iniciar el corte.');
    return;
  }
  busy.value = true;
  try {
    await api.ordenes.iniciar(orden.value.id_orden, orden.value.version, maquinaId.value);
    ui.success('Corte iniciado.');
    await cargar();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    busy.value = false;
  }
}

async function reportar({ cantidad, observaciones }) {
  busy.value = true;
  try {
    await api.ordenes.reportar({
      id_orden: orden.value.id_orden,
      version: orden.value.version,
      cantidad_reportada: cantidad,
      observaciones,
      id_maquina: orden.value.id_maquina || maquinaId.value
    });
    ui.success(
      auth.can('ordenes.cerrar')
        ? 'Corte reportado. Registra la merma y cierra la orden.'
        : 'Corte reportado. Registra la merma; un jefe cerrara la orden.'
    );
    await cargar();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    busy.value = false;
  }
}

async function cerrar() {
  busy.value = true;
  try {
    await api.ordenes.cerrar({
      id_orden: orden.value.id_orden,
      version: orden.value.version,
      validacion: 'CONFORME'
    });
    ui.success('Orden cerrada. El taco queda Cortado; puedes liquidarlo desde el inventario.');
    await cargar();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    busy.value = false;
  }
}

function colorTaco(t) {
  if (t.id_taco === '__libre') return 'bg-sky-100';
  if (t.actual) return 'bg-navy';
  if (t.estado === 'Liquidado' || t.estado === 'Cortado') return 'bg-emerald-400';
  if (t.estado === 'Disponible') return 'bg-slate-300';
  if (t.estado === 'Scrap') return 'bg-red-400';
  return 'bg-sky-400';
}
</script>

<template>
  <AppShell>
    <AppSpinner v-if="loading && !orden" :loading="true" />
    <AppSpinner v-else-if="error" :error="error" @retry="cargar" />
    <template v-else-if="orden">
      <PageHeader :title="`Orden de corte · ${orden.taco?.codigo_visible || orden.id_taco}`" :subtitle="`${orden.codigo || orden.id_orden} · ${orden.pedido?.cliente || ''}`">
        <template #actions>
          <AppButton variant="secondary" size="sm" @click="router.push('/terminal')">
            <ArrowLeft class="h-3.5 w-3.5" /> Terminal
          </AppButton>
          <AppButton variant="secondary" size="sm" :loading="loading" @click="cargar">
            <RefreshCw class="h-3.5 w-3.5" /> Actualizar
          </AppButton>
        </template>
      </PageHeader>

      <div class="mb-3 flex flex-wrap items-center gap-2">
        <span class="font-mono text-sm font-semibold text-ink">{{ orden.bloque?.codigo_lote }}</span>
        <DensidadChip :kg="orden.densidad_kg_m3" :codigo="orden.bloque?.densidad_codigo" />
        <EstadoBadge :estado="orden.estado" />
        <span class="text-[11px] text-muted">{{ m3(orden.bloque?.volumen_total_m3) }} totales · {{ (orden.bloque?.largo_restante_m || 0).toFixed(2) }} m restantes</span>
        <span v-if="orden.maquina" class="chip border-emerald-300 bg-emerald-50 text-emerald-800">{{ orden.maquina }}</span>
        <MaquinaSelector v-model="maquinaId" :maquinas="maquinas" compact />
        <span class="ml-auto text-[11px] text-muted">Proyeccion: {{ orden.rendimiento_modo || 'GEOMETRICO' }}</span>
      </div>

      <section v-if="timeline" class="card card-pad">
        <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h3 class="section-title text-base">Avance longitudinal del bloque</h3>
          <p class="text-[11px] text-muted">
            {{ timeline.total.toFixed(2) }} m totales · {{ tacos.length }} tacos
          </p>
        </div>
        <div class="flex h-7 w-full overflow-hidden rounded border border-line bg-canvas">
          <div
            v-for="t in timeline.segmentos"
            :key="t.id_taco"
            class="flex h-full items-center justify-center border-r border-white/40 transition-all last:border-0"
            :class="colorTaco(t)"
            :style="{ width: `${t.width}%` }"
            :title="`${t.codigo_visible} · ${t.estado}`"
          >
            <span v-if="t.width > 6" class="truncate px-1 text-[9px] font-semibold" :class="t.actual ? 'text-white' : 'text-ink/70'">
              {{ t.codigo_visible }}
            </span>
          </div>
        </div>
        <div class="mt-2 flex flex-wrap gap-3 text-[10px] text-muted">
          <span class="flex items-center gap-1"><span class="h-2 w-2 rounded-sm bg-navy"></span> En corte</span>
          <span class="flex items-center gap-1"><span class="h-2 w-2 rounded-sm bg-emerald-400"></span> Cortado / liquidado</span>
          <span class="flex items-center gap-1"><span class="h-2 w-2 rounded-sm bg-slate-300"></span> Disponible</span>
          <span class="flex items-center gap-1"><span class="h-2 w-2 rounded-sm bg-sky-100"></span> Libre</span>
        </div>
      </section>

      <div class="mt-4 grid items-start gap-4 xl:grid-cols-[1fr_360px]">
        <div class="space-y-4">
          <section class="card card-pad">
            <OrdenTrabajoCard
              :orden="orden"
              :busy="busy"
              :puede-operar="auth.can('ordenes.reportar')"
              :puede-cerrar-orden="auth.can('ordenes.cerrar')"
              @iniciar="iniciar"
              @reportar="reportar"
              @cerrar="cerrar"
            />
          </section>

          <section class="card card-pad">
            <div class="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2">
              <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div class="text-[11px] leading-relaxed text-amber-800">
                <p class="font-semibold">Material no aprovechado (proyeccion)</p>
                <p>
                  El sistema reserva {{ costra.toFixed(2) }} m de material no aprovechado para proyectar el corte.
                  Es una estimacion de planificacion: la merma real se registra pesada en bascula.
                </p>
              </div>
            </div>

            <div class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div class="rounded border border-line bg-canvas/60 p-2 text-center">
                <p class="text-[10px] uppercase text-muted">Taco</p>
                <p class="num text-sm font-bold text-ink">{{ m3(tacoActual?.volumen_m3) }}</p>
              </div>
              <div class="rounded border border-line bg-canvas/60 p-2 text-center">
                <p class="text-[10px] uppercase text-muted">Producido</p>
                <p class="num text-sm font-bold text-emerald-700">{{ m3(tacoActual?.volumen_producido_m3) }}</p>
              </div>
              <div class="rounded border border-line bg-canvas/60 p-2 text-center">
                <p class="text-[10px] uppercase text-muted">Merma</p>
                <p class="num text-sm font-bold text-amber-700">{{ m3(tacoActual?.volumen_merma_m3) }}</p>
              </div>
              <div class="rounded border border-line bg-canvas/60 p-2 text-center">
                <p class="text-[10px] uppercase text-muted">Sobrante</p>
                <p class="num text-sm font-bold text-sky-700">{{ m3(tacoActual?.volumen_sobrante_m3) }}</p>
              </div>
            </div>

            <div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span class="text-muted">
                Proyectado <span class="num font-semibold text-ink">{{ unidades(orden.cantidad_proyectada) }}</span> piezas
                · reportado <span class="num font-semibold text-ink">{{ unidades(orden.cantidad_reportada) }}</span>
              </span>
              <span v-if="orden.taco" class="font-mono text-[10px] text-muted">{{ orden.taco.largo_taco_m.toFixed(2) }} × {{ orden.taco.ancho_taco_m.toFixed(2) }} × {{ orden.taco.alto_taco_m.toFixed(2) }} m</span>
            </div>
          </section>
        </div>

        <aside>
          <section class="card card-pad">
            <MermaForm
              :id-orden="orden.id_orden"
              :id-taco="orden.id_taco"
              :id-bloque="orden.id_bloque"
              :densidad="orden.densidad_kg_m3"
              :disabled="!auth.can('mermas.crear') || orden.bloque?.estado === 'Procesado' || orden.bloque?.estado === 'Anulado'"
              @saved="cargar"
            />
          </section>
          <section class="card card-pad mt-3">
            <div class="flex items-center gap-2">
              <Layers class="h-4 w-4 text-muted" />
              <p class="text-[11px] text-muted">El taco pasa a Cortado al reportar. La orden se cierra por separado; la liquidacion del taco se hace desde el inventario.</p>
            </div>
          </section>
        </aside>
      </div>
    </template>
  </AppShell>
</template>
