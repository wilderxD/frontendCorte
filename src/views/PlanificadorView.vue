<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ArrowRight, Scissors, Search } from 'lucide-vue-next';
import AppShell from '../components/layout/AppShell.vue';
import PageHeader from '../components/ui/PageHeader.vue';
import DensidadChip from '../components/ui/DensidadChip.vue';
import ProgressBar from '../components/ui/ProgressBar.vue';
import EstadoBadge from '../components/ui/EstadoBadge.vue';
import EmptyState from '../components/ui/EmptyState.vue';
import AppSpinner from '../components/ui/AppSpinner.vue';
import AppButton from '../components/ui/AppButton.vue';
import { api } from '../api/actions';
import { mensajeDeError } from '../api/errors';
import { m3, m3Num } from '../utils/format';

const router = useRouter();

const bloques = ref([]);
const borradores = ref([]);
const loading = ref(true);
const error = ref('');
const filtros = reactive({ texto: '', densidad_kg_m3: '' });

const visibles = computed(() => {
  const q = filtros.texto.trim().toLowerCase();
  return bloques.value.filter((b) => {
    if (b.estado === 'Procesado' || b.estado === 'Anulado') return false;
    if (filtros.densidad_kg_m3 && Math.round(b.densidad_kg_m3) !== Math.round(Number(filtros.densidad_kg_m3))) return false;
    if (q && !`${b.codigo_lote} ${b.id_bloque} ${b.proveedor}`.toLowerCase().includes(q)) return false;
    return true;
  });
});

const densidades = computed(() => {
  const set = new Set(bloques.value.filter((b) => b.estado !== 'Procesado' && b.estado !== 'Anulado').map((b) => Math.round(b.densidad_kg_m3)));
  return Array.from(set).sort((a, b) => a - b);
});

const borradoresPorBloque = computed(() => {
  const map = {};
  borradores.value.forEach((p) => {
    map[p.id_bloque] = (map[p.id_bloque] || 0) + 1;
  });
  return map;
});

onMounted(async () => {
  loading.value = true;
  try {
    const [b, p] = await Promise.all([
      api.bloques.list({ con_restante: true, limit: 200 }),
      api.precorte.list({ estado: 'BORRADOR', limit: 100 })
    ]);
    bloques.value = b.items || [];
    borradores.value = p.items || [];
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <AppShell>
    <PageHeader title="Planificador de precorte" subtitle="Elige un bloque para proyectar cortes y generar tacos">
      <template #actions>
        <div class="relative">
          <Search class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <input v-model="filtros.texto" class="input h-9 w-[220px] pl-8 text-xs" placeholder="Buscar lote o bloque..." />
        </div>
      </template>
    </PageHeader>

    <div v-if="borradores.length" class="mb-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
      Hay <span class="num font-semibold">{{ borradores.length }}</span> precorte(s) en borrador que reservan largo. Confirmalos o anulalos para liberar espacio.
    </div>

    <div class="mb-3 flex flex-wrap items-center gap-1.5">
      <button class="chip" :class="!filtros.densidad_kg_m3 ? 'border-navy bg-navy text-white' : 'border-line bg-white text-muted'" @click="filtros.densidad_kg_m3 = ''">
        Toda densidad
      </button>
      <button
        v-for="d in densidades"
        :key="d"
        class="chip font-mono text-[10px]"
        :class="Number(filtros.densidad_kg_m3) === d ? 'border-navy bg-navy text-white' : 'border-line bg-white text-ink-soft'"
        @click="filtros.densidad_kg_m3 = d"
      >
        D-{{ d }}
      </button>
    </div>

    <AppSpinner v-if="loading" :loading="true" />
    <AppSpinner v-else-if="error" :error="error" />
    <EmptyState v-else-if="!visibles.length" title="Sin bloques planificables" message="Todos los bloques estan cerrados, anulados o no tienen largo restante." />

    <div v-else class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      <button
        v-for="b in visibles"
        :key="b.id_bloque"
        class="card card-pad text-left transition-colors hover:border-navy"
        @click="router.push(`/precorte/${b.id_bloque}`)"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <p class="truncate font-mono text-sm font-semibold text-ink">#{{ b.codigo_lote || b.id_bloque }}</p>
            <p class="text-[10px] text-muted">{{ b.id_bloque }}</p>
          </div>
          <EstadoBadge :estado="b.estado" size="xs" />
        </div>

        <div class="mt-2 flex items-center gap-2">
          <DensidadChip :kg="b.densidad_kg_m3" :codigo="b.densidad_codigo" compact />
          <span class="num text-[11px] text-muted">{{ b.alto_m.toFixed(2) }} × {{ b.ancho_m.toFixed(2) }} × {{ b.largo_m.toFixed(2) }} m</span>
        </div>

        <div class="mt-3 flex items-center justify-between text-[11px]">
          <span class="num">{{ b.largo_restante_m.toFixed(2) }} m restantes</span>
          <span class="num text-muted">{{ m3Num(b.volumen_libre_m3) }} m³ libre</span>
        </div>
        <ProgressBar class="mt-1" :value="b.largo_m ? (b.largo_restante_m / b.largo_m) * 100 : 0" tone="steel" />

        <div class="mt-3 flex items-center justify-between">
          <span class="text-[10px] text-muted">
            {{ borradoresPorBloque[b.id_bloque] ? `${borradoresPorBloque[b.id_bloque]} borrador(es)` : `${m3(b.volumen_total_m3)} totales` }}
          </span>
          <span class="inline-flex items-center gap-1 text-xs font-semibold text-navy">
            <Scissors class="h-3.5 w-3.5" /> Planificar <ArrowRight class="h-3 w-3" />
          </span>
        </div>
      </button>
    </div>
  </AppShell>
</template>
