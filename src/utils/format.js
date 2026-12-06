export function uuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function n(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function isTrue(value) {
  return value === true || String(value).toUpperCase() === 'TRUE' || String(value) === '1';
}

export function m3(value, digits = 3) {
  if (value === null || value === undefined || value === '') return '—';
  return `${n(value).toFixed(digits)} m³`;
}

export function m3Num(value, digits = 3) {
  if (value === null || value === undefined || value === '') return '—';
  return n(value).toFixed(digits);
}

export function kg(value, digits = 2) {
  if (value === null || value === undefined || value === '') return '—';
  return `${n(value).toFixed(digits)} kg`;
}

export function pct(value, digits = 1) {
  if (value === null || value === undefined || value === '') return '—';
  return `${n(value).toFixed(digits)}%`;
}

export function metros(value, digits = 2) {
  if (value === null || value === undefined || value === '') return '—';
  return `${n(value).toFixed(digits)} m`;
}

export function unidades(value) {
  if (value === null || value === undefined || value === '') return '—';
  return new Intl.NumberFormat('es-PE').format(n(value));
}

export function fecha(value) {
  if (!value) return '—';
  const s = String(value);
  const dateOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    const d = new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]));
    return new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return s;
  return new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}

/**
 * Numero visible del pedido: serie-numero (ej. 9-9901).
 * Mantiene id_pedido como clave interna y como fallback.
 */
export function numeroPedido(pedido) {
  if (!pedido) return '';
  const serie = String(pedido.pedido_serie ?? '').trim();
  const numero = Number(pedido.pedido_numero);
  const valido = Number.isFinite(numero) && numero > 0;
  if (serie && valido) return `${serie}-${numero}`;
  if (valido) return String(numero);
  return String(pedido.id_pedido || '');
}

export function fechaHora(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(d);
}

export function hora(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit' }).format(d);
}

export function fechaInput(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function dimensiones(alto, ancho, largo) {
  return `${n(alto).toFixed(2)} × ${n(ancho).toFixed(2)} × ${n(largo).toFixed(2)} m`;
}

export function medidaPieza(largo, ancho, espesor) {
  const l = Number(largo);
  const a = Number(ancho);
  const e = Number(espesor);
  if (!Number.isFinite(l) || !Number.isFinite(a) || !Number.isFinite(e)) return '—';
  return `${l.toFixed(2)} × ${a.toFixed(2)} × ${e.toFixed(3)} m`;
}

export function pulgadas(espesorM) {
  const v = Number(espesorM);
  if (!Number.isFinite(v) || v <= 0) return '';
  return `${(v / 0.0254).toFixed(2)}"`;
}

export function iniciales(nombre) {
  const parts = String(nombre || '?').trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p.charAt(0).toUpperCase()).join('') || '?';
}

export function plural(cantidad, singular, pluralForm) {
  return n(cantidad) === 1 ? singular : pluralForm || `${singular}s`;
}
