import { ref, reactive } from 'vue';

export function useAsync(initial = null) {
  const data = ref(initial);
  const loading = ref(false);
  const error = ref(null);

  async function run(fn) {
    loading.value = true;
    error.value = null;
    try {
      data.value = await fn();
      return data.value;
    } catch (e) {
      error.value = e;
      throw e;
    } finally {
      loading.value = false;
    }
  }

  return { data, loading, error, run };
}

export function useForm(initial) {
  const form = reactive({ ...initial });
  const errors = reactive({});
  function reset() {
    Object.keys(form).forEach((k) => delete form[k]);
    Object.assign(form, initial);
    Object.keys(errors).forEach((k) => delete errors[k]);
  }
  return { form, errors, reset };
}
