/**
 * Verificacion del mapa de invalidacion tras mutaciones.
 */
import assert from 'node:assert/strict';

const store = new Map();
globalThis.sessionStorage = {
  get length() { return store.size; },
  key(i) { return Array.from(store.keys())[i] ?? null; },
  getItem(k) { return store.has(k) ? store.get(k) : null; },
  setItem(k, v) { store.set(String(k), String(v)); },
  removeItem(k) { store.delete(String(k)); },
  clear() { store.clear(); }
};

const { queryCache } = await import('../src/api/queryCache.js');
const { invalidarTrasAccion, ACCIONES_MUTACION } = await import('../src/api/invalidaciones.js');

const CLAVES = [
  'ordenes.list',
  'ordenes.cola',
  'tacos.list',
  'pedidos.list',
  'pedidos.opcionesGrupo',
  'bloques.list',
  'dashboard.get',
  'balance.get',
  'mermas.list',
  'config.get',
  'maquinas.list',
  'precorte.list',
  'rendimientos.list',
  'pedidos.opciones',
  'admin.usuarios.list'
];

function sembrar() {
  queryCache.limpiarTodo();
  CLAVES.forEach((accion) => {
    queryCache.set(accion, { demo: accion }, { accion });
  });
}

function presentes() {
  return CLAVES.filter((accion) => queryCache.get(accion, { demo: accion }) !== null);
}

// 1. Reportar una orden invalida ordenes/tacos/pedidos/bloques/balance/dashboard/mermas.
sembrar();
assert.equal(invalidarTrasAccion('ordenes.reportar'), true);
assert.deepEqual(
  presentes().sort(),
  ['admin.usuarios.list', 'config.get', 'maquinas.list', 'precorte.list', 'rendimientos.list']
);

// 2. Config solo invalida config.
sembrar();
assert.equal(invalidarTrasAccion('config.set'), true);
assert.deepEqual(
  presentes().sort(),
  CLAVES.filter((c) => c !== 'config.get').sort()
);

// 3. Sync de pedidos no toca ordenes ni config.
sembrar();
assert.equal(invalidarTrasAccion('pedidos.sincronizar'), true);
assert.ok(presentes().includes('ordenes.list'));
assert.ok(presentes().includes('config.get'));
assert.ok(!presentes().includes('pedidos.list'));

// 4. Una liquidacion tambien invalida pedidos y opciones.
sembrar();
assert.equal(invalidarTrasAccion('tacos.liquidar'), true);
assert.ok(!presentes().includes('ordenes.list'));
assert.ok(!presentes().includes('ordenes.cola'));
assert.ok(!presentes().includes('tacos.list'));
assert.ok(!presentes().includes('bloques.list'));
assert.ok(!presentes().includes('pedidos.list'));
assert.ok(!presentes().includes('pedidos.opciones'));

// 5. Merma invalida balance y dashboard.
sembrar();
assert.equal(invalidarTrasAccion('mermas.crear'), true);
assert.ok(!presentes().includes('mermas.list'));
assert.ok(!presentes().includes('balance.get'));
assert.ok(!presentes().includes('dashboard.get'));
assert.ok(!presentes().includes('pedidos.opciones'));
assert.ok(presentes().includes('ordenes.list'));

// 6. Acciones de lectura no invalidan nada.
sembrar();
assert.equal(invalidarTrasAccion('ordenes.list'), false);
assert.equal(invalidarTrasAccion('auth.me'), false);
assert.equal(presentes().length, CLAVES.length);

// 7. Una respuesta anterior a la invalidacion no se recachea.
queryCache.limpiarTodo();
const antes = Date.now() - 1000;
invalidarTrasAccion('ordenes.reportar');
assert.equal(
  queryCache.set('ordenes.list', {}, { stale: true }, { startedAt: antes }),
  false
);
assert.equal(queryCache.get('ordenes.list', {}), null);

// 8. El mapa cubre las mutaciones principales.
['ordenes.reportar', 'tacos.liquidar', 'bloques.cerrar', 'pedidos.sincronizar', 'config.set']
  .forEach((accion) => assert.ok(ACCIONES_MUTACION.includes(accion), accion));

// 9. Las opciones de pedido se invalidan con cualquier cambio de inventario o rendimiento.
[
  'ordenes.crear',
  'ordenes.crearLote',
  'ordenes.crearLoteGrupo',
  'tacos.actualizar',
  'precorte.confirmar',
  'bloques.actualizar',
  'rendimientos.crear',
  'mermas.global.crear'
].forEach((accion) => {
  sembrar();
  assert.equal(invalidarTrasAccion(accion), true, accion);
  assert.ok(!presentes().includes('pedidos.opciones'), accion + ' debe invalidar opciones');
  assert.ok(!presentes().includes('pedidos.opcionesGrupo'), accion + ' debe invalidar opciones de grupo');
  assert.ok(!presentes().includes('pedidos.list'), accion + ' debe invalidar grupos de pedidos');
});

console.log('invalidaciones OK');
console.log(JSON.stringify({ acciones: ACCIONES_MUTACION.length }));
