/**
 * Valida VITE_API_URL antes del build en Netlify.
 * En local no bloquea: se permite compilar sin backend para probar la UI.
 */
const url = String(process.env.VITE_API_URL || '').trim();
const onNetlify =
  String(process.env.NETLIFY || '').toLowerCase() === 'true' ||
  Boolean(process.env.DEPLOY_PRIME_URL || process.env.DEPLOY_URL);

if (!onNetlify) {
  process.exit(0);
}

if (!url) {
  console.error('\n[build] Falta VITE_API_URL en Netlify.');
  console.error('[build] Site configuration > Environment variables > VITE_API_URL = https://script.google.com/macros/s/.../exec\n');
  process.exit(1);
}

if (url.includes('TU_DEPLOYMENT_ID')) {
  console.error('\n[build] VITE_API_URL sigue con el placeholder TU_DEPLOYMENT_ID.\n');
  process.exit(1);
}

if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(url)) {
  console.error('\n[build] VITE_API_URL no parece un Web App de Apps Script (/macros/s/.../exec).\n');
  process.exit(1);
}

console.log('[build] VITE_API_URL configurada.');
