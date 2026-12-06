<script setup>
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { ArrowRight, Layers, RefreshCw, Scale, Scissors } from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import OrdenTrabajoCard from '../components/ui/OrdenTrabajoCard.vue';
import MermaForm from '../components/ui/MermaForm.vue';
import EstadoBadge from '../components/ui/EstadoBadge.vue';
import DensidadChip from '../components/ui/DensidadChip.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import AppSpinner from '../components/ui/AppSpinner.vue';
import AppButton from '../components/ui/AppButton.vue';
import MaquinaSelector from '../components/ui/MaquinaSelector.vue';
import FreshnessChip from '../components/ui/FreshnessChip.vue';
import { api } from '../api/actions';
import { mensajeDeError } from '../api/errors';
import { useAuthStore } from '../stores/auth';
import { useUiStore } from '../stores/ui';
import { useMaquina } from '../composables/useMaquina';
import { useQuery } from '../composables/useQuery';
import { useAutoRefresh } from '../composables/useAutoRefresh';
import { medidaPieza, m3, numeroPedido, unidades } from '../utils/format';

const auth = useAuthStore();
const ui = useUiStore();
const router = useRouter();
const { maquinas, id: maquinaId, requerida: maquinaRequerida } = useMaquina();

const consulta = useQuery({
  key: ['ordenes.cola', { limit: 50 }],
  fetcher: () => api.ordenes.cola({ limit: 50 }),
  maxAge: 30000
});

const cola = computed(() => consulta.data.value?.items || []);
const loading = consulta.loading;
const refreshing = consulta.refreshing;
const actualizadoEn = consulta.actualizadoEn;
const error = computed(() => (consulta.error.value ? mensajeDeError(consulta.error.value) : ''));
const idMantener = ref('');

const seleccionada = ref(null);
const ultima = ref(null);
const busy = ref(false);
const tab = ref('corte');

const contexto = computed(() => ultima.value || seleccionada.value);
const bloque = computed(() => contexto.value?.bloque || null);

watch(cola, (items) => {
  const keep = idMantener.value;
  if (keep) {
    const hit = items.find((o) => o.id_orden === keep);
    if (hit) {
      seleccionada.value = hit;
      idMantener.value = '';
      return;
    }
  }
  if (!seleccionada.value || !items.some((o) => o.id_orden === seleccionada.value.id_orden)) {
    if (!ultima.value) seleccionada.value = items[0] || null;
  }
}, { immediate: true });

async function cargar(mantenerId = '') {
  idMantener.value = mantenerId || '';
  await consulta.refrescar();
}

useAutoRefresh({
  areas: ['ordenes', 'tacos'],
  cada: 20000,
  alCambiar: () => cargar(),
  pausar: () => busy.value
});

function seleccionar(o) {
  ultima.value = null;
  seleccionada.value = o;
  tab.value = 'corte';
}

async function iniciar() {
  if (!seleccionada.value) return;
  if (maquinaRequerida.value && !maquinaId.value) {
    ui.error('Selecciona la maquina antes de iniciar el corte.');
    return;
  }
  busy.value = true;
  try {
    const data = await api.ordenes.iniciar(
      seleccionada.value.id_orden,
      seleccionada.value.version,
      maquinaId.value
    );
    ui.success('Corte iniciado.');
    await cargar(data.orden.id_orden);
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    busy.value = false;
  }
}

async function reportar({ cantidad, observaciones }) {
  if (!seleccionada.value) return;
  busy.value = true;
  try {
    const data = await api.ordenes.reportar({
      id_orden: seleccionada.value.id_orden,
      version: seleccionada.value.version,
      cantidad_reportada: cantidad,
      observaciones,
      id_maquina: seleccionada.value.id_maquina || maquinaId.value
    });
    ui.success(
      auth.can('ordenes.cerrar')
        ? 'Corte reportado. Registra la merma real y cierra la orden.'
        : 'Corte reportado. Registra la merma real; un jefe cerrara la orden.'
    );
    const refreshed = await api.ordenes.get(data.orden.id_orden);
    ultima.value = refreshed.orden;
    seleccionada.value = null;
    tab.value = 'merma';
    await cargar();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    busy.value = false;
  }
}

async function cerrar() {
  const orden = ultima.value || seleccionada.value;
  if (!orden) return;
  busy.value = true;
  try {
    await api.ordenes.cerrar({
      id_orden: orden.id_orden,
      version: orden.version,
      validacion: 'CONFORME'
    });
    ui.success('Orden cerrada. El taco queda Cortado; puedes liquidarlo desde el inventario.');
    ultima.value = null;
    await cargar();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    busy.value = false;
  }
}

async function refrescarContexto() {
  const orden = contexto.value;
  if (!orden) return;
  try {
    const data = await api.ordenes.get(orden.id_orden);
    if (ultima.value) ultima.value = data.orden;
    else seleccionada.value = data.orden;
  } catch (e) {
    /* el pesaje ya se guardo; el refresco es best-effort */
  }
}
</script>

<template>
  <AppShell>
    <PageHeader title="Terminal de planta" subtitle="Corte en curso, reporte de piezas y pesaje de merma">
      <template #actions>
        <FreshnessChip :ts="actualizadoEn" :refreshing="refreshing" />
        <AppButton variant="secondary" size="sm" :loading="loading || refreshing" @click="cargar()">
          <RefreshCw class="h-3.5 w-3.5" /> Actualizar
        </AppButton>
      </template>
    </PageHeader>

    <AppSpinner v-if="loading && !cola.length && !contexto" :loading="true" />
    <AppSpinner v-else-if="error && !cola.length && !contexto" :error="error" @retry="cargar()" />

    <template v-else>
      <div class="mb-3 flex flex-wrap items-center gap-2">
        <span class="chip border-sky-300 bg-sky-50 text-sky-800">
          <Layers class="h-3.5 w-3.5" /> En cola: <span class="num font-semibold">{{ cola.length }}</span>
        </span>
        <span v-if="bloque" class="chip border-line bg-white text-ink-soft">
          Bandeja: <span class="font-mono font-semibold">{{ bloque.codigo_lote || bloque.id_bloque }}</span>
          <span class="text-muted">· {{ (bloque.largo_restante_m || 0).toFixed(2) }} m restantes</span>
        </span>
        <span v-if="contexto?.maquina" class="chip border-emerald-300 bg-emerald-50 text-emerald-800">
          {{ contexto.maquina }}
        </span>
        <MaquinaSelector v-model="maquinaId" :maquinas="maquinas" compact />
        <span class="ml-auto text-[11px] text-muted">{{ auth.nombre }} · {{ auth.user?.turno || 'turno no definido' }}</span>
      </div>

      <div v-if="ultima" class="mb-3 rounded border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
        Corte reportado. Registra el peso real de la merma en el panel derecho.
        {{ auth.can('ordenes.cerrar') ? 'Luego cierra la orden.' : 'Un jefe de planta cerrara la orden.' }}
      </div>

      <EmptyState
        v-if="!contexto"
        title="Sin tacos en cola"
        message="No hay ordenes asignadas para este equipo. El jefe de planta debe crear ordenes desde el planificador."
      >
        <div class="mt-2 flex gap-2">
          <AppButton v-if="auth.can('tacos.list')" variant="secondary" size="sm" @click="router.push('/tacos')">Ver inventario</AppButton>
          <AppButton v-if="auth.can('bloques.list')" variant="secondary" size="sm" @click="router.push('/bloques')">Ver bloques</AppButton>
        </div>
      </EmptyState>

      <div v-else class="grid items-start gap-4 xl:grid-cols-[1fr_360px]">
        <section class="card card-pad">
          <div class="mb-3 flex gap-1 xl:hidden">
            <button
              class="rounded px-3 py-1.5 text-xs font-semibold"
              :class="tab === 'corte' ? 'bg-navy text-white' : 'bg-canvas text-muted'"
              @click="tab = 'corte'"
            >
              <Scissors class="mr-1 inline h-3.5 w-3.5" /> Corte
            </button>
            <button
              class="rounded px-3 py-1.5 text-xs font-semibold"
              :class="tab === 'merma' ? 'bg-navy text-white' : 'bg-canvas text-muted'"
              @click="tab = 'merma'"
            >
              <Scale class="mr-1 inline h-3.5 w-3.5" /> Merma
            </button>
          </div>

          <div :class="tab === 'corte' ? '' : 'hidden xl:block'">
            <OrdenTrabajoCard
              :orden="contexto"
              :busy="busy"
              :puede-operar="auth.can('ordenes.reportar')"
              :puede-cerrar-orden="auth.can('ordenes.cerrar')"
              @iniciar="iniciar"
              @reportar="reportar"
              @cerrar="cerrar"
            />
          </div>

          <div v-show="tab === 'merma'" class="xl:hidden">
            <MermaForm
              :id-orden="contexto?.id_orden"
              :id-taco="contexto?.id_taco"
              :id-bloque="contexto?.id_bloque"
              :densidad="contexto?.densidad_kg_m3"
              :disabled="!auth.can('mermas.crear') || bloque?.estado === 'Procesado' || bloque?.estado === 'Anulado'"
              @saved="refrescarContexto"
            />
          </div>

          <div v-if="seleccionada" class="mt-4 border-t border-line pt-3">
            <button class="text-[11px] font-semibold text-navy hover:underline" @click="router.push(`/sierra/${seleccionada.id_orden}`)">
              Abrir vista de sierra <ArrowRight class="inline h-3 w-3" />
            </button>
          </div>
        </section>

        <aside class="hidden xl:block">
          <section class="card card-pad sticky top-20">
            <MermaForm
              :id-orden="contexto?.id_orden"
              :id-taco="contexto?.id_taco"
              :id-bloque="contexto?.id_bloque"
              :densidad="contexto?.densidad_kg_m3"
              :disabled="!auth.can('mermas.crear') || bloque?.estado === 'Procesado' || bloque?.estado === 'Anulado'"
              @saved="refrescarContexto"
            />
            <p class="mt-2 text-[10px] leading-relaxed text-muted">
              La merma se descuenta del taco y del balance del bloque. El peso es el dato real de bascula, no la proyeccion de costra.
            </p>
          </section>
        </aside>
      </div>

      <section v-if="cola.length" class="card mt-4 overflow-hidden">
        <div class="flex items-center justify-between border-b border-line px-3 py-2">
          <h3 class="section-title text-base">Cola inmediata</h3>
          <span class="text-[11px] text-muted">{{ cola.length }} tacos asignados</span>
        </div>
        <div class="divide-y divide-line">
          <button
            v-for="o in cola"
            :key="o.id_orden"
            class="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-canvas"
            :class="seleccionada?.id_orden === o.id_orden ? 'bg-sky-50' : ''"
            @click="seleccionar(o)"
          >
            <span class="num w-8 shrink-0 text-center text-xs font-semibold text-muted">{{ o.taco?.secuencia }}</span>
            <div class="min-w-0 flex-1">
              <p class="truncate font-mono text-xs font-semibold text-ink">{{ o.taco?.codigo_visible }}</p>
              <p class="truncate text-[11px] text-muted">
                {{ numeroPedido(o.pedido) || o.id_pedido }} · {{ o.pedido?.cliente }} · {{ medidaPieza(o.largo_pieza_m, o.ancho_pieza_m, o.espesor_m) }}
              </p>
            </div>
            <div class="hidden shrink-0 text-right sm:block">
              <p class="num text-xs font-semibold text-ink">{{ unidades(o.cantidad_proyectada) }} pzas</p>
              <p class="text-[10px] text-muted">{{ m3(o.taco?.volumen_m3) }}</p>
            </div>
            <DensidadChip :kg="o.densidad_kg_m3" :codigo="o.bloque?.densidad_codigo" compact />
            <EstadoBadge :estado="o.estado" size="xs" />
            <ArrowRight class="h-4 w-4 shrink-0 text-muted" />
          </button>
        </div>
      </section>
    </template>
  </AppShell>
</template>
