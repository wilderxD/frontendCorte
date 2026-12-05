<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { KeyRound, Pencil, Plus, RefreshCw, Search, ShieldCheck, UserCheck, UserX } from 'lucide-vue-next';
import AppButton from '../ui/AppButton.vue';
import AppModal from '../ui/AppModal.vue';
import ConfirmDialog from '../ui/ConfirmDialog.vue';
import EmptyState from '../ui/EmptyState.vue';
import AppSpinner from '../ui/AppSpinner.vue';
import PaginationBar from '../ui/PaginationBar.vue';
import UsuarioFormModal from './UsuarioFormModal.vue';
import PasswordTemporalModal from './PasswordTemporalModal.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';
import { useAuthStore } from '../../stores/auth';
import { useUiStore } from '../../stores/ui';
import { fechaHora } from '../../utils/format';
import { ROLE_LABEL } from '../../utils/permisos';

const auth = useAuthStore();
const ui = useUiStore();

const lista = ref({ items: [], total: 0, limit: 50, offset: 0 });
const stats = ref({ total: 0, activos: 0, admins: 0, bloqueados: 0, deben: 0 });
const loading = ref(true);
const error = ref('');
const filtros = reactive({ rol: '', activo: '', texto: '' });
const offset = ref(0);
const limit = 50;

const formModal = reactive({ open: false, modo: 'crear', usuario: null });
const temporal = reactive({ open: false, usuario: '', password: '', generada: false, titulo: 'Contrasena temporal' });
const resetModal = reactive({ open: false, usuario: null, password: '', busy: false, error: '' });
const accion = reactive({ open: false, tipo: '', usuario: null, busy: false });

let timer = null;

const ROL_CLASS = {
  ADMIN: 'border-indigo-300 bg-indigo-50 text-indigo-700',
  JEFE: 'border-sky-300 bg-sky-50 text-sky-700',
  OPERARIO: 'border-slate-300 bg-slate-100 text-slate-700',
  CONSULTA: 'border-line bg-canvas text-muted'
};

const selfId = computed(() => auth.user?.id_usuario || '');

function estaBloqueado(u) {
  if (!u.bloqueado_hasta) return false;
  return new Date(u.bloqueado_hasta).getTime() > Date.now();
}

async function cargar() {
  loading.value = true;
  error.value = '';
  try {
    const payload = { limit, offset: offset.value };
    if (filtros.rol) payload.rol = filtros.rol;
    if (filtros.activo === 'true') payload.activo = true;
    if (filtros.activo === 'false') payload.activo = false;
    if (filtros.texto.trim()) payload.texto = filtros.texto.trim();
    lista.value = await api.adminUsuarios.list(payload);
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    loading.value = false;
  }
}

async function cargarStats() {
  try {
    const data = await api.adminUsuarios.list({ limit: 200 });
    const items = data.items || [];
    stats.value = {
      total: data.total,
      activos: items.filter((u) => u.activo).length,
      admins: items.filter((u) => u.rol === 'ADMIN' && u.activo).length,
      bloqueados: items.filter(estaBloqueado).length,
      deben: items.filter((u) => u.debe_cambiar_password).length
    };
  } catch (e) {
    /* las metricas son secundarias */
  }
}

onMounted(() => {
  cargar();
  cargarStats();
});

function buscar() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    offset.value = 0;
    cargar();
  }, 320);
}

function cambiarFiltro() {
  offset.value = 0;
  cargar();
}

function setOffset(v) {
  offset.value = v;
  cargar();
}

function abrirCrear() {
  formModal.modo = 'crear';
  formModal.usuario = null;
  formModal.open = true;
}

function abrirEditar(u) {
  formModal.modo = 'editar';
  formModal.usuario = u;
  formModal.open = true;
}

function alGuardar(data) {
  if (data?.password_temporal) {
    temporal.usuario = data.usuario?.id_usuario || formModal.usuario?.id_usuario || '';
    temporal.password = data.password_temporal;
    temporal.generada = data.generada === true;
    temporal.titulo = formModal.modo === 'crear' ? 'Contrasena temporal del nuevo usuario' : 'Contrasena temporal';
    temporal.open = true;
  }
  cargar();
  cargarStats();
}

function abrirReset(u) {
  resetModal.usuario = u;
  resetModal.password = '';
  resetModal.error = '';
  resetModal.open = true;
}

async function ejecutarReset() {
  resetModal.error = '';
  resetModal.busy = true;
  try {
    const data = await api.adminUsuarios.resetPassword({
      id_usuario: resetModal.usuario.id_usuario,
      password: resetModal.password ? resetModal.password : undefined
    });
    resetModal.open = false;
    temporal.usuario = data.id_usuario;
    temporal.password = data.password_temporal;
    temporal.generada = data.generada === true;
    temporal.titulo = 'Contrasena restablecida';
    temporal.open = true;
    ui.success('Contrasena restablecida. Las sesiones del usuario fueron revocadas.');
    cargar();
    cargarStats();
  } catch (e) {
    resetModal.error = mensajeDeError(e);
  } finally {
    resetModal.busy = false;
  }
}

function abrirAccion(tipo, u) {
  accion.tipo = tipo;
  accion.usuario = u;
  accion.open = true;
}

async function ejecutarAccion() {
  accion.busy = true;
  try {
    if (accion.tipo === 'desactivar') {
      await api.adminUsuarios.desactivar(accion.usuario.id_usuario);
      ui.success('Usuario desactivado. Sus sesiones fueron revocadas.');
    } else {
      await api.adminUsuarios.activar(accion.usuario.id_usuario);
      ui.success('Usuario activado.');
    }
    accion.open = false;
    cargar();
    cargarStats();
  } catch (e) {
    ui.error(mensajeDeError(e));
  } finally {
    accion.busy = false;
  }
}
</script>

<template>
  <div>
    <div class="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Usuarios</p>
        <p class="num text-xl font-bold text-ink">{{ stats.total }}</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Activos</p>
        <p class="num text-xl font-bold text-emerald-700">{{ stats.activos }}</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Admins activos</p>
        <p class="num text-xl font-bold text-indigo-700">{{ stats.admins }}</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Bloqueados</p>
        <p class="num text-xl font-bold" :class="stats.bloqueados ? 'text-bad' : 'text-ink'">{{ stats.bloqueados }}</p>
      </div>
      <div class="card px-3 py-2">
        <p class="text-[10px] font-semibold uppercase tracking-wide text-muted">Deben cambiar clave</p>
        <p class="num text-xl font-bold" :class="stats.deben ? 'text-amber-600' : 'text-ink'">{{ stats.deben }}</p>
      </div>
    </div>

    <section class="card overflow-hidden">
      <div class="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <div class="relative min-w-[220px] flex-1">
          <Search class="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <input v-model="filtros.texto" class="input h-9 pl-8 text-xs" placeholder="Buscar usuario, nombre o correo..." @input="buscar" />
        </div>
        <select v-model="filtros.rol" class="select h-9 w-auto text-xs" @change="cambiarFiltro">
          <option value="">Todo rol</option>
          <option value="ADMIN">Administrador</option>
          <option value="JEFE">Jefe de planta</option>
          <option value="OPERARIO">Operario</option>
          <option value="CONSULTA">Consulta</option>
        </select>
        <select v-model="filtros.activo" class="select h-9 w-auto text-xs" @change="cambiarFiltro">
          <option value="">Todos</option>
          <option value="true">Activos</option>
          <option value="false">Inactivos</option>
        </select>
        <AppButton variant="secondary" size="sm" :loading="loading" @click="cargar">
          <RefreshCw class="h-3.5 w-3.5" />
        </AppButton>
        <AppButton variant="primary" size="sm" @click="abrirCrear">
          <Plus class="h-3.5 w-3.5" /> Nuevo usuario
        </AppButton>
      </div>

      <AppSpinner v-if="loading && !lista.items.length" :loading="true" />
      <AppSpinner v-else-if="error" :error="error" @retry="cargar" />
      <EmptyState v-else-if="!lista.items.length" title="Sin usuarios" message="Crea el primer usuario operativo." />
      <div v-else class="table-wrap">
        <table class="w-full border-collapse">
          <thead class="bg-canvas/60">
            <tr>
              <th class="th">Usuario</th>
              <th class="th">Rol</th>
              <th class="th">Turno</th>
              <th class="th">Estado</th>
              <th class="th">Seguridad</th>
              <th class="th">Ultimo ingreso</th>
              <th class="th text-right">Acciones</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="u in lista.items" :key="u.id_usuario" class="row-hover">
              <td class="td">
                <p class="font-mono text-xs font-semibold text-ink">
                  {{ u.id_usuario }}
                  <span v-if="u.id_usuario === selfId" class="chip ml-1 border-line bg-canvas px-1 py-0 text-[9px] text-muted">tu</span>
                </p>
                <p class="text-[11px] text-ink-soft">{{ u.nombre }}</p>
                <p class="text-[10px] text-muted">{{ u.email || 'sin correo' }}</p>
              </td>
              <td class="td">
                <span class="chip px-1.5 py-0.5 text-[10px]" :class="ROL_CLASS[u.rol] || ROL_CLASS.CONSULTA">
                  {{ ROLE_LABEL[u.rol] || u.rol }}
                </span>
              </td>
              <td class="td text-xs text-ink-soft">{{ u.turno || '—' }}</td>
              <td class="td">
                <span class="chip px-1.5 py-0.5 text-[10px]" :class="u.activo ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-line bg-canvas text-muted'">
                  {{ u.activo ? 'Activo' : 'Inactivo' }}
                </span>
              </td>
              <td class="td">
                <div class="flex flex-wrap gap-1">
                  <span v-if="estaBloqueado(u)" class="chip border-red-300 bg-red-50 px-1.5 py-0.5 text-[9px] text-red-700">
                    bloqueado hasta {{ fechaHora(u.bloqueado_hasta) }}
                  </span>
                  <span v-if="u.debe_cambiar_password" class="chip border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[9px] text-amber-800">
                    debe cambiar clave
                  </span>
                  <span v-if="!estaBloqueado(u) && !u.debe_cambiar_password" class="text-[10px] text-muted">—</span>
                </div>
              </td>
              <td class="td num text-[11px] text-muted">{{ u.ultimo_login ? fechaHora(u.ultimo_login) : 'nunca' }}</td>
              <td class="td">
                <div class="flex justify-end gap-1">
                  <button class="btn btn-secondary btn-sm" title="Editar" @click="abrirEditar(u)">
                    <Pencil class="h-3.5 w-3.5" />
                  </button>
                  <button
                    v-if="u.id_usuario !== selfId"
                    class="btn btn-secondary btn-sm"
                    title="Restablecer contrasena"
                    @click="abrirReset(u)"
                  >
                    <KeyRound class="h-3.5 w-3.5" />
                  </button>
                  <button
                    v-if="u.id_usuario !== selfId"
                    class="btn btn-sm"
                    :class="u.activo ? 'btn-ghost text-bad' : 'btn-secondary text-emerald-700'"
                    :title="u.activo ? 'Desactivar' : 'Activar'"
                    @click="abrirAccion(u.activo ? 'desactivar' : 'activar', u)"
                  >
                    <UserX v-if="u.activo" class="h-3.5 w-3.5" />
                    <UserCheck v-else class="h-3.5 w-3.5" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PaginationBar v-if="lista.total > limit" :total="lista.total" :limit="limit" :offset="offset" @update:offset="setOffset" />
    </section>

    <UsuarioFormModal
      :open="formModal.open"
      :modo="formModal.modo"
      :usuario="formModal.usuario"
      :self-id="selfId"
      @close="formModal.open = false"
      @saved="alGuardar"
    />

    <PasswordTemporalModal
      :open="temporal.open"
      :usuario="temporal.usuario"
      :password="temporal.password"
      :generada="temporal.generada"
      :titulo="temporal.titulo"
      @close="temporal.open = false"
    />

    <AppModal :open="resetModal.open" title="Restablecer contrasena" size="sm" @close="resetModal.open = false">
      <div class="space-y-3">
        <p class="text-sm text-ink-soft">
          Se asignara una nueva contrasena a
          <span class="font-mono font-semibold text-ink">{{ resetModal.usuario?.id_usuario }}</span>
          y se revocaran todas sus sesiones.
        </p>
        <div>
          <label class="label" for="reset-pass">Contrasena (opcional)</label>
          <input id="reset-pass" v-model="resetModal.password" type="text" class="input font-mono text-xs" maxlength="128" placeholder="Dejar vacio para generar una temporal" />
          <p class="mt-1 text-[10px] text-muted">Minimo 8 caracteres con letras y numeros.</p>
        </div>
        <p v-if="resetModal.error" class="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{{ resetModal.error }}</p>
      </div>
      <template #footer>
        <div class="flex justify-end gap-2">
          <AppButton variant="secondary" @click="resetModal.open = false">Cancelar</AppButton>
          <AppButton variant="primary" :loading="resetModal.busy" @click="ejecutarReset">
            <ShieldCheck class="h-4 w-4" /> Restablecer
          </AppButton>
        </div>
      </template>
    </AppModal>

    <ConfirmDialog
      :open="accion.open"
      :title="accion.tipo === 'desactivar' ? 'Desactivar usuario' : 'Activar usuario'"
      :message="accion.tipo === 'desactivar'
        ? `El usuario ${accion.usuario?.id_usuario} no podra ingresar y sus sesiones seran revocadas.`
        : `El usuario ${accion.usuario?.id_usuario} podra volver a ingresar con su contrasena actual.`"
      :confirm-label="accion.tipo === 'desactivar' ? 'Desactivar' : 'Activar'"
      :tone="accion.tipo === 'desactivar' ? 'danger' : 'primary'"
      :busy="accion.busy"
      @close="accion.open = false"
      @confirm="ejecutarAccion"
    />
  </div>
</template>
