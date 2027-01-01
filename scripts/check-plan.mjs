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
const { calcularPlan, calcularPlanGrupo, calcularPlanCliente } = await import('../src/utils/plan.js');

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

// --- Plan por medida (grupo): minimizar exceso con desempate FIFO ---
const lineasGrupo = [
  {
    id_linea: 'L-PRIORIDAD', id_pedido: 'P-1', cliente: 'CLIENTE 1',
    saldo_objetivo: 20, prioridad_score: 10, dias_atraso: 0, fecha_entrega: '2026-06-10'
  },
  {
    id_linea: 'L-SEGUNDA', id_pedido: 'P-2', cliente: 'CLIENTE 2',
    saldo_objetivo: 50, prioridad_score: 5, dias_atraso: 5, fecha_entrega: '2026-06-01'
  }
];
const tacosGrupo = [
  { id_taco: 'T1', id_bloque: 'B1', codigo_lote: 'LOTE-B1', fecha_ingreso: '2026-06-01', secuencia: 1, rinde: 30, modo_sugerido: 'GEOMETRICO' },
  { id_taco: 'T2', id_bloque: 'B1', codigo_lote: 'LOTE-B1', fecha_ingreso: '2026-06-01', secuencia: 2, rinde: 10, modo_sugerido: 'GEOMETRICO' },
  { id_taco: 'T3', id_bloque: 'B2', codigo_lote: 'LOTE-B2', fecha_ingreso: '2026-06-02', secuencia: 1, rinde: 25, modo_sugerido: 'GEOMETRICO' },
  { id_taco: 'T4', id_bloque: 'B2', codigo_lote: 'LOTE-B2', fecha_ingreso: '2026-06-02', secuencia: 2, rinde: 25, modo_sugerido: 'GEOMETRICO' }
];

const planGrupo = calcularPlanGrupo(lineasGrupo, tacosGrupo, { limite: 100 });
assert.equal(planGrupo.saldo_objetivo, 70);
assert.equal(planGrupo.cobertura_total, 70);
assert.equal(planGrupo.exceso_total, 10);
assert.equal(planGrupo.faltante, 0);
assert.equal(planGrupo.tacos_necesarios, 3);
assert.equal(planGrupo.bloques, 2);
assert.deepEqual(planGrupo.tacos_no_usados, ['T2']);
assert.deepEqual(
  planGrupo.asignaciones.map((a) => [a.id_linea, a.id_taco, a.cubre, a.exceso, a.acumulado]),
  [
    ['L-PRIORIDAD', 'T3', 20, 5, 20],
    ['L-SEGUNDA', 'T1', 30, 0, 30],
    ['L-SEGUNDA', 'T4', 20, 5, 50]
  ]
);
assert.deepEqual(
  planGrupo.lineas.map((l) => [l.id_linea, l.tacos, l.cubierto, l.faltante, l.exceso]),
  [
    ['L-PRIORIDAD', 1, 20, 0, 5],
    ['L-SEGUNDA', 2, 50, 0, 5]
  ]
);
assert.ok(planGrupo.advertencias.includes('SOBREPRODUCCION_ULTIMO_TACO'));
assert.equal(planGrupo.advertencias.includes('FALTANTE'), false);

// Desempate FIFO cuando dos tacos tienen el mismo rinde (el mas antiguo gana
// sin importar el orden de entrada).
const planFifo = calcularPlanGrupo(
  [{ id_linea: 'L-1', saldo_objetivo: 10, prioridad_score: 1 }],
  [
    { id_taco: 'NUEVO', id_bloque: 'B2', fecha_ingreso: '2026-06-05', secuencia: 1, rinde: 10 },
    { id_taco: 'VIEJO', id_bloque: 'B1', fecha_ingreso: '2026-06-01', secuencia: 1, rinde: 10 }
  ]
);
assert.deepEqual(planFifo.asignaciones.map((a) => a.id_taco), ['VIEJO']);
assert.equal(planFifo.asignaciones[0].exceso, 0);
assert.deepEqual(planFifo.advertencias, []);

// Sin taco suficiente: toma el de mayor rinde; el segundo alcanza lo que queda.
const planFaltante = calcularPlanGrupo(
  [{ id_linea: 'L-1', saldo_objetivo: 100, prioridad_score: 1 }],
  [
    { id_taco: 'A', id_bloque: 'B1', fecha_ingreso: '2026-06-01', secuencia: 1, rinde: 40 },
    { id_taco: 'B', id_bloque: 'B1', fecha_ingreso: '2026-06-01', secuencia: 2, rinde: 30 }
  ]
);
assert.deepEqual(planFaltante.asignaciones.map((a) => [a.id_taco, a.cubre]), [['A', 40], ['B', 30]]);
assert.equal(planFaltante.faltante, 30);
assert.equal(planFaltante.exceso_total, 0);
assert.ok(planFaltante.advertencias.includes('FALTANTE'));

// Limite alcanzado.
const planLimite = calcularPlanGrupo(
  [{ id_linea: 'L-1', saldo_objetivo: 100, prioridad_score: 1 }],
  [
    { id_taco: 'A', id_bloque: 'B1', fecha_ingreso: '2026-06-01', secuencia: 1, rinde: 40 },
    { id_taco: 'B', id_bloque: 'B1', fecha_ingreso: '2026-06-01', secuencia: 2, rinde: 30 }
  ],
  { limite: 1 }
);
assert.equal(planLimite.tacos_necesarios, 1);
assert.equal(planLimite.faltante, 60);
assert.ok(planLimite.advertencias.includes('FALTANTE'));
assert.ok(planLimite.advertencias.includes('LIMITE_ALCANZADO'));

// Sin tacos.
const planSinTacos = calcularPlanGrupo(
  [{ id_linea: 'L-1', saldo_objetivo: 10, prioridad_score: 1 }],
  []
);
assert.equal(planSinTacos.tacos_necesarios, 0);
assert.equal(planSinTacos.faltante, 10);
assert.equal(planSinTacos.piezas_por_taco.promedio, 0);
assert.ok(planSinTacos.advertencias.includes('SIN_TACOS'));
assert.ok(planSinTacos.advertencias.includes('FALTANTE'));

// Uso de opciones del servidor: disponibles informados y truncado.
const planTruncado = calcularPlanGrupo(
  [{ id_linea: 'L-1', saldo_objetivo: 10, prioridad_score: 1 }],
  [],
  { tacos_disponibles: 200, truncado: true }
);
assert.equal(planTruncado.tacos_disponibles, 200);
assert.equal(planTruncado.truncado, true);
assert.ok(planTruncado.advertencias.includes('LIMITE_ALCANZADO'));

// --- Plan por cliente/pedido: pool compartido entre medidas ---
const M1 = '2|1|0.0254|14|PLANCHA';
const M2 = '2|1|0.0508|14|PLANCHA';
const M20 = '2|1|0.0254|20|PLANCHA';

const lineasCliente = [
  {
    id_linea: 'L1', id_pedido: 'P1', cliente: 'CLIENTE A', medida_key: M1,
    densidad_kg_m3: 14, largo_m: 2, ancho_m: 1, espesor_m: 0.0254, tipo_pieza: 'PLANCHA',
    saldo_objetivo: 10, prioridad_score: 10, dias_atraso: 0, fecha_entrega: '2026-06-10'
  },
  {
    id_linea: 'L2', id_pedido: 'P2', cliente: 'CLIENTE A', medida_key: M2,
    densidad_kg_m3: 14, largo_m: 2, ancho_m: 1, espesor_m: 0.0508, tipo_pieza: 'PLANCHA',
    saldo_objetivo: 10, prioridad_score: 5, dias_atraso: 0, fecha_entrega: '2026-06-12'
  },
  {
    id_linea: 'L3', id_pedido: 'P2', cliente: 'CLIENTE A', medida_key: M1,
    densidad_kg_m3: 14, largo_m: 2, ancho_m: 1, espesor_m: 0.0254, tipo_pieza: 'PLANCHA',
    saldo_objetivo: 5, prioridad_score: 1, dias_atraso: 0, fecha_entrega: '2026-06-15'
  }
];
const gruposCliente = [{
  densidad_kg_m3: 14,
  tacos: [
    {
      id_taco: 'T-COMPARTIDO', codigo: 'C1', id_bloque: 'B1', codigo_lote: 'LOTE-B1',
      fecha_ingreso: '2026-06-01', secuencia: 1,
      rinde_por_medida: {
        [M1]: { rinde: 10, modo_sugerido: 'GEOMETRICO' },
        [M2]: { rinde: 8, modo_sugerido: 'GEOMETRICO' }
      }
    },
    {
      id_taco: 'T-M1', codigo: 'C2', id_bloque: 'B1', codigo_lote: 'LOTE-B1',
      fecha_ingreso: '2026-06-01', secuencia: 2,
      rinde_por_medida: { [M1]: { rinde: 7, modo_sugerido: 'GEOMETRICO' } }
    },
    {
      id_taco: 'T-M2', codigo: 'C3', id_bloque: 'B2', codigo_lote: 'LOTE-B2',
      fecha_ingreso: '2026-06-02', secuencia: 1,
      rinde_por_medida: { [M2]: { rinde: 4, modo_sugerido: 'GEOMETRICO' } }
    }
  ]
}];

const planCliente = calcularPlanCliente(lineasCliente, gruposCliente, { limite: 100 });
assert.equal(planCliente.saldo_objetivo, 25);
assert.equal(planCliente.cobertura_total, 19);
assert.equal(planCliente.faltante, 6);
assert.equal(planCliente.exceso_total, 2);
assert.equal(planCliente.tacos_necesarios, 3);
assert.equal(planCliente.bloques, 2);
assert.deepEqual(planCliente.tacos_no_usados, []);
assert.deepEqual(
  planCliente.asignaciones.map((a) => [a.id_linea, a.id_taco, a.medida_key, a.rinde, a.cubre, a.exceso]),
  [
    ['L1', 'T-COMPARTIDO', M1, 10, 10, 0],
    ['L2', 'T-M2', M2, 4, 4, 0],
    ['L3', 'T-M1', M1, 7, 5, 2]
  ]
);
assert.equal(new Set(planCliente.asignaciones.map((a) => a.id_taco)).size, 3, 'taco compartido se usa una sola vez');
assert.ok(planCliente.advertencias.includes('FALTANTE'));
assert.ok(planCliente.advertencias.includes('SOBREPRODUCCION_ULTIMO_TACO'));
assert.equal(planCliente.advertencias.includes('SIN_TACOS'), false);

// Agrupacion por pedido -> medida.
const ped1 = planCliente.pedidos.find((p) => p.id_pedido === 'P1');
const ped2 = planCliente.pedidos.find((p) => p.id_pedido === 'P2');
assert.ok(ped1);
assert.ok(ped2);
assert.equal(ped1.lineas, 1);
assert.equal(ped1.cubierto, 10);
assert.equal(ped1.faltante, 0);
assert.equal(ped1.medidas.length, 1);
assert.equal(ped1.medidas[0].medida_key, M1);
assert.equal(ped1.medidas[0].tacos_necesarios, 1);
assert.equal(ped1.medidas[0].tacos[0].id_taco, 'T-COMPARTIDO');
assert.equal(ped2.lineas, 2);
assert.equal(ped2.saldo_objetivo, 15);
assert.equal(ped2.cubierto, 9);
assert.equal(ped2.faltante, 6);
assert.equal(ped2.medidas.length, 2);
const ped2M2 = ped2.medidas.find((m) => m.medida_key === M2);
const ped2M1 = ped2.medidas.find((m) => m.medida_key === M1);
assert.equal(ped2M2.piezas_faltantes, 10);
assert.equal(ped2M2.faltante, 6);
assert.equal(ped2M2.tacos_necesarios, 1);
assert.equal(ped2M2.tacos[0].id_taco, 'T-M2');
assert.equal(ped2M1.piezas_faltantes, 5);
assert.equal(ped2M1.faltante, 0);
assert.equal(ped2M1.exceso, 2);
assert.equal(ped2M1.tacos_necesarios, 1);
assert.equal(ped2M1.tacos[0].id_taco, 'T-M1');

// Desempate FIFO entre tacos con el mismo rinde para la medida (aunque vengan desordenados).
const planClienteFifo = calcularPlanCliente(
  [{
    id_linea: 'LF', id_pedido: 'PF', medida_key: M1, densidad_kg_m3: 14,
    saldo_objetivo: 10, prioridad_score: 1
  }],
  [{
    densidad_kg_m3: 14,
    tacos: [
      { id_taco: 'NUEVO', id_bloque: 'B2', fecha_ingreso: '2026-06-05', secuencia: 1, rinde_por_medida: { [M1]: { rinde: 10 } } },
      { id_taco: 'VIEJO', id_bloque: 'B1', fecha_ingreso: '2026-06-01', secuencia: 1, rinde_por_medida: { [M1]: { rinde: 10 } } }
    ]
  }]
);
assert.deepEqual(planClienteFifo.asignaciones.map((a) => a.id_taco), ['VIEJO']);
assert.equal(planClienteFifo.asignaciones[0].exceso, 0);

// Multi-densidad: cada linea solo usa tacos de su densidad.
const planClienteDens = calcularPlanCliente(
  [
    { id_linea: 'LD14', id_pedido: 'PD', medida_key: M1, densidad_kg_m3: 14, saldo_objetivo: 10, prioridad_score: 2 },
    { id_linea: 'LD20', id_pedido: 'PD', medida_key: M20, densidad_kg_m3: 20, saldo_objetivo: 10, prioridad_score: 1 }
  ],
  [
    {
      densidad_kg_m3: 14,
      tacos: [{
        id_taco: 'T14', id_bloque: 'B1', fecha_ingreso: '2026-06-01', secuencia: 1,
        rinde_por_medida: { [M1]: { rinde: 10 }, [M20]: { rinde: 10 } }
      }]
    },
    {
      densidad_kg_m3: 20,
      tacos: [{
        id_taco: 'T20', id_bloque: 'B2', fecha_ingreso: '2026-06-01', secuencia: 1,
        rinde_por_medida: { [M20]: { rinde: 10 } }
      }]
    }
  ]
);
assert.deepEqual(
  planClienteDens.asignaciones.map((a) => [a.id_linea, a.id_taco]),
  [['LD14', 'T14'], ['LD20', 'T20']]
);
assert.equal(planClienteDens.faltante, 0);
assert.deepEqual(planClienteDens.tacos_no_usados, []);

// Limite, faltante y SIN_TACOS.
const planClienteLim = calcularPlanCliente(
  [{
    id_linea: 'LL', id_pedido: 'PL', medida_key: M1, densidad_kg_m3: 14,
    saldo_objetivo: 100, prioridad_score: 1
  }],
  [{
    densidad_kg_m3: 14,
    tacos: [
      { id_taco: 'A', id_bloque: 'B1', fecha_ingreso: '2026-06-01', secuencia: 1, rinde_por_medida: { [M1]: { rinde: 40 } } },
      { id_taco: 'B', id_bloque: 'B1', fecha_ingreso: '2026-06-01', secuencia: 2, rinde_por_medida: { [M1]: { rinde: 30 } } }
    ]
  }],
  { limite: 1, truncado: true, tacos_disponibles: 2 }
);
assert.equal(planClienteLim.tacos_necesarios, 1);
assert.equal(planClienteLim.faltante, 60);
assert.equal(planClienteLim.tacos_disponibles, 2);
assert.equal(planClienteLim.truncado, true);
assert.ok(planClienteLim.advertencias.includes('FALTANTE'));
assert.ok(planClienteLim.advertencias.includes('LIMITE_ALCANZADO'));
assert.deepEqual(planClienteLim.tacos_no_usados, ['B']);

const planClienteSin = calcularPlanCliente(
  [{ id_linea: 'LS', id_pedido: 'PS', medida_key: M1, densidad_kg_m3: 14, saldo_objetivo: 10, prioridad_score: 1 }],
  []
);
assert.equal(planClienteSin.tacos_necesarios, 0);
assert.equal(planClienteSin.faltante, 10);
assert.ok(planClienteSin.advertencias.includes('SIN_TACOS'));
assert.ok(planClienteSin.advertencias.includes('FALTANTE'));

// Integracion con la respuesta real de pedidos.opcionesCliente.
const opcCliente = gas.api({
  action: 'pedidos.opcionesCliente',
  token,
  payload: { cliente: 'CLIENTE PARIDAD', limite: 100 }
});
assert.equal(opcCliente.ok, true, JSON.stringify(opcCliente));
assert.equal(opcCliente.data.grupos_densidad.length, 2);
const planIntegrado = calcularPlanCliente(opcCliente.data.lineas, opcCliente.data.grupos_densidad, {
  limite: opcCliente.data.limite,
  tacos_disponibles: opcCliente.data.tacos_disponibles,
  truncado: opcCliente.data.truncado
});
assert.equal(planIntegrado.saldo_objetivo, 450);
assert.equal(planIntegrado.cobertura_total, 359);
assert.equal(planIntegrado.faltante, 91);
assert.equal(planIntegrado.tacos_necesarios, 10);
assert.equal(planIntegrado.bloques, 2);
assert.equal(planIntegrado.advertencias.includes('FALTANTE'), true);
const integradoD20 = planIntegrado.pedidos
  .flatMap((p) => p.medidas)
  .find((m) => m.medida_key === M20);
assert.ok(integradoD20);
assert.equal(integradoD20.faltante, 50);

console.log('check-plan OK');
console.log(JSON.stringify({
  casos: casos.length,
  filtro: filtro.length,
  rinde_empirico: empirico.asignaciones[0].rinde,
  grupo_asignaciones: planGrupo.asignaciones.length,
  grupo_exceso: planGrupo.exceso_total,
  grupo_fifo: planFifo.asignaciones[0].id_taco,
  cliente_asignaciones: planCliente.asignaciones.length,
  cliente_faltante: planCliente.faltante,
  cliente_integrado_tacos: planIntegrado.tacos_necesarios
}, null, 2));
