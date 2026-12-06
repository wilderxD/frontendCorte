const EPS = 1e-6;

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function redondear(value) {
  return Math.round(num(value) * 1e6) / 1e6;
}

function modoPredominante(modos) {
  const claves = Object.keys(modos);
  if (!claves.length) return 'GEOMETRICO';
  if (claves.length === 1) return claves[0];
  return 'MIXTO';
}

/**
 * Calcula FIFO y cobertura en el navegador sobre los tacos que devuelve
 * `pedidos.opciones`. No ordena ni filtra: el backend ya entrega los tacos
 * compatibles en orden FIFO (fecha de ingreso, bloque y secuencia).
 *
 * El servidor sigue siendo la autoridad: `ordenes.crearLote` revalida al
 * confirmar. Este resultado es solo para la vista previa y la seleccion.
 *
 * @param {Array} tacos opciones.tacos con `rinde`
 * @param {number} saldoObjetivo opciones.saldo_objetivo
 * @param {Object} [opciones]
 * @param {number} [opciones.limite=100]
 * @param {number} [opciones.tacos_disponibles]
 * @param {boolean} [opciones.truncado]
 * @returns {Object}
 */
export function calcularPlan(tacos, saldoObjetivo, opciones = {}) {
  const lista = Array.isArray(tacos) ? tacos : [];
  const limite = Math.max(1, Math.min(Number(opciones.limite) || 100, 200));
  const saldo = Math.max(0, redondear(saldoObjetivo));

  let restante = saldo;
  const asignaciones = [];
  const rindes = [];
  const modos = {};
  const bloques = new Set();
  let limitAlcanzado = false;

  lista.forEach((taco) => {
    const rinde = redondear(taco && taco.rinde);
    if (rinde <= 0) return;

    rindes.push(rinde);
    modos[String(taco.modo_sugerido || 'GEOMETRICO')] = true;

    if (restante <= EPS) return;
    if (asignaciones.length >= limite) {
      limitAlcanzado = true;
      return;
    }

    const cubre = redondear(Math.min(rinde, restante));
    const exceso = redondear(rinde - cubre);
    const restanteDespues = redondear(Math.max(0, restante - cubre));

    asignaciones.push({
      ...taco,
      rinde,
      cubre,
      exceso,
      acumulado: redondear(saldo - restanteDespues),
      rendimiento_modo: String(taco.modo_sugerido || 'GEOMETRICO')
    });

    bloques.add(String(taco.id_bloque || ''));
    restante = restanteDespues;
  });

  const minimo = rindes.length ? Math.min(...rindes) : 0;
  const maximo = rindes.length ? Math.max(...rindes) : 0;
  const promedio = rindes.length
    ? Math.round((rindes.reduce((acc, n) => acc + n, 0) / rindes.length) * 100) / 100
    : 0;

  const advertencias = [];
  if (saldo > EPS && rindes.length === 0) advertencias.push('SIN_TACOS');
  if (restante > EPS) advertencias.push('FALTANTE');
  if ((limitAlcanzado || opciones.truncado) && restante > EPS) {
    advertencias.push('LIMITE_ALCANZADO');
  }

  const ultima = asignaciones.length ? asignaciones[asignaciones.length - 1] : null;
  if (ultima && ultima.exceso > 0) advertencias.push('SOBREPRODUCCION_ULTIMO_TACO');

  return {
    saldo_objetivo: saldo,
    tacos_necesarios: asignaciones.length,
    tacos_disponibles: Number.isFinite(Number(opciones.tacos_disponibles))
      ? Number(opciones.tacos_disponibles)
      : rindes.length,
    bloques: bloques.size,
    piezas_por_taco: {
      minimo,
      maximo,
      promedio
    },
    rendimiento_modo: modoPredominante(modos),
    asignaciones,
    faltante: restante,
    tacos_estimados_faltantes: restante > EPS && promedio > 0
      ? Math.ceil(restante / promedio)
      : 0,
    advertencias,
    truncado: Boolean(opciones.truncado),
    limite_tacos: limite
  };
}

export default calcularPlan;
