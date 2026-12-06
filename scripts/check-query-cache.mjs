/**
 * Verificacion de la cache de consultas sin navegador.
 * Simula sessionStorage y recarga el modulo para probar la persistencia.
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

const url = new URL('../src/api/queryCache.js', import.meta.url).href;
const A = (await import(url + '?a=' + Date.now())).queryCache;
const B = (await import(url + '?b=' + Date.now())).queryCache;

// 1. Clave estable sin importar el orden de las propiedades.
assert.equal(
  A.key('ordenes.list', { a: 1, b: 2, c: undefined }),
  A.key('ordenes.list', { b: 2, a: 1 })
);

// 2. Escritura y lectura en memoria.
assert.equal(A.set('ordenes.list', { estado: 'REPORTADA' }, { items: [1, 2], total: 2 }), true);
const hit = A.get('ordenes.list', { estado: 'REPORTADA' });
assert.deepEqual(hit.data, { items: [1, 2], total: 2 });
assert.ok(hit.ts > 0);

// 3. Persistencia: una instancia nueva (simula F5) hidrata desde sessionStorage.
const recargada = B.get('ordenes.list', { estado: 'REPORTADA' });
assert.deepEqual(recargada.data, { items: [1, 2], total: 2 });

// 4. Invalidacion por prefijo.
A.invalidar('ordenes.');
assert.equal(A.get('ordenes.list', { estado: 'REPORTADA' }), null);

// Una instancia nueva (otra recarga) tampoco debe encontrar lo invalidado.
const C = (await import(url + '?c=' + Date.now())).queryCache;
assert.equal(C.get('ordenes.list', { estado: 'REPORTADA' }), null);

// 5. Una respuesta que salio antes de la invalidacion no se recachea.
const antes = Date.now() - 1000;
A.invalidar('tacos.');
assert.equal(A.set('tacos.list', {}, { items: [] }, { startedAt: antes }), false);
assert.equal(A.get('tacos.list', {}), null);

// 6. Cambio de usuario limpia la cache y aísla la clave.
A.set('pedidos.list', {}, { items: ['x'] });
A.setScope('operario-1');
assert.equal(A.get('pedidos.list', {}), null);
assert.equal(A.stats().scope, 'operario-1');

// 7. limpiarTodo deja el scope pero borra los datos.
A.set('pedidos.list', {}, { items: ['y'] });
A.limpiarTodo();
assert.equal(A.get('pedidos.list', {}), null);
assert.equal(A.getScope(), 'operario-1');
assert.equal(store.size, 1, 'Solo debe quedar la clave de scope');

console.log('queryCache OK');
console.log(JSON.stringify(A.stats()));
