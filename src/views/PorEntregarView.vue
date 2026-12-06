<script setup>
import { computed, onMounted, ref } from 'vue';
import { CheckCircle2, ClipboardCheck, Factory, RefreshCw, User } from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import AppButton from '../components/ui/AppButton.vue';
import AppSpinner from '../components/ui/AppSpinner.vue';
import AppModal from '../components/ui/AppModal.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import DensidadChip from '../components/ui/DensidadChip.vue';
import FreshnessChip from '../components/ui/FreshnessChip.vue';
import { api } from '../api/actions';
import { mensajeDeError } from '../api/errors';
import { useUiStore } from '../stores/ui';
import { fecha, hora, m3, medidaPieza, numeroPedido, unidades } from '../utils/format';
import { useAutoRefresh } from '../composables/useAutoRefresh';

const ui = useUiStore();

const items = ref([]);
const total = ref(0);
const loading = ref(true);
const refreshing = ref(false);
const actualizadoEn = ref(0);
const error = ref('');

const seleccion = ref(null);
const validacion = ref('CONFORME');
const observaciones = ref('');
const busy = ref(false);
const formError = ref('');

const resumen = computed(() => {
  const acc = { ordenes: items.value.length, piezas: 0, proyectadas: 0, desviacion: 0 };
  items.value.forEach((o) => {
    acc.piezas += Number(o.cantidad_reportada || 0);
    acc.proyectadas += Number(o.cantidad_proyectada || 0);
    acc.desviacion += Number(o.desviacion_unidades || 0);
  });
  return acc;
});

function claseDesviacion(pct) {
  const valor = Number(pct) || 0;
  if (valor > 5) return 'text-bad';
  if (valor > 0) return 'text-warn';
  return 'text-ok';
}

async function cargar(silencioso = false) {
  if (silencioso) refreshing.value = true;
  else loading.value = true;
  error.value = '';
  try {
    const data = await api.ordenes.list({ estado: 'REPORTADA', limit: 200, offset: 0 });
    items.value = data.items || [];
    total.value = data.total || 0;
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    loading.value = false;
    refreshing.value = false;
    actualizadoEn.value = Date.now();
  }
}

onMounted(cargar);

useAutoRefresh({
  areas: ['ordenes'],
  cada: 20000,
  alCambiar: () => cargar(true),
  pausar: () => busy.value || Boolean(seleccion.value)
});

function abrir(orden) {
  seleccion.value = orden;
  validacion.value = 'CONFORME';
  observaciones.value = '';
  formError.value = '';
}

function cerrarModal() {
  if (busy.value) return;
  seleccion.value = null;
}

async function validar() {
  if (!seleccion.value) return;
  busy.value = true;
  formError.value = '';
  try {
    const data = await api.ordenes.cerrar({
      id_orden: seleccion.value.id_orden,
      version: seleccion.value.version,
      validacion: validacion.value,
      observaciones: observaciones.value.trim() || undefined
    });
    const cerrada = data.orden;
    ui.success(
      validacion.value === 'CONFORME'
        ? `Orden ${cerrada.codigo || cerrada.id_orden} validada y cerrada.`
        : `Orden ${cerrada.codigo || cerrada.id_orden} cerrada con observacion.`
    );
    seleccion.value = null;
    await cargar();
  } catch (e) {
    formError.value = mensajeDeError(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AppShell>
    <PageHeader title="Por entregar" subtitle="Ordenes reportadas por planta pendientes de validacion del jefe">
      <template #actions>
        <FreshnessChip :ts="actualizadoEn" :refreshing="refreshing" />
        <AppButton variant="secondary" size="sm" :loading="loading" @click="cargar()">
          <RefreshCw class="h-3.5 w-3.5" /> Actualizar
        </AppButton>
      </template>
    </PageHeader>

    <AppSpinner v-if="loading && !items.length" :loading="true" />
    <AppSpinner v-else-if="error && !items.length" :error="error" @retry="cargar()" />

    <template v-else>
      <div class="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div class="card p-3">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Ordenes</p>
          <p class="num mt-1 text-xl font-bold text-ink">{{ resumen.ordenes }}</p>
        </div>
        <div class="card p-3">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Piezas reportadas</p>
          <p class="num mt-1 text-xl font-bold text-ink">{{ unidades(resumen.piezas) }}</p>
        </div>
        <div class="card p-3">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Piezas proyectadas</p>
          <p class="num mt-1 text-xl font-bold text-ink">{{ unidades(resumen.proyectadas) }}</p>
        </div>
        <div class="card p-3">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Desviacion total</p>
          <p class="num mt-1 text-xl font-bold" :class="resumen.desviacion < 0 ? 'text-warn' : 'text-ink'">
            {{ resumen.desviacion > 0 ? '+' : '' }}{{ unidades(resumen.desviacion) }}
          </p>
        </div>
      </div>

      <EmptyState
        v-if="!items.length"
        title="No hay ordenes por validar"
        message="Cuando un operario reporte un corte, aparecera aqui para que el jefe lo valide y cierre."
      >
        <template #icon><ClipboardCheck class="h-5 w-5" /></template>
      </EmptyState>

      <section v-else class="card overflow-hidden">
        <div class="table-wrap">
          <table class="w-full border-collapse">
            <thead>
              <tr>
                <th class="th">Orden</th>
                <th class="th">Pedido / cliente</th>
                <th class="th">Operario</th>
                <th class="th">Maquina</th>
                <th class="th">Medidas</th>
                <th class="th text-right">Reportado</th>
                <th class="th text-right">Desviacion</th>
                <th class="th">Reportado el</th>
                <th class="th"></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="o in items" :key="o.id_orden" class="row-hover">
                <td class="td">
                  <p class="font-mono text-xs font-semibold text-ink">{{ o.codigo || o.id_orden }}</p>
                  <p class="font-mono text-[10px] text-muted">{{ o.taco?.codigo_visible || o.id_taco }}</p>
                </td>
                <td class="td">
                  <p class="font-mono text-xs font-semibold text-ink">{{ numeroPedido(o.pedido) || o.id_pedido }}</p>
                  <p class="truncate text-[11px] text-ink-soft">{{ o.pedido?.cliente || '—' }}</p>
                  <p class="num text-[10px] text-muted">{{ fecha(o.pedido?.pedido_fecha) }}</p>
                </td>
                <td class="td">
                  <p class="flex items-center gap-1 text-[11px] text-ink-soft">
                    <User class="h-3 w-3 text-muted" />
                    {{ o.usuario_reporte_nombre || o.id_usuario_reporte || 'Sin operador' }}
                  </p>
                </td>
                <td class="td">
                  <p class="flex items-center gap-1 text-[11px] text-ink-soft">
                    <Factory class="h-3 w-3 text-muted" />
                    {{ o.maquina || 'Sin maquina' }}
                  </p>
                </td>
                <td class="td">
                  <p class="num text-[11px] text-ink-soft">
                    {{ medidaPieza(o.largo_pieza_m, o.ancho_pieza_m, o.espesor_m) }}
                  </p>
                  <DensidadChip
                    class="mt-0.5"
                    :kg="o.densidad_kg_m3"
                    :codigo="o.densidad_kg_m3 ? `D-${Math.round(o.densidad_kg_m3)}` : 'S/D'"
                    compact
                  />
                </td>
                <td class="td text-right">
                  <p class="num text-xs font-semibold text-ink">{{ unidades(o.cantidad_reportada) }}</p>
                  <p class="num text-[10px] text-muted">de {{ unidades(o.cantidad_proyectada) }}</p>
                </td>
                <td class="td text-right">
                  <p class="num text-xs font-semibold" :class="claseDesviacion(o.desviacion_pct)">
                    {{ o.desviacion_pct > 0 ? '+' : '' }}{{ o.desviacion_pct }}%
                  </p>
                  <p class="num text-[10px] text-muted">
                    {{ o.desviacion_unidades > 0 ? '+' : '' }}{{ unidades(o.desviacion_unidades) }}
                  </p>
                </td>
                <td class="td">
                  <p class="num text-[11px] text-ink-soft">{{ fecha(o.fecha_reporte) }}</p>
                  <p class="num text-[10px] text-muted">{{ hora(o.fecha_reporte) }}</p>
                </td>
                <td class="td text-right">
                  <AppButton variant="primary" size="sm" @click="abrir(o)">
                    <CheckCircle2 class="h-3.5 w-3.5" /> Validar
                  </AppButton>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <p v-if="total > items.length" class="mt-2 text-center text-[11px] text-muted">
        Mostrando {{ items.length }} de {{ total }} ordenes reportadas.
      </p>
    </template>

    <AppModal
      :open="Boolean(seleccion)"
      title="Validar y cerrar orden"
      :subtitle="seleccion ? `${seleccion.codigo || seleccion.id_orden} · ${seleccion.pedido?.cliente || ''}` : ''"
      size="md"
      @close="cerrarModal"
    >
      <div v-if="seleccion" class="space-y-4">
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="rounded border border-line bg-canvas/60 p-3">
            <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Corte</p>
            <p class="mt-1 text-sm font-semibold text-ink">{{ seleccion.pedido?.nombre || seleccion.id_pedido }}</p>
            <p class="mt-0.5 font-mono text-[10px] text-muted">
              {{ numeroPedido(seleccion.pedido) || seleccion.id_pedido }} · {{ fecha(seleccion.pedido?.pedido_fecha) }}
            </p>
            <p class="mt-0.5 num text-[11px] text-ink-soft">
              {{ medidaPieza(seleccion.largo_pieza_m, seleccion.ancho_pieza_m, seleccion.espesor_m) }}
            </p>
          </div>
          <div class="rounded border border-line bg-canvas/60 p-3">
            <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Reporte</p>
            <p class="mt-1 text-sm font-semibold text-ink">
              {{ unidades(seleccion.cantidad_reportada) }} de {{ unidades(seleccion.cantidad_proyectada) }} piezas
            </p>
            <p class="mt-0.5 text-[11px]" :class="claseDesviacion(seleccion.desviacion_pct)">
              Desviacion {{ seleccion.desviacion_pct > 0 ? '+' : '' }}{{ seleccion.desviacion_pct }}%
              · {{ m3(seleccion.volumen_real_m3) }}
            </p>
          </div>
        </div>

        <div class="rounded border border-line bg-canvas/60 p-3 text-[11px] text-ink-soft">
          <p><span class="text-muted">Operario:</span> {{ seleccion.usuario_reporte_nombre || seleccion.id_usuario_reporte || '—' }}</p>
          <p class="mt-1"><span class="text-muted">Maquina:</span> {{ seleccion.maquina || '—' }}</p>
          <p class="mt-1"><span class="text-muted">Taco:</span> {{ seleccion.taco?.codigo_visible || seleccion.id_taco }}</p>
        </div>

        <fieldset>
          <legend class="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">Validacion</legend>
          <div class="grid gap-2 sm:grid-cols-2">
            <label
              class="flex cursor-pointer items-start gap-2 rounded border p-3 text-xs transition-colors"
              :class="validacion === 'CONFORME' ? 'border-ok bg-ok-soft text-ink' : 'border-line bg-white text-ink-soft'"
            >
              <input v-model="validacion" type="radio" value="CONFORME" class="mt-0.5" />
              <span>
                <span class="block font-semibold">Conforme</span>
                <span class="block text-[11px] text-muted">El corte cumple con lo reportado.</span>
              </span>
            </label>
            <label
              class="flex cursor-pointer items-start gap-2 rounded border p-3 text-xs transition-colors"
              :class="validacion === 'CON_OBSERVACION' ? 'border-warn bg-warn-soft text-ink' : 'border-line bg-white text-ink-soft'"
            >
              <input v-model="validacion" type="radio" value="CON_OBSERVACION" class="mt-0.5" />
              <span>
                <span class="block font-semibold">Con observacion</span>
                <span class="block text-[11px] text-muted">Se cierra dejando constancia de la diferencia.</span>
              </span>
            </label>
          </div>
        </fieldset>

        <label class="block">
          <span class="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-muted">Observaciones</span>
          <textarea
            v-model="observaciones"
            rows="3"
            maxlength="1000"
            class="input w-full text-xs"
            placeholder="Opcional: detalle de la validacion o de la desviacion."
          ></textarea>
        </label>

        <p v-if="formError" class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{{ formError }}</p>
      </div>

      <template #footer>
        <div class="flex justify-end gap-2">
          <AppButton variant="secondary" :disabled="busy" @click="cerrarModal">Cancelar</AppButton>
          <AppButton variant="primary" :loading="busy" @click="validar">
            <CheckCircle2 class="h-3.5 w-3.5" /> Validar y cerrar
          </AppButton>
        </div>
      </template>
    </AppModal>
  </AppShell>
</template>
