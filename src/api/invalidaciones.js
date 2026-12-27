import { queryCache } from './queryCache.js';

// Prefijos de cache que quedan obsoletos tras cada mutacion.
const ORDENES = ['ordenes.', 'tacos.', 'pedidos.', 'bloques.', 'balance.', 'dashboard.', 'mermas.'];
const TACOS = ['tacos.', 'bloques.', 'ordenes.', 'pedidos.', 'balance.', 'dashboard.', 'mermas.'];
const BLOQUES = ['bloques.', 'tacos.', 'precorte.', 'pedidos.', 'balance.', 'dashboard.'];
const CIERRE = ['bloques.', 'tacos.', 'precorte.', 'pedidos.', 'balance.', 'dashboard.', 'mermas.'];
const PRECORTES = ['precorte.', 'bloques.', 'tacos.', 'ordenes.', 'pedidos.', 'balance.', 'dashboard.'];
const PEDIDOS = ['pedidos.', 'balance.', 'dashboard.'];
const MERMAS = ['mermas.', 'balance.', 'bloques.', 'tacos.', 'pedidos.', 'dashboard.'];
const MERMAS_GLOBAL = ['mermas.', 'balance.', 'bloques.', 'pedidos.', 'dashboard.'];
const CONFIG = ['config.', 'catalogo.'];
const MAQUINAS = ['maquinas.', 'admin.maquinas.', 'dashboard.'];
const USUARIOS = ['admin.usuarios.', 'usuarios.'];
const RENDIMIENTOS = ['rendimientos.', 'ordenes.', 'pedidos.', 'dashboard.'];

const MAPA = {
  'ordenes.crear': ORDENES,
  'ordenes.crearLote': ORDENES,
  'ordenes.crearLoteGrupo': ORDENES,
  'ordenes.iniciar': ORDENES,
  'ordenes.reportar': ORDENES,
  'ordenes.cerrar': ORDENES,
  'ordenes.anular': ORDENES,

  'tacos.crear': TACOS,
  'tacos.actualizar': TACOS,
  'tacos.liquidar': TACOS,
  'tacos.descartar': TACOS,

  'bloques.crear': BLOQUES,
  'bloques.actualizar': BLOQUES,
  'bloques.recalcular': BLOQUES,
  'bloques.cerrar': CIERRE,
  'bloques.anular': BLOQUES,
  'admin.bloques.reabrir': BLOQUES,

  'precorte.crear': PRECORTES,
  'precorte.actualizar': PRECORTES,
  'precorte.confirmar': PRECORTES,
  'precorte.anular': PRECORTES,

  'pedidos.importar': PEDIDOS,
  'pedidos.sincronizar': PEDIDOS,

  'mermas.crear': MERMAS,
  'mermas.anular': MERMAS,
  'mermas.global.crear': MERMAS_GLOBAL,
  'mermas.global.anular': MERMAS_GLOBAL,
  'balance.cerrar': CIERRE,

  'config.set': CONFIG,

  'admin.maquinas.crear': MAQUINAS,
  'admin.maquinas.actualizar': MAQUINAS,
  'admin.maquinas.desactivar': MAQUINAS,
  'admin.maquinas.activar': MAQUINAS,

  'admin.usuarios.create': USUARIOS,
  'admin.usuarios.update': USUARIOS,
  'admin.usuarios.resetPassword': USUARIOS,
  'admin.usuarios.desactivar': USUARIOS,
  'admin.usuarios.activar': USUARIOS,

  'rendimientos.crear': RENDIMIENTOS,
  'rendimientos.desactivar': RENDIMIENTOS
};

export const ACCIONES_MUTACION = Object.keys(MAPA);

/**
 * Invalida la cache de las consultas afectadas por una mutacion.
 * Se llama solo cuando el backend confirmo la accion.
 *
 * @returns {boolean} true si la accion era una mutacion conocida
 */
export function invalidarTrasAccion(action) {
  const prefijos = MAPA[String(action || '')];
  if (!prefijos) return false;
  prefijos.forEach((prefijo) => queryCache.invalidar(prefijo));
  return true;
}

export default invalidarTrasAccion;
