import { defineStore } from 'pinia';
import { api } from '../api/actions';
import { refreshSession } from '../api/client';
import {
  clearSession,
  deviceId,
  getRefreshToken,
  saveRefresh,
  setAccessToken,
  isPersisted
} from '../api/session';
import { can } from '../utils/permisos';
import { queryCache } from '../api/queryCache';

let bootstrapPromise = null;

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null,
    permisos: [],
    config: {},
    maquinas: [],
    maquinaObligatoria: true,
    mustChange: false,
    ready: false,
    locked: false,
    lastActivity: Date.now(),
    loading: false
  }),

  getters: {
    isAuth: (s) => Boolean(s.user),
    rol: (s) => s.user?.rol || '',
    nombre: (s) => s.user?.nombre || s.user?.id_usuario || '',
    can: (s) => (accion) => can(s.permisos, accion),
    idleMin: (s) => Number(s.config?.idle_lock_min ?? 15)
  },

  actions: {
    _applyMe(me) {
      this.user = me.usuario;
      this.permisos = me.permisos || [];
      this.config = me.config || {};
      this.maquinas = Array.isArray(me.maquinas) ? me.maquinas : [];
      this.maquinaObligatoria = me.maquina_obligatoria !== false;
      this.mustChange = me.debe_cambiar_password === true;
      queryCache.setScope(this.user?.id_usuario || 'anon');
    },

    async _applyLogin(data, persist) {
      setAccessToken(data.access_token);
      saveRefresh(data.refresh_token, persist);
      this.user = data.usuario;
      this.mustChange = data.debe_cambiar_password === true;
      this.lastActivity = Date.now();
      this.locked = false;
      const me = await api.auth.me();
      this._applyMe(me);
    },

    async bootstrap() {
      if (this.ready) return;
      if (!bootstrapPromise) {
        bootstrapPromise = (async () => {
          if (!getRefreshToken()) return;
          try {
            await refreshSession();
            const me = await api.auth.me();
            this._applyMe(me);
            this.lastActivity = Date.now();
          } catch (e) {
            clearSession();
            queryCache.limpiarTodo();
            queryCache.setScope('anon');
            this.user = null;
            this.permisos = [];
          } finally {
            this.ready = true;
          }
        })();
      }
      await bootstrapPromise;
    },

    async login({ id_usuario, password, recordar_equipo = false }) {
      this.loading = true;
      try {
        const data = await api.auth.login({
          id_usuario,
          password,
          recordar_equipo,
          device_id: deviceId(),
          user_agent: navigator.userAgent
        });
        await this._applyLogin(data, Boolean(recordar_equipo));
        return data;
      } finally {
        this.loading = false;
      }
    },

    async cambiarPassword(actual, nueva) {
      const id = this.user?.id_usuario;
      const persist = isPersisted();
      this.loading = true;
      try {
        await api.auth.cambiarPassword(actual, nueva);
        clearSession();
        queryCache.limpiarTodo();
        this.user = null;
        this.permisos = [];
        this.mustChange = false;
        const data = await api.auth.login({
          id_usuario: id,
          password: nueva,
          recordar_equipo: persist,
          device_id: deviceId(),
          user_agent: navigator.userAgent
        });
        await this._applyLogin(data, persist);
        return data;
      } finally {
        this.loading = false;
      }
    },

    async logout() {
      const refresh = getRefreshToken();
      try {
        if (refresh) await api.auth.logout(refresh);
      } catch (e) {
        /* la sesion local se limpia igual */
      }
      clearSession();
      queryCache.limpiarTodo();
      queryCache.setScope('anon');
      this.user = null;
      this.permisos = [];
      this.config = {};
      this.maquinas = [];
      this.maquinaObligatoria = true;
      this.mustChange = false;
      this.locked = false;
      this.ready = true;
    },

    async reloadMe() {
      const me = await api.auth.me();
      this._applyMe(me);
    },

    touch() {
      if (!this.locked) this.lastActivity = Date.now();
    },

    lock() {
      if (this.isAuth) this.locked = true;
    },

    checkIdle() {
      if (!this.isAuth || this.locked) return;
      const min = this.idleMin;
      if (!min || min <= 0) return;
      if (Date.now() - this.lastActivity > min * 60000) this.locked = true;
    },

    async unlock(password) {
      const id = this.user?.id_usuario;
      if (!id) throw new Error('No hay usuario en sesion');
      const data = await api.auth.login({
        id_usuario: id,
        password,
        recordar_equipo: isPersisted(),
        device_id: deviceId(),
        user_agent: navigator.userAgent
      });
      await this._applyLogin(data, isPersisted());
    }
  }
});
