/**
 * Prueba de integracion del cliente API del frontend contra el backend real
 * ejecutado en el simulador de Apps Script.
 *
 * Uso: node scripts/smoke-api.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..', '..');

const { installGlobals } = require(path.join(root, 'tests', 'fake-gas.js'));
const { loadApp } = require(path.join(root, 'tests', 'gas-loader.js'));

function makeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(String(k)) ? map.get(String(k)) : null),
    setItem: (k, v) => map.set(String(k), String(v)),
    removeItem: (k) => map.delete(String(k)),
    clear: () => map.clear()
  };
}

globalThis.localStorage = makeStorage();
globalThis.sessionStorage = makeStorage();

installGlobals();

const gasDir = path.join(root, 'gas');
const files = fs.readdirSync(gasDir).filter((f) => f.endsWith('.gs')).sort();
const gas = loadApp(files, ['App', 'configurarProyecto', 'borrarEjemplos', 'api']);

const setup = gas.configurarProyecto();
const adminTemp = setup.admin.password_temporal;
gas.borrarEjemplos();

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => {
    body += chunk;
  });
  req.on('end', () => {
    let out;
    try {
      out = gas.api(JSON.parse(body || '{}'));
    } catch (e) {
      out = {
        ok: false,
        data: null,
        error: { code: 'INTERNAL', message: e.message, details: null },
        meta: { requestId: 'smoke' }
      };
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(JSON.stringify(out));
  });
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const url = `http://127.0.0.1:${port}/exec`;
localStorage.setItem('ec.apiUrl', url);

const { api } = await import('../src/api/actions.js');
const { setAccessToken, saveRefresh, clearSession, deviceId } = await import('../src/api/session.js');
const { refreshSession } = await import('../src/api/client.js');
const DEVICE = deviceId();

const results = [];
function ok(name, detail = '') {
  results.push({ name, detail });
  console.log(`  ok  ${name}${detail ? ` · ${detail}` : ''}`);
}

try {
  // 1. Login inicial
  const first = await api.auth.login({
    id_usuario: 'admin',
    password: adminTemp,
    device_id: DEVICE,
    user_agent: 'node-smoke'
  });
  assert.ok(first.access_token, 'sin access token');
  setAccessToken(first.access_token);
  saveRefresh(first.refresh_token, true);
  assert.equal(first.debe_cambiar_password, true);
  ok('auth.login', 'password temporal detectada');

  // 2. Cambio de contrasena obligatorio
  await api.auth.cambiarPassword(adminTemp, 'SmokeAdmin123');
  clearSession();
  const second = await api.auth.login({
    id_usuario: 'admin',
    password: 'SmokeAdmin123',
    device_id: DEVICE,
    user_agent: 'node-smoke'
  });
  assert.equal(second.debe_cambiar_password, false);
  setAccessToken(second.access_token);
  saveRefresh(second.refresh_token, true);
  ok('auth.cambiarPassword + relogin');

  // 3. Sesion y catalogos
  const me = await api.auth.me();
  assert.equal(me.usuario.rol, 'ADMIN');
  assert.ok(me.permisos.includes('*'));
  const enums = await api.catalogo.enums();
  assert.ok(enums.enums.BLOQUES.estado.includes('Procesado'));
  assert.ok(enums.densidades.length > 0);
  ok('auth.me + catalogo', `${enums.densidades.length} densidades`);

  // 3c. Huella de revision del backend
  const rev1 = await api.sistema.revision(['bloques', 'ordenes', 'tacos', 'config']);
  assert.ok(/^[0-9a-f]{8}$/.test(rev1.revision), rev1.revision);
  assert.deepEqual(Object.keys(rev1.areas).sort(), ['bloques', 'config', 'ordenes', 'tacos']);
  ok('sistema.revision', rev1.revision);

  // 3b. Rotacion de refresh y reintento automatico ante token invalido
  const refreshed = await refreshSession();
  assert.ok(refreshed.access_token);
  setAccessToken('token.invalido.smoke');
  const meRetry = await api.auth.me();
  assert.equal(meRetry.usuario.id_usuario, 'admin');
  ok('refresh rotativo + reintento 401');

  // 4. Dashboard vacio con ceros reales
  const dash0 = await api.dashboard.get({ dias: 7 });
  assert.equal(dash0.bloques.total, 0);
  assert.equal(dash0.tacos?.por_estado?.Disponible?.cantidad || 0, 0);
  assert.ok(dash0.pedidos);
  ok('dashboard.get', 'ceros sin datos');

  // 5. Bloque + tacos
  const bloque = await api.bloques.crear({
    codigo_lote: 'LOTE-SMOKE-1',
    densidad_codigo: 'D-14',
    densidad_kg_m3: 14,
    alto_m: 1.2,
    ancho_m: 2.08,
    largo_m: 10,
    fecha_ingreso: '2026-06-01'
  });
  const idBloque = bloque.bloque.id_bloque;
  assert.ok(idBloque);
  const detalle0 = await api.bloques.get(idBloque);
  assert.equal(detalle0.balance.volumen_total_m3, 24.96);
  assert.equal(detalle0.tacos.length, 0);
  const tacos = await api.tacos.crear({
    id_bloque: idBloque,
    cantidad: 2,
    espesor_corte_m: 1,
    largo_taco_m: 2.08,
    alto_taco_m: 1.2
  });
  assert.equal(tacos.items.length, 2);
  assert.equal(tacos.items[0].estado, 'Disponible');
  ok('bloques.crear + tacos.crear', `${idBloque} · ${tacos.items.length} tacos`);

  // 5b. La escritura cambia solo la huella del area afectada
  const rev2 = await api.sistema.revision(['bloques', 'ordenes']);
  assert.notEqual(rev2.areas.bloques, rev1.areas.bloques, 'bloques debe cambiar');
  assert.equal(rev2.areas.ordenes, rev1.areas.ordenes, 'ordenes no debe cambiar');
  ok('sistema.revision invalida por area');

  // 6. Importacion (frontend envia filas, no archivo)
  const imp = await api.pedidos.importar({
    archivo: 'smoke.json',
    modo: 'MERGE',
    filas: [
      {
        PEDIDOANO: 2026,
        PEDIDOSERIE: 4,
        PEDIDONUMERO: 7001,
        PEDIDOFECHA: '2026-06-01',
        FECHAENTREGA: '2026-06-10',
        DIASATRASO: 9,
        LINEA: 'ESPUMA',
        SUBLINEA: 'PLANCHAS',
        DENSIDAD: 'ESPUMA 14KG/M3',
        CODIGO: 'PLANCHA-14-SMOKE',
        NOMBRE: 'PLANCHA ESPUMA (D-14KG/M3) 2.00M X 1.00M X 1"',
        UM: 'UN',
        CANTIDAD: 100,
        ATENDIDO: 0,
        SALDO: 100,
        CLIENTE: 'CLIENTE SMOKE',
        CLIENTERUC: '20100000099'
      },
      {
        PEDIDOANO: 2026,
        PEDIDOSERIE: 4,
        PEDIDONUMERO: 7002,
        PEDIDOFECHA: '2026-06-01',
        FECHAENTREGA: '2026-06-12',
        DIASATRASO: 0,
        LINEA: 'ESPUMA',
        SUBLINEA: 'PLANCHAS',
        DENSIDAD: 'ESPUMA 14KG/M3',
        CODIGO: 'PLANCHA-14-SMOKE',
        NOMBRE: 'PLANCHA ESPUMA (D-14KG/M3) 2.00M X 1.00M X 1"',
        UM: 'MT',
        CANTIDAD: 5,
        ATENDIDO: 0,
        SALDO: 5,
        CLIENTE: 'CLIENTE EXCLUIDO',
        CLIENTERUC: '20100000098'
      }
    ]
  });
  assert.equal(imp.resumen.filas_leidas, 2);
  assert.equal(imp.resumen.filas_incluidas, 1);
  assert.equal(imp.resumen.filas_excluidas, 1);
  assert.equal(imp.resumen.filas_nuevas, 1);
  ok('pedidos.importar', `${imp.resumen.filas_incluidas} incluidas / ${imp.resumen.filas_excluidas} excluidas`);

  const pedidos = await api.pedidos.list({ solo_pendientes: true });
  assert.equal(pedidos.total, 1);
  const pedido = pedidos.items[0];
  assert.equal(pedido.saldo_pendiente, 100);
  assert.equal(pedido.pedido_serie, '4');
  assert.equal(pedido.pedido_numero, 7001);
  assert.ok(String(pedido.pedido_fecha).startsWith('2026-06-01'), pedido.pedido_fecha);

  const porNumero = await api.pedidos.list({ texto: '4-7001', solo_pendientes: true });
  assert.equal(porNumero.total, 1);
  const porFecha = await api.pedidos.list({ texto: '2026-06-01', solo_pendientes: true });
  assert.equal(porFecha.total, 1);
  ok('pedidos.list numero + fecha', `${pedido.pedido_serie}-${pedido.pedido_numero}`);

  const planPedido = await api.pedidos.plan(pedido.id_linea);
  assert.ok(planPedido.tacos_disponibles >= 1, 'debe haber tacos compatibles');
  assert.ok(planPedido.tacos_necesarios >= 1);
  ok('pedidos.plan', `${planPedido.tacos_necesarios} tacos / ${planPedido.bloques} bloque(s)`);

  const opcionesPedido = await api.pedidos.opciones(pedido.id_linea);
  assert.equal(opcionesPedido.pedido.id_linea, pedido.id_linea);
  assert.ok(opcionesPedido.tacos.length >= 1, 'opciones debe traer tacos');
  assert.ok(opcionesPedido.tacos[0].rinde > 0, 'opciones debe traer rinde');
  assert.equal(opcionesPedido.truncado, false);
  ok('pedidos.opciones', `${opcionesPedido.tacos.length} tacos / rinde ${opcionesPedido.tacos[0].rinde}`);

  // 7. Sugerencias y plan
  const sug = await api.sugerencias.precorte({ id_bloque: idBloque });
  assert.ok(Array.isArray(sug.cortes_m));
  assert.ok(sug.cortes_m.length > 0);
  assert.equal(sug.plan_valido, true);
  const planCombo = await api.sugerencias.plan({ id_bloque: idBloque });
  assert.ok(planCombo.precorte);
  ok('sugerencias.precorte + plan', `${sug.num_tacos} tacos propuestos`);

  // 8. Precorte manual: previsualizar, crear, confirmar
  const cortes = [1, 0.5];
  const prev = await api.precorte.previsualizar({ id_bloque: idBloque, cortes_m: cortes });
  assert.equal(prev.plan.num_tacos, 2);
  assert.equal(prev.plan.largo_asignado_m, 1.5);
  const creado = await api.precorte.crear({
    id_bloque: idBloque,
    modo: 'MANUAL',
    cortes_m: cortes,
    observaciones: 'smoke'
  });
  assert.equal(creado.precorte.estado, 'BORRADOR');
  const confirmado = await api.precorte.confirmar({
    id_precorte: creado.precorte.id_precorte,
    version: creado.precorte.version
  });
  assert.equal(confirmado.tacos.length, 2);
  assert.equal(confirmado.precorte.estado, 'CONFIRMADO');
  ok('precorte.previsualizar/crear/confirmar', `${confirmado.tacos.length} tacos generados`);

  const preList = await api.precorte.list({ id_bloque: idBloque });
  assert.ok(preList.items.length >= 1);
  assert.ok(Array.isArray(preList.items[0].cortes_m));
  const pedidoGet = await api.pedidos.get(pedido.id_linea);
  assert.equal(pedidoGet.pedido.id_linea, pedido.id_linea);
  ok('precorte.list + pedidos.get', `${preList.items[0].cortes_m.join('/')} m`);

  // 9. Cola, iniciar y reportar
  const maquinas = await api.maquinas.list();
  assert.ok(maquinas.items.length >= 1, 'sin maquinas activas');
  const MAQ = maquinas.items[0].id_maquina;
  ok('maquinas.list', `${maquinas.items.length} activas`);

  const cola = await api.ordenes.cola({ limit: 50 });
  const disponibles = (await api.tacos.list({ id_bloque: idBloque, estado: 'Disponible' })).items;
  const tacoLibre = disponibles.find(
    (t) => t.ancho_taco_m >= 0.99 && t.largo_taco_m >= 1.99 && t.alto_taco_m >= 0.99
  );
  assert.ok(tacoLibre, 'sin taco disponible compatible con la pieza');
  const tacoGet = await api.tacos.get(tacoLibre.id_taco);
  assert.equal(tacoGet.taco.id_taco, tacoLibre.id_taco);
  assert.ok(tacoGet.balance.volumen_total_m3 > 0);
  const orden = await api.ordenes.crear({
    id_taco: tacoLibre.id_taco,
    id_linea: pedido.id_linea,
    version_taco: tacoLibre.version,
    id_evento: 'evt-smoke-1'
  });
  assert.equal(orden.orden.estado, 'ASIGNADA');
  const cola2 = await api.ordenes.cola();
  assert.ok(cola2.total >= 1);
  const iniciada = await api.ordenes.iniciar(orden.orden.id_orden, orden.orden.version, MAQ);
  assert.equal(iniciada.orden.estado, 'EN_CORTE');
  assert.equal(iniciada.orden.id_maquina, MAQ);
  const reporte = await api.ordenes.reportar({
    id_orden: iniciada.orden.id_orden,
    version: iniciada.orden.version,
    cantidad_reportada: 34,
    id_maquina: MAQ,
    observaciones: 'smoke'
  });
  assert.equal(reporte.orden.estado, 'REPORTADA');
  assert.equal(reporte.orden.cantidad_reportada, 34);
  assert.equal(reporte.taco.estado, 'Cortado');
  assert.equal(reporte.pedido.cantidad_producida, 34);
  ok('ordenes.cola/crear/iniciar/reportar', `orden ${reporte.orden.codigo}`);

  // 10. Merma pesada sobre el taco
  const merma = await api.mermas.crear({
    id_orden: reporte.orden.id_orden,
    id_taco: reporte.taco.id_taco,
    id_bloque: idBloque,
    peso_kg: 2,
    categoria: 'Costra superior/inferior',
    observaciones: 'smoke'
  });
  assert.ok(merma.merma.merma_m3 > 0);
  assert.equal(merma.merma.densidad_kg_m3, 14);
  ok('mermas.crear', `${merma.merma.merma_m3.toFixed(3)} m3`);

  // 11. Cerrar orden y consultar balance
  const cerrada = await api.ordenes.cerrar({
    id_orden: reporte.orden.id_orden,
    version: (await api.ordenes.get(reporte.orden.id_orden)).orden.version
  });
  assert.equal(cerrada.orden.estado, 'CERRADA');
  const bal = await api.balance.get({ id_bloque: idBloque });
  assert.equal(bal.total, 1);
  assert.equal(bal.items[0].bloque.id_bloque, idBloque);
  assert.ok(bal.items[0].balance.volumen_total_m3 > 0);
  const conc = await api.mermas.conciliacion(idBloque);
  assert.equal(conc.mermas.registros, 1);
  ok('ordenes.cerrar + balance.get + conciliacion');

  // 12. Cierre estricto del bloque (primero liquidar tacos abiertos)
  const abiertos = (await api.tacos.list({ id_bloque: idBloque, estado: 'Disponible' })).items;
  for (const t of abiertos) {
    await api.tacos.liquidar({ id_taco: t.id_taco, version: t.version, motivo: 'smoke' });
  }
  const cierre = await api.balance.cerrar({
    id_bloque: idBloque,
    version: (await api.bloques.get(idBloque)).bloque.version,
    permitir_faltante: true
  });
  assert.equal(cierre.bloque.estado, 'Procesado');
  ok('balance.cerrar', cierre.modo_cierre);

  // 13. Dashboard con datos reales
  const dash = await api.dashboard.get({ dias: 7 });
  assert.equal(dash.bloques.total, 1);
  assert.equal(dash.pedidos.piezas_producidas, 34);
  assert.ok(dash.mermas.peso_kg >= 2);
  ok('dashboard.get con datos', `${dash.bloques.total} bloque`);

  // 14. Rendimientos aprendidos
  const rend = await api.rendimientos.list({ vigente: true });
  assert.ok(rend.total >= 1);
  const r = rend.items.find((x) => x.medida_producto === '2.0000x1.0000x0.0254');
  assert.ok(r, 'no se aprendio el rendimiento');
  assert.equal(r.rendimiento_unidades, 34);
  ok('rendimientos.list', `${r.rendimiento_unidades} piezas`);

  const manual = await api.rendimientos.crear({
    tipo_pieza: 'CABEZAL',
    medida_producto: 'CABEZAL 0.68x0.18x0.105',
    alto_taco_cm: 120,
    ancho_taco_cm: 18,
    largo_taco_cm: 208,
    rendimiento_unidades: 100,
    muestras: 5,
    fuente: 'MEDIDO',
    notas: 'smoke'
  });
  assert.equal(manual.rendimiento.medida_producto, '0.6800x0.1800x0.1050');
  const off = await api.rendimientos.desactivar({
    id_rendimiento: manual.rendimiento.id_rendimiento,
    motivo: 'smoke'
  });
  assert.equal(off.rendimiento.vigente, false);
  ok('rendimientos.crear/desactivar');

  const impList = await api.importaciones.list({ limit: 5 });
  assert.ok(impList.items.length >= 1);
  const impGet = await api.importaciones.get(impList.items[0].id_importacion);
  assert.ok(impGet.importacion.resumen);
  ok('importaciones.list/get', impList.items[0].id_importacion);

  const bList = await api.bloques.list({ limit: 10 });
  assert.equal(bList.total, 1);
  const balFiltro = await api.balance.get({ estado: 'Procesado' });
  assert.equal(balFiltro.total, 1);
  ok('bloques.list + balance.get(filtro)');

  // 15. Errores del sobre
  let forbidden = null;
  try {
    await api.precorte.crear({ id_bloque: idBloque, modo: 'MANUAL', cortes_m: [1] });
  } catch (e) {
    forbidden = e;
  }
  assert.ok(forbidden, 'se esperaba error al operar bloque cerrado');
  assert.equal(forbidden.code, 'CONFLICT');
  ok('manejo de errores', `${forbidden.code}: ${forbidden.message}`);

  console.log('\nSmoke API OK');
  console.log(JSON.stringify({ endpoints_probados: results.length, url }, null, 2));
} catch (e) {
  console.error('\nSmoke API FALLO');
  console.error(e);
  process.exitCode = 1;
} finally {
  server.close();
}
