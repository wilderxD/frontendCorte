import { call } from './client.js';

export const api = {
  ping: () => call('ping', {}, { auth: false }),

  auth: {
    login: (payload) => call('auth.login', payload, { auth: false }),
    logout: (refreshToken) => call('auth.logout', { refresh_token: refreshToken }),
    me: () => call('auth.me'),
    cambiarPassword: (actual, nueva) => call('auth.cambiarPassword', { actual, nueva })
  },

  catalogo: {
    enums: () => call('catalogo.enums'),
    densidades: () => call('catalogo.densidades')
  },

  dashboard: {
    get: (payload = {}) => call('dashboard.get', payload)
  },

  bloques: {
    list: (payload = {}) => call('bloques.list', payload),
    get: (idBloque) => call('bloques.get', { id_bloque: idBloque }),
    crear: (payload) => call('bloques.crear', payload),
    actualizar: (payload) => call('bloques.actualizar', payload),
    recalcular: (idBloque) => call('bloques.recalcular', { id_bloque: idBloque }),
    cierrePreview: (idBloque) => call('bloques.cierrePreview', { id_bloque: idBloque }),
    cerrar: (payload) => call('bloques.cerrar', payload),
    anular: (payload) => call('bloques.anular', payload),
    reabrir: (payload) => call('admin.bloques.reabrir', payload)
  },

  tacos: {
    list: (payload = {}) => call('tacos.list', payload),
    get: (idTaco) => call('tacos.get', { id_taco: idTaco }),
    crear: (payload) => call('tacos.crear', payload),
    actualizar: (payload) => call('tacos.actualizar', payload),
    liquidar: (payload) => call('tacos.liquidar', payload),
    descartar: (payload) => call('tacos.descartar', payload)
  },

  precorte: {
    previsualizar: (payload) => call('precorte.previsualizar', payload),
    crear: (payload) => call('precorte.crear', payload),
    list: (payload = {}) => call('precorte.list', payload),
    get: (idPrecorte) => call('precorte.get', { id_precorte: idPrecorte }),
    actualizar: (payload) => call('precorte.actualizar', payload),
    confirmar: (payload) => call('precorte.confirmar', payload),
    anular: (payload) => call('precorte.anular', payload)
  },

  pedidos: {
    list: (payload = {}) => call('pedidos.list', payload),
    get: (idLinea) => call('pedidos.get', { id_linea: idLinea }),
    plan: (idLinea, limiteTacos, tacos) => call('pedidos.plan', {
      id_linea: idLinea,
      ...(limiteTacos ? { limite_tacos: limiteTacos } : {}),
      ...(Array.isArray(tacos) && tacos.length ? { tacos } : {})
    }),
    opciones: (idLinea, opciones = {}) => call('pedidos.opciones', {
      id_linea: idLinea,
      ...(opciones.limite ? { limite: opciones.limite } : {}),
      ...(Array.isArray(opciones.tacos) && opciones.tacos.length
        ? { tacos: opciones.tacos }
        : {})
    }),
    opcionesGrupo: (payload) => call('pedidos.opcionesGrupo', payload),
    opcionesCliente: (payload) => call('pedidos.opcionesCliente', payload),
    importar: (payload) => call('pedidos.importar', payload),
    sincronizar: (payload = {}) => call('pedidos.sincronizar', payload)
  },

  importaciones: {
    list: (payload = {}) => call('importaciones.list', payload),
    get: (idImportacion) => call('importaciones.get', { id_importacion: idImportacion })
  },

  ordenes: {
    proyectar: (idTaco, idLinea) => call('ordenes.proyectar', { id_taco: idTaco, id_linea: idLinea }),
    crear: (payload) => call('ordenes.crear', payload),
    crearLote: (payload) => call('ordenes.crearLote', payload),
    crearLoteGrupo: (payload) => call('ordenes.crearLoteGrupo', payload),
    list: (payload = {}) => call('ordenes.list', payload),
    get: (idOrden) => call('ordenes.get', { id_orden: idOrden }),
    cola: (payload = {}) => call('ordenes.cola', payload),
    iniciar: (idOrden, version, idMaquina) => call('ordenes.iniciar', {
      id_orden: idOrden,
      version,
      ...(idMaquina ? { id_maquina: idMaquina } : {})
    }),
    reportar: (payload) => call('ordenes.reportar', payload),
    anular: (payload) => call('ordenes.anular', payload),
    cerrar: (payload) => call('ordenes.cerrar', payload)
  },

  mermas: {
    crear: (payload) => call('mermas.crear', payload),
    list: (payload = {}) => call('mermas.list', payload),
    get: (idMerma) => call('mermas.get', { id_merma: idMerma }),
    anular: (payload) => call('mermas.anular', payload),
    conciliacion: (idBloque) => call('mermas.conciliacion', { id_bloque: idBloque }),
    global: {
      crear: (payload) => call('mermas.global.crear', payload),
      list: (payload = {}) => call('mermas.global.list', payload),
      get: (idAporte) => call('mermas.global.get', { id_aporte: idAporte }),
      anular: (payload) => call('mermas.global.anular', payload)
    }
  },

  balance: {
    get: (payload = {}) => call('balance.get', payload),
    cerrar: (payload) => call('balance.cerrar', payload)
  },

  rendimientos: {
    list: (payload = {}) => call('rendimientos.list', payload),
    get: (idRendimiento) => call('rendimientos.get', { id_rendimiento: idRendimiento }),
    crear: (payload) => call('rendimientos.crear', payload),
    desactivar: (payload) => call('rendimientos.desactivar', payload)
  },

  adminUsuarios: {
    list: (payload = {}) => call('admin.usuarios.list', payload),
    get: (idUsuario) => call('admin.usuarios.get', { id_usuario: idUsuario }),
    crear: (payload) => call('admin.usuarios.create', payload),
    actualizar: (payload) => call('admin.usuarios.update', payload),
    resetPassword: (payload) => call('admin.usuarios.resetPassword', payload),
    desactivar: (idUsuario) => call('admin.usuarios.desactivar', { id_usuario: idUsuario }),
    activar: (idUsuario) => call('admin.usuarios.activar', { id_usuario: idUsuario })
  },

  config: {
    get: (grupo) => call('config.get', grupo ? { grupo } : {}),
    set: (clave, valor) => call('config.set', { clave, valor })
  },

  maquinas: {
    list: (payload = {}) => call('maquinas.list', payload),
    crear: (payload) => call('admin.maquinas.crear', payload),
    actualizar: (payload) => call('admin.maquinas.actualizar', payload),
    desactivar: (idMaquina) => call('admin.maquinas.desactivar', { id_maquina: idMaquina }),
    activar: (idMaquina) => call('admin.maquinas.activar', { id_maquina: idMaquina })
  },

  sugerencias: {
    asignacion: (payload = {}) => call('sugerencias.asignacion', payload),
    precorte: (payload) => call('sugerencias.precorte', payload),
    plan: (payload) => call('sugerencias.plan', payload)
  },

  sistema: {
    revision: (areas) => call('sistema.revision', areas && areas.length ? { areas } : {})
  }
};
