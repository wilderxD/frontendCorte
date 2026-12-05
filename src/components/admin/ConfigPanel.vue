<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { Check, Lock, RefreshCw, Save, Search, Settings2 } from 'lucide-vue-next';
import AppButton from '../ui/AppButton.vue';
import EmptyState from '../ui/EmptyState.vue';
import AppSpinner from '../ui/AppSpinner.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { useUiStore } from '../../stores/ui';
import { useAuthStore } from '../../stores/auth';

const ui = useUiStore();
const auth = useAuthStore();

const items = ref([]);
const loading = ref(true);
const error = ref('');
const filtros = reactive({ texto: '', grupo: '' });
const drafts = reactive({});
const guardando = ref('');

const grupos = computed(() => {
  const set = new Set(items.value.map((i) => i.grupo).filter(Boolean));
  return Array.from(set).sort();
});

const visibles = computed(() => {
  const q = filtros.texto.trim().toLowerCase();
  return items.value.filter((i) => {
    if (filtros.grupo && i.grupo !== filtros.grupo) return false;
    if (!q) return true;
    return `${i.clave} ${i.descripcion} ${i.grupo}`.toLowerCase().includes(q);
  });
});

const porGrupo = computed(() => {
  const map = {};
  visibles.value.forEach((i) => {
    const g = i.grupo || 'GENERAL';
    if (!map[g]) map[g] = [];
    map[g].push(i);
  });
  return map;
});

async function cargar() {
  loading.value = true;
  error.value = '';
  try {
    const data = await api.config.get();
    items.value = data.items || [];
    items.value.forEach((i) => {
      drafts[i.clave] = String(i.valor ?? '');
    });
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    loading.value = false;
  }
}

onMounted(cargar);

function cambiado(item) {
  return String(drafts[item.clave] ?? '') !== String(item.valor ?? '');
}

async function guardar(item) {
  if (!item.editable || !cambiado(item)) return;
  guardando.value = item.clave;
  try {
    const data = await api.config.set(item.clave, String(drafts[item.clave] ?? ''));
    item.valor = data.valor;
    drafts[item.clave] = String(data.valor ?? '');
    ui.success(`${item.clave} actualizado.`);
    if (['MERMA_ESTIMADA_M', 'RESERVA_PRECORTE_PCT', 'IDLE_LOCK_MIN', 'MAQUINA_OBLIGATORIA'].includes(item.clave)) {
      try {
        await auth.reloadMe();
      } catch (e) {
        /* el valor ya se guardo; la sesion se refrescara al reingresar */
      }
    }
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    guardando.value = '';
  }
}

function tipoLabel(tipo) {
  return { numero: 'numero', booleano: 'booleano', json: 'json', texto: 'texto' }[tipo] || tipo;
}
</script>

<template>
  <div>
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <div class="relative min-w-[220px] flex-1">
        <Search class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
        <input v-model="filtros.texto" class="input h-9 pl-8 text-xs" placeholder="Buscar clave o descripcion..." />
      </div>
      <select v-model="filtros.grupo" class="select h-9 w-auto text-xs">
        <option value="">Todos los grupos</option>
        <option v-for="g in grupos" :key="g" :value="g">{{ g }}</option>
      </select>
      <AppButton variant="secondary" size="sm" :loading="loading" @click="cargar">
        <RefreshCw class="h-3.5 w-3.5" /> Recargar
      </AppButton>
    </div>

    <div class="mb-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
      Los cambios se aplican de inmediato y quedan auditados. Algunos parametros afectan nuevas sesiones, importaciones o proyecciones de corte.
    </div>

    <AppSpinner v-if="loading && !items.length" :loading="true" />
    <AppSpinner v-else-if="error" :error="error" @retry="cargar" />
    <EmptyState v-else-if="!visibles.length" title="Sin parametros" message="Ajusta la busqueda o el grupo." />

    <div v-else class="space-y-4">
      <section v-for="(rows, grupo) in porGrupo" :key="grupo" class="card">
        <div class="flex items-center gap-2 border-b border-line px-3 py-2">
          <Settings2 class="h-4 w-4 text-navy" />
          <h3 class="font-mono text-xs font-semibold uppercase tracking-wide text-ink">{{ grupo }}</h3>
          <span class="ml-auto text-[10px] text-muted">{{ rows.length }} claves</span>
        </div>

        <div class="divide-y divide-line">
          <div v-for="item in rows" :key="item.clave" :data-clave="item.clave" class="grid gap-2 px-3 py-2.5 sm:grid-cols-[1fr_300px_auto] sm:items-center">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-1.5">
                <code class="font-mono text-[11px] font-semibold text-ink">{{ item.clave }}</code>
                <span class="chip border-line bg-canvas px-1.5 py-0 text-[9px] text-muted">{{ tipoLabel(item.tipo) }}</span>
                <Lock v-if="!item.editable" class="h-3 w-3 text-muted" title="Solo lectura" />
              </div>
              <p class="mt-0.5 text-[11px] leading-snug text-muted">{{ item.descripcion }}</p>
            </div>

            <div>
              <select
                v-if="item.tipo === 'booleano'"
                v-model="drafts[item.clave]"
                class="select h-9 text-xs"
                :disabled="!item.editable"
              >
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
              <textarea
                v-else-if="item.tipo === 'json'"
                v-model="drafts[item.clave]"
                class="textarea font-mono text-xs"
                rows="2"
                :disabled="!item.editable"
              ></textarea>
              <input
                v-else
                v-model="drafts[item.clave]"
                :type="item.tipo === 'numero' ? 'number' : 'text'"
                :step="item.tipo === 'numero' ? 'any' : undefined"
                class="input h-9 text-xs"
                :class="item.tipo === 'numero' ? 'num' : ''"
                :disabled="!item.editable"
              />
            </div>

            <div class="flex justify-end gap-1">
              <span v-if="!cambiado(item)" class="flex h-9 items-center gap-1 px-2 text-[10px] text-emerald-700">
                <Check class="h-3.5 w-3.5" /> guardado
              </span>
              <AppButton
                v-else
                variant="primary"
                size="sm"
                :loading="guardando === item.clave"
                @click="guardar(item)"
              >
                <Save class="h-3.5 w-3.5" /> Guardar
              </AppButton>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
