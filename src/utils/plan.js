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

/**
 * Plan de cobertura para un cliente o un pedido con una o varias medidas.
 *
 * Comparte un pool de tacos entre todas las lineas (un taco se asigna a lo
 * sumo a una linea, aunque sea compatible con varias medidas). La politica es
 * la misma del modo medida: por linea en orden de prioridad, taco suficiente
 * de menor rinde; si no hay, el de mayor rinde; desempate FIFO.
 *
 * El servidor sigue siendo la autoridad: `ordenes.crearLoteGrupo` revalida al
 * confirmar. Este resultado es solo vista previa y seleccion.
 *
 * @param {Array} lineas lineas del alcance con `medida_key`, `densidad_kg_m3` y `saldo_objetivo`
 * @param {Array} gruposDensidad grupos del backend con `densidad_kg_m3` y `tacos[].rinde_por_medida`
 * @param {Object} [opciones]
 * @returns {Object}
 */
export function calcularPlanCliente(lineas, gruposDensidad, opciones = {}) {
  const limite = Math.max(1, Math.min(Number(opciones.limite) || 100, 200));
  const listaLineas = Array.isArray(lineas) ? lineas : [];
  const grupos = Array.isArray(gruposDensidad) ? gruposDensidad : [];

  const pools = new Map();
  grupos.forEach((g) => {
    if (!g) return;
    const dk = String(Math.round(num(g.densidad_kg_m3)));
    if (!pools.has(dk)) pools.set(dk, []);
    const destino = pools.get(dk);
    const tacos = Array.isArray(g.tacos) ? g.tacos : [];
    tacos.forEach((t) => {
      if (!t || typeof t !== 'object') return;
      destino.push({
        raw: { ...t },
        rindes: t.rinde_por_medida && typeof t.rinde_por_medida === 'object'
          ? { ...t.rinde_por_medida }
          : {},
        usado: false
      });
    });
  });
  pools.forEach((arr) => {
    arr.sort((a, b) => compararFifo(a.raw, b.raw));
  });

  const estados = ordenarLineasGrupo(listaLineas).map((linea) => ({
    ...linea,
    medida_key: texto(linea.medida_key),
    saldo_objetivo: Math.max(0, redondear(linea.saldo_objetivo)),
    cubierto: 0,
    faltante: 0,
    exceso: 0,
    tacos: 0
  }));

  const asignaciones = [];
  const rindes = [];
  const modos = {};
  const bloques = new Set();
  let limitAlcanzado = false;
  let huboCompatible = false;

  const r6 = (v) => redondear(v);

  for (const estado of estados) {
    let restante = estado.saldo_objetivo;
    const dk = String(Math.round(num(estado.densidad_kg_m3)));
    const pool = pools.get(dk) || [];
    const medidaKey = estado.medida_key;

    while (restante > EPS) {
      if (asignaciones.length >= limite) {
        limitAlcanzado = true;
        break;
      }

      let elegido = null;
      let rinde = 0;
      let detalle = null;
      let hayMenores = false;
      let mejorMenor = null;
      let rindeMenor = 0;
      let detalleMenor = null;

      for (const wrapper of pool) {
        if (wrapper.usado) continue;
        const info = wrapper.rindes[medidaKey];
        const r = redondear(info && info.rinde);
        if (r <= 0) continue;
        huboCompatible = true;
        if (r >= restante - EPS) {
          if (!elegido || r < rinde - EPS) {
            elegido = wrapper;
            rinde = r;
            detalle = info;
          }
        } else {
          hayMenores = true;
          if (!mejorMenor || r > rindeMenor + EPS) {
            mejorMenor = wrapper;
            rindeMenor = r;
            detalleMenor = info;
          }
        }
      }

      if (!elegido && hayMenores) {
        elegido = mejorMenor;
        rinde = rindeMenor;
        detalle = detalleMenor;
      }
      if (!elegido) break;

      elegido.usado = true;
      const raw = elegido.raw;
      const cubre = redondear(Math.min(rinde, restante));
      const exceso = redondear(rinde - cubre);
      restante = redondear(Math.max(0, restante - cubre));

      estado.cubierto = r6(estado.cubierto + cubre);
      estado.exceso = r6(estado.exceso + exceso);
      estado.tacos += 1;

      const modo = texto(detalle && detalle.modo_sugerido ? detalle.modo_sugerido : 'GEOMETRICO');
      rindes.push(rinde);
      modos[modo] = true;
      bloques.add(texto(raw.id_bloque));

      asignaciones.push({
        ...raw,
        medida_key: medidaKey,
        rinde,
        rinde_detalle: detalle ? { ...detalle } : null,
        cubre,
        exceso,
        acumulado: estado.cubierto,
        id_linea: estado.id_linea,
        id_pedido: estado.id_pedido,
        cliente: estado.cliente,
        prioridad_score: estado.prioridad_score,
        fecha_entrega: estado.fecha_entrega,
        dias_atraso: estado.dias_atraso,
        rendimiento_modo: modo
      });
    }

    estado.faltante = redondear(restante);
  }

  const saldoTotal = r6(estados.reduce((acc, e) => acc + e.saldo_objetivo, 0));
  const coberturaTotal = r6(estados.reduce((acc, e) => acc + e.cubierto, 0));
  const excesoTotal = r6(estados.reduce((acc, e) => acc + e.exceso, 0));
  const faltante = r6(estados.reduce((acc, e) => acc + e.faltante, 0));
  const minimo = rindes.length ? Math.min(...rindes) : 0;
  const maximo = rindes.length ? Math.max(...rindes) : 0;
  const promedio = rindes.length
    ? Math.round((rindes.reduce((acc, n) => acc + n, 0) / rindes.length) * 100) / 100
    : 0;

  const advertencias = [];
  if (saldoTotal > EPS && !huboCompatible) advertencias.push('SIN_TACOS');
  if (faltante > EPS) advertencias.push('FALTANTE');
  if ((limitAlcanzado || opciones.truncado) && faltante > EPS) {
    advertencias.push('LIMITE_ALCANZADO');
  }
  const ultima = asignaciones.length ? asignaciones[asignaciones.length - 1] : null;
  if (ultima && ultima.exceso > 0) advertencias.push('SOBREPRODUCCION_ULTIMO_TACO');

  // Agrupacion por pedido -> medida para el panel de requerimiento.
  const pedidosMap = new Map();
  estados.forEach((e) => {
    const pk = texto(e.id_pedido) || 'SIN_PEDIDO';
    let p = pedidosMap.get(pk);
    if (!p) {
      p = {
        id_pedido: pk,
        cliente: texto(e.cliente),
        lineas: 0,
        saldo_objetivo: 0,
        cubierto: 0,
        faltante: 0,
        exceso: 0,
        tacos: 0,
        _medidas: new Map()
      };
      pedidosMap.set(pk, p);
    }
    p.lineas += 1;
    p.saldo_objetivo += e.saldo_objetivo;
    p.cubierto += e.cubierto;
    p.faltante += e.faltante;
    p.exceso += e.exceso;
    p.tacos += e.tacos;

    const mk = e.medida_key;
    let m = p._medidas.get(mk);
    if (!m) {
      m = {
        medida_key: mk,
        largo_m: e.largo_m,
        ancho_m: e.ancho_m,
        espesor_m: e.espesor_m,
        densidad_kg_m3: e.densidad_kg_m3,
        tipo_pieza: texto(e.tipo_pieza),
        piezas_faltantes: 0,
        cubierto: 0,
        faltante: 0,
        exceso: 0,
        tacos_necesarios: 0,
        _tacos: []
      };
      p._medidas.set(mk, m);
    }
    m.piezas_faltantes += e.saldo_objetivo;
    m.cubierto += e.cubierto;
    m.faltante += e.faltante;
    m.exceso += e.exceso;
    m.tacos_necesarios += e.tacos;
  });

  asignaciones.forEach((a) => {
    const pk = texto(a.id_pedido) || 'SIN_PEDIDO';
    const p = pedidosMap.get(pk);
    if (!p) return;
    const m = p._medidas.get(texto(a.medida_key));
    if (!m) return;
    m._tacos.push({
      id_taco: a.id_taco,
      codigo: a.codigo,
      id_bloque: a.id_bloque,
      codigo_lote: a.codigo_lote,
      fecha_ingreso: a.fecha_ingreso,
      secuencia: a.secuencia,
      rinde: a.rinde,
      cubre: a.cubre,
      exceso: a.exceso
    });
  });

  const pedidos = Array.from(pedidosMap.values()).map((p) => ({
    id_pedido: p.id_pedido,
    cliente: p.cliente,
    lineas: p.lineas,
    saldo_objetivo: r6(p.saldo_objetivo),
    cubierto: r6(p.cubierto),
    faltante: r6(p.faltante),
    exceso: r6(p.exceso),
    tacos: p.tacos,
    medidas: Array.from(p._medidas.values()).map((m) => ({
      medida_key: m.medida_key,
      largo_m: m.largo_m,
      ancho_m: m.ancho_m,
      espesor_m: m.espesor_m,
      densidad_kg_m3: m.densidad_kg_m3,
      tipo_pieza: m.tipo_pieza,
      piezas_faltantes: r6(m.piezas_faltantes),
      cubierto: r6(m.cubierto),
      faltante: r6(m.faltante),
      exceso: r6(m.exceso),
      tacos_necesarios: m.tacos_necesarios,
      tacos: m._tacos
    }))
  }));

  const tacosNoUsados = [];
  pools.forEach((arr) => {
    arr.forEach((w) => {
      if (!w.usado) tacosNoUsados.push(w.raw.id_taco);
    });
  });
  const totalPool = tacosNoUsados.length + asignaciones.length;

  return {
    saldo_objetivo: saldoTotal,
    cobertura_total: coberturaTotal,
    exceso_total: excesoTotal,
    faltante,
    tacos_necesarios: asignaciones.length,
    tacos_disponibles: Number.isFinite(Number(opciones.tacos_disponibles))
      ? Number(opciones.tacos_disponibles)
      : totalPool,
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
      medida_key: e.medida_key,
      largo_m: e.largo_m,
      ancho_m: e.ancho_m,
      espesor_m: e.espesor_m,
      densidad_kg_m3: e.densidad_kg_m3,
      tipo_pieza: e.tipo_pieza,
      prioridad_score: e.prioridad_score,
      fecha_entrega: e.fecha_entrega,
      dias_atraso: e.dias_atraso,
      saldo_objetivo: e.saldo_objetivo,
      cubierto: e.cubierto,
      faltante: e.faltante,
      exceso: e.exceso,
      tacos: e.tacos
    })),
    pedidos,
    tacos_no_usados: tacosNoUsados,
    advertencias,
    truncado: Boolean(opciones.truncado),
    limite_tacos: limite
  };
}

export default calcularPlan;
