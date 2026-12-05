<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { Pencil, Plus, RefreshCw, Wrench, XCircle, CheckCircle2 } from 'lucide-vue-next';
import AppButton from '../ui/AppButton.vue';
import AppModal from '../ui/AppModal.vue';
import AppSpinner from '../ui/AppSpinner.vue';
import EmptyState from '../ui/EmptyState.vue';
import ConfirmDialog from '../ui/ConfirmDialog.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { useUiStore } from '../../stores/ui';
import { useAuthStore } from '../../stores/auth';

const ui = useUiStore();
const auth = useAuthStore();

const items = ref([]);
const loading = ref(true);
const error = ref('');
const guardando = ref(false);
const formError = ref('');

const modal = reactive({ open: false, modo: 'crear', id: '' });
const form = reactive({ nombre: '', codigo: '', descripcion: '', orden: 0 });
const accion = reactive({ open: false, tipo: '', maquina: null, busy: false });

const activas = computed(() => items.value.filter((m) => m.activo).length);
const inactivas = computed(() => items.value.length - activas.value);

async function cargar() {
  loading.value = true;
  error.value = '';
  try {
    const data = await api.maquinas.list({ incluir_inactivas: true });
    items.value = data.items || [];
    await auth.reloadMe().catch(() => {});
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    loading.value = false;
  }
}

onMounted(cargar);

function abrirCrear() {
  modal.modo = 'crear';
  modal.id = '';
  form.nombre = '';
  form.codigo = '';
  form.descripcion = '';
  form.orden = items.value.length + 1;
  formError.value = '';
  modal.open = true;
}

function abrirEditar(m) {
  modal.modo = 'editar';
  modal.id = m.id_maquina;
  form.nombre = m.nombre;
  form.codigo = m.codigo;
  form.descripcion = m.descripcion;
  form.orden = m.orden;
  formError.value = '';
  modal.open = true;
}

async function guardar() {
  formError.value = '';
  if (!form.nombre.trim()) {
    formError.value = 'El nombre es obligatorio.';
    return;
  }
  guardando.value = true;
  try {
    if (modal.modo === 'crear') {
      await api.maquinas.crear({
        nombre: form.nombre.trim(),
        codigo: form.codigo.trim(),
        descripcion: form.descripcion.trim(),
        orden: Number(form.orden) || 0
      });
      ui.success('Maquina registrada.');
    } else {
      await api.maquinas.actualizar({
        id_maquina: modal.id,
        nombre: form.nombre.trim(),
        codigo: form.codigo.trim(),
        descripcion: form.descripcion.trim(),
        orden: Number(form.orden) || 0
      });
      ui.success('Maquina actualizada.');
    }
    modal.open = false;
    await cargar();
  } catch (e) {
    formError.value = mensajeDeError(e);
  } finally {
    guardando.value = false;
  }
}

function abrirAccion(tipo, m) {
  accion.tipo = tipo;
  accion.maquina = m;
  accion.open = true;
}

async function ejecutarAccion() {
  accion.busy = true;
  try {
    if (accion.tipo === 'desactivar') {
      await api.maquinas.desactivar(accion.maquina.id_maquina);
      ui.success('Maquina dada de baja. El historial se conserva.');
    } else {
      await api.maquinas.activar(accion.maquina.id_maquina);
      ui.success('Maquina reactivada.');
    }
    accion.open = false;
    await cargar();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    accion.busy = false;
  }
}
</script>

<template>
  <div>
    <div class="mb-4 grid gap-2 sm:grid-cols-3">
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Maquinas</p>
        <p class="num text-xl font-bold text-ink">{{ items.length }}</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Activas</p>
        <p class="num text-xl font-bold text-emerald-700">{{ activas }}</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Dadas de baja</p>
        <p class="num text-xl font-bold text-muted">{{ inactivas }}</p>
      </div>
    </div>

    <section class="card overflow-hidden">
      <div class="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <div class="flex items-center gap-2">
          <Wrench class="h-4 w-4 text-navy" />
          <h3 class="section-title text-base">Catalogo de maquinas</h3>
        </div>
        <p class="hidden text-[11px] text-muted sm:block">
          La baja es logica: la maquina deja de aparecer en la terminal pero su historial se conserva.
        </p>
        <div class="ml-auto flex gap-1">
          <AppButton variant="secondary" size="sm" :loading="loading" @click="cargar">
            <RefreshCw class="h-3.5 w-3.5" />
          </AppButton>
          <AppButton variant="primary" size="sm" @click="abrirCrear">
            <Plus class="h-3.5 w-3.5" /> Nueva maquina
          </AppButton>
        </div>
      </div>

      <AppSpinner v-if="loading && !items.length" :loading="true" />
      <AppSpinner v-else-if="error" :error="error" @retry="cargar" />
      <EmptyState v-else-if="!items.length" title="Sin maquinas" message="Registra la primera maquina de corte." />
      <div v-else class="table-wrap">
        <table class="w-full border-collapse">
          <thead class="bg-canvas/60">
            <tr>
              <th class="th">ID</th>
              <th class="th">Maquina</th>
              <th class="th">Codigo</th>
              <th class="th">Descripcion</th>
              <th class="th text-right">Orden</th>
              <th class="th">Estado</th>
              <th class="th text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="m in items" :key="m.id_maquina" class="row-hover" :class="m.activo ? '' : 'opacity-60'">
              <td class="td font-mono text-[11px] text-muted">{{ m.id_maquina }}</td>
              <td class="td text-xs font-semibold text-ink">{{ m.nombre }}</td>
              <td class="td font-mono text-[11px] text-ink-soft">{{ m.codigo || '—' }}</td>
              <td class="td max-w-[260px] truncate text-[11px] text-muted">{{ m.descripcion || '—' }}</td>
              <td class="td text-right num text-[11px]">{{ m.orden }}</td>
              <td class="td">
                <span
                  class="chip px-1.5 py-0.5 text-[10px]"
                  :class="m.activo ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-line bg-canvas text-muted'"
                >
                  {{ m.activo ? 'Activa' : 'Baja' }}
                </span>
              </td>
              <td class="td">
                <div class="flex justify-end gap-1">
                  <button class="btn btn-secondary btn-sm" title="Editar" @click="abrirEditar(m)">
                    <Pencil class="h-3.5 w-3.5" />
                  </button>
                  <button
                    v-if="m.activo"
                    class="btn btn-ghost btn-sm text-bad"
                    title="Dar de baja"
                    @click="abrirAccion('desactivar', m)"
                  >
                    <XCircle class="h-3.5 w-3.5" />
                  </button>
                  <button
                    v-else
                    class="btn btn-secondary btn-sm text-emerald-700"
                    title="Reactivar"
                    @click="abrirAccion('activar', m)"
                  >
                    <CheckCircle2 class="h-3.5 w-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <AppModal
      :open="modal.open"
      :title="modal.modo === 'crear' ? 'Nueva maquina' : 'Editar maquina'"
      subtitle="La maquina estara disponible en la terminal para iniciar cortes."
      size="sm"
      @close="modal.open = false"
    >
      <div class="space-y-3">
        <div>
          <label class="label" for="m-nombre">Nombre</label>
          <input id="m-nombre" v-model="form.nombre" class="input" maxlength="60" placeholder="Sierra Cinta #1" />
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label class="label" for="m-codigo">Codigo</label>
            <input id="m-codigo" v-model="form.codigo" class="input font-mono text-xs" maxlength="20" placeholder="SIERRA-1" />
          </div>
          <div>
            <label class="label" for="m-orden">Orden</label>
            <input id="m-orden" v-model.number="form.orden" type="number" min="0" max="999" class="input num" />
          </div>
        </div>
        <div>
          <label class="label" for="m-desc">Descripcion</label>
          <input id="m-desc" v-model="form.descripcion" class="input" maxlength="160" placeholder="Opcional" />
        </div>
        <p v-if="formError" class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{{ formError }}</p>
      </div>
      <template #footer>
        <div class="flex justify-end gap-2">
          <AppButton variant="secondary" @click="modal.open = false">Cancelar</AppButton>
          <AppButton variant="primary" :loading="guardando" @click="guardar">
            {{ modal.modo === 'crear' ? 'Registrar' : 'Guardar' }}
          </AppButton>
        </div>
      </template>
    </AppModal>

    <ConfirmDialog
      :open="accion.open"
      :title="accion.tipo === 'desactivar' ? 'Dar de baja maquina' : 'Reactivar maquina'"
      :message="accion.tipo === 'desactivar'
        ? `La maquina ${accion.maquina?.nombre} dejara de aparecer en la terminal. Su historial de cortes se conserva.`
        : `La maquina ${accion.maquina?.nombre} volvera a estar disponible en la terminal.`"
      :confirm-label="accion.tipo === 'desactivar' ? 'Dar de baja' : 'Reactivar'"
      :tone="accion.tipo === 'desactivar' ? 'danger' : 'primary'"
      :busy="accion.busy"
      @close="accion.open = false"
      @confirm="ejecutarAccion"
    />
  </div>
</template>
