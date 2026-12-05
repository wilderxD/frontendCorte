# EspumaControl Pro — Web

Frontend Vue 3 para el backend de Google Apps Script de este repositorio.
Traduce las pantallas de `input/stitch_espumacontrol_pro_ui` al contrato real de
`gas/`, sin datos simulados.

## Requisitos

- Node.js 20 o superior.
- Un deployment de Apps Script con acceso **Cualquier persona** y URL terminada en `/exec`.

## Instalación

```bash
cd web
npm install
cp .env.example .env
# edita .env y coloca tu URL /exec
npm run dev
```

Si no quieres usar `.env`, en desarrollo puedes definir la URL en el build con
`VITE_API_URL=... npm run build`. El login ya no muestra un campo de conexión.

## Verificar la conexión antes de operar

El navegador debe poder leer la respuesta JSON del deployment. Abre:

```text
http://localhost:5173/spike.html?url=https://script.google.com/macros/s/.../exec
```

Si responde `OK · ... ms · ping respondido`, el transporte funciona.
Si falla por CORS o red, el deployment no es alcanzable desde el origen del frontend.

### Alternativa si CORS falla

Un Cloudflare Worker mínimo que reenvíe a GAS y agregue CORS:

```js
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const target = 'https://script.google.com/macros/s/TU_DEPLOYMENT_ID/exec';
    const body = request.method === 'POST' ? await request.text() : undefined;
    const res = await fetch(target, {
      method: request.method,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body
    });
    return new Response(await res.text(), {
      status: res.status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*'
      }
    });
  }
};
```

Luego apunta `VITE_API_URL` al Worker.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Vite en desarrollo |
| `npm run build` | Build de producción en `dist/` |
| `npm run preview` | Sirve el build localmente |
| `npm run smoke` | Prueba el cliente API contra el backend simulado (22 endpoints) |
| `npm run e2e` | E2E con Chrome del sistema; requiere `npm run build` antes |

`smoke` y `e2e` levantan el backend real de `gas/` en el simulador de Apps Script
de `tests/`, sin tocar Google Sheets.

La E2E cubre login, cambio obligatorio de contraseña, dashboard, alta de bloque,
importación real de `Libro1.xlsx` (validar y aplicar), sincronización desde la
hoja `DATA`, modal de fechas de corte, alta/reset/activación de usuarios,
configuración editable, alta y baja lógica de máquinas, sugerencia de precorte →
confirmación → asignación a un pedido real, terminal completa (iniciar, reportar,
pesar merma), validación y cierre desde `/por-entregar`, historial de cortes por
día/operador/máquina, vista `/mis-cortes` del operario, RBAC y navegación móvil.

## Estructura

```
web/
  src/
    api/          transporte text/plain, refresh single-flight, errores, acciones
    stores/       auth (sesion), catalogo (enums/densidades), ui (toasts)
    router/       rutas y guards por permiso
    components/   layout y sistema de UI
    views/        una vista por pantalla
    utils/        formato numerico/fechas, CSV, permisos
  public/
    spike.html    prueba de CORS contra /exec
  scripts/
    smoke-api.mjs prueba de integracion del cliente
    e2e-smoke.mjs E2E con Chrome
```

## Pantallas y endpoints

| Pantalla | Ruta | Endpoints |
|---|---|---|
| Login | `/login` | `auth.login` |
| Cambio obligatorio | `/cambiar-password` | `auth.cambiarPassword` |
| Dashboard | `/` | `dashboard.get`, `bloques.list`, `bloques.crear` |
| Bloques | `/bloques` | `bloques.list/crear` |
| Detalle de bloque | `/bloques/:id` | `bloques.get/cerrar/anular/reabrir`, `tacos.*`, `precorte.list/confirmar/anular`, `mermas.*`, `balance.get` |
| Planificador | `/planificador` | `bloques.list`, `precorte.list` |
| Plan de precorte | `/precorte/:idBloque` | `sugerencias.plan`, `precorte.previsualizar/crear/actualizar/confirmar/anular`, `pedidos.list`, `ordenes.crear` |
| Inventario de tacos | `/tacos` | `tacos.list/get/actualizar/liquidar/descartar` |
| Terminal de planta | `/terminal` | `ordenes.cola/get/iniciar/reportar/cerrar`, `mermas.crear`, `maquinas.list` |
| Sierra | `/sierra/:idOrden` | `ordenes.get/iniciar/reportar/cerrar`, `tacos.list`, `maquinas.list` |
| Pedidos | `/pedidos` | `pedidos.list/get/sincronizar`, `ordenes.list/proyectar/crear` |
| Por entregar | `/por-entregar` | `ordenes.list`, `ordenes.cerrar` |
| Historial de cortes | `/historial` | `ordenes.list`, `mermas.list`, `maquinas.list` |
| Mis cortes | `/mis-cortes` | `ordenes.list` (scope forzado), `ordenes.cola`, `mermas.list` |
| Importar | `/importar` | `pedidos.importar`, `importaciones.list/get` |
| Balance global | `/balance` | `balance.get` |
| Balance de bloque | `/balance/:id` | `mermas.conciliacion/list/anular`, `mermas.crear`, `balance.cerrar` |
| Rendimientos | `/rendimientos` | `rendimientos.list/crear/desactivar` |
| Administracion | `/admin` | `admin.usuarios.*`, `admin.maquinas.*`, `config.get/set` |
| Mi cuenta | `/perfil` | `auth.me/logout/cambiarPassword` |

## Qué se tradujo y qué se eliminó del mock

Se conservaron layout, tipografías, densidad de tablas, semántica de color y
controles táctiles de 48 px del `DESIGN.md`.

Se eliminó o reemplazó todo dato que el backend no produce:

| Mock | En la app |
|---|---|
| Telemetría PLC / cinta / velocidad | No existe: eliminado |
| Báscula conectada / celda de carga | Peso ingresado manualmente en el keypad |
| Puesto de corte / máquina del mock | Catálogo real `MAQUINAS`, selector persistente por equipo e historial por máquina |
| “Mis cortes” por operario | `/mis-cortes`: historial propio con alcance forzado en backend |
| “Optimización 1D 96.2%” | Métricas reales de `sugerencias.plan` (cobertura, exceso, largo libre) |
| Costo en USD y certificado ISO | No existen en el backend: eliminados |
| Ticket QR / lector Zebra | Fuera de alcance v1 |
| Tolerancia ±2 mm y “conforme/desvío” | No hay registro dimensional: eliminado |
| Cámara de curado | Reemplazada por demanda por densidad |
| “Cerrar bloque definitivo” ambiguo | `balance.cerrar` estricto por bloque + `bloques.cerrar` desde el detalle |
| Categorías de merma del mock | Enum real `REGISTRO_MERMAS.categoria` |

Los números visibles salen siempre de la API. Si no hay datos, se muestra vacío o
cero, no un valor de ejemplo.

## Importación

- El archivo se lee con SheetJS en el navegador; no se sube a Drive.
- Las fechas `D/M/AA` del ERP se normalizan a `YYYY-MM-DD` antes de enviar.
- Por defecto se envían solo las filas `LINEA = ESPUMA` (el archivo real trae
  ~10.400 filas y 197 de espuma); el backend aplica además sus exclusiones de
  UM, rollos, prensada y densidad 90.
- El modo `Validar` usa `DRY_RUN` y no modifica pedidos.
- Validado con `Libro1.xlsx`: 197 ESPUMA enviadas, 159 incluidas y 38 excluidas
  (26 MT, 8 prensada, 4 KG).

## Sesión

- Access token en memoria; refresh en `sessionStorage` o `localStorage` según
  “Recordar este equipo”.
- Refresh rotativo **single-flight**; si el backend responde `TOKEN_REVOKED`,
  la sesión se limpia y se vuelve al login.
- Ante `TOKEN_EXPIRED`/`TOKEN_INVALID` se renueva una vez y se reintenta la acción.
- `DEBE_CAMBIAR_PASSWORD` bloquea la navegación hasta cambiar la contraseña.
- `idle_lock_min` de `auth.me` bloquea la sesión por inactividad y pide la
  contraseña para desbloquear.
- El `device_id` se genera una vez por navegador y se envía en cada llamada.

## Permisos

La navegación y los botones se filtran con los `permisos` que devuelve `auth.me`.
El backend sigue validando cada acción; ocultar un botón no es seguridad.

| Rol | Acceso principal |
|---|---|
| ADMIN | Todo |
| JEFE | Dashboard, bloques, tacos, precorte, pedidos, importación, balance, rendimientos, sugerencias, por entregar |
| OPERARIO | Terminal, mis cortes, tacos (lectura), mermas |
| CONSULTA | Dashboard, bloques, tacos, pedidos, historial, balance, rendimientos (lectura) |

## Despliegue

El repositorio incluye configuración para los tres hosts más comunes:

- `netlify.toml` (Netlify)
- `vercel.json` (Vercel)
- `public/_redirects` (Cloudflare Pages / Netlify)

Todos aplican fallback SPA a `index.html` y cabeceras CSP permitiendo
`script.google.com` y `script.googleusercontent.com` en `connect-src`.

### Netlify

1. Site configuration → Environment variables → agrega `VITE_API_URL` con el
   Web App real (`https://script.google.com/macros/s/.../exec`), scope **Builds**.
2. Lanza el deploy. Si la variable falta, conserva `TU_DEPLOYMENT_ID` o no
   termina en `/exec`, el `prebuild` falla con un mensaje claro.
3. Al cambiar la URL hay que **volver a desplegar**: Vite la incrusta en el build.

La URL ya no se configura desde el login. `VITE_API_URL` es la única fuente en
producción; el campo de conexión se eliminó de la pantalla de ingreso.

### Otros hosts

```bash
VITE_API_URL=https://script.google.com/macros/s/.../exec npm run build
# publica dist/ en el host elegido
```

## Limitaciones conocidas

- El deployment de GAS debe permitir acceso anónimo; la seguridad real es el JWT
  y el rate limit del backend.
- La sincronización de pedidos es **manual** desde `/pedidos`. La hoja `DATA` debe
  estar compartida como Lector con la cuenta que despliega el Web App y el scope
  `spreadsheets.readonly` debe reautorizarse.
- La baja de una máquina es lógica: deja de aparecer en la terminal, pero las
  órdenes históricas conservan su nombre.
- La merma del historial se muestra solo de forma global por período, no por pedido.
- El cierre automático deja abierto un bloque si algún taco `Cortado` conserva 5 % o
  más de sobrante; en ese caso el jefe debe cerrarlo manualmente.
- El rendimiento empírico se usa aunque tenga una sola muestra; todavía no hay un
  mínimo configurable de muestras.
- La cola `/por-entregar` carga hasta 200 órdenes reportadas por consulta.
- El historial carga hasta 500 cortes por consulta; para períodos mayores conviene
  acotar fechas.
- No hay PWA ni escrituras offline. El shell no se cachea.
- La importación XLSX/CSV se procesa en el navegador; archivos muy grandes pueden
  acercarse al límite práctico de payload de GAS.
- La vista de sierra no registra conformidad dimensional; solo reporta cantidad.
- La asignación de tacos a pedidos es una por una desde el modal; no hay
  auto-asignación masiva.
- La PWA, las escrituras offline y el endurecimiento operativo quedan para F12.

## Siguiente fase sugerida

1. Desplegar contra el Web App real y validar CORS con `spike.html`.
2. Compartir la hoja `DATA`, reautorizar `spreadsheets.readonly` y probar una
   sincronización real.
3. Programar respaldos, probar restauración y cerrar `sistema.verificarEsquema`.
4. Rate limit fuera del login y revisión de tiempos con volumen real.
5. PWA y cola de escrituras offline con idempotencia.
