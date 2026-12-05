export function can(permisos, accion) {
  if (!accion) return true;
  const list = permisos || [];
  for (const p of list) {
    if (p === '*') return true;
    if (p === accion) return true;
    if (p.endsWith('.*') && accion.startsWith(p.slice(0, -1))) return true;
  }
  return false;
}

export const ROLE_LABEL = {
  ADMIN: 'Administrador',
  JEFE: 'Jefe de planta',
  OPERARIO: 'Operario',
  CONSULTA: 'Consulta'
};
