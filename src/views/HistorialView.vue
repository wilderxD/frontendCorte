<script setup>
import { computed, reactive } from 'vue';
import { CalendarDays, Clock, Factory, RefreshCw, Search, Scale, User } from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import AppButton from '../components/ui/AppButton.vue';
import AppSpinner from '../components/ui/AppSpinner.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import EstadoBadge from '../components/ui/EstadoBadge.vue';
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
const filtros = reactive({
  desde: isoLocal(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 6)),
  hasta: isoLocal(hoy),
  texto: '',
  estado: '',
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

const mermaCategorias = computed(() =>
  Object.entries(merma.value?.por_categoria || {}).sort((a, b) => b[1] - a[1])
);

function diaKey(iso) {
  if (!iso) return 'sin-fecha';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'sin-fecha';
  return isoLocal(d);
}

function construirPayload() {
  const payload = {
    fecha_desde: filtros.desde || undefined,
    fecha_hasta: filtros.hasta || undefined,
    solo_con_reporte: true,
    limit: 500,
    offset: 0
  };
  if (filtros.texto.trim()) payload.texto = filtros.texto.trim();
  if (filtros.estado) payload.estado = filtros.estado;
  if (filtros.id_maquina) payload.id_maquina = filtros.id_maquina;
  return payload;
}

const consulta = useQuery({
  key: () => ['historial', {
    desde: filtros.desde,
    hasta: filtros.hasta,
    texto: filtros.texto.trim(),
    estado: filtros.estado,
    id_maquina: filtros.id_maquina
  }],
  fetcher: async () => {
    const payload = construirPayload();
    const [ordenes, mermas] = await Promise.all([
      api.ordenes.list(payload),
      api.mermas.list({
        fecha_desde: filtros.desde || undefined,
        fecha_hasta: filtros.hasta || undefined,
        limit: 1
      }).catch(() => ({ resumen: {} }))
    ]);

    return {
      items: ordenes.items || [],
      total: ordenes.total || 0,
      resumen: ordenes.resumen || {},
      merma: mermas.resumen || {}
    };
  },
  maxAge: 120000
});

const items = computed(() => consulta.data.value?.items || []);
const total = computed(() => consulta.data.value?.total || 0);
const resumen = computed(() => consulta.data.value?.resumen || {});
const merma = computed(() => consulta.data.value?.merma || {});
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
    estado: 'string',
    id_maquina: 'string'
  },
  {
    defaults: {
      desde: filtros.desde,
      hasta: filtros.hasta,
      texto: '',
      estado: '',
      id_maquina: ''
    },
    alCambiar: () => cargar()
  }
);

useAutoRefresh({
  areas: ['ordenes', 'mermas'],
  soloEnfoque: true,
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
  } else if (tipo === 'ayer') {
    const a = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    filtros.desde = isoLocal(a);
    filtros.hasta = isoLocal(a);
  } else if (tipo === '7d') {
    filtros.desde = isoLocal(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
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
    <PageHeader title="Historial de cortes" subtitle="Produccion por dia, pedido, operador y maquina">
      <template #actions>
        <span v-if="refreshing" class="text-[11px] text-muted">Actualizando…</span>
        <AppButton variant="secondary" size="sm" :loading="loading" @click="cargar">
          <RefreshCw class="h-3.5 w-3.5" /> Actualizar
        </AppButton>
      </template>
    </PageHeader>

    <div class="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Cortes</p>
        <p class="num text-xl font-bold text-ink">{{ unidades(resumen.total || 0) }}</p>
        <p class="text-[10px] text-muted">{{ resumen.dias_con_corte || 0 }} dias con produccion</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Piezas reportadas</p>
        <p class="num text-xl font-bold text-emerald-700">{{ unidades(resumen.cantidad_reportada || 0) }}</p>
        <p class="text-[10px] text-muted">Proyectadas {{ unidades(resumen.cantidad_proyectada || 0) }}</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Volumen real</p>
        <p class="num text-xl font-bold text-ink">{{ m3Num(resumen.volumen_real_m3 || 0) }} m³</p>
        <p class="text-[10px] text-muted">Proyectado {{ m3Num(resumen.volumen_proyectado_m3 || 0) }} m³</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Merma global</p>
        <p class="num text-xl font-bold text-amber-700">{{ kg(merma.peso_kg || 0) }}</p>
        <p class="text-[10px] text-muted">{{ m3Num(merma.merma_m3 || 0) }} m³ en el periodo</p>
      </div>
    </div>

    <section class="card mb-4 p-3">
      <div class="flex flex-wrap items-end gap-2">
        <div>
          <label class="label" for="h-desde">Desde</label>
          <input id="h-desde" v-model="filtros.desde" type="date" class="input h-9 text-xs" @change="cargar" />
        </div>
        <div>
          <label class="label" for="h-hasta">Hasta</label>
          <input id="h-hasta" v-model="filtros.hasta" type="date" class="input h-9 text-xs" @change="cargar" />
        </div>
        <div class="min-w-[200px] flex-1">
          <label class="label" for="h-texto">Buscar</label>
          <div class="relative">
            <Search class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input id="h-texto" v-model="filtros.texto" class="input h-9 pl-8 text-xs" placeholder="Pedido, cliente, operador o maquina..." @input="buscar" />
          </div>
        </div>
        <div>
          <label class="label" for="h-estado">Estado</label>
          <select id="h-estado" v-model="filtros.estado" class="select h-9 text-xs" @change="cargar">
            <option value="">Reportadas y cerradas</option>
            <option value="REPORTADA">Reportadas</option>
            <option value="CERRADA">Cerradas</option>
          </select>
        </div>
        <div>
          <label class="label" for="h-maquina">Maquina</label>
          <select id="h-maquina" v-model="filtros.id_maquina" class="select h-9 max-w-[200px] text-xs" @change="cargar">
            <option value="">Todas</option>
            <option v-for="m in maquinas" :key="m.id_maquina" :value="m.id_maquina">{{ m.nombre }}</option>
          </select>
        </div>
        <div class="flex flex-wrap gap-1">
          <button class="chip px-2 py-1 text-[10px]" @click="rango('hoy')">Hoy</button>
          <button class="chip px-2 py-1 text-[10px]" @click="rango('ayer')">Ayer</button>
          <button class="chip px-2 py-1 text-[10px]" @click="rango('7d')">7 dias</button>
          <button class="chip px-2 py-1 text-[10px]" @click="rango('mes')">Mes</button>
        </div>
      </div>
      <p class="mt-2 text-[10px] text-muted">
        La merma se muestra solo de forma global para el periodo, no por pedido.
      </p>
    </section>

    <AppSpinner v-if="loading && !items.length" :loading="true" />
    <AppSpinner v-else-if="error && !items.length" :error="error" @retry="cargar" />
    <EmptyState
      v-else-if="!items.length"
      title="Sin cortes en el periodo"
      message="Ajusta las fechas o confirma que las ordenes ya fueron reportadas."
    />

    <div v-else class="space-y-4">
      <section v-for="g in grupos" :key="g.dia" class="card overflow-hidden">
        <div class="flex flex-wrap items-center gap-2 border-b border-line bg-canvas/50 px-3 py-2">
          <CalendarDays class="h-4 w-4 text-navy" />
          <h3 class="font-display text-sm font-bold text-ink">{{ fecha(g.dia) }}</h3>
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
                <th class="th">Tipo / densidad</th>
                <th class="th text-right">Piezas</th>
                <th class="th">Operador</th>
                <th class="th">Maquina</th>
                <th class="th">Bandeja / taco</th>
                <th class="th">Estado</th>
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
                <td class="td num text-[11px] text-ink-soft">
                  {{ medidaPieza(o.largo_pieza_m, o.ancho_pieza_m, o.espesor_m) }}
                </td>
                <td class="td">
                  <div class="flex flex-wrap items-center gap-1">
                    <span class="text-[11px] text-ink-soft">{{ o.tipo_pieza }}</span>
                    <DensidadChip :kg="o.densidad_kg_m3" :codigo="o.densidad_kg_m3 ? `D-${Math.round(o.densidad_kg_m3)}` : 'S/D'" compact />
                  </div>
                </td>
                <td class="td text-right">
                  <p class="num text-xs font-semibold text-emerald-700">{{ unidades(o.cantidad_reportada) }}</p>
                  <p class="num text-[10px] text-muted">de {{ unidades(o.cantidad_proyectada) }}</p>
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
                  <p class="font-mono text-[10px] text-ink-soft">{{ o.bloque?.codigo_lote || o.id_bloque }}</p>
                  <p class="font-mono text-[10px] text-muted">{{ o.taco?.codigo_visible || o.id_taco }}</p>
                </td>
                <td class="td"><EstadoBadge :estado="o.estado" size="xs" /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <p v-if="total > items.length" class="text-center text-[11px] text-muted">
        Mostrando {{ items.length }} de {{ total }} cortes. Reduce el rango de fechas para ver el resto.
      </p>
    </div>

    <section v-if="mermaCategorias.length" class="card mt-4 p-3">
      <div class="flex items-center gap-2">
        <Scale class="h-4 w-4 text-amber-700" />
        <h3 class="section-title text-base">Merma global del periodo</h3>
      </div>
      <div class="mt-2 flex flex-wrap gap-1.5">
        <span
          v-for="[cat, m3val] in mermaCategorias"
          :key="cat"
          class="chip border-line bg-canvas px-2 py-0.5 text-[10px] text-ink-soft"
        >
          {{ cat }}: {{ m3Num(m3val) }} m³
        </span>
      </div>
    </section>
  </AppShell>
</template>
