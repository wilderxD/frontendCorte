import { computed } from 'vue';
import { useAuthStore } from '../stores/auth';

export function usePermisos() {
  const auth = useAuthStore();
  const can = (accion) => auth.can(accion);
  const rol = computed(() => auth.rol);
  return { can, rol, auth };
}
