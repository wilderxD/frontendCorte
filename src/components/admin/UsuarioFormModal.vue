<script setup>
import { computed, reactive, ref, watch } from 'vue';
import AppModal from '../ui/AppModal.vue';
import AppButton from '../ui/AppButton.vue';
import { api } from '../../api/actions';
import { mensajeDeError } from '../../api/errors';

const props = defineProps({
  open: Boolean,
  modo: { type: String, default: 'crear' },
  usuario: { type: Object, default: null },
  selfId: { type: String, default: '' }
});
const emit = defineEmits(['close', 'saved']);

const ROLES = [
  { value: 'ADMIN', label: 'Administrador' },
  { value: 'JEFE', label: 'Jefe de planta' },
  { value: 'OPERARIO', label: 'Operario' },
  { value: 'CONSULTA', label: 'Consulta' }
];

const form = reactive({
  id_usuario: '',
  nombre: '',
  email: '',
  rol: 'OPERARIO',
  turno: '',
  activo: true,
  password: ''
});
const error = ref('');
const busy = ref(false);

const esEditar = computed(() => props.modo === 'editar');
const esSelf = computed(() => esEditar.value && props.usuario?.id_usuario === props.selfId);
const cambiaAcceso = computed(() => {
  if (!esEditar.value || !props.usuario) return false;
  return form.rol !== props.usuario.rol || form.activo !== props.usuario.activo;
});

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    error.value = '';
    form.id_usuario = props.usuario?.id_usuario || '';
    form.nombre = props.usuario?.nombre || '';
    form.email = props.usuario?.email || '';
    form.rol = props.usuario?.rol || 'OPERARIO';
    form.turno = props.usuario?.turno || '';
    form.activo = props.usuario ? props.usuario.activo === true : true;
    form.password = '';
  }
);

function validar() {
  if (!esEditar.value) {
    if (!/^[a-z0-9._-]{3,20}$/.test(form.id_usuario)) {
      return 'El usuario debe tener 3-20 caracteres: minusculas, numeros, punto, guion o guion bajo.';
    }
  }
  if (!form.nombre.trim()) return 'El nombre es obligatorio.';
  if (form.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) {
    return 'El correo no tiene un formato valido.';
  }
  if (!esEditar.value && form.password) {
    if (form.password.length < 8) return 'La contrasena debe tener al menos 8 caracteres.';
    if (!/[A-Za-z]/.test(form.password) || !/[0-9]/.test(form.password)) {
      return 'La contrasena debe incluir letras y numeros.';
    }
    if (form.password.toLowerCase() === form.id_usuario.toLowerCase()) {
      return 'La contrasena no puede ser igual al usuario.';
    }
  }
  return '';
}

async function guardar() {
  const msg = validar();
  if (msg) {
    error.value = msg;
    return;
  }
  busy.value = true;
  error.value = '';
  try {
    let data;
    if (esEditar.value) {
      data = await api.adminUsuarios.actualizar({
        id_usuario: form.id_usuario,
        nombre: form.nombre.trim(),
        email: form.email.trim(),
        rol: esSelf.value ? undefined : form.rol,
        turno: form.turno.trim(),
        activo: esSelf.value ? undefined : form.activo
      });
    } else {
      data = await api.adminUsuarios.crear({
        id_usuario: form.id_usuario.trim().toLowerCase(),
        nombre: form.nombre.trim(),
        email: form.email.trim(),
        rol: form.rol,
        turno: form.turno.trim(),
        activo: form.activo,
        password: form.password ? form.password : undefined
      });
    }
    emit('saved', data);
    emit('close');
  } catch (e) {
    error.value = mensajeDeError(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AppModal
    :open="open"
    :title="esEditar ? 'Editar usuario' : 'Nuevo usuario'"
    :subtitle="esEditar ? 'Los cambios de rol o estado revocan las sesiones del usuario' : 'Se generara una contrasena temporal si no defines una'"
    size="md"
    @close="emit('close')"
  >
    <div class="grid gap-3 sm:grid-cols-2">
      <div>
        <label class="label" for="u-id">Usuario</label>
        <input
          id="u-id"
          v-model="form.id_usuario"
          class="input font-mono"
          :disabled="esEditar"
          autocapitalize="none"
          spellcheck="false"
          maxlength="20"
          placeholder="jperez"
        />
        <p v-if="!esEditar" class="mt-1 text-[10px] text-muted">Minusculas, numeros, punto, guion o guion bajo. No se puede cambiar despues.</p>
      </div>
      <div>
        <label class="label" for="u-nombre">Nombre completo</label>
        <input id="u-nombre" v-model="form.nombre" class="input" maxlength="80" placeholder="Juan Perez" />
      </div>
      <div>
        <label class="label" for="u-email">Correo</label>
        <input id="u-email" v-model="form.email" type="email" class="input" maxlength="120" placeholder="opcional@empresa.com" />
      </div>
      <div>
        <label class="label" for="u-turno">Turno</label>
        <input id="u-turno" v-model="form.turno" class="input" maxlength="30" placeholder="Mañana / Tarde / Noche" />
      </div>
      <div>
        <label class="label" for="u-rol">Rol</label>
        <select id="u-rol" v-model="form.rol" class="select" :disabled="esSelf">
          <option v-for="r in ROLES" :key="r.value" :value="r.value">{{ r.label }}</option>
        </select>
        <p v-if="esSelf" class="mt-1 text-[10px] text-muted">No puedes cambiar tu propio rol.</p>
      </div>
      <div>
        <label class="label" for="u-activo">Estado</label>
        <select id="u-activo" v-model="form.activo" class="select" :disabled="esSelf">
          <option :value="true">Activo</option>
          <option :value="false">Inactivo</option>
        </select>
        <p v-if="esSelf" class="mt-1 text-[10px] text-muted">No puedes desactivar tu propia cuenta.</p>
      </div>

      <div v-if="!esEditar" class="sm:col-span-2">
        <label class="label" for="u-pass">Contrasena inicial (opcional)</label>
        <input id="u-pass" v-model="form.password" type="text" class="input font-mono text-xs" maxlength="128" placeholder="Dejar vacio para generar una temporal" autocomplete="new-password" />
        <p class="mt-1 text-[10px] text-muted">Minimo 8 caracteres con letras y numeros. El usuario debera cambiarla al ingresar.</p>
      </div>

      <p v-if="cambiaAcceso" class="sm:col-span-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
        Cambiar el rol o desactivar la cuenta revoca todas las sesiones activas de este usuario.
      </p>

      <p v-if="error" class="sm:col-span-2 rounded border border-bad/30 bg-bad-soft px-3 py-2 text-xs text-bad">{{ error }}</p>
    </div>

    <template #footer>
      <div class="flex justify-end gap-2">
        <AppButton variant="secondary" @click="emit('close')">Cancelar</AppButton>
        <AppButton variant="primary" :loading="busy" @click="guardar">
          {{ esEditar ? 'Guardar cambios' : 'Crear usuario' }}
        </AppButton>
      </div>
    </template>
  </AppModal>
</template>
