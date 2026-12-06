<script setup>
import { computed, ref, watch } from 'vue';
import { AlertTriangle, Check, Search } from 'lucide-vue-next';
import AppModal from './AppModal.vue';
import AppButton from './AppButton.vue';
import DensidadChip from './DensidadChip.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { useUiStore } from '../../stores/ui';
import { fecha, medidaPieza, m3, numeroPedido, unidades, uuid } from '../../utils/format';

const props = defineProps({
  open: Boolean,
  idLinea: String,
  idTaco: String,
  densidad: [Number, String],
  titulo: { type: String, default: 'Asignar taco a pedido' }
});
const emit = defineEmits(['close', 'created']);

const ui = useUiStore();

const paso = ref('seleccion');
const opciones = ref([]);
const seleccion = ref(null);
const proyeccion = ref(null);
const pieza = ref(null);
const contexto = ref(null);
const loading = ref(false);
const busy = ref(false);
const error = ref('');
const texto = ref('');

const modo = computed(() => (props.idLinea ? 'taco' : props.idTaco ? 'pedido' : ''));

const opcionesFiltradas = computed(() => {
  const q = texto.value.trim().toLowerCase();
  if (!q) return opciones.value;
  return opciones.value.filter((o) => (o._busqueda || '').toLowerCase().includes(q));
});

watch(
  () => props.open,
  async (open) => {
    if (!open) return;
    paso.value = 'seleccion';
    seleccion.value = null;
    proyeccion.value = null;
    pieza.value = null;
    contexto.value = null;
    error.value = '';
    texto.value = '';
    await cargarOpciones();
  }
);

function cabeEnTaco(largo, ancho, taco) {
  const l = Number(largo) || 0;
  const a = Number(ancho) || 0;
  const L = Number(taco?.largo_taco_m) || 0;
  const A = Number(taco?.ancho_taco_m) || 0;
  if (!l || !a || !L || !A) return true;
  return (l <= L + 1e-6 && a <= A + 1e-6) || (a <= L + 1e-6 && l <= A + 1e-6);
}

async function cargarOpciones() {
  loading.value = true;
  error.value = '';
  try {
    const densidad = Number(props.densidad) || undefined;

    if (modo.value === 'taco') {
      const [pedidoData, tacosData, planData] = await Promise.all([
        api.pedidos.get(props.idLinea),
        api.tacos.list({ estado: 'Disponible', densidad_kg_m3: densidad, limit: 200 }),
        api.pedidos.plan(props.idLinea).catch(() => null)
      ]);
      const rindePorTaco = {};
      (planData?.asignaciones || []).forEach((a) => {
        rindePorTaco[String(a.id_taco)] = Number(a.rinde) || 0;
      });
      pieza.value = pedidoData.pedido;
      opciones.value = (tacosData.items || [])
        .filter((t) => cabeEnTaco(pedidoData.pedido.largo_m, pedidoData.pedido.ancho_m, t))
        .map((t) => ({
          ...t,
          _rinde: rindePorTaco[String(t.id_taco)] || 0,
          _busqueda: `${t.codigo_visible} ${t.codigo_lote} ${t.id_taco} ${rindePorTaco[String(t.id_taco)] || ''}`
        }));
    } else if (modo.value === 'pedido') {
      const [tacoData, pedidosData] = await Promise.all([
        api.tacos.get(props.idTaco),
        api.pedidos.list({ solo_pendientes: true, densidad_kg_m3: densidad, limit: 200 })
      ]);
      contexto.value = tacoData.taco;
      opciones.value = (pedidosData.items || [])
        .filter((p) => cabeEnTaco(p.largo_m, p.ancho_m, tacoData.taco))
        .map((p) => ({
          ...p,
          _busqueda: `${numeroPedido(p)} ${fecha(p.pedido_fecha)} ${p.id_pedido} ${p.cliente} ${p.nombre} ${p.codigo}`
        }));
    } else {
      opciones.value = [];
    }
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    loading.value = false;
  }
}

async function elegir(op) {
  seleccion.value = op;
  proyeccion.value = null;
  error.value = '';
  busy.value = true;
  try {
    const data =
      modo.value === 'taco'
        ? await api.ordenes.proyectar(op.id_taco, props.idLinea)
        : await api.ordenes.proyectar(props.idTaco, op.id_linea);
    proyeccion.value = data;
    paso.value = 'confirmar';
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    busy.value = false;
  }
}

async function confirmar() {
  if (!proyeccion.value) return;
  busy.value = true;
  error.value = '';
  try {
    const taco = proyeccion.value.taco;
    const pedido = proyeccion.value.pedido;
    const data = await api.ordenes.crear({
      id_taco: taco.id_taco,
      id_linea: pedido.id_linea,
      version_taco: taco.version,
      id_evento: uuid()
    });
    ui.success(
      data.idempotente
        ? 'La orden ya existia para este evento.'
        : `Orden ${data.orden.codigo || data.orden.id_orden} creada para ${pedido.cliente}.`
    );
    emit('created', data.orden);
    emit('close');
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AppModal :open="open" :title="titulo" :subtitle="modo === 'taco' ? 'Elige un taco disponible' : 'Elige la linea de pedido'" size="lg" @close="emit('close')">
    <div v-if="paso === 'seleccion'">
      <p v-if="pieza" class="mb-2 rounded border border-line bg-canvas/60 px-2.5 py-1.5 text-[11px] text-ink-soft">
        Pieza: <span class="num font-semibold">{{ medidaPieza(pieza.largo_m, pieza.ancho_m, pieza.espesor_m) }}</span>.
        Solo se listan tacos donde la pieza cabe geometricamente.
      </p>
      <p v-if="contexto" class="mb-2 rounded border border-line bg-canvas/60 px-2.5 py-1.5 font-mono text-[11px] text-ink-soft">
        Taco {{ contexto.codigo_visible }}: {{ contexto.largo_taco_m.toFixed(2) }} × {{ contexto.ancho_taco_m.toFixed(2) }} × {{ contexto.alto_taco_m.toFixed(2) }} m
      </p>
      <div class="relative mb-3">
        <Search class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
        <input v-model="texto" class="input pl-8 text-xs" :placeholder="modo === 'taco' ? 'Buscar taco o lote...' : 'Buscar pedido o cliente...'" />
      </div>

      <p v-if="error" class="mb-3 rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{{ error }}</p>

      <div v-if="loading" class="py-10 text-center text-sm text-muted">Cargando opciones...</div>
      <div v-else-if="!opcionesFiltradas.length" class="py-10 text-center text-sm text-muted">
        No hay {{ modo === 'taco' ? 'tacos disponibles' : 'pedidos pendientes' }} compatibles con esta densidad y dimensiones.
      </div>
      <div v-else class="max-h-[52vh] space-y-2 overflow-y-auto pr-1">
        <button
          v-for="op in opcionesFiltradas"
          :key="modo === 'taco' ? op.id_taco : op.id_linea"
          class="flex w-full items-center gap-3 rounded border border-line bg-white p-3 text-left transition-colors hover:border-navy hover:bg-navy/[0.03]"
          @click="elegir(op)"
        >
          <template v-if="modo === 'taco'">
            <div class="min-w-0 flex-1">
              <p class="font-mono text-sm font-semibold text-ink">{{ op.codigo_visible }}</p>
              <p class="text-[11px] text-muted">
                {{ op.codigo_lote }} · {{ op.largo_taco_m.toFixed(2) }} × {{ op.ancho_taco_m.toFixed(2) }} × {{ op.alto_taco_m.toFixed(2) }} m
                <span v-if="op._rinde" class="font-semibold text-emerald-700"> · rinde {{ op._rinde }}</span>
              </p>
            </div>
            <div class="text-right">
              <p class="num text-xs font-semibold">{{ m3(op.volumen_m3) }}</p>
              <DensidadChip :kg="op.densidad_kg_m3" :codigo="op.densidad_codigo" compact />
            </div>
          </template>
          <template v-else>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-semibold text-ink">{{ op.cliente }}</p>
              <p class="truncate text-[11px] text-muted">{{ op.nombre }}</p>
              <p class="mt-0.5 font-mono text-[10px] text-muted">{{ numeroPedido(op) }} · {{ fecha(op.pedido_fecha) }} · {{ op.codigo }}</p>
            </div>
            <div class="shrink-0 text-right">
              <p class="num text-sm font-semibold text-ink">{{ unidades(op.saldo_pendiente) }}</p>
              <p class="text-[10px] text-muted">pzas saldo</p>
              <p v-if="op.dias_atraso > 0" class="text-[10px] font-semibold text-bad">+{{ op.dias_atraso }} d</p>
            </div>
          </template>
          <Check class="h-4 w-4 shrink-0 text-muted" />
        </button>
      </div>
    </div>

    <div v-else-if="paso === 'confirmar' && proyeccion" class="space-y-4">
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="rounded border border-line bg-canvas/60 p-3">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Taco</p>
          <p class="mt-1 font-mono text-sm font-semibold text-ink">{{ proyeccion.taco.codigo_visible }}</p>
          <p class="text-[11px] text-muted">{{ proyeccion.bloque.codigo_lote }}</p>
          <DensidadChip class="mt-1" :kg="proyeccion.bloque.densidad_kg_m3" :codigo="proyeccion.bloque.densidad_codigo" compact />
        </div>
        <div class="rounded border border-line bg-canvas/60 p-3">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Pedido</p>
          <p class="mt-1 truncate text-sm font-semibold text-ink">{{ proyeccion.pedido.cliente }}</p>
          <p class="truncate text-[11px] text-muted">{{ proyeccion.pedido.nombre }}</p>
          <p class="mt-1 font-mono text-[10px] text-muted">{{ numeroPedido(proyeccion.pedido) }} · {{ fecha(proyeccion.pedido.pedido_fecha) }} · saldo {{ unidades(proyeccion.pedido.saldo_pendiente) }}</p>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div class="rounded border border-line p-2 text-center">
          <p class="text-[10px] uppercase text-muted">Piezas</p>
          <p class="num text-xl font-bold text-ink">{{ unidades(proyeccion.proyeccion.cantidad) }}</p>
        </div>
        <div class="rounded border border-line p-2 text-center">
          <p class="text-[10px] uppercase text-muted">Volumen</p>
          <p class="num text-sm font-bold text-ink">{{ m3(proyeccion.proyeccion.volumen_proyectado_m3) }}</p>
        </div>
        <div class="rounded border border-line p-2 text-center">
          <p class="text-[10px] uppercase text-muted">Proyeccion</p>
          <p class="text-[11px] font-semibold" :class="proyeccion.modo_sugerido === 'EMPIRICO' ? 'text-ok' : 'text-ink'">
            {{ proyeccion.modo_sugerido === 'EMPIRICO' ? 'EMPIRICA' : 'GEOMETRICA' }}
          </p>
        </div>
        <div class="rounded border border-line p-2 text-center">
          <p class="text-[10px] uppercase text-muted">Exceso</p>
          <p class="num text-sm font-bold" :class="proyeccion.proyeccion.exceso_sobre_saldo > 0 ? 'text-warn' : 'text-ink'">
            {{ unidades(proyeccion.proyeccion.exceso_sobre_saldo) }}
          </p>
        </div>
      </div>

      <div class="rounded border border-line bg-canvas/60 p-3 text-[11px] text-ink-soft">
        <p><span class="text-muted">Especificacion:</span> {{ medidaPieza(proyeccion.pedido.largo_m, proyeccion.pedido.ancho_m, proyeccion.pedido.espesor_m) }}</p>
        <p class="mt-1"><span class="text-muted">Taco:</span> {{ proyeccion.taco.largo_taco_m.toFixed(2) }} × {{ proyeccion.taco.ancho_taco_m.toFixed(2) }} × {{ proyeccion.taco.alto_taco_m.toFixed(2) }} m</p>
        <p class="mt-1"><span class="text-muted">Geometrico:</span> {{ unidades(proyeccion.proyeccion_geometrica.cantidad) }} piezas · {{ m3(proyeccion.proyeccion_geometrica.volumen_proyectado_m3) }}</p>
      </div>

      <div v-if="proyeccion.modo_sugerido === 'EMPIRICO'" class="rounded border border-ok/30 bg-ok-soft p-3 text-[11px] text-ink">
        <p class="font-semibold text-ok">Rendimiento empirico · {{ proyeccion.rendimiento.muestras }} muestra(s)</p>
        <p class="mt-1">
          Se usara el rendimiento medido:
          <span class="num font-semibold">{{ unidades(proyeccion.proyeccion.cantidad) }}</span> piezas por taco.
        </p>
        <p class="mt-0.5 text-ink-soft">
          Fuente {{ proyeccion.rendimiento.fuente }} · diferencia vs geometrico
          {{ proyeccion.proyeccion.delta_unidades > 0 ? '+' : '' }}{{ unidades(proyeccion.proyeccion.delta_unidades) }} piezas.
        </p>
      </div>

      <p v-if="proyeccion.advertencia_empirico" class="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
        <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0" />
        {{ proyeccion.advertencia_empirico }}
      </p>

      <p v-if="proyeccion.advertencia_sobreproduccion" class="flex items-start gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
        <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0" />
        La proyeccion supera el saldo del pedido. La orden se puede crear, pero quedara sobreproduccion.
      </p>

      <p v-if="error" class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{{ error }}</p>
    </div>

    <template #footer>
      <div class="flex justify-end gap-2">
        <AppButton v-if="paso === 'confirmar'" variant="secondary" @click="paso = 'seleccion'">Volver</AppButton>
        <AppButton variant="secondary" @click="emit('close')">Cancelar</AppButton>
        <AppButton v-if="paso === 'confirmar'" variant="primary" :loading="busy" @click="confirmar">
          Crear orden
        </AppButton>
      </div>
    </template>
  </AppModal>
</template>
