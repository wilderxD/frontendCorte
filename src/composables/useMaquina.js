import { computed, ref, watch } from 'vue';
import { useAuthStore } from '../stores/auth';

const KEY = 'ec.maquinaId';

export function useMaquina() {
  const auth = useAuthStore();
  const maquinas = computed(() => (Array.isArray(auth.maquinas) ? auth.maquinas : []));

  const guardada = (localStorage.getItem(KEY) || '').trim();
  const id = ref(
    maquinas.value.some((m) => m.id_maquina === guardada)
      ? guardada
      : maquinas.value[0]?.id_maquina || ''
  );

  watch(id, (value) => {
    if (value) localStorage.setItem(KEY, value);
    else localStorage.removeItem(KEY);
  });

  watch(maquinas, (list) => {
    if (!list.some((m) => m.id_maquina === id.value)) {
      id.value = list[0]?.id_maquina || '';
    }
  });

  const maquina = computed(
    () => maquinas.value.find((m) => m.id_maquina === id.value) || null
  );

  return {
    maquinas,
    id,
    maquina,
    requerida: computed(() => auth.maquinaObligatoria !== false)
  };
}
