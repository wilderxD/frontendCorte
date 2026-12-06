/**
 * Paridad H3: `pedidos.opciones` + calcularPlan (cliente) contra `pedidos.plan`.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..', '..');

const { installGlobals } = require(path.join(root, 'tests', 'fake-gas.js'));
const { loadApp } = require(path.join(root, 'tests', 'gas-loader.js'));
const { calcularPlan } = await import('../src/utils/plan.js');

installGlobals();

const gasDir = path.join(root, 'gas');
const files = fs.readdirSync(gasDir).filter((f) => f.endsWith('.gs')).sort();
const gas = loadApp(files, ['App', 'configurarProyecto', 'borrarEjemplos', 'api']);
const App = gas.App;

const setup = gas.configurarProyecto();
const adminTemp = setup.admin.password_temporal;
gas.borrarEjemplos();

const first = gas.api({
  action: 'auth.login',
  payload: { id_usuario: 'admin', password: adminTemp, device_id: 'dev-check-plan' }
});
assert.equal(first.ok, true, JSON.stringify(first));
const change = gas.api({
  action: 'auth.cambiarPassword',
  token: first.data.access_token,
  payload: { actual: adminTemp, nueva: 'AdminCheckPlan1' }
});
assert.equal(change.ok, true, JSON.stringify(change));
const login = gas.api({
  action: 'auth.login',
  payload: { id_usuario: 'admin', password: 'AdminCheckPlan1', device_id: 'dev-check-plan' }
});
assert.equal(login.ok, true, JSON.stringify(login));
const token = login.data.access_token;

function crearBloque(lote, fecha, largo) {
  const resp = gas.api({
    action: 'bloques.crear',
    token,
    payload: {
      codigo_lote: lote,
      densidad_codigo: 'D-14',
      alto_m: 1.2,
      ancho_m: 2.08,
      largo_m: largo,
      fecha_ingreso: fecha
    }
  });
  assert.equal(resp.ok, true, JSON.stringify(resp));
  return resp.data.bloque;
}

function crearTacos(idBloque, cantidad) {
  const resp = gas.api({
    action: 'tacos.crear',
    token,
    payload: { id_bloque: idBloque, cantidad, espesor_corte_m: 1 }
  });
  assert.equal(resp.ok, true, JSON.stringify(resp));
  return resp.data.items;
}

function importarPedido(numero, codigo, cantidad, densidad) {
  const resp = gas.api({
    action: 'pedidos.importar',
    token,
    payload: {
      archivo: 'check-plan-' + numero + '.json',
      modo: 'MERGE',
      filas: [{
        PEDIDOANO: 2026,
        PEDIDOSERIE: 9,
        PEDIDONUMERO: numero,
        PEDIDOFECHA: '2026-06-01',
        FECHAENTREGA: '2026-06-15',
        DIASATRASO: 0,
        PEDIDOESTADO: 'AUTORIZADO',
        LINEA: 'ESPUMA',
        SUBLINEA: 'PLANCHAS',
        DENSIDAD: 'ESPUMA ' + densidad + 'KG/M3',
        CODIGO: codigo,
        NOMBRE: 'PLANCHA ESPUMA (D-' + densidad + 'KG/M3) 2.00M X 1.00M X 1"',
        UM: 'UN',
        CANTIDAD: cantidad,
        ATENDIDO: 0,
        SALDO: cantidad,
        CLIENTE: 'CLIENTE PARIDAD',
        CLIENTERUC: '20100000055'
      }]
    }
  });
  assert.equal(resp.ok, true, JSON.stringify(resp));
  return '2026-9-' + numero + '|' + codigo;
}

function leerOpciones(idLinea, extra = {}) {
  const resp = gas.api({
    action: 'pedidos.opciones',
    token,
    payload: { id_linea: idLinea, limite: 100, ...extra }
  });
  assert.equal(resp.ok, true, JSON.stringify(resp));
  return resp.data;
}

function leerPlan(idLinea, extra = {}) {
  const resp = gas.api({
    action: 'pedidos.plan',
    token,
    payload: { id_linea: idLinea, limite_tacos: 100, ...extra }
  });
  assert.equal(resp.ok, true, JSON.stringify(resp));
  return resp.data;
}

function comparar(data, esperado, contexto, opciones = {}) {
  const calc = calcularPlan(data.tacos, data.saldo_objetivo, {
    limite: data.limite,
    tacos_disponibles: data.tacos_disponibles,
    truncado: data.truncado
  });

  assert.equal(calc.saldo_objetivo, esperado.saldo_objetivo, contexto + ' saldo');
  assert.equal(calc.tacos_necesarios, esperado.tacos_necesarios, contexto + ' tacos_necesarios');
  assert.equal(calc.bloques, esperado.bloques, contexto + ' bloques');
  assert.equal(calc.faltante, esperado.faltante, contexto + ' faltante');
  assert.equal(calc.tacos_estimados_faltantes, esperado.tacos_estimados_faltantes, contexto + ' estimados');
  assert.deepEqual(calc.advertencias, esperado.advertencias, contexto + ' advertencias');
  assert.equal(calc.rendimiento_modo, esperado.rendimiento_modo, contexto + ' modo');
  assert.deepEqual(calc.piezas_por_taco, esperado.piezas_por_taco, contexto + ' piezas');

  if (!opciones.truncado) {
    assert.equal(calc.tacos_disponibles, esperado.tacos_disponibles, contexto + ' disponibles');
  }

  calc.asignaciones.forEach((a, i) => {
    const b = esperado.asignaciones[i];
    assert.ok(b, contexto + ' asignacion ' + i);
    assert.equal(a.id_taco, b.id_taco, contexto + ' taco ' + i);
    assert.equal(a.id_bloque, b.id_bloque, contexto + ' bloque ' + i);
    assert.equal(a.rinde, b.rinde, contexto + ' rinde ' + i);
    assert.equal(a.cubre, b.cubre, contexto + ' cubre ' + i);
    assert.equal(a.exceso, b.exceso, contexto + ' exceso ' + i);
    assert.equal(a.acumulado, b.acumulado, contexto + ' acumulado ' + i);
    assert.equal(a.rendimiento_modo, b.rendimiento_modo, contexto + ' modo ' + i);
  });

  return calc;
}

const bA = crearBloque('LOTE-CHECK-A', '2026-06-01', 5);
const tA = crearTacos(bA.id_bloque, 5);
const bB = crearBloque('LOTE-CHECK-B', '2026-07-01', 5);
const tB = crearTacos(bB.id_bloque, 5);

assert.equal(tA.length, 5);
assert.equal(tB.length, 5);

const key100 = importarPedido(9201, 'PLANCHA-CHECK-100', 100, 14);
const key300 = importarPedido(9202, 'PLANCHA-CHECK-300', 300, 14);
const key20 = importarPedido(9203, 'PLANCHA-CHECK-20', 50, 20);

// Caso 100 y 300: FIFO A -> B.
const casos = [key100, key300];
for (const idLinea of casos) {
  const data = leerOpciones(idLinea);
  const esperado = leerPlan(idLinea);
  comparar(data, esperado, 'pedido ' + idLinea);
}

// Filtro explicito (precorte): solo dos tacos.
const filtro = [tA[0].id_taco, tB[0].id_taco];
comparar(
  leerOpciones(key300, { tacos: filtro }),
  leerPlan(key300, { tacos: filtro }),
  'filtro de tacos'
);

// Limite 2: la cobertura debe coincidir; disponibles queda truncado.
comparar(
  leerOpciones(key100, { limite: 2 }),
  leerPlan(key100, { limite_tacos: 2 }),
  'limite 2',
  { truncado: true }
);

// Densidad distinta: sin tacos.
comparar(leerOpciones(key20), leerPlan(key20), 'sin tacos');

// Rendimiento empirico: debe cambiar el rinde en ambos lados.
const muestra = leerOpciones(key100);
const pedido = muestra.pedido;
const medida = [
  Number(pedido.largo_m).toFixed(4),
  Number(pedido.ancho_m).toFixed(4),
  Number(pedido.espesor_m).toFixed(4)
].join('x');

App.Sheets.appendObjects('RENDIMIENTOS_EMPIRICOS', [{
  id_rendimiento: 'REN-CHECK-PLAN-1',
  tipo_pieza: String(pedido.tipo_pieza || 'PLANCHA'),
  medida_producto: medida,
  alto_taco_cm: 120,
  ancho_taco_cm: 100,
  largo_taco_cm: 208,
  rendimiento_unidades: 37,
  muestras: 3,
  desviacion_estandar: 0,
  fuente: 'MEDIDO',
  id_orden_origen: '',
  vigente: true,
  fecha_alta: new Date(),
  id_usuario: 'admin',
  notas: 'Paridad H3'
}]);

const empirico = comparar(leerOpciones(key100), leerPlan(key100), 'empirico');
assert.equal(empirico.asignaciones[0].rinde, 37);

console.log('check-plan OK');
console.log(JSON.stringify({
  casos: casos.length,
  filtro: filtro.length,
  rinde_empirico: empirico.asignaciones[0].rinde
}, null, 2));
