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

function texto(valor) {
  return String(valor === null || valor === undefined ? '' : valor);
}

function compararFifo(a, b) {
  const fa = texto(a.fecha_ingreso);
  const fb = texto(b.fecha_ingreso);
  if (fa !== fb) return fa < fb ? -1 : 1;
  const ba = texto(a.id_bloque);
  const bb = texto(b.id_bloque);
  if (ba !== bb) return ba.localeCompare(bb);
  const sa = num(a.secuencia);
  const sb = num(b.secuencia);
  if (sa !== sb) return sa - sb;
  return texto(a.id_taco).localeCompare(texto(b.id_taco));
}

function ordenarLineasGrupo(lineas) {
  return lineas.slice().sort((a, b) => {
    const pa = num(a.prioridad_score);
    const pb = num(b.prioridad_score);
    if (pa !== pb) return pb - pa;
    const da = num(a.dias_atraso);
    const db = num(b.dias_atraso);
    if (da !== db) return db - da;
    const fa = texto(a.fecha_entrega);
    const fb = texto(b.fecha_entrega);
    if (fa !== fb) return fa < fb ? -1 : 1;
    return texto(a.id_linea).localeCompare(texto(b.id_linea));
  });
}

/**
 * Plan de cobertura para un grupo de lineas de pedido que comparten medida.
 *
 * Politica acordada: minimizar exceso. Para la linea en turno (orden de
 * prioridad del backend) se elige el taco suficiente de menor rinde; si no
 * hay ninguno suficiente, el de mayor rinde. El desempate siempre es FIFO
 * (fecha de ingreso del bloque, bloque, secuencia, taco).
 *
 * El servidor sigue siendo la autoridad: `ordenes.crearLoteGrupo` revalida
 * stock, saldos y excesos al confirmar. Este resultado es solo la vista
 * previa y la seleccion del modal.
 *
 * @param {Array} lineas lineas del grupo con saldo_objetivo
 * @param {Array} tacos tacos compatibles con `rinde`
 * @param {Object} [opciones]
 * @param {number} [opciones.limite=100]
 * @param {number} [opciones.tacos_disponibles]
 * @param {boolean} [opciones.truncado]
 * @returns {Object}
 */
export function calcularPlanGrupo(lineas, tacos, opciones = {}) {
  const limite = Math.max(1, Math.min(Number(opciones.limite) || 100, 200));
  const listaLineas = Array.isArray(lineas) ? lineas : [];
  const listaTacos = Array.isArray(tacos) ? tacos : [];

  const estados = ordenarLineasGrupo(listaLineas).map((linea) => ({
    ...linea,
    saldo_objetivo: Math.max(0, redondear(linea.saldo_objetivo)),
    cubierto: 0,
    faltante: 0,
    exceso: 0,
    tacos: 0
  }));

  const pool = listaTacos
    .map((taco) => ({ ...taco, rinde: redondear(taco && taco.rinde) }))
    .filter((taco) => taco.rinde > 0)
    .sort(compararFifo);

  const usado = new Array(pool.length).fill(false);
  const asignaciones = [];
  const rindes = [];
  const modos = {};
  const bloques = new Set();
  let limitAlcanzado = false;
  let excesoTotal = 0;
  let coberturaTotal = 0;

  for (const estado of estados) {
    let restante = estado.saldo_objetivo;

    while (restante > EPS && !limitAlcanzado) {
      if (asignaciones.length >= limite) {
        limitAlcanzado = true;
        break;
      }

      let suficientes = [];
      let menores = [];
      for (let i = 0; i < pool.length; i += 1) {
        if (usado[i]) continue;
        if (pool[i].rinde >= restante - EPS) suficientes.push(i);
        else menores.push(i);
      }

      let elegido = -1;
      if (suficientes.length) {
        let best = suficientes[0];
        for (const i of suficientes) {
          if (pool[i].rinde < pool[best].rinde - EPS) best = i;
        }
        elegido = best;
      } else if (menores.length) {
        let best = menores[0];
        for (const i of menores) {
          if (pool[i].rinde > pool[best].rinde + EPS) best = i;
        }
        elegido = best;
      } else {
        break;
      }

      usado[elegido] = true;
      const taco = pool[elegido];
      const rinde = taco.rinde;
      const cubre = redondear(Math.min(rinde, restante));
      const exceso = redondear(rinde - cubre);
      restante = redondear(Math.max(0, restante - cubre));

      estado.cubierto = redondear(estado.cubierto + cubre);
      estado.exceso = redondear(estado.exceso + exceso);
      estado.tacos += 1;

      coberturaTotal = redondear(coberturaTotal + cubre);
      excesoTotal = redondear(excesoTotal + exceso);
      rindes.push(rinde);
      modos[texto(taco.modo_sugerido || 'GEOMETRICO')] = true;
      bloques.add(texto(taco.id_bloque));

      asignaciones.push({
        ...taco,
        rinde,
        cubre,
        exceso,
        acumulado: estado.cubierto,
        id_linea: estado.id_linea,
        id_pedido: estado.id_pedido,
        cliente: estado.cliente,
        prioridad_score: estado.prioridad_score,
        fecha_entrega: estado.fecha_entrega,
        dias_atraso: estado.dias_atraso,
        rendimiento_modo: texto(taco.modo_sugerido || 'GEOMETRICO')
      });
    }

    estado.faltante = redondear(restante);
  }

  const saldoTotal = redondear(
    estados.reduce((acc, e) => acc + e.saldo_objetivo, 0)
  );
  const faltante = redondear(estados.reduce((acc, e) => acc + e.faltante, 0));
  const minimo = rindes.length ? Math.min(...rindes) : 0;
  const maximo = rindes.length ? Math.max(...rindes) : 0;
  const promedio = rindes.length
    ? Math.round((rindes.reduce((acc, n) => acc + n, 0) / rindes.length) * 100) / 100
    : 0;

  const advertencias = [];
  if (saldoTotal > EPS && pool.length === 0) advertencias.push('SIN_TACOS');
  if (faltante > EPS) advertencias.push('FALTANTE');
  if ((limitAlcanzado || opciones.truncado) && faltante > EPS) {
    advertencias.push('LIMITE_ALCANZADO');
  }
  const ultima = asignaciones.length ? asignaciones[asignaciones.length - 1] : null;
  if (ultima && ultima.exceso > 0) advertencias.push('SOBREPRODUCCION_ULTIMO_TACO');

  const tacosNoUsados = [];
  for (let i = 0; i < pool.length; i += 1) {
    if (!usado[i]) tacosNoUsados.push(pool[i].id_taco);
  }

  return {
    saldo_objetivo: saldoTotal,
    cobertura_total: coberturaTotal,
    exceso_total: excesoTotal,
    faltante,
    tacos_necesarios: asignaciones.length,
    tacos_disponibles: Number.isFinite(Number(opciones.tacos_disponibles))
      ? Number(opciones.tacos_disponibles)
      : pool.length,
    bloques: bloques.size,
    piezas_por_taco: {
      minimo,
      maximo,
      promedio
    },
    rendimiento_modo: modoPredominante(modos),
    asignaciones,
    lineas: estados.map((e) => ({
      id_linea: e.id_linea,
      id_pedido: e.id_pedido,
      cliente: e.cliente,
      nombre: e.nombre,
      prioridad_score: e.prioridad_score,
      fecha_entrega: e.fecha_entrega,
      dias_atraso: e.dias_atraso,
      saldo_objetivo: e.saldo_objetivo,
      cubierto: e.cubierto,
      faltante: e.faltante,
      exceso: e.exceso,
      tacos: e.tacos
    })),
    tacos_no_usados: tacosNoUsados,
    advertencias,
    truncado: Boolean(opciones.truncado),
    limite_tacos: limite
  };
}

export default calcularPlan;
