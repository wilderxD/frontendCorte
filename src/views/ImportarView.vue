<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { AlertTriangle, CheckCircle2, Clock, FileSpreadsheet, History, RefreshCw, Upload, X } from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import AppButton from '../components/ui/AppButton.vue';
import AppModal from '../components/ui/AppModal.vue';
import EstadoBadge from '../components/ui/EstadoBadge.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import AppSpinner from '../components/ui/AppSpinner.vue';
import { api } from '../api/actions';
import { mensajeDeError } from '../api/errors';
import { useUiStore } from '../stores/ui';
import { fechaHora, m3Num, unidades } from '../utils/format';

const ui = useUiStore();

const archivo = ref(null);
const filas = ref([]);
const columnas = ref([]);
const modo = ref('DRY_RUN');
const desactivar = ref(false);
const soloEspuma = ref(true);
const busy = ref(false);
const error = ref('');
const resultado = ref(null);
const inputRef = ref(null);

const historial = ref({ items: [], total: 0 });
const loadingHistorial = ref(false);
const detalleImport = ref(null);

const MAX_FILAS = 50000;
const CAMPOS_FECHA = ['PEDIDOFECHA', 'FECHAENTREGA'];

const filasEspuma = computed(() =>
  filas.value.filter((r) => String(r.LINEA ?? r.linea ?? '').trim().toUpperCase() === 'ESPUMA')
);
const fueraAlcance = computed(() => Math.max(0, filas.value.length - filasEspuma.value.length));
const filasEnviar = computed(() =>
  soloEspuma.value && filasEspuma.value.length ? filasEspuma.value : filas.value
);
const preview = computed(() => filasEnviar.value.slice(0, 3));
const filasPeligro = computed(() => filasEnviar.value.length > MAX_FILAS);
const puedeEjecutar = computed(() => filasEnviar.value.length > 0 && !filasPeligro.value);

function normalizarFecha(valor) {
  if (valor === null || valor === undefined || valor === '') return valor;
  if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
    const local = new Date(valor.getTime() - valor.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  }
  const s = String(valor).trim();
  if (!s) return valor;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dm = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dm) {
    const d = dm[1].padStart(2, '0');
    const m = dm[2].padStart(2, '0');
    const y = dm[3].length === 2 ? `20${dm[3]}` : dm[3];
    return `${y}-${m}-${d}`;
  }
  const serial = Number(s);
  if (Number.isFinite(serial) && serial > 20000 && serial < 80000) {
    const ms = Date.UTC(1899, 11, 30) + serial * 86400000;
    return new Date(ms).toISOString().slice(0, 10);
  }
  return valor;
}

function normalizarFila(row) {
  const out = { ...row };
  CAMPOS_FECHA.forEach((campo) => {
    if (campo in out) out[campo] = normalizarFecha(out[campo]);
  });
  return out;
}

const exclusiones = computed(() => {
  const raw = resultado.value?.resumen?.exclusiones || {};
  const MOTIVOS = {
    unidad_MT: 'Unidad MT',
    unidad_KG: 'Unidad KG',
    prensada: 'Espuma prensada',
    densidad_90: 'Densidad 90',
    rollo: 'Rollo',
    no_espuma: 'Fuera de linea ESPUMA'
  };
  return Object.keys(raw).map((k) => ({ motivo: MOTIVOS[k] || k, cantidad: raw[k] }));
});

const porDensidad = computed(() => {
  const raw = resultado.value?.resumen?.por_densidad || {};
  return Object.keys(raw).map((k) => ({ densidad: k, ...raw[k] })).sort((a, b) => Number(a.densidad) - Number(b.densidad));
});

async function cargarHistorial() {
  loadingHistorial.value = true;
  try {
    historial.value = await api.importaciones.list({ limit: 10 });
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    loadingHistorial.value = false;
  }
}

onMounted(cargarHistorial);

async function onFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  await procesarArchivo(file);
  event.target.value = '';
}

async function procesarArchivo(file) {
  error.value = '';
  resultado.value = null;
  archivo.value = file;
  filas.value = [];
  columnas.value = [];
  busy.value = true;
  try {
    const buffer = await file.arrayBuffer();
    const nombre = file.name.toLowerCase();
    let rows = [];

    if (nombre.endsWith('.json')) {
      const text = new TextDecoder('utf-8').decode(buffer);
      const json = JSON.parse(text);
      rows = Array.isArray(json) ? json : json.filas || json.rows || json.data || [];
      if (!Array.isArray(rows)) throw new Error('El JSON debe ser un array de filas o tener la clave filas.');
    } else {
      const XLSXMod = await import('xlsx');
      const XLSX = XLSXMod.default || XLSXMod;
      let wb;
      if (nombre.endsWith('.csv') || nombre.endsWith('.txt')) {
        const text = new TextDecoder('utf-8').decode(buffer);
        wb = XLSX.read(text, { type: 'string', raw: false });
      } else {
        wb = XLSX.read(buffer, { type: 'array', cellDates: true });
      }
      const sheet = wb.Sheets[wb.SheetNames[0]];
      if (!sheet) throw new Error('El archivo no tiene hojas legibles.');
      rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false, dateNF: 'yyyy-mm-dd' });
    }

    filas.value = rows.map(normalizarFila);
    if (!filas.value.length) throw new Error('El archivo no contiene filas de datos.');
    columnas.value = Object.keys(filas.value[0] || {}).slice(0, 12);
    if (filasPeligro.value) {
      ui.error(`El archivo tiene ${filasEnviar.value.length} filas para enviar y el maximo es ${MAX_FILAS}.`);
    }
  } catch (e) {
    error.value = e.message || 'No se pudo leer el archivo.';
    archivo.value = null;
  } finally {
    busy.value = false;
  }
}

async function importar() {
  if (!puedeEjecutar.value) return;
  busy.value = true;
  error.value = '';
  resultado.value = null;
  try {
    const data = await api.pedidos.importar({
      filas: filasEnviar.value,
      archivo: archivo.value?.name || 'importacion',
      modo: modo.value,
      desactivar_faltantes: desactivar.value
    });
    resultado.value = data;
    ui.success(
      data.dry_run
        ? `Validacion completada: ${data.resumen.filas_incluidas} filas incluidas.`
        : `Importacion ${data.estado}: ${data.resumen.filas_nuevas} nuevas, ${data.resumen.filas_actualizadas} actualizadas.`
    );
    await cargarHistorial();
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    busy.value = false;
  }
}

async function verImportacion(item) {
  try {
    const data = await api.importaciones.get(item.id_importacion);
    detalleImport.value = data.importacion;
  } catch (e) {
    ui.error(mensajeDeError(e));
  }
}

function limpiar() {
  archivo.value = null;
  filas.value = [];
  columnas.value = [];
  preview.value = [];
  resultado.value = null;
  error.value = '';
}
</script>

<template>
  <AppShell>
    <PageHeader title="Importar pedidos" subtitle="El archivo se procesa en el navegador; no se sube a Drive">
      <template #actions>
        <AppButton variant="secondary" size="sm" :loading="loadingHistorial" @click="cargarHistorial">
          <RefreshCw class="h-3.5 w-3.5" /> Historial
        </AppButton>
      </template>
    </PageHeader>

    <div class="grid gap-4 xl:grid-cols-[1fr_380px]">
      <div class="space-y-4">
        <section class="card card-pad">
          <div
            class="flex cursor-pointer flex-col items-center justify-center gap-2 rounded border-2 border-dashed border-line bg-canvas/40 px-6 py-10 text-center transition-colors hover:border-navy hover:bg-navy/[0.03]"
            @click="inputRef?.click()"
          >
            <FileSpreadsheet class="h-10 w-10 text-navy/60" />
            <p class="font-display text-sm font-semibold text-ink">
              {{ archivo ? archivo.name : 'Selecciona el reporte del ERP' }}
            </p>
            <p class="text-[11px] text-muted">XLSX, XLS, CSV o JSON · se usa la primera hoja</p>
            <input ref="inputRef" type="file" accept=".xlsx,.xls,.csv,.txt,.json" class="hidden" @change="onFile" />
          </div>

          <div v-if="archivo" class="mt-3 flex flex-wrap items-center gap-2">
            <span class="chip border-line bg-white text-ink-soft">
              <FileSpreadsheet class="h-3.5 w-3.5" /> {{ archivo.name }}
            </span>
            <span class="chip" :class="filasPeligro ? 'border-red-300 bg-red-50 text-red-700' : 'border-line bg-white text-muted'">
              {{ filas.length }} leidas
            </span>
            <span v-if="filasEspuma.length" class="chip border-emerald-300 bg-emerald-50 text-emerald-700">
              {{ filasEspuma.length }} ESPUMA
            </span>
            <span v-if="fueraAlcance" class="chip border-line bg-canvas text-muted">
              {{ fueraAlcance }} fuera de alcance
            </span>
            <button class="ml-auto text-[11px] text-muted hover:text-bad" @click="limpiar">
              <X class="inline h-3.5 w-3.5" /> Quitar
            </button>
          </div>

          <label v-if="filasEspuma.length" class="mt-2 flex items-start gap-2 rounded border border-line bg-canvas/40 px-3 py-2 text-xs text-ink-soft">
            <input v-model="soloEspuma" type="checkbox" class="mt-0.5 h-4 w-4 rounded border-line text-navy" />
            <span>
              Enviar solo lineas ESPUMA ({{ filasEspuma.length }})
              <span class="block text-[10px] text-muted">
                Las otras {{ fueraAlcance }} no se envian. El backend aplica ademas sus exclusiones: UM MT/KG, rollos, prensada y densidad 90.
              </span>
            </span>
          </label>

          <p v-if="archivo" class="mt-1 text-[10px] text-muted">
            Fechas D/M/AA del ERP se normalizan a ISO antes de enviar. El archivo se procesa en este navegador; no se sube a Drive.
          </p>

          <p v-if="error" class="mt-3 rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{{ error }}</p>

          <div v-if="preview.length" class="mt-4">
            <p class="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">Vista previa (3 filas que se enviaran)</p>
            <div class="table-wrap rounded border border-line">
              <table class="w-full border-collapse text-[10px]">
                <thead class="bg-canvas/60">
                  <tr>
                    <th v-for="c in columnas" :key="c" class="whitespace-nowrap px-2 py-1 text-left font-semibold text-muted">{{ c }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(row, i) in preview" :key="i" class="border-t border-line">
                    <td v-for="c in columnas" :key="c" class="max-w-[160px] truncate px-2 py-1 text-ink-soft">{{ row[c] }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section class="card card-pad">
          <div class="grid gap-3 sm:grid-cols-2">
            <div>
              <p class="label">Modo de importacion</p>
              <div class="grid grid-cols-2 gap-1.5">
                <button
                  class="rounded border px-3 py-2 text-left text-xs"
                  :class="modo === 'DRY_RUN' ? 'border-navy bg-navy text-white' : 'border-line bg-white text-ink-soft'"
                  @click="modo = 'DRY_RUN'"
                >
                  <span class="block font-semibold">Validar</span>
                  <span class="text-[10px] opacity-80">No escribe en la hoja</span>
                </button>
                <button
                  class="rounded border px-3 py-2 text-left text-xs"
                  :class="modo === 'MERGE' ? 'border-navy bg-navy text-white' : 'border-line bg-white text-ink-soft'"
                  @click="modo = 'MERGE'"
                >
                  <span class="block font-semibold">Aplicar</span>
                  <span class="text-[10px] opacity-80">Crea y actualiza pedidos</span>
                </button>
              </div>
            </div>
            <div>
              <p class="label">Bajas</p>
              <label class="flex items-start gap-2 rounded border border-line px-3 py-2 text-xs text-ink-soft">
                <input v-model="desactivar" type="checkbox" class="mt-0.5 h-4 w-4 rounded border-line text-navy" />
                <span>
                  Desactivar pedidos que ya no vienen en el archivo
                  <span class="block text-[10px] text-muted">Las lineas con orden activa quedan protegidas.</span>
                </span>
              </label>
            </div>
          </div>

          <div class="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <p class="text-[11px] text-muted">
              {{ filasEnviar.length ? `${filasEnviar.length} filas se enviaran · maximo ${MAX_FILAS}` : 'Sin archivo cargado' }}
            </p>
            <AppButton variant="primary" :loading="busy" :disabled="!puedeEjecutar" @click="importar">
              <Upload class="h-4 w-4" /> {{ modo === 'DRY_RUN' ? 'Validar archivo' : 'Importar pedidos' }}
            </AppButton>
          </div>
        </section>

        <section v-if="resultado" class="card">
          <div class="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
            <CheckCircle2 class="h-4 w-4" :class="resultado.estado === 'OK' ? 'text-emerald-600' : 'text-amber-500'" />
            <h3 class="section-title text-base">Resultado · {{ resultado.id_importacion }}</h3>
            <span class="chip border-line bg-canvas text-[10px] text-muted">{{ resultado.modo }}</span>
            <EstadoBadge :estado="resultado.estado" size="xs" />
          </div>

          <div class="grid gap-2 p-3 sm:grid-cols-3 lg:grid-cols-4">
            <div class="rounded border border-line bg-canvas/60 p-2 text-center">
              <p class="num text-lg font-bold text-ink">{{ resultado.resumen.filas_leidas }}</p>
              <p class="text-[9px] uppercase text-muted">leidas</p>
            </div>
            <div class="rounded border border-line bg-canvas/60 p-2 text-center">
              <p class="num text-lg font-bold text-emerald-700">{{ resultado.resumen.filas_incluidas }}</p>
              <p class="text-[9px] uppercase text-muted">incluidas</p>
            </div>
            <div class="rounded border border-line bg-canvas/60 p-2 text-center">
              <p class="num text-lg font-bold text-amber-700">{{ resultado.resumen.filas_excluidas }}</p>
              <p class="text-[9px] uppercase text-muted">excluidas</p>
            </div>
            <div class="rounded border border-line bg-canvas/60 p-2 text-center">
              <p class="num text-lg font-bold text-bad">{{ resultado.resumen.filas_error }}</p>
              <p class="text-[9px] uppercase text-muted">errores</p>
            </div>
            <div class="rounded border border-line bg-canvas/60 p-2 text-center">
              <p class="num text-lg font-bold text-ink">{{ resultado.resumen.filas_nuevas }}</p>
              <p class="text-[9px] uppercase text-muted">nuevas</p>
            </div>
            <div class="rounded border border-line bg-canvas/60 p-2 text-center">
              <p class="num text-lg font-bold text-ink">{{ resultado.resumen.filas_actualizadas }}</p>
              <p class="text-[9px] uppercase text-muted">actualizadas</p>
            </div>
            <div class="rounded border border-line bg-canvas/60 p-2 text-center">
              <p class="num text-lg font-bold text-ink">{{ resultado.resumen.filas_sin_cambio }}</p>
              <p class="text-[9px] uppercase text-muted">sin cambio</p>
            </div>
            <div class="rounded border border-line bg-canvas/60 p-2 text-center">
              <p class="num text-lg font-bold text-ink">{{ resultado.resumen.filas_desactivadas }}</p>
              <p class="text-[9px] uppercase text-muted">desactivadas</p>
            </div>
          </div>

          <div class="grid gap-3 border-t border-line p-3 sm:grid-cols-2">
            <div>
              <p class="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">Exclusiones por motivo</p>
              <div v-if="exclusiones.length" class="space-y-1">
                <div v-for="e in exclusiones" :key="e.motivo" class="flex items-center justify-between rounded border border-line px-2 py-1 text-[11px]">
                  <span class="truncate text-ink-soft">{{ e.motivo }}</span>
                  <span class="num font-semibold">{{ e.cantidad }}</span>
                </div>
              </div>
              <p v-else class="text-[11px] text-muted">Sin exclusiones.</p>
            </div>
            <div>
              <p class="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">Demanda incluida por densidad</p>
              <div v-if="porDensidad.length" class="space-y-1">
                <div v-for="d in porDensidad" :key="d.densidad" class="flex items-center justify-between rounded border border-line px-2 py-1 text-[11px]">
                  <span class="font-mono">{{ d.densidad === 'SIN_DENSIDAD' ? 'Sin densidad' : `D-${d.densidad}` }}</span>
                  <span class="num text-muted">{{ d.lineas }} lineas · {{ unidades(d.piezas) }} pzas · {{ m3Num(d.volumen_m3) }} m³</span>
                </div>
              </div>
              <p v-else class="text-[11px] text-muted">Sin demanda incluida.</p>
            </div>
          </div>

          <div v-if="resultado.errores?.length" class="border-t border-line p-3">
            <p class="mb-1 text-[10px] font-semibold uppercase tracking-wide text-bad">Errores por fila</p>
            <ul class="space-y-0.5 text-[11px] text-ink-soft">
              <li v-for="(e, i) in resultado.errores.slice(0, 20)" :key="i">Fila {{ e.fila }}: {{ e.error }}</li>
            </ul>
          </div>

          <div v-if="resultado.advertencias?.length" class="border-t border-line p-3">
            <p class="mb-1 text-[10px] font-semibold uppercase tracking-wide text-amber-700">Advertencias</p>
            <ul class="space-y-0.5 text-[11px] text-ink-soft">
              <li v-for="(a, i) in resultado.advertencias.slice(0, 20)" :key="i">Fila {{ a.fila }}: {{ a.aviso }}</li>
            </ul>
          </div>
        </section>
      </div>

      <aside class="space-y-4">
        <section class="card">
          <div class="flex items-center gap-2 border-b border-line px-3 py-2">
            <History class="h-4 w-4 text-muted" />
            <h3 class="section-title text-base">Historial</h3>
          </div>
          <AppSpinner v-if="loadingHistorial && !historial.items.length" :loading="true" />
          <EmptyState v-else-if="!historial.items.length" title="Sin importaciones" message="La primera importacion aparecera aqui." />
          <div v-else class="divide-y divide-line">
            <button
              v-for="h in historial.items"
              :key="h.id_importacion"
              class="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-canvas"
              @click="verImportacion(h)"
            >
              <Clock class="h-3.5 w-3.5 shrink-0 text-muted" />
              <div class="min-w-0 flex-1">
                <p class="truncate text-[11px] font-semibold text-ink">{{ h.archivo }}</p>
                <p class="text-[10px] text-muted">{{ fechaHora(h.fecha) }} · {{ h.modo }}</p>
              </div>
              <EstadoBadge :estado="h.estado" size="xs" />
            </button>
          </div>
        </section>

        <section class="card card-pad">
          <div class="flex items-start gap-2">
            <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <p class="text-[11px] leading-relaxed text-muted">
              El backend excluye lineas que no son ESPUMA, unidades MT/KG, rollos, espuma prensada y densidad 90.
              Tambien conserva el avance de planta y protege pedidos con orden activa.
            </p>
          </div>
        </section>
      </aside>
    </div>

    <AppModal :open="Boolean(detalleImport)" title="Detalle de importacion" size="lg" @close="detalleImport = null">
      <div v-if="detalleImport" class="space-y-3">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-mono text-xs font-semibold text-ink">{{ detalleImport.id_importacion }}</span>
          <EstadoBadge :estado="detalleImport.estado" size="xs" />
          <span class="text-[11px] text-muted">{{ detalleImport.archivo }} · {{ fechaHora(detalleImport.fecha) }} · {{ detalleImport.duracion_ms }} ms</span>
        </div>
        <div class="grid grid-cols-3 gap-2 text-center sm:grid-cols-6">
          <div class="rounded border border-line bg-canvas p-2">
            <p class="num text-sm font-bold">{{ detalleImport.filas_leidas }}</p>
            <p class="text-[9px] uppercase text-muted">leidas</p>
          </div>
          <div class="rounded border border-line bg-canvas p-2">
            <p class="num text-sm font-bold text-emerald-700">{{ detalleImport.filas_importadas }}</p>
            <p class="text-[9px] uppercase text-muted">importadas</p>
          </div>
          <div class="rounded border border-line bg-canvas p-2">
            <p class="num text-sm font-bold">{{ detalleImport.filas_nuevas }}</p>
            <p class="text-[9px] uppercase text-muted">nuevas</p>
          </div>
          <div class="rounded border border-line bg-canvas p-2">
            <p class="num text-sm font-bold">{{ detalleImport.filas_actualizadas }}</p>
            <p class="text-[9px] uppercase text-muted">actualizadas</p>
          </div>
          <div class="rounded border border-line bg-canvas p-2">
            <p class="num text-sm font-bold">{{ detalleImport.filas_sin_cambio }}</p>
            <p class="text-[9px] uppercase text-muted">sin cambio</p>
          </div>
          <div class="rounded border border-line bg-canvas p-2">
            <p class="num text-sm font-bold text-bad">{{ detalleImport.filas_error }}</p>
            <p class="text-[9px] uppercase text-muted">errores</p>
          </div>
        </div>
        <div class="grid gap-2 sm:grid-cols-2">
          <div>
            <p class="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">Exclusiones</p>
            <ul class="space-y-0.5 text-[11px] text-ink-soft">
              <li v-for="(v, k) in detalleImport.exclusiones" :key="k" class="flex justify-between gap-2">
                <span class="truncate">{{ k }}</span><span class="num">{{ v }}</span>
              </li>
              <li v-if="!Object.keys(detalleImport.exclusiones || {}).length" class="text-muted">Sin exclusiones.</li>
            </ul>
          </div>
          <div>
            <p class="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted">Protegidos / desactivados</p>
            <p class="text-[11px] text-ink-soft">Faltantes detectados: <span class="num">{{ detalleImport.resumen.faltantes_detectadas }}</span></p>
            <p class="text-[11px] text-ink-soft">Protegidos por orden activa: <span class="num">{{ detalleImport.resumen.faltantes_protegidos }}</span></p>
            <p class="text-[11px] text-ink-soft">Desactivados: <span class="num">{{ detalleImport.resumen.filas_desactivadas }}</span></p>
          </div>
        </div>
        <div v-if="detalleImport.errores?.length">
          <p class="mb-1 text-[10px] font-semibold uppercase tracking-wide text-bad">Errores</p>
          <ul class="space-y-0.5 text-[11px]">
            <li v-for="(e, i) in detalleImport.errores" :key="i">Fila {{ e.fila }}: {{ e.error }}</li>
          </ul>
        </div>
      </div>
    </AppModal>
  </AppShell>
</template>
