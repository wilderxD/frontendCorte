<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { Ban, Plus, RefreshCw, Search } from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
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
import { fechaHora, unidades } from '../utils/format';

const auth = useAuthStore();
const catalogo = useCatalogoStore();
const ui = useUiStore();

const lista = ref({ items: [], total: 0, resumen: {} });
const loading = ref(true);
const error = ref('');
const filtros = reactive({ tipo_pieza: '', vigencia: 'true', texto: '' });

const alta = reactive({
  open: false,
  busy: false,
  error: '',
  tipo_pieza: 'PLANCHA',
  medida_producto: '',
  alto_taco_cm: 120,
  ancho_taco_cm: 100,
  largo_taco_cm: 208,
  rendimiento_unidades: '',
  muestras: 1,
  fuente: 'MEDIDO',
  notas: ''
});

const baja = reactive({ open: false, item: null, busy: false });

let timer = null;

const resumen = computed(() => lista.value.resumen || {});

async function cargar() {
  loading.value = true;
  error.value = '';
  try {
    const payload = { limit: 200 };
    if (filtros.tipo_pieza) payload.tipo_pieza = filtros.tipo_pieza;
    if (filtros.vigencia === 'true') payload.vigente = true;
    else if (filtros.vigencia === 'false') payload.vigente = false;
    if (filtros.texto.trim()) payload.texto = filtros.texto.trim();
    lista.value = await api.rendimientos.list(payload);
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  await catalogo.load().catch(() => {});
  cargar();
});

function buscar() {
  clearTimeout(timer);
  timer = setTimeout(cargar, 320);
}

async function crear() {
  alta.error = '';
  if (!alta.medida_producto.trim()) {
    alta.error = 'Ingresa la medida del producto.';
    return;
  }
  const rend = Number(alta.rendimiento_unidades);
  if (!(rend > 0) || Math.floor(rend) !== rend) {
    alta.error = 'El rendimiento debe ser un entero mayor que cero.';
    return;
  }
  alta.busy = true;
  try {
    await api.rendimientos.crear({
      tipo_pieza: alta.tipo_pieza,
      medida_producto: alta.medida_producto.trim(),
      alto_taco_cm: Number(alta.alto_taco_cm),
      ancho_taco_cm: Number(alta.ancho_taco_cm),
      largo_taco_cm: Number(alta.largo_taco_cm),
      rendimiento_unidades: rend,
      muestras: Number(alta.muestras) || 1,
      fuente: alta.fuente,
      notas: alta.notas.trim()
    });
    ui.success('Rendimiento registrado.');
    alta.open = false;
    alta.medida_producto = '';
    alta.rendimiento_unidades = '';
    alta.notas = '';
    await cargar();
  } catch (e) {
    alta.error = mensajeDeError(e);
  } finally {
    alta.busy = false;
  }
}

async function desactivar(motivo) {
  baja.busy = true;
  try {
    await api.rendimientos.desactivar({ id_rendimiento: baja.item.id_rendimiento, motivo });
    ui.success('Rendimiento desactivado. Las sugerencias usaran el geometrico.');
    baja.open = false;
    await cargar();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    baja.busy = false;
  }
}
</script>

<template>
  <AppShell>
    <PageHeader title="Rendimientos empiricos" subtitle="Aprendizaje desde reportes reales y ajuste manual por taco">
      <template #actions>
        <AppButton variant="secondary" size="sm" :loading="loading" @click="cargar">
          <RefreshCw class="h-3.5 w-3.5" /> Actualizar
        </AppButton>
        <AppButton v-if="auth.can('rendimientos.crear')" variant="primary" size="sm" @click="alta.open = true">
          <Plus class="h-3.5 w-3.5" /> Nuevo rendimiento
        </AppButton>
      </template>
    </PageHeader>

    <div class="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Registros</p>
        <p class="num text-xl font-bold text-ink">{{ resumen.total || 0 }}</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Vigentes</p>
        <p class="num text-xl font-bold text-emerald-700">{{ resumen.vigentes || 0 }}</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Muestras acumuladas</p>
        <p class="num text-xl font-bold text-ink">{{ unidades(resumen.muestras || 0) }}</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Tipos</p>
        <p class="mt-1 flex flex-wrap gap-1">
          <span v-for="(v, k) in resumen.por_tipo_pieza || {}" :key="k" class="chip border-line bg-canvas px-1.5 py-0.5 text-[9px] text-muted">
            {{ k }}: {{ v }}
          </span>
        </p>
      </div>
    </div>

    <section class="card overflow-hidden">
      <div class="border-b border-line p-3">
        <div class="flex flex-wrap items-center gap-2">
          <div class="relative min-w-[200px] flex-1">
            <Search class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input v-model="filtros.texto" class="input h-9 pl-8 text-xs" placeholder="Buscar medida o nota..." @input="buscar" />
          </div>
          <select v-model="filtros.tipo_pieza" class="select h-9 w-auto text-xs" @change="cargar">
            <option value="">Todo tipo</option>
            <option v-for="t in catalogo.tiposPieza" :key="t" :value="t">{{ t }}</option>
          </select>
          <select v-model="filtros.vigencia" class="select h-9 w-auto text-xs" @change="cargar">
            <option value="true">Vigentes</option>
            <option value="false">Inactivos</option>
            <option value="">Todos</option>
          </select>
        </div>
      </div>

      <AppSpinner v-if="loading && !lista.items.length" :loading="true" />
      <AppSpinner v-else-if="error" :error="error" @retry="cargar" />
      <EmptyState v-else-if="!lista.items.length" title="Sin rendimientos" message="Se aprende automaticamente al reportar cortes reales." />
      <div v-else class="table-wrap">
        <table class="w-full border-collapse">
          <thead class="bg-canvas/60">
            <tr>
              <th class="th">Tipo / medida</th>
              <th class="th">Taco (cm)</th>
              <th class="th text-right">Rendimiento</th>
              <th class="th text-right">Muestras</th>
              <th class="th">Fuente</th>
              <th class="th">Vigencia</th>
              <th class="th">Actualizado</th>
              <th class="th"></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in lista.items" :key="r.id_rendimiento" class="row-hover">
              <td class="td">
                <p class="text-xs font-semibold text-ink">{{ r.tipo_pieza }}</p>
                <p class="font-mono text-[11px] text-ink-soft">{{ r.medida_producto }}</p>
                <p v-if="r.notas" class="truncate text-[10px] text-muted">{{ r.notas }}</p>
              </td>
              <td class="td num text-[11px] text-ink-soft">{{ r.alto_taco_cm }} × {{ r.ancho_taco_cm }} × {{ r.largo_taco_cm }}</td>
              <td class="td text-right">
                <span class="num text-sm font-bold text-ink">{{ r.rendimiento_unidades }}</span>
                <span class="text-[10px] text-muted"> pzas</span>
              </td>
              <td class="td text-right num text-xs">{{ r.muestras }}</td>
              <td class="td">
                <span class="chip px-1.5 py-0.5 text-[10px]" :class="r.fuente === 'MEDIDO' ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-amber-300 bg-amber-50 text-amber-700'">
                  {{ r.fuente }}
                </span>
              </td>
              <td class="td">
                <span class="chip px-1.5 py-0.5 text-[10px]" :class="r.vigente ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-line bg-canvas text-muted'">
                  {{ r.vigente ? 'Vigente' : 'Inactivo' }}
                </span>
              </td>
              <td class="td num text-[10px] text-muted">{{ fechaHora(r.fecha_alta) }}</td>
              <td class="td text-right">
                <button
                  v-if="r.vigente && auth.can('rendimientos.desactivar')"
                  class="btn btn-ghost btn-sm text-bad"
                  @click="baja.item = r; baja.open = true"
                >
                  <Ban class="h-3.5 w-3.5" /> Desactivar
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <AppModal :open="alta.open" title="Nuevo rendimiento empirico" subtitle="Valor medido para una pieza y un taco concreto" size="md" @close="alta.open = false">
      <div class="grid gap-3 sm:grid-cols-2">
        <div>
          <label class="label" for="r-tipo">Tipo de pieza</label>
          <select id="r-tipo" v-model="alta.tipo_pieza" class="select">
            <option v-for="t in catalogo.tiposPieza" :key="t" :value="t">{{ t }}</option>
          </select>
        </div>
        <div>
          <label class="label" for="r-fuente">Fuente</label>
          <select id="r-fuente" v-model="alta.fuente" class="select">
            <option v-for="f in catalogo.fuentesRendimiento" :key="f" :value="f">{{ f }}</option>
          </select>
        </div>
        <div class="sm:col-span-2">
          <label class="label" for="r-medida">Medida del producto</label>
          <input id="r-medida" v-model="alta.medida_producto" class="input font-mono text-xs" placeholder="CABEZAL 0.68x0.18x0.105" maxlength="80" />
          <p class="mt-1 text-[10px] text-muted">Se normaliza a largo x ancho x espesor con 4 decimales.</p>
        </div>
        <div>
          <label class="label" for="r-alto">Alto taco (cm)</label>
          <input id="r-alto" v-model.number="alta.alto_taco_cm" type="number" step="0.1" class="input num" />
        </div>
        <div>
          <label class="label" for="r-ancho">Ancho taco (cm)</label>
          <input id="r-ancho" v-model.number="alta.ancho_taco_cm" type="number" step="0.1" class="input num" />
        </div>
        <div>
          <label class="label" for="r-largo">Largo taco (cm)</label>
          <input id="r-largo" v-model.number="alta.largo_taco_cm" type="number" step="0.1" class="input num" />
        </div>
        <div>
          <label class="label" for="r-rend">Rendimiento (piezas)</label>
          <input id="r-rend" v-model.number="alta.rendimiento_unidades" type="number" min="1" class="input num" placeholder="34" />
        </div>
        <div>
          <label class="label" for="r-muestras">Muestras</label>
          <input id="r-muestras" v-model.number="alta.muestras" type="number" min="1" class="input num" />
        </div>
        <div class="sm:col-span-2">
          <label class="label" for="r-notas">Notas</label>
          <input id="r-notas" v-model="alta.notas" class="input text-xs" maxlength="1000" placeholder="Opcional" />
        </div>
        <p v-if="alta.error" class="sm:col-span-2 rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{{ alta.error }}</p>
      </div>
      <template #footer>
        <div class="flex justify-end gap-2">
          <AppButton variant="secondary" @click="alta.open = false">Cancelar</AppButton>
          <AppButton variant="primary" :loading="alta.busy" @click="crear">Guardar</AppButton>
        </div>
      </template>
    </AppModal>

    <ConfirmDialog
      :open="baja.open"
      title="Desactivar rendimiento"
      :message="baja.item ? `El rendimiento de ${baja.item.rendimiento_unidades} piezas para ${baja.item.medida_producto} dejara de usarse en sugerencias.` : ''"
      confirm-label="Desactivar"
      tone="danger"
      :busy="baja.busy"
      require-motivo
      @close="baja.open = false"
      @confirm="desactivar"
    />
  </AppShell>
</template>
