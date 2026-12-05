import { defineStore } from 'pinia';

let seq = 0;

export const useUiStore = defineStore('ui', {
  state: () => ({
    toasts: [],
    modoPlanta: localStorage.getItem('ec.modoPlanta') === '1'
  }),

  actions: {
    notify(message, tone = 'info', timeout = 4200) {
      const id = ++seq;
      this.toasts.push({ id, message, tone });
      if (timeout > 0) {
        setTimeout(() => this.dismiss(id), timeout);
      }
      return id;
    },
    success(message) {
      return this.notify(message, 'success');
    },
    error(message) {
      return this.notify(message, 'error', 6000);
    },
    info(message) {
      return this.notify(message, 'info');
    },
    dismiss(id) {
      this.toasts = this.toasts.filter((t) => t.id !== id);
    },
    setModoPlanta(value) {
      this.modoPlanta = Boolean(value);
      localStorage.setItem('ec.modoPlanta', this.modoPlanta ? '1' : '0');
    }
  }
});
