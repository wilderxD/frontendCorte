<script setup>
import { computed, reactive } from 'vue';
import { CalendarDays, Factory, Layers, PlayCircle, RefreshCw, Scale, Search } from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import AppButton from '../components/ui/AppButton.vue';
import AppSpinner from '../components/ui/AppSpinner.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import DensidadChip from '../components/ui/DensidadChip.vue';
import { api } from '../api/actions';
import { mensajeDeError } from '../api/errors';
import { useAuthStore } from '../stores/auth';
import { fecha, hora, kg, m3, m3Num, medidaPieza, numeroPedido, unidades } from '../utils/format';
import { useQuery } from '../composables/useQuery';
import { useAutoRefresh } from '../composables/useAutoRefresh';
import { useFiltrosUrl } from '../composables/useFiltrosUrl';

const auth = useAuthStore();

function isoLocal(date) {
  const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 10);
}

const hoy = new Date();
const inicioMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1);

const filtros = reactive({
  desde: isoLocal(inicioMes),
  hasta: isoLocal(hoy),
  texto: '',
  id_maquina: ''
});

let timer = null;

const maquinas = computed(() => auth.maquinas || []);

const grupos = computed(() => {
  const map = new Map();
  items.value.forEach((o) => {
    const key = diaKey(o.fecha_reporte);
    if (!map.has(key)) {
      map.set(key, { dia: key, cortes: 0, piezas: 0, volumen: 0, items: [] });
    }
    const g = map.get(key);
    g.cortes++;
    g.piezas += Number(o.cantidad_reportada || 0);
    g.volumen += Number(o.volumen_real_m3 || 0);
    g.items.push(o);
  });
  return Array.from(map.values()).sort((a, b) => (a.dia < b.dia ? 1 : -1));
});

const kpis = computed(() => {
  const dias = resumen.value?.por_dia || {};
  const hoyKey = isoLocal(new Date());
  const semanaInicio = new Date();
  const dow = semanaInicio.getDay();
  semanaInicio.setDate(semanaInicio.getDate() - (dow === 0 ? 6 : dow - 1));
  const semanaKey = isoLocal(semanaInicio);
  const mesKey = isoLocal(new Date()).slice(0, 7);

  let hoyPiezas = 0;
  let semanaPiezas = 0;
  let mesPiezas = 0;
  let mesCortes = 0;

  Object.entries(dias).forEach(([dia, valor]) => {
    if (dia === hoyKey) hoyPiezas += Number(valor.piezas || 0);
    if (dia >= semanaKey && dia <= hoyKey) semanaPiezas += Number(valor.piezas || 0);
    if (dia.slice(0, 7) === mesKey) {
      mesPiezas += Number(valor.piezas || 0);
      mesCortes += Number(valor.cortes || 0);
    }
  });

  return { hoyPiezas, semanaPiezas, mesPiezas, mesCortes };
});

const categoriasMerma = computed(() =>
  Object.entries(merma.value?.por_categoria || {}).sort((a, b) => b[1] - a[1])
);

function diaKey(iso) {
  if (!iso) return 'sin-fecha';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'sin-fecha';
  return isoLocal(d);
}

function claseDesviacion(pct) {
  const valor = Number(pct) || 0;
  if (valor > 5) return 'text-bad';
  if (valor > 0) return 'text-warn';
  return 'text-ok';
}

function construirPayload() {
  const payload = {
    fecha_desde: filtros.desde || undefined,
    fecha_hasta: filtros.hasta || undefined,
    limit: 500,
    offset: 0
  };
  if (filtros.texto.trim()) payload.texto = filtros.texto.trim();
  if (filtros.id_maquina) payload.id_maquina = filtros.id_maquina;
  return payload;
}

const consulta = useQuery({
  key: () => ['misCortes', {
    desde: filtros.desde,
    hasta: filtros.hasta,
    texto: filtros.texto.trim(),
    id_maquina: filtros.id_maquina
  }],
  fetcher: async () => {
    const payload = construirPayload();
    const [ordenes, mermas, cola] = await Promise.all([
      api.ordenes.list(payload),
      api.mermas.list({
        fecha_desde: filtros.desde || undefined,
        fecha_hasta: filtros.hasta || undefined,
        limit: 1
      }).catch(() => ({ resumen: {} })),
      api.ordenes.cola({ limit: 20 }).catch(() => ({ items: [] }))
    ]);

    return {
      items: ordenes.items || [],
      total: ordenes.total || 0,
      resumen: ordenes.resumen || {},
      merma: mermas.resumen || {},
      pendientes: (cola.items || []).filter((o) => o.estado === 'EN_CORTE')
    };
  },
  maxAge: 60000
});

const items = computed(() => consulta.data.value?.items || []);
const total = computed(() => consulta.data.value?.total || 0);
const resumen = computed(() => consulta.data.value?.resumen || {});
const merma = computed(() => consulta.data.value?.merma || {});
const pendientes = computed(() => consulta.data.value?.pendientes || []);
const loading = computed(() => consulta.loading.value && !consulta.data.value);
const refreshing = consulta.refreshing;
const error = computed(() => (consulta.error.value ? mensajeDeError(consulta.error.value) : ''));
const cargar = consulta.refrescar;

useFiltrosUrl(
  filtros,
  {
    desde: 'string',
    hasta: 'string',
    texto: 'string',
    id_maquina: 'string'
  },
  {
    defaults: {
      desde: filtros.desde,
      hasta: filtros.hasta,
      texto: '',
      id_maquina: ''
    },
    alCambiar: () => cargar()
  }
);

useAutoRefresh({
  areas: ['ordenes', 'mermas'],
  cada: 60000,
  alCambiar: () => cargar()
});

function buscar() {
  clearTimeout(timer);
  timer = setTimeout(cargar, 320);
}

function rango(tipo) {
  const now = new Date();
  if (tipo === 'hoy') {
    filtros.desde = isoLocal(now);
    filtros.hasta = isoLocal(now);
  } else if (tipo === 'semana') {
    const d = new Date(now);
    const dow = d.getDay();
    d.setDate(d.getDate() - (dow === 0 ? 6 : dow - 1));
    filtros.desde = isoLocal(d);
    filtros.hasta = isoLocal(now);
  } else if (tipo === 'mes') {
    filtros.desde = isoLocal(new Date(now.getFullYear(), now.getMonth(), 1));
    filtros.hasta = isoLocal(now);
  }
  cargar();
}
</script>

<template>
  <AppShell>
    <PageHeader title="Mis cortes" subtitle="Tus cortes reportados, agrupados por dia">
      <template #actions>
        <span v-if="refreshing" class="text-[11px] text-muted">Actualizando…</span>
        <AppButton variant="secondary" size="sm" :loading="loading" @click="cargar">
          <RefreshCw class="h-3.5 w-3.5" /> Actualizar
        </AppButton>
      </template>
    </PageHeader>

    <AppSpinner v-if="loading && !items.length" :loading="true" />
    <AppSpinner v-else-if="error && !items.length" :error="error" @retry="cargar" />

    <template v-else>
      <div class="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
        <div class="card p-3">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Piezas hoy</p>
          <p class="num mt-1 text-xl font-bold text-ink">{{ unidades(kpis.hoyPiezas) }}</p>
        </div>
        <div class="card p-3">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Piezas esta semana</p>
          <p class="num mt-1 text-xl font-bold text-ink">{{ unidades(kpis.semanaPiezas) }}</p>
        </div>
        <div class="card p-3">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Piezas este mes</p>
          <p class="num mt-1 text-xl font-bold text-ink">{{ unidades(kpis.mesPiezas) }}</p>
          <p class="text-[10px] text-muted">{{ kpis.mesCortes }} cortes</p>
        </div>
        <div class="card p-3">
          <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Merma global del periodo</p>
          <p class="num mt-1 text-xl font-bold text-ink">{{ m3(merma.merma_m3) }}</p>
          <p class="text-[10px] text-muted">{{ kg(merma.peso_kg) }} · todos los turnos</p>
        </div>
      </div>

      <section class="card mb-4 p-3">
        <div class="flex flex-wrap items-end gap-2">
          <label class="min-w-[130px] flex-1">
            <span class="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted">Desde</span>
            <input v-model="filtros.desde" type="date" class="input w-full text-xs" @change="cargar" />
          </label>
          <label class="min-w-[130px] flex-1">
            <span class="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted">Hasta</span>
            <input v-model="filtros.hasta" type="date" class="input w-full text-xs" @change="cargar" />
          </label>
          <label class="min-w-[150px] flex-1">
            <span class="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted">Maquina</span>
            <select v-model="filtros.id_maquina" class="input w-full text-xs" @change="cargar">
              <option value="">Todas</option>
              <option v-for="m in maquinas" :key="m.id_maquina" :value="m.id_maquina">{{ m.nombre }}</option>
            </select>
          </label>
          <label class="min-w-[180px] flex-[2]">
            <span class="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-muted">Buscar</span>
            <span class="relative block">
              <Search class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
              <input v-model="filtros.texto" class="input w-full pl-8 text-xs" placeholder="Pedido, cliente, taco..." @input="buscar" />
            </span>
          </label>
          <div class="flex gap-1">
            <AppButton variant="secondary" size="sm" @click="rango('hoy')">Hoy</AppButton>
            <AppButton variant="secondary" size="sm" @click="rango('semana')">Semana</AppButton>
            <AppButton variant="secondary" size="sm" @click="rango('mes')">Mes</AppButton>
          </div>
        </div>
      </section>

      <section v-if="pendientes.length" class="card mb-4 p-3">
        <div class="mb-2 flex items-center gap-2">
          <PlayCircle class="h-4 w-4 text-steel" />
          <h3 class="section-title text-base">Pendientes de reportar</h3>
        </div>
        <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <RouterLink
            v-for="o in pendientes"
            :key="o.id_orden"
            :to="`/sierra/${o.id_orden}`"
            class="rounded border border-line bg-white p-3 transition-colors hover:border-navy hover:bg-navy/[0.03]"
          >
            <p class="font-mono text-xs font-semibold text-ink">{{ o.codigo || o.id_orden }}</p>
            <p class="truncate text-[11px] text-ink-soft">{{ o.pedido?.cliente || o.id_pedido }}</p>
            <p class="mt-1 font-mono text-[10px] text-muted">
              {{ o.taco?.codigo_visible || o.id_taco }} · {{ o.maquina || 'Sin maquina' }}
            </p>
          </RouterLink>
        </div>
      </section>

      <EmptyState
        v-if="!items.length"
        title="Todavia no tienes cortes reportados"
        message="Cuando reportes un corte desde la terminal aparecera aqui, agrupado por dia."
      >
        <template #icon><Layers class="h-5 w-5" /></template>
        <RouterLink to="/terminal" class="btn btn-primary btn-sm mt-1">Ir a la terminal</RouterLink>
      </EmptyState>

      <div v-else class="space-y-3">
        <section v-for="g in grupos" :key="g.dia" class="card overflow-hidden">
          <div class="flex flex-wrap items-center gap-2 border-b border-line bg-canvas/60 px-3 py-2">
            <CalendarDays class="h-4 w-4 text-muted" />
            <h3 class="font-display text-sm font-bold text-ink">{{ g.dia === 'sin-fecha' ? 'Sin fecha' : fecha(g.dia) }}</h3>
            <span class="chip border-line bg-white px-1.5 py-0 text-[10px] text-muted">{{ g.cortes }} cortes</span>
            <span class="ml-auto num text-[11px] text-muted">
              {{ unidades(g.piezas) }} pzas · {{ m3(g.volumen) }}
            </span>
          </div>

          <div class="table-wrap">
            <table class="w-full border-collapse">
              <thead>
                <tr>
                  <th class="th">Hora</th>
                  <th class="th">Pedido / cliente</th>
                  <th class="th">Medidas</th>
                  <th class="th">Taco</th>
                  <th class="th">Maquina</th>
                  <th class="th text-right">Piezas</th>
                  <th class="th text-right">Desviacion</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="o in g.items" :key="o.id_orden" class="row-hover">
                  <td class="td num text-[11px] text-muted">{{ hora(o.fecha_reporte) }}</td>
                  <td class="td">
                    <p class="font-mono text-xs font-semibold text-ink">{{ numeroPedido(o.pedido) || o.id_pedido }}</p>
                    <p class="truncate text-[11px] text-ink-soft">{{ o.pedido?.cliente || '—' }}</p>
                    <p class="num text-[10px] text-muted">{{ fecha(o.pedido?.pedido_fecha) }}</p>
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
                  <td class="td">
                    <p class="font-mono text-[10px] text-ink-soft">{{ o.taco?.codigo_visible || o.id_taco }}</p>
                    <p class="font-mono text-[10px] text-muted">{{ o.bloque?.codigo_lote || o.id_bloque }}</p>
                  </td>
                  <td class="td">
                    <p class="flex items-center gap-1 text-[11px] text-ink-soft">
                      <Factory class="h-3 w-3 text-muted" />
                      {{ o.maquina || 'Sin maquina' }}
                    </p>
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
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <p v-if="total > items.length" class="text-center text-[11px] text-muted">
          Mostrando {{ items.length }} de {{ total }} cortes. Reduce el rango de fechas para ver el resto.
        </p>
      </div>

      <section v-if="categoriasMerma.length" class="card mt-4 p-3">
        <div class="flex items-center gap-2">
          <Scale class="h-4 w-4 text-amber-700" />
          <h3 class="section-title text-base">Merma global del periodo</h3>
          <span class="chip border-line bg-canvas px-1.5 py-0 text-[10px] text-muted">Todos los turnos</span>
        </div>
        <div class="mt-2 flex flex-wrap gap-1.5">
          <span
            v-for="[cat, m3val] in categoriasMerma"
            :key="cat"
            class="chip border-line bg-canvas px-2 py-0.5 text-[10px] text-ink-soft"
          >
            {{ cat }}: {{ m3Num(m3val) }} m³
          </span>
        </div>
      </section>
    </template>
  </AppShell>
</template>
