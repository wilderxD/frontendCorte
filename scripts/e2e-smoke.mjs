/**
 * E2E minimo con Chrome del sistema contra el backend simulado.
 * Requiere haber ejecutado `npm run build`.
 *
 * Uso: node scripts/e2e-smoke.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..', '..');
const dist = path.resolve(__dirname, '..', 'dist');

const { installGlobals, makeSpreadsheet } = require(path.join(root, 'tests', 'fake-gas.js'));
const { loadApp } = require(path.join(root, 'tests', 'gas-loader.js'));

installGlobals();
const files = fs.readdirSync(path.join(root, 'gas')).filter((f) => f.endsWith('.gs')).sort();
const gas = loadApp(files, ['App', 'configurarProyecto', 'borrarEjemplos', 'api']);
const setup = gas.configurarProyecto();
const adminTemp = setup.admin.password_temporal;
gas.borrarEjemplos();

// Hoja externa DATA para probar la sincronizacion manual desde /pedidos.
const SHEET_HEADERS = [
  'PEDIDOANO', 'PEDIDOSERIE', 'PEDIDONUMERO', 'PEDIDOFECHA', 'FECHAENTREGA',
  'DIASATRASO', 'PEDIDOESTADO', 'LINEA', 'SUBLINEA', 'DENSIDAD', 'CODIGO',
  'NOMBRE', 'UM', 'CANTIDAD', 'ATENDIDO', 'SALDO', 'CLIENTE', 'CLIENTERUC'
];
const SHEET_ROWS = [
  SHEET_HEADERS,
  [2026, 9, 9901, '2026-06-01', '2026-06-10', 0, 'AUTORIZADO', 'ESPUMA', 'PLANCHAS',
    'ESPUMA 14KG/M3', 'SHEET-E2E', 'PLANCHA ESPUMA (D-14KG/M3) 2.00M X 1.00M X 1"', 'UN',
    10, 0, 10, 'CLIENTE SHEET E2E', '20100000088'],
  [2026, 9, 9902, '2026-06-01', '2026-06-10', 0, 'DESPACHO TOTAL', 'ESPUMA', 'PLANCHAS',
    'ESPUMA 20KG/M3', 'SHEET-E2E-TOTAL', 'PLANCHA ESPUMA (D-20KG/M3) 2.00M X 1.00M X 2"', 'UN',
    5, 5, 0, 'CLIENTE SHEET E2E', '20100000088'],
  [2026, 9, 9903, '2026-06-01', '2026-06-10', 0, 'AUTORIZADO', 'CONFECCIONES', 'FUNDAS',
    '', 'NO-E2E', 'FUNDA E2E', 'UN', 3, 0, 3, 'CLIENTE SHEET E2E', '20100000088']
];
const externo = makeSpreadsheet('ERP E2E', 'ext-e2e');
const dataSheet = externo.insertSheet('DATA');
dataSheet.getRange(1, 1, SHEET_ROWS.length, SHEET_HEADERS.length).setValues(SHEET_ROWS);
SpreadsheetApp.registerExternalSpreadsheet('ext-e2e', externo);
gas.App.Sheets.updateById('CONFIG', 'clave', 'PEDIDOS_SHEET_ID', {
  valor: 'ext-e2e',
  updated_at: new Date()
});
gas.App.Cache.remove('cfg:list');
gas.App.Cache.remove('auth:cfg');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url.startsWith('/exec')) {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      let out;
      try {
        out = gas.api(JSON.parse(body || '{}'));
      } catch (e) {
        out = { ok: false, data: null, error: { code: 'INTERNAL', message: e.message }, meta: {} };
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(out));
    });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405);
    res.end();
    return;
  }

  const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = path.join(dist, pathname);
  if (!file.startsWith(dist)) file = path.join(dist, 'index.html');
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html');

  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p));
}

const executablePath = findChrome();
if (!executablePath) throw new Error('No se encontro Chrome ni Edge para el E2E.');

console.log(`Chrome: ${executablePath}`);
console.log(`Base:   ${base}`);

const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 980 } });
const page = await context.newPage();

const problemas = [];
page.on('pageerror', (e) => problemas.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() !== 'error') return;
  const text = m.text();
  if (text.includes('favicon')) return;
  problemas.push(`console: ${text}`);
});

function step(name) {
  console.log(`  ok  ${name}`);
}

try {
  await page.addInitScript((url) => {
    localStorage.setItem('ec.apiUrl', url);
  }, `${base}/exec`);

  // 1. Login con contrasena temporal
  await page.goto(`${base}/login`, { waitUntil: 'networkidle' });
  await page.fill('#usuario', 'admin');
  await page.fill('#password', adminTemp);
  await page.click('button[type="submit"]');
  await page.waitForURL('**/cambiar-password', { timeout: 20000 });
  step('login detecta cambio obligatorio');

  // 2. Cambio de contrasena
  await page.fill('#actual', adminTemp);
  await page.fill('#nueva', 'E2eAdmin12345');
  await page.fill('#confirmar', 'E2eAdmin12345');
  await page.click('button[type="submit"]');
  await page.waitForURL(`${base}/`, { timeout: 20000 });
  step('cambio de contrasena y reingreso');

  // 3. Dashboard con datos reales
  await page.waitForSelector('text=Panel de control e inventario', { timeout: 15000 });
  await page.waitForSelector('text=Volumen libre');
  await page.waitForSelector('text=Demanda por densidad');
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-dashboard.png'), fullPage: true });
  step('dashboard renderizado');

  // 3b. Cache: volver a una vista ya visitada no debe esperar al backend.
  let retrasarDashboard = true;
  await page.route(`${base}/exec`, async (route) => {
    let action = '';
    try {
      action = JSON.parse(route.request().postData() || '{}').action || '';
    } catch (e) {
      action = '';
    }
    if (action === 'dashboard.get' && retrasarDashboard) {
      await new Promise((r) => setTimeout(r, 2500));
    }
    await route.continue();
  });
  await page.goto(`${base}/tacos`, { waitUntil: 'networkidle' });
  await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=Volumen libre', { timeout: 1500 });
  const cacheadas = await page.evaluate(() => (
    Object.keys(sessionStorage).filter((k) => k.startsWith('ec.qc.')).length
  ));
  assert.ok(cacheadas > 0, 'Debe haber consultas persistidas en sessionStorage');
  retrasarDashboard = false;
  step('cache: la vista ya visitada pinta sin esperar al backend');

  // 3c. Auto-refresh: una revision distinta dispara el refetch sin recargar.
  let revCalls = 0;
  let dashCalls = 0;
  let fakeRevision = true;
  await page.route(`${base}/exec`, async (route) => {
    let body = {};
    try {
      body = JSON.parse(route.request().postData() || '{}');
    } catch (e) {
      body = {};
    }

    if (body.action === 'sistema.revision') {
      revCalls += 1;
      if (fakeRevision && revCalls >= 2) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            data: { revision: 'fake-' + revCalls, areas: {}, cache: false, ts: new Date().toISOString() },
            error: null,
            meta: { requestId: 'req_fake', ms: 1 }
          })
        });
        return;
      }
    }

    if (body.action === 'dashboard.get') dashCalls += 1;
    await route.continue();
  });

  await page.evaluate(() => localStorage.setItem('ec.autoRefreshMs', '600'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('text=Volumen libre', { timeout: 15000 });

  const limite = Date.now() + 8000;
  while (dashCalls < 2 && Date.now() < limite) {
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.ok(revCalls >= 2, `El sondeo debe repetirse (revCalls=${revCalls})`);
  assert.ok(dashCalls >= 2, `Debe refetch tras la revision (dashCalls=${dashCalls})`);
  fakeRevision = false;
  await page.evaluate(() => localStorage.removeItem('ec.autoRefreshMs'));
  step('auto-refresh: la revision dispara el refetch sin recargar');

  // 4. Alta de bloque desde el modal
  await page.click('button:has-text("Bloques de espuma")');
  await page.waitForURL('**/bloques');
  await page.click('button:has-text("Nuevo bloque")');
  await page.waitForSelector('text=Ingresar nuevo bloque');
  await page.fill('#lote', 'LOTE-E2E-01');
  await page.selectOption('#densidad', '14');
  await page.fill('#alto', '1.2');
  await page.fill('#ancho', '2.08');
  await page.fill('#largo', '10');
  await page.click('button:has-text("Ingresar bloque")');
  await page.waitForSelector('text=LOTE-E2E-01', { timeout: 15000 });
  step('alta de bloque + recarga de tabla');

  // 5. Planificador
  await page.click('button:has-text("Planificador precorte")');
  await page.waitForURL('**/planificador');
  await page.waitForSelector('text=LOTE-E2E-01');
  await page.click('button:has-text("LOTE-E2E-01")');
  await page.waitForURL('**/precorte/**');
  await page.waitForSelector('text=Proyeccion longitudinal del bloque', { timeout: 15000 });
  await page.waitForSelector('text=Sugerencia automatica');
  step('planificador y sugerencia renderizados');

  // 5b. Importacion del archivo real del ERP
  await page.goto(`${base}/importar`, { waitUntil: 'networkidle' });
  await page.setInputFiles('input[type="file"]', path.join(root, 'Libro1.xlsx'));
  await page.waitForSelector('text=ESPUMA', { timeout: 90000 });
  const [importResp] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes('/exec') && String(r.request().postData() || '').includes('pedidos.importar'),
      { timeout: 120000 }
    ),
    page.click('button:has-text("Validar archivo")')
  ]);
  const importJson = await importResp.json();
  assert.equal(importJson.ok, true, JSON.stringify(importJson.error));
  assert.equal(importJson.data.resumen.filas_incluidas, 159);
  assert.equal(importJson.data.resumen.filas_excluidas, 38);
  const enviado = JSON.parse(importResp.request().postData());
  assert.equal(enviado.payload.filas.length, 197);
  assert.match(String(enviado.payload.filas[0].FECHAENTREGA), /^\d{4}-\d{2}-\d{2}$/);
  await page.waitForSelector('text=Resultado', { timeout: 20000 });
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-importar.png'), fullPage: true });
  step('importacion real Libro1.xlsx: 159 incluidas / 38 excluidas');

  // 5b2. Aplicar la importacion para tener demanda real en el precorte
  await page.click('button:has-text("Aplicar")');
  const [mergeResp] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().includes('/exec') && String(r.request().postData() || '').includes('pedidos.importar'),
      { timeout: 120000 }
    ),
    page.click('button:has-text("Importar pedidos")')
  ]);
  const mergeJson = await mergeResp.json();
  assert.equal(mergeJson.ok, true, JSON.stringify(mergeJson.error));
  assert.equal(mergeJson.data.modo, 'MERGE');
  assert.equal(mergeJson.data.resumen.filas_importadas, 159);
  step('importacion aplicada: 159 pedidos creados');

  // 5b2. Sincronizacion manual desde la hoja DATA
  await page.goto(`${base}/pedidos`, { waitUntil: 'networkidle' });
  await page.waitForSelector('button:has-text("Sincronizar Sheet")');
  await page.click('button:has-text("Sincronizar Sheet")');
  await page.waitForSelector('text=ESPUMA: 2', { timeout: 30000 });
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-sync-sheet.png'), fullPage: false });
  await page.click('button:has-text("Aplicar sincronizacion")');
  await page.waitForSelector('text=Sincronizacion aplicada', { timeout: 30000 });
  step('sync sheet: vista previa y aplicacion');

  await page.fill('input[placeholder^="Buscar pedido"]', '9901');
  await page.waitForSelector('text=SHEET-E2E', { timeout: 15000 });
  await page.waitForSelector('text=9-9901', { timeout: 15000 });
  await page.waitForSelector('text=01/06/2026', { timeout: 15000 });
  const filaSync = page.locator('tr', { hasText: 'SHEET-E2E' });
  await filaSync.locator('button[title="Fechas de corte"]').click();
  await page.waitForSelector('text=Sin cortes registrados', { timeout: 15000 });
  const dialogoHistorial = page.locator('.fixed.inset-0.z-50').last();
  await dialogoHistorial.getByRole('button', { name: 'Cerrar', exact: true }).last().click();
  step('pedidos: modal de fechas de corte');

  // 5c. Plan de produccion por pedido
  await page.goto(`${base}/pedidos`, { waitUntil: 'networkidle' });
  await page.waitForSelector('button:has-text("Planificar")', { timeout: 15000 });

  let planModalCalls = 0;
  let opcionesCalls = 0;
  const contarPlanModal = (req) => {
    if (req.method() !== 'POST') return;
    const body = req.postData() || '';
    if (body.includes('"pedidos.plan"')) planModalCalls += 1;
    if (body.includes('"pedidos.opciones"')) opcionesCalls += 1;
  };
  page.on('request', contarPlanModal);

  await page.locator('button:has-text("Planificar")').first().click();
  await page.waitForSelector('text=Saldo objetivo', { timeout: 15000 });
  await page.waitForSelector('text=Tacos / bloques', { timeout: 15000 });
  assert.equal(planModalCalls, 0, 'el plan no debe llamar pedidos.plan');
  assert.ok(opcionesCalls >= 1, 'el plan debe cargar pedidos.opciones');

  const modalPlan = page.locator('.fixed.inset-0.z-50').last();
  await modalPlan.getByRole('button', { name: 'Cancelar', exact: true }).click();

  await page.locator('button:has-text("Planificar")').first().click();
  await page.waitForSelector('text=Saldo objetivo', { timeout: 15000 });
  await page.waitForTimeout(300);
  page.off('request', contarPlanModal);
  assert.equal(planModalCalls, 0, 'reabrir el plan no debe llamar pedidos.plan');
  assert.equal(opcionesCalls, 1, 'reabrir con cache no debe repetir pedidos.opciones');

  await page.locator('.fixed.inset-0.z-50').last()
    .getByRole('button', { name: 'Cancelar', exact: true }).click();
  step('plan de produccion: modal de cobertura sin pedidos.plan');

  // 5c. Administracion de usuarios y configuracion
  await page.goto(`${base}/admin`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Administracion');
  await page.waitForSelector('text=Admins activos');
  await page.click('button:has-text("Nuevo usuario")');
  await page.waitForSelector('text=Nuevo usuario');
  await page.fill('#u-id', 'adminui');
  await page.fill('#u-nombre', 'Usuario Admin UI');
  await page.selectOption('#u-rol', 'JEFE');
  await page.fill('#u-turno', 'Tarde');
  await page.click('button:has-text("Crear usuario")');
  await page.waitForSelector('text=Contrasena temporal del nuevo usuario', { timeout: 15000 });
  const passCreada = (await page.locator('code.select-all').innerText()).trim();
  assert.ok(passCreada.length >= 8, 'contrasena temporal demasiado corta');
  await page.click('button:has-text("Entendido")');
  await page.waitForSelector('text=adminui');
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-admin-usuarios.png'), fullPage: false });
  step('admin: alta de usuario con clave temporal');

  const filaAdminUi = page.locator('tr', { hasText: 'adminui' });
  await filaAdminUi.locator('button[title="Restablecer contrasena"]').click();
  await page.waitForSelector('text=Restablecer contrasena');
  const dialogoReset = page.locator('.fixed.inset-0.z-50').last();
  await dialogoReset.getByRole('button', { name: 'Restablecer', exact: true }).click();
  await page.waitForSelector('text=Contrasena restablecida', { timeout: 15000 });
  const passReset = (await page.locator('code.select-all').innerText()).trim();
  assert.ok(passReset.length >= 8);
  await page.click('button:has-text("Entendido")');
  step('admin: reset de contrasena');

  await filaAdminUi.locator('button[title="Desactivar"]').click();
  const dialogoAccion = page.locator('.fixed.inset-0.z-50').last();
  await dialogoAccion.getByRole('button', { name: 'Desactivar', exact: true }).click();
  await page.waitForSelector('tr:has-text("adminui") >> text=Inactivo', { timeout: 15000 });
  await filaAdminUi.locator('button[title="Activar"]').click();
  const dialogoActivar = page.locator('.fixed.inset-0.z-50').last();
  await dialogoActivar.getByRole('button', { name: 'Activar', exact: true }).click();
  await page.waitForSelector('tr:has-text("adminui") >> text=Activo', { timeout: 15000 });
  step('admin: desactivar y activar usuario');

  await page.click('button:has-text("Configuracion")');
  await page.waitForSelector('text=Los cambios se aplican de inmediato');
  const filaConfig = page.locator('[data-clave="MERMA_ESTIMADA_M"]');
  await filaConfig.locator('input').fill('0.17');
  await filaConfig.locator('button:has-text("Guardar")').click();
  await filaConfig.getByText('guardado').waitFor({ state: 'visible', timeout: 15000 });
  await filaConfig.locator('input').fill('0.16');
  await filaConfig.locator('button:has-text("Guardar")').click();
  await filaConfig.getByText('guardado').waitFor({ state: 'visible', timeout: 15000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(4500);
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-admin-config.png'), fullPage: false });
  step('admin: configuracion editable');

  // 5d. Catalogo de maquinas con baja logica
  await page.click('button:has-text("Maquinas")');
  await page.waitForSelector('text=Catalogo de maquinas');
  await page.waitForSelector('text=Sierra Cinta Sin-fin #1');
  await page.click('button:has-text("Nueva maquina")');
  await page.waitForSelector('text=Nueva maquina');
  await page.fill('#m-nombre', 'Sierra E2E');
  await page.fill('#m-codigo', 'S-E2E');
  await page.fill('#m-orden', '9');
  await page.click('button:has-text("Registrar")');
  await page.waitForSelector('text=Sierra E2E', { timeout: 15000 });

  const filaMaquina = page.locator('tr', { hasText: 'Sierra E2E' });
  await filaMaquina.locator('button[title="Dar de baja"]').click();
  const dialogoBaja = page.locator('.fixed.inset-0.z-50').last();
  await dialogoBaja.getByRole('button', { name: 'Dar de baja', exact: true }).click();
  await page.waitForSelector('tr:has-text("Sierra E2E") >> text=Baja', { timeout: 15000 });
  await filaMaquina.locator('button[title="Reactivar"]').click();
  const dialogoAlta = page.locator('.fixed.inset-0.z-50').last();
  await dialogoAlta.getByRole('button', { name: 'Reactivar', exact: true }).click();
  await page.waitForSelector('tr:has-text("Sierra E2E") >> text=Activa', { timeout: 15000 });
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-admin-maquinas.png'), fullPage: false });
  step('admin: alta y baja logica de maquina');

  // 6. Balance global y detalle de bloque
  await page.goto(`${base}/balance`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Volumen auditado');
  await page.click('tr:has-text("LOTE-E2E-01")');
  await page.waitForURL('**/balance/**');
  await page.waitForSelector('text=Conciliacion volumetrica');
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-balance.png'), fullPage: true });
  step('balance global y detalle');

  // 6b. Merma global y vista previa de cierre
  await page.goto(`${base}/balance`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Volumen auditado');
  await page.click('button:has-text("Merma global")');
  await page.waitForSelector('text=Aportes de merma pesada', { timeout: 15000 });
  await page.fill('input[placeholder="60.000"]', '25');
  await page.click('button:has-text("Registrar")');
  await page.waitForSelector('text=Aporte de 25', { timeout: 15000 });
  const modalGlobal = page.locator('.fixed.inset-0.z-50').last();
  await modalGlobal.getByRole('button', { name: 'Cerrar', exact: true }).last().click();
  await modalGlobal.waitFor({ state: 'hidden' });

  await page.goto(`${base}/bloques`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Bloques de espuma');
  await page.locator('button:has-text("Ver")').first().click();
  await page.waitForSelector('button:has-text("Cerrar bloque")', { timeout: 15000 });
  await page.click('button:has-text("Cerrar bloque")');
  await page.waitForSelector('text=Vista previa de sobrante', { timeout: 15000 });
  await page.waitForSelector('text=Sobrante', { timeout: 15000 });
  const modalCierre = page.locator('.fixed.inset-0.z-50').last();
  await modalCierre.getByRole('button', { name: 'Cancelar', exact: true }).click();
  step('merma global y vista previa de cierre');

  // 6b2. Corte en lote con validacion de largo
  await page.click('button:has-text("Taco manual")');
  await page.waitForSelector('text=Agregar cortes', { timeout: 15000 });
  await page.fill('#corte-cantidad', '999');
  await page.waitForSelector('text=Excede en', { timeout: 5000 });
  const modalCorte = page.locator('.fixed.inset-0.z-50').last();
  await modalCorte.getByRole('button', { name: 'Cancelar', exact: true }).click();
  step('cortes en lote: modal, cantidad y bloqueo por exceso');

  // 6c. Filtros persistentes en la URL.
  await page.goto(`${base}/tacos`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Inventario de tacos', { timeout: 15000 });
  await page.locator('button.chip:has-text("Disponible")').first().click();
  await page.waitForFunction(() => location.search.includes('estado=Disponible'), null, { timeout: 5000 });
  await page.reload({ waitUntil: 'networkidle' });
  const chipActivo = await page.locator('button.chip:has-text("Disponible")').first().getAttribute('class');
  assert.ok(chipActivo.includes('bg-navy'), 'El filtro debe restaurarse desde la URL');
  await page.locator('button.chip:has-text("Todos")').first().click();
  step('filtros: se restauran desde la URL tras recargar');

  // 7. Terminal sin cola
  await page.goto(`${base}/terminal`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Sin tacos en cola');
  step('terminal sin ordenes');

  // 7b. Sembrar taco + pedido + orden y operar la terminal
  const loginSeed = gas.api({
    action: 'auth.login',
    payload: { id_usuario: 'admin', password: 'E2eAdmin12345', device_id: 'e2e-seed' }
  });
  assert.equal(loginSeed.ok, true, JSON.stringify(loginSeed));
  const seedToken = loginSeed.data.access_token;
  const seed = (action, payload = {}) => {
    const r = gas.api({ action, token: seedToken, payload });
    assert.equal(r.ok, true, `${action}: ${JSON.stringify(r.error)}`);
    return r.data;
  };

  // 7b. Flujo completo de precorte desde la UI
  await page.goto(`${base}/planificador`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=LOTE-E2E-01');
  await page.click('button:has-text("LOTE-E2E-01")');
  await page.waitForURL('**/precorte/**');
  await page.waitForSelector('text=Sugerencia automatica', { timeout: 30000 });
  await page.waitForFunction(
    () => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Aplicar plan'));
      return b && !b.disabled;
    },
    { timeout: 30000 }
  );
  await page.click('button:has-text("Aplicar plan")');
  await page.waitForSelector('text=Secuencia de cortes', { timeout: 15000 });
  await page.waitForSelector('button:has-text("Confirmar y generar")');
  await page.click('button:has-text("Confirmar y generar")');
  await page.waitForSelector('text=Confirmar precorte');
  const dialogoPrecorte = page.locator('.fixed.inset-0.z-50').last();
  await dialogoPrecorte.getByRole('button', { name: 'Confirmar y generar tacos', exact: true }).click();
  await page.waitForSelector('text=Tacos generados', { timeout: 30000 });
  await page.getByRole('heading', { name: 'Tacos generados', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-precorte.png'), fullPage: false });
  step('precorte: sugerencia aplicada y confirmada');

  // 7a. El plan de precorte usa solo los tacos generados.
  let planLotePayload = null;
  const capturarPlanLote = (req) => {
    if (req.method() !== 'POST') return;
    const body = req.postData() || '';
    if (!body.includes('"pedidos.opciones"')) return;
    try {
      const parsed = JSON.parse(body);
      if (Array.isArray(parsed.payload?.tacos) && parsed.payload.tacos.length) {
        planLotePayload = parsed.payload;
      }
    } catch (e) {
      /* payload invalido: lo reporta el assert */
    }
  };
  page.on('request', capturarPlanLote);

  await page
    .locator('section:has-text("Tacos generados")')
    .getByRole('button', { name: 'Asignar plan', exact: true })
    .click();
  await page.waitForSelector('text=Pedido a cubrir', { timeout: 15000 });
  const modalPlanLote = page.locator('.fixed.inset-0.z-50').last();
  await modalPlanLote.locator('select').selectOption({ index: 1 });
  await modalPlanLote.getByRole('button', { name: 'Calcular plan', exact: true }).click();
  await page.waitForSelector('text=Saldo objetivo', { timeout: 15000 });
  await page.waitForTimeout(300);
  page.off('request', capturarPlanLote);
  assert.ok(planLotePayload, 'el plan de precorte debe enviar tacos generados');
  assert.ok(planLotePayload.tacos.length >= 1, 'debe filtrar por al menos un taco generado');
  await modalPlanLote.getByRole('button', { name: 'Cancelar', exact: true }).click();
  step('precorte: asignar plan filtrado por tacos generados');

  let planCalls = 0;
  let proyectarCalls = 0;
  const contarPlan = (req) => {
    if (req.method() !== 'POST') return;
    const body = req.postData() || '';
    if (body.includes('"pedidos.plan"')) planCalls += 1;
    if (body.includes('"ordenes.proyectar"')) proyectarCalls += 1;
  };
  page.on('request', contarPlan);

  const botonAsignarTaco = page
    .locator('section:has-text("Tacos generados")')
    .getByRole('button', { name: 'Asignar', exact: true })
    .first();
  await botonAsignarTaco.click();
  await page.waitForSelector('text=Elige la linea de pedido', { timeout: 15000 });
  const dialogoAsignar = page.locator('.fixed.inset-0.z-50').last();
  await dialogoAsignar.locator('input').first().fill('PLANCHA');
  await dialogoAsignar.locator('button', { hasText: 'pzas saldo' }).first().click();
  await page.waitForSelector('text=Crear orden', { timeout: 15000 });
  await page.locator('button:has-text("Crear orden")').click();
  await page.waitForSelector('text=creada para', { timeout: 15000 });
  page.off('request', contarPlan);
  assert.equal(planCalls, 0, `Asignar no debe llamar pedidos.plan (llamadas: ${planCalls})`);
  assert.equal(proyectarCalls, 0, `Asignar no debe llamar ordenes.proyectar (llamadas: ${proyectarCalls})`);
  step('precorte: taco asignado a pedido real');

  // 7a. Asignacion desde pedido con pedidos.opciones (una sola carga).
  const llamadasAsignar = { opciones: 0, get: 0, tacos: 0, proyectar: 0 };
  const contarAsignar = (req) => {
    if (req.method() !== 'POST') return;
    const body = req.postData() || '';
    if (body.includes('"pedidos.opciones"')) llamadasAsignar.opciones += 1;
    if (body.includes('"pedidos.get"')) llamadasAsignar.get += 1;
    if (body.includes('"tacos.list"')) llamadasAsignar.tacos += 1;
    if (body.includes('"ordenes.proyectar"')) llamadasAsignar.proyectar += 1;
  };
  page.on('request', contarAsignar);

  await page.goto(`${base}/pedidos?texto=SHEET-E2E`, { waitUntil: 'networkidle' });
  await page.waitForSelector('button:has-text("Asignar")', { timeout: 15000 });
  await page.locator('button:has-text("Asignar")').first().click();
  await page.waitForSelector('text=Elige un taco disponible', { timeout: 15000 });
  await page.waitForTimeout(500);
  assert.ok(llamadasAsignar.opciones >= 1, 'debe cargar pedidos.opciones');
  assert.equal(llamadasAsignar.get, 0, 'no debe llamar pedidos.get');
  assert.equal(llamadasAsignar.tacos, 0, 'no debe llamar tacos.list');

  const dialogoOpciones = page.locator('.fixed.inset-0.z-50').last();
  const botonesTaco = dialogoOpciones.locator('button').filter({ hasText: 'rinde' });
  if (await botonesTaco.count()) {
    await botonesTaco.first().click();
    await page.waitForSelector('text=Crear orden', { timeout: 15000 });
    assert.equal(llamadasAsignar.proyectar, 0, 'elegir taco no debe llamar ordenes.proyectar');
  } else {
    const vacio = await dialogoOpciones.getByText(/No hay tacos disponibles/).count();
    assert.ok(vacio > 0, 'sin tacos debe mostrar el estado vacio');
  }
  await dialogoOpciones.getByRole('button', { name: 'Cancelar', exact: true }).click();
  page.off('request', contarAsignar);
  step('asignar desde pedido: una carga y seleccion sin red');

  await page.goto(`${base}/terminal`, { waitUntil: 'networkidle' });
  await page.waitForSelector('button:has-text("Iniciar corte")', { timeout: 15000 });
  step('terminal con orden creada por precorte');
  await page.click('button:has-text("Iniciar corte")');
  await page.waitForSelector('button:has-text("Reportar corte")', { timeout: 15000 });
  step('terminal inicia corte');

  await page.click('button:has-text("Reportar corte")');
  await page.waitForSelector('text=Corte reportado. Registra la merma real', { timeout: 15000 });
  step('terminal reporta corte');

  const panelMerma = page.locator('aside').filter({ hasText: 'Pesaje de merma' }).last();
  await panelMerma.getByRole('button', { name: '2', exact: true }).click();
  await panelMerma.getByRole('button', { name: 'Registrar pesaje' }).click();
  await page.waitForSelector('text=Merma registrada', { timeout: 15000 });
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-terminal.png'), fullPage: true });
  step('terminal registra merma pesada');

  // 7b1. El jefe valida y cierra desde /por-entregar
  await page.goto(`${base}/por-entregar`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Por entregar', { timeout: 15000 });
  await page.waitForSelector('button:has-text("Validar")', { timeout: 15000 });
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-por-entregar.png'), fullPage: true });
  await page.locator('button:has-text("Validar")').first().click();
  await page.waitForSelector('text=Validar y cerrar orden', { timeout: 15000 });
  const dialogoValidar = page.locator('.fixed.inset-0.z-50').last();
  await dialogoValidar.getByRole('button', { name: 'Validar y cerrar', exact: true }).click();
  await page.waitForSelector('text=validada y cerrada', { timeout: 15000 });
  await page.goto(`${base}/terminal`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Sin tacos en cola', { timeout: 15000 });
  step('jefe valida y cierra la orden desde /por-entregar');

  // 7b2. Historial de cortes y merma global
  await page.goto(`${base}/historial`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Historial de cortes');
  await page.locator('td', { hasText: 'Sierra Cinta' }).first().waitFor({ state: 'visible', timeout: 15000 });
  await page.locator('h3', { hasText: 'Merma global' }).waitFor({ state: 'visible', timeout: 15000 });
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-historial.png'), fullPage: true });
  step('historial: cortes por dia, operador y maquina');

  // 7b3. Pedidos agrupados: vista por medida, por cliente, acordeon y URL.
  const claveMedidaE2E = '2|1|0.0254|14|PLANCHA';
  seed('bloques.crear', {
    codigo_lote: 'LOTE-E2E-MEDIDA',
    densidad_codigo: 'D-14',
    alto_m: 1.2,
    ancho_m: 2.08,
    largo_m: 10,
    fecha_ingreso: '2026-06-05'
  });
  seed('pedidos.importar', {
    archivo: 'e2e-medida.json',
    modo: 'MERGE',
    filas: [{
      PEDIDOANO: 2026,
      PEDIDOSERIE: 7,
      PEDIDONUMERO: 9801,
      PEDIDOFECHA: '2026-06-01',
      FECHAENTREGA: '2026-06-20',
      DIASATRASO: 0,
      PEDIDOESTADO: 'AUTORIZADO',
      LINEA: 'ESPUMA',
      SUBLINEA: 'PLANCHAS',
      DENSIDAD: 'ESPUMA 14KG/M3',
      CODIGO: 'E2E-MEDIDA-14',
      NOMBRE: 'PLANCHA ESPUMA (D-14KG/M3) 2.00M X 1.00M X 1"',
      UM: 'UN',
      CANTIDAD: 50000,
      ATENDIDO: 0,
      SALDO: 50000,
      CLIENTE: 'CLIENTE MEDIDA E2E',
      CLIENTERUC: '20100000077'
    }]
  });

  const payloadsLista = [];
  const capturarLista = (req) => {
    if (req.method() !== 'POST') return;
    const body = req.postData() || '';
    if (!body.includes('"pedidos.list"')) return;
    try {
      const parsed = JSON.parse(body);
      payloadsLista.push(parsed.payload || {});
    } catch (e) {
      /* payload invalido */
    }
  };
  page.on('request', capturarLista);
  const urlMedidaE2E = `${base}/pedidos?vista=medida&grupo=${encodeURIComponent(claveMedidaE2E)}`;
  await page.goto(urlMedidaE2E, { waitUntil: 'networkidle' });
  await page.waitForSelector(
    'button[role="tab"][aria-selected="true"]:has-text("Por medida")',
    { timeout: 15000 }
  );
  await page.waitForSelector('section.card > div.divide-y > div button[aria-expanded]', { timeout: 15000 });
  await page.waitForSelector('text=CLIENTE MEDIDA E2E', { timeout: 15000 });
  const grupoMedidaE2E = page
    .locator('section.card > div.divide-y > div')
    .filter({ hasText: 'CLIENTE MEDIDA E2E' })
    .first();
  assert.equal(
    await grupoMedidaE2E.locator('button[aria-expanded]').first().getAttribute('aria-expanded'),
    'true',
    'el grupo de la URL debe abrirse'
  );
  await grupoMedidaE2E.locator('[id^="grupo-medida-"] tbody tr').first().waitFor({
    state: 'visible',
    timeout: 15000
  });
  page.off('request', capturarLista);
  assert.ok(
    payloadsLista.some((p) => p.medida === claveMedidaE2E && p.limit === 100),
    'expandir debe consultar pedidos.list por medida con limit 100'
  );
  assert.ok(
    payloadsLista.some((p) => p.limit === 1 && p.offset === 0),
    'la vista agrupada pide solo el resumen al backend'
  );
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-pedidos-medida.png'), fullPage: false });

  // Recargar conserva vista y grupo expandido.
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('text=CLIENTE MEDIDA E2E', { timeout: 15000 });
  const grupoMedidaRecargado = page
    .locator('section.card > div.divide-y > div')
    .filter({ hasText: 'CLIENTE MEDIDA E2E' })
    .first();
  assert.equal(
    await grupoMedidaRecargado.locator('button[aria-expanded]').first().getAttribute('aria-expanded'),
    'true',
    'el grupo debe seguir abierto tras recargar'
  );
  await grupoMedidaRecargado.locator('[id^="grupo-medida-"] tbody tr').first().waitFor({
    state: 'visible',
    timeout: 15000
  });

  // Cambiar a Por cliente, expandir el cliente y luego el pedido con su requerimiento.
  let llamadasProhibidasCliente = 0;
  const contarCliente = (req) => {
    if (req.method() !== 'POST') return;
    const body = req.postData() || '';
    if (body.includes('"pedidos.plan"') || body.includes('"ordenes.proyectar"')) {
      llamadasProhibidasCliente += 1;
    }
  };
  page.on('request', contarCliente);
  await page.click('button[role="tab"]:has-text("Por cliente")');
  await page.waitForFunction(() => location.search.includes('vista=cliente'), null, { timeout: 5000 });
  await page.waitForSelector('section.card > div.divide-y > div button[aria-expanded]', { timeout: 15000 });
  const grupoClienteE2E = page
    .locator('section.card > div.divide-y > div')
    .filter({ hasText: 'CLIENTE MEDIDA E2E' })
    .first();
  await grupoClienteE2E.locator('button[aria-expanded]').first().click();
  await page.waitForFunction(() => location.search.includes('grupo='), null, { timeout: 5000 });
  const pedidoE2E = grupoClienteE2E.locator('[data-pedido="2026-7-9801"]').first();
  await pedidoE2E.waitFor({ state: 'visible', timeout: 15000 });
  await pedidoE2E.locator('button[aria-expanded]').first().click();
  await page.waitForFunction(() => location.search.includes('pedido=2026-7-9801'), null, { timeout: 5000 });
  await pedidoE2E.getByText('Tacos requeridos', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  await pedidoE2E.locator('[id^="pedido-"] tbody tr').first().waitFor({ state: 'visible', timeout: 15000 });
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-pedido-requerimiento.png'), fullPage: false });

  // Recargar conserva cliente y pedido abiertos.
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('text=CLIENTE MEDIDA E2E', { timeout: 15000 });
  const pedidoRecargado = page
    .locator('section.card > div.divide-y > div')
    .filter({ hasText: 'CLIENTE MEDIDA E2E' })
    .first()
    .locator('[data-pedido="2026-7-9801"]')
    .first();
  await pedidoRecargado.waitFor({ state: 'visible', timeout: 15000 });
  assert.equal(
    await pedidoRecargado.locator('button[aria-expanded]').first().getAttribute('aria-expanded'),
    'true',
    'el pedido debe seguir abierto tras recargar'
  );
  await pedidoRecargado.getByText('Tacos requeridos', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  page.off('request', contarCliente);
  assert.equal(llamadasProhibidasCliente, 0, 'el requerimiento no debe llamar pedidos.plan ni ordenes.proyectar');
  step('pedidos agrupados: por medida, por cliente con pedidos y tacos requeridos');

  // 7b4. Planificar medida: tacos disponibles, bloque en almacen y precorte BORRADOR.
  await page.goto(urlMedidaE2E, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=CLIENTE MEDIDA E2E', { timeout: 15000 });
  const raizPlanE2E = page
    .locator('section.card > div.divide-y > div')
    .filter({ hasText: 'CLIENTE MEDIDA E2E' })
    .first();
  const botonPlanMedida = raizPlanE2E.locator('button:has-text("Planificar medida")');
  await botonPlanMedida.waitFor({ state: 'visible', timeout: 15000 });

  let llamadasProhibidas = 0;
  let llamadasOpcionesGrupo = 0;
  const contarGrupo = (req) => {
    if (req.method() !== 'POST') return;
    const body = req.postData() || '';
    if (body.includes('"pedidos.opcionesGrupo"')) llamadasOpcionesGrupo += 1;
    if (body.includes('"pedidos.plan"') || body.includes('"ordenes.proyectar"')) llamadasProhibidas += 1;
  };
  page.on('request', contarGrupo);

  await botonPlanMedida.click();
  const modalMedida = page.locator('.fixed.inset-0.z-50').last();
  await modalMedida.getByText('Saldo del grupo', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  await modalMedida.getByText('Tacos disponibles', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  await modalMedida.getByText('Cobertura con bloque en almacén', { exact: true }).first().waitFor({
    state: 'visible',
    timeout: 15000
  });
  await modalMedida.getByText('LOTE-E2E-MEDIDA').first().waitFor({ state: 'visible', timeout: 15000 });
  await modalMedida.getByText('Cortar', { exact: false }).first().waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForFunction(
    () => {
      const b = [...document.querySelectorAll('button')]
        .find((x) => x.textContent.includes('Crear precorte (BORRADOR)'));
      return Boolean(b) && !b.disabled;
    },
    null,
    { timeout: 20000 }
  );
  assert.ok(llamadasOpcionesGrupo >= 1, 'debe consultar pedidos.opcionesGrupo');
  assert.equal(llamadasProhibidas, 0, 'planificar medida no debe llamar pedidos.plan ni ordenes.proyectar');
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-plan-medida.png'), fullPage: false });

  await modalMedida.getByRole('button', { name: 'Crear precorte (BORRADOR)' }).click();
  await modalMedida.getByText('creado en BORRADOR').first().waitFor({ state: 'visible', timeout: 15000 });
  page.off('request', contarGrupo);
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-plan-medida-bloque.png'), fullPage: false });
  await modalMedida.getByRole('button', { name: 'Abrir precorte' }).click();
  await page.waitForURL('**/precorte/**', { timeout: 15000 });
  step('planificar medida: tacos, bloque sugerido y precorte en BORRADOR');

  // 7b5. Planificar cliente y pedido (C5): modal unico, requerimiento y llamadas permitidas.
  let llamadasOpcionesCliente = 0;
  let llamadasProhibidasClienteModal = 0;
  const contarClienteModal = (req) => {
    if (req.method() !== 'POST') return;
    const body = req.postData() || '';
    if (body.includes('"pedidos.opcionesCliente"')) llamadasOpcionesCliente += 1;
    if (body.includes('"pedidos.plan"') || body.includes('"ordenes.proyectar"')) {
      llamadasProhibidasClienteModal += 1;
    }
  };
  page.on('request', contarClienteModal);
  await page.goto(
    `${base}/pedidos?vista=cliente&grupo=${encodeURIComponent('CLIENTE MEDIDA E2E')}`,
    { waitUntil: 'networkidle' }
  );
  await page.waitForSelector('button[role="tab"][aria-selected="true"]:has-text("Por cliente")', { timeout: 15000 });
  const clienteModalE2E = page
    .locator('section.card > div.divide-y > div')
    .filter({ hasText: 'CLIENTE MEDIDA E2E' })
    .first();
  const btnPlanCliente = clienteModalE2E.locator('button:has-text("Planificar cliente")');
  await btnPlanCliente.waitFor({ state: 'visible', timeout: 15000 });
  await btnPlanCliente.click();
  const modalCliente = page.locator('.fixed.inset-0.z-50').last();
  await modalCliente.getByText('Planificar cliente · CLIENTE MEDIDA E2E', { exact: false }).first().waitFor({
    state: 'visible',
    timeout: 15000
  });
  await modalCliente.getByText('Saldo objetivo', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  await modalCliente.getByText('Tacos requeridos', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  await modalCliente.getByText('Tacos disponibles (pool compartido entre medidas)', { exact: true }).waitFor({
    state: 'visible',
    timeout: 15000
  });
  await modalCliente.getByText('Requerimiento en vivo', { exact: false }).first().waitFor({
    state: 'visible',
    timeout: 15000
  });
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-plan-cliente.png'), fullPage: false });
  await modalCliente.getByRole('button', { name: 'Cancelar' }).click();
  await modalCliente.waitFor({ state: 'hidden', timeout: 10000 });

  // Planificar pedido: mismo modal con alcance pedido.
  const pedidoModalE2E = clienteModalE2E.locator('[data-pedido="2026-7-9801"]').first();
  await pedidoModalE2E.locator('button[aria-expanded]').first().click();
  await pedidoModalE2E.getByText('Tacos requeridos', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  const btnPlanPedido = pedidoModalE2E.locator('button:has-text("Planificar pedido")');
  await btnPlanPedido.waitFor({ state: 'visible', timeout: 15000 });
  await btnPlanPedido.click();
  const modalPedido = page.locator('.fixed.inset-0.z-50').last();
  await modalPedido.getByText('Planificar pedido · #2026-7-9801', { exact: false }).first().waitFor({
    state: 'visible',
    timeout: 15000
  });
  await modalPedido.getByText('Saldo objetivo', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
  await modalPedido.getByRole('button', { name: 'Cancelar' }).click();
  await modalPedido.waitFor({ state: 'hidden', timeout: 10000 });
  page.off('request', contarClienteModal);
  assert.ok(llamadasOpcionesCliente >= 2, 'los modales deben consultar pedidos.opcionesCliente');
  assert.equal(llamadasProhibidasClienteModal, 0, 'planificar cliente/pedido no debe llamar pedidos.plan ni ordenes.proyectar');
  step('planificar cliente y pedido: modal unico con requerimiento en vivo');

  // 7c. RBAC de operario en un contexto limpio
  seed('admin.usuarios.create', {
    id_usuario: 'ope2e',
    nombre: 'Operario E2E',
    rol: 'OPERARIO',
    password: 'OperE2e123',
    turno: 'Mañana',
    activo: true
  });
  const ctxOper = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const pageOper = await ctxOper.newPage();
  pageOper.on('pageerror', (e) => problemas.push(`operario pageerror: ${e.message}`));
  await pageOper.addInitScript((url) => localStorage.setItem('ec.apiUrl', url), `${base}/exec`);
  await pageOper.goto(`${base}/login`, { waitUntil: 'networkidle' });
  await pageOper.fill('#usuario', 'ope2e');
  await pageOper.fill('#password', 'OperE2e123');
  await pageOper.click('button[type="submit"]');
  await pageOper.waitForURL('**/cambiar-password', { timeout: 20000 });
  await pageOper.fill('#actual', 'OperE2e123');
  await pageOper.fill('#nueva', 'OperE2e456');
  await pageOper.fill('#confirmar', 'OperE2e456');
  await pageOper.click('button[type="submit"]');
  await pageOper.waitForURL(`${base}/terminal`, { timeout: 20000 });
  assert.equal(await pageOper.locator('nav button:has-text("Dashboard")').count(), 0);
  assert.equal(await pageOper.locator('nav button:has-text("Historial de cortes")').count(), 0);
  assert.equal(await pageOper.locator('nav button:has-text("Mis cortes")').count(), 1);

  await pageOper.goto(`${base}/mis-cortes`, { waitUntil: 'networkidle' });
  await pageOper.waitForSelector('text=Mis cortes', { timeout: 15000 });
  await pageOper.waitForSelector('text=Todavia no tienes cortes reportados', { timeout: 15000 });
  await pageOper.screenshot({ path: path.join(__dirname, '..', 'e2e-mis-cortes.png'), fullPage: true });
  step('mis cortes: vista del operario con alcance propio');

  await pageOper.goto(`${base}/balance`, { waitUntil: 'networkidle' });
  await pageOper.waitForURL('**/terminal**', { timeout: 15000 });
  step('RBAC: operario solo terminal, inventario y mis cortes');
  await ctxOper.close();

  // 8. Navegacion movil (drawer)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  await page.locator('header button').first().click();
  await page.locator('button:has-text("Inventario de tacos")').last().waitFor({ state: 'visible', timeout: 15000 });
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-mobile.png'), fullPage: true });
  step('drawer movil');

  assert.equal(problemas.length, 0, `Errores de consola:\n${problemas.join('\n')}`);
  console.log('\nE2E OK');
  console.log(JSON.stringify({ pantallas: 18, capturas: 18 }, null, 2));
} catch (e) {
  console.error('\nE2E FALLO');
  console.error(e);
  if (problemas.length) console.error(problemas.join('\n'));
  await page.screenshot({ path: path.join(__dirname, '..', 'e2e-fallo.png'), fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
