// Motor de proyección en FLUJO DE EFECTIVO, con tarjetas a mes vencido:
// lo que consumes con tarjeta en un mes sale de tu cuenta al mes siguiente.
// Es puro (no toca pantalla ni almacenamiento) para poder probarlo aparte.
import { addMonths, parseYm, vecesMes, rangoMeses, ymActual } from './fechas.js';
import { mesConsumo, EXTRA, esFijoRetirado, nombreFijoRetirado } from './modelo.js';

export function escenarioActivo(config) {
  return config.escenarios[config.escenario] || config.escenarios.base;
}

const pct = (x) => (x || 0) / 100;
const suma = (xs) => xs.reduce((a, x) => a + (x.monto || 0), 0);

export function sueldoPlan(config, esc, t) {
  const s = config.sueldo;
  if (t < s.base) return s.neto;
  return s.neto * Math.pow(1 + pct(esc.aumento), vecesMes(s.base, t, s.mesAumento || 1));
}

function bonosPlan(config, esc, t) {
  const { y, m } = parseYm(t);
  const out = [];
  for (const b of config.bonos) {
    if (b.mes !== m) continue;
    if (b.desde && t < b.desde) continue;
    if (b.hasta && t > b.hasta) continue;
    if (!b.seguro && !config.incluirInciertos) continue;
    let monto;
    if (b.montosPorAnio && b.montosPorAnio[y] != null) monto = b.montosPorAnio[y];
    else if (b.dias) monto = (sueldoPlan(config, esc, t) / 30) * b.dias;
    else monto = b.monto * (b.crece ? Math.pow(1 + pct(esc.aumento), Math.max(0, y - b.anioBase)) : 1);
    out.push({ id: b.id, nombre: b.nombre, plan: monto, seguro: b.seguro });
  }
  return out;
}

export function montoFijo(f, t, esc) {
  if (f.desde && t < f.desde) return 0;
  if (f.hasta && t > f.hasta) return 0;
  const { m } = parseYm(t);
  if (f.frecuencia === 'anual' && f.mes !== m) return 0;
  if (f.overrides && f.overrides[t] != null) return f.overrides[t];
  const a = f.ajuste || { tipo: 'ninguno' };
  const base = f.base || t;
  switch (a.tipo) {
    case 'escalon':
      return f.monto + (a.valor || 0) * vecesMes(base, t, a.mes || 1);
    case 'porcentaje':
      return f.monto * Math.pow(1 + pct(a.valor), vecesMes(base, t, a.mes || 1));
    case 'inflacion':
      return f.monto * Math.pow(1 + pct(esc.inflacion), vecesMes(base, t, 1));
    case 'colegiatura':
      return f.monto * Math.pow(1 + pct(esc.doctorado), vecesMes(base, t, a.mes || 1));
    default:
      return f.monto;
  }
}

// Monto del presupuesto en `t`: el último "cambio programado" vigente (o el monto base),
// ajustado con la inflación cada enero si así se configuró.
export function presupuestoPlan(p, t, esc) {
  let monto = p.monto;
  let base = p.base;
  for (const c of (p.cambios || []).slice().sort((a, b) => (a.desde < b.desde ? -1 : 1))) {
    if (c.desde <= t) {
      monto = c.monto;
      base = c.desde;
    }
  }
  if (!p.crece || !base || t < base) return monto;
  return monto * Math.pow(1 + pct(esc.inflacion), vecesMes(base, t, 1));
}

// ---- Movimientos registrados ----
// La app indica de dónde salen los movimientos; en pruebas no hay ninguno.
let proveedorMovs = () => [];
export function usarMovimientos(fn) {
  proveedorMovs = fn;
}
// Gastos registrados agrupados por mes de consumo ('AAAA-MM' → lista).
export function indexarGastos(movs) {
  const idx = new Map();
  for (const m of movs || []) {
    if (m.tipo !== 'gasto' || !m.fecha || m.deleted) continue;
    const t = mesConsumo(m);
    if (!idx.has(t)) idx.set(t, []);
    idx.get(t).push(m);
  }
  return idx;
}
const idxPorDefecto = () => indexarGastos(proveedorMovs());

// Pagos a tarjetas registrados. `mesPago` es el mes cuyo pago cubren (p. ej. pagar en noviembre lo de diciembre).
export function pagosDeTarjeta(movs) {
  return (movs || [])
    .filter((m) => m.tipo === 'pago' && !m.deleted && !m.programado && m.fecha && m.cuenta)
    .map((m) => ({ ...m, monto: Number(m.monto) || 0, mesPago: m.mesPago || m.fecha.slice(0, 7), mesFecha: m.fecha.slice(0, 7) }));
}
const pagosPorDefecto = () => pagosDeTarjeta(proveedorMovs());

// Pagos que planeas hacer (con fecha) y aún no confirmas. No cuentan como pagados.
export function pagosProgramados(movs) {
  return (movs || [])
    .filter((m) => m.tipo === 'pago' && !m.deleted && m.programado && m.fecha && m.cuenta)
    .map((m) => ({ ...m, monto: Number(m.monto) || 0, mesPago: m.mesPago || m.fecha.slice(0, 7) }))
    .sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
}
const programadosPorDefecto = () => pagosProgramados(proveedorMovs());

// Ingresos registrados. `mesIngreso` es el mes al que corresponden (p. ej. la quincena de diciembre que llegó en noviembre).
// Sueldo y bonos ya están en el plan: registrarlos marca qué parte ya llegó. Los "extra" se suman aparte.
export function ingresosRegistrados(movs) {
  return (movs || [])
    .filter((m) => m.tipo === 'ingreso' && !m.deleted && m.fecha)
    .map((m) => ({ ...m, monto: Number(m.monto) || 0, mesIngreso: m.mesIngreso || m.fecha.slice(0, 7), mesFecha: m.fecha.slice(0, 7), extra: !m.categoria || m.categoria === 'i-extra' }));
}
const ingresosPorDefecto = () => ingresosRegistrados(proveedorMovs());

// Mes en curso (se puede fijar en pruebas). Un mes anterior a este ya terminó.
let mesEnCurso = () => ymActual();
export function usarMesActual(fn) {
  mesEnCurso = fn;
}

// Lo que consumes en el mes `t`, separado por cómo se paga.
// Lo registrado manda: cada gasto cuenta en la cuenta o tarjeta con que lo pagaste.
// Presupuestos: lo registrado + lo que falta por gastar (si te pasas, cuenta lo real).
// Fijos: si registraste el pago, cuenta el monto real; si no, el planeado.
// `esCorte`: en el mes del cierre los fijos planeados ya están en tus saldos o en las deudas del mes siguiente.
function consumoMes(config, esc, t, idx, esCorte = false) {
  idx = idx || idxPorDefecto();
  const aj = (config.ajustes || {})[t] || {};
  const val = (id, plan) => (aj[id] != null ? aj[id] : plan);
  const gastos = idx.get(t) || [];
  const tarjetaDe = (cuenta) => (cuenta && config.tarjetas.some((k) => k.id === cuenta) ? cuenta : null);
  const nombreDe = (cuenta) => {
    const k = config.tarjetas.find((x) => x.id === cuenta);
    return k ? k.nombre : 'débito';
  };
  const porCuenta = (lista) => {
    const m = new Map();
    for (const g of lista) {
      const k = tarjetaDe(g.cuenta) || 'efectivo';
      m.set(k, (m.get(k) || 0) + (Number(g.monto) || 0));
    }
    return m;
  };
  const pagoDe = (k) => (k === 'efectivo' ? { pago: 'debito', tarjeta: null } : { pago: 'tarjeta', tarjeta: k === '__tarjeta' ? null : k });

  const fijos = [];
  for (const f of config.fijos) {
    const plan = montoFijo(f, t, esc);
    const montoPlan = val(f.id, plan);
    const ajustado = aj[f.id] != null;
    const base = { ref: f.id, nombre: f.nombre, icono: f.icono, dia: f.dia, plan: montoPlan, planBase: plan, ajustado };
    const reales = gastos.filter((g) => g.categoria === f.id);
    if (reales.length) {
      for (const [k, monto] of porCuenta(reales)) {
        const compras = reales.filter((g) => (tarjetaDe(g.cuenta) || 'efectivo') === k).map((g) => ({ id: g.id, fecha: g.fecha, categoria: g.categoria, monto: Number(g.monto) || 0, nota: g.nota, pagoMes: g.pagoMes, creado: g.creado || 0 }));
        fijos.push({ ...base, id: f.id + '@' + k, ...pagoDe(k), monto, real: monto, registrado: true, editable: false, compras });
      }
    } else if (!esCorte && (plan > 0 || ajustado)) {
      fijos.push({ ...base, id: f.id, pago: f.pago || 'debito', tarjeta: f.pago === 'tarjeta' ? f.tarjeta || null : null, monto: montoPlan, editable: true });
    }
  }

  // Pagos de un gasto fijo que ya no está en tu lista (lo quitaste, o se perdió al sincronizar):
  // siguen siendo gasto fijo y cuentan en la tarjeta con que se pagaron, nunca en tu ocio.
  const fijoIds = new Set(config.fijos.map((f) => f.id));
  const retirados = gastos.filter((g) => esFijoRetirado(config, g.categoria, fijoIds));
  for (const cat of new Set(retirados.map((g) => g.categoria))) {
    const reales = retirados.filter((g) => g.categoria === cat);
    for (const [k, monto] of porCuenta(reales)) {
      const deCuenta = reales.filter((g) => (tarjetaDe(g.cuenta) || 'efectivo') === k);
      const compras = deCuenta.map((g) => ({ id: g.id, fecha: g.fecha, categoria: g.categoria, monto: Number(g.monto) || 0, nota: g.nota, pagoMes: g.pagoMes, creado: g.creado || 0 }));
      fijos.push({
        ref: cat, id: cat + '@' + k, nombre: nombreFijoRetirado(deCuenta[0]), icono: '🧾', dia: Number((deCuenta[0].fecha || '').slice(8, 10)) || null,
        plan: monto, planBase: monto, ajustado: false, retirado: true,
        ...pagoDe(k), monto, real: monto, registrado: true, editable: false, compras,
      });
    }
  }

  // Gastos extraordinarios: un renglón por compra, en la cuenta o tarjeta con que la pagaste.
  const extras = gastos.filter((g) => g.categoria === EXTRA).map((g) => {
    const monto = Number(g.monto) || 0;
    return {
      ref: EXTRA, id: EXTRA + '@' + g.id, nombre: g.nota || 'Gasto extraordinario', icono: '⚡', esExtra: true,
      ...pagoDe(tarjetaDe(g.cuenta) || 'efectivo'), monto, real: monto, plan: monto, registrado: true, editable: false,
      compras: [{ id: g.id, fecha: g.fecha, categoria: g.categoria, monto, nota: g.nota, pagoMes: g.pagoMes, creado: g.creado || 0 }],
    };
  });

  const deCategoria = new Map();
  for (const p of config.presupuestos) for (const c of p.categorias) deCategoria.set(c.id, p.id);
  const huerfanos = gastos.filter((g) => g.categoria !== EXTRA && !fijoIds.has(g.categoria) && !esFijoRetirado(config, g.categoria, fijoIds) && !deCategoria.has(g.categoria));
  const presupuestos = config.presupuestos.map((p, n) => {
    const planP = presupuestoPlan(p, t, esc);
    const montoP = val(p.id, planP);
    const reales = gastos.filter((g) => deCategoria.get(g.categoria) === p.id || (n === 0 && huerfanos.includes(g)));
    const gastado = reales.reduce((a, g) => a + (Number(g.monto) || 0), 0);
    // Cuando el mes ya terminó, lo que no gastaste no se cobra: cuenta solo lo registrado.
    const cerrado = t < mesEnCurso();
    const porGastar = cerrado ? 0 : Math.max(0, montoP - gastado);
    const def = p.pago === 'tarjeta' ? p.tarjeta || '__tarjeta' : 'efectivo';
    const cuentas = porCuenta(reales);
    if (!cuentas.has(def)) cuentas.set(def, 0);
    const llave = (g) => tarjetaDe(g.cuenta) || 'efectivo';
    const compras = (k) => reales.filter((g) => llave(g) === k).map((g) => ({ id: g.id, fecha: g.fecha, categoria: g.categoria, monto: Number(g.monto) || 0, nota: g.nota, pagoMes: g.pagoMes, creado: g.creado || 0 }));
    const habitual = def === 'efectivo' ? 'débito' : nombreDe(def);
    // Lo que de este presupuesto pagaste con otra cuenta o tarjeta (para mostrarlo en la habitual).
    const otras = [...cuentas.entries()].filter(([k, real]) => k !== def && real > 0).map(([k, real]) => ({ cuenta: k, nombre: nombreDe(k), monto: real }));
    // Dos tipos de renglón: "ya cargado" (lo registrado, por cuenta o tarjeta) y "por gastar"
    // (lo que aún queda del presupuesto, que se aparta en la tarjeta habitual).
    const comun = { ref: p.id, esPresupuesto: true, icono: p.icono, presupuestoNombre: p.nombre, habitual, plan: montoP, planBase: planP, presupuesto: montoP, gastado, cerrado };
    const items = [...cuentas.entries()]
      .filter(([, real]) => real > 0)
      .map(([k, real]) => ({
        ...comun, ...pagoDe(k),
        id: p.id + '@' + k, tipoLinea: 'cargado', nombre: `${p.nombre} · ya cargado`, fueraDeHabitual: k !== def,
        real, porGastar: 0, monto: real, editable: false, compras: compras(k), otras: [],
      }));
    items.push({
      ...comun, ...pagoDe(def),
      id: p.id, tipoLinea: 'porGastar', nombre: `${p.nombre} · por gastar`, fueraDeHabitual: false,
      real: 0, porGastar, monto: porGastar, editable: true, ajustado: aj[p.id] != null, compras: [], otras,
      noGastado: cerrado ? Math.max(0, montoP - gastado) : 0,
    });
    return items;
  }).flat();

  const todos = [...fijos, ...extras, ...presupuestos];
  return {
    fijos,
    extras,
    presupuestos,
    debito: todos.filter((x) => x.pago !== 'tarjeta'),
    tarjeta: todos.filter((x) => x.pago === 'tarjeta' && x.monto > 0),
  };
}

// Agrupa lo que se paga de tarjetas en un mes, tarjeta por tarjeta.
function agruparPorTarjeta(config, deudas, previo, pagos = [], programados = [], mesGrupos = null) {
  const grupos = new Map();
  const reserva = []; // ocio que aún no gastas: no se carga a ninguna tarjeta hasta que lo gastes
  const grupo = (id) => {
    if (!grupos.has(id)) {
      const tj = config.tarjetas.find((x) => x.id === id);
      grupos.set(id, { id, nombre: tj ? tj.nombre : 'Sin tarjeta asignada', dia: tj ? tj.pago : null, deudas: [], consumo: [], pagos: [], programados: [], total: 0, pagado: 0, programado: 0 });
    }
    return grupos.get(id);
  };
  for (const d of deudas) {
    const g = grupo(d.tarjeta || null);
    g.deudas.push(d);
    g.total += d.monto;
  }
  for (const c of previo) {
    if (!c.monto) continue;
    if (c.tipoLinea === 'porGastar') {
      reserva.push(c);
      continue;
    }
    const g = grupo(c.tarjeta || null);
    g.consumo.push(c);
    g.total += c.monto;
  }
  // Saldo real anotado: reemplaza deudas y cargos previos; solo se suman las compras registradas después.
  const anclas = (config.saldosReales || {})[mesGrupos] || {};
  for (const [id, a] of Object.entries(anclas)) {
    if (!a || a.monto == null) continue;
    const g = grupo(id);
    const despues = g.consumo
      .map((c) => {
        const compras = (c.compras || []).filter((k) => (k.creado || 0) > a.al);
        return { ...c, compras, real: compras.reduce((s, k) => s + k.monto, 0), monto: compras.reduce((s, k) => s + k.monto, 0) };
      })
      .filter((c) => c.monto > 0);
    g.anclado = a;
    g.deudasAntes = g.deudas;
    g.deudas = [];
    g.consumo = despues;
    g.total = a.monto + despues.reduce((s, c) => s + c.monto, 0);
  }
  for (const p of pagos) {
    const g = grupo(p.cuenta);
    g.pagos.push(p);
    g.pagado += p.monto;
  }
  for (const p of programados) {
    if (!grupos.has(p.cuenta)) continue;
    const g = grupos.get(p.cuenta);
    g.programados.push(p);
    g.programado += p.monto;
  }
  const minimos = ((config.pagosMinimos || {})[mesGrupos] || {});
  for (const g of grupos.values()) {
    // Pago para no generar intereses (si lo anotaste). Si es igual o mayor que el total, no aplica:
    // con pagar el total ya no generas intereses.
    g.minimoAnotado = minimos[g.id] || null;
    g.minimo = g.minimoAnotado && g.minimoAnotado < g.total ? g.minimoAnotado : null;
    g.falta = Math.max(0, g.total - g.pagado);
    g.sinPlan = Math.max(0, g.falta - g.programado); // lo que aún no tiene fecha de pago
  }
  return { grupos: [...grupos.values()].sort((a, b) => (a.dia || 99) - (b.dia || 99)), reserva };
}

// Flujo completo de un mes.
// `previo`: lo consumido con tarjeta el mes anterior (se paga este mes), como lista de conceptos.
export function flujoMes(config, t, { esc, previo, idx, pagos, cobros, programados } = {}) {
  esc = esc || escenarioActivo(config);
  idx = idx || idxPorDefecto();
  pagos = pagos || pagosPorDefecto();
  cobros = cobros || ingresosPorDefecto();
  programados = programados || programadosPorDefecto();
  const aj = (config.ajustes || {})[t] || {};
  const val = (id, plan) => (aj[id] != null ? aj[id] : plan);

  const sPlan = sueldoPlan(config, esc, t);
  const sueldo = { id: 'sueldo', nombre: 'Sueldo', icono: '💼', plan: sPlan, monto: val('sueldo', sPlan), ajustado: aj.sueldo != null };
  const bonos = bonosPlan(config, esc, t).map((b) => ({ ...b, icono: '🎁', monto: val(b.id, b.plan), ajustado: aj[b.id] != null }));
  const ingresos = sueldo.monto + suma(bonos);
  // Lo que ya llegó de este mes antes de que empezara (ya está en tus cuentas), adelantos cobrados
  // este mes de meses siguientes, e ingresos extra.
  const recibidos = cobros.filter((c) => !c.extra && c.mesIngreso === t);
  const recibidoAntes = suma(recibidos.filter((c) => c.mesFecha < t));
  const cobradoAdelantado = suma(cobros.filter((c) => !c.extra && c.mesFecha === t && c.mesIngreso > t && t > config.ahorro.fechaCorte));
  const extras = suma(cobros.filter((c) => c.extra && c.mesFecha === t && t > config.ahorro.fechaCorte));
  const entra = ingresos - recibidoAntes + cobradoAdelantado + extras;

  const consumo = consumoMes(config, esc, t, idx, t <= config.ahorro.fechaCorte);
  if (previo == null) {
    const ant = addMonths(t, -1);
    previo = consumoMes(config, esc, ant, idx, ant <= config.ahorro.fechaCorte).tarjeta;
  }
  const consumoPrevio = suma(previo);
  const deudas = config.deudas.filter((d) => d.mes === t);
  // Pagos registrados que cubren el pago de este mes, y adelantos hechos este mes para meses siguientes.
  const pagosDelMes = pagos.filter((p) => p.mesPago === t);
  const pagadoAntes = suma(pagosDelMes.filter((p) => p.mesFecha < t));
  const adelantos = suma(pagos.filter((p) => p.mesFecha === t && p.mesPago > t && t > config.ahorro.fechaCorte));
  const { grupos: porTarjeta, reserva } = agruparPorTarjeta(config, deudas, previo, pagosDelMes, programados.filter((p) => p.mesPago === t), t);
  const reservaOcio = suma(reserva);
  const tPlan = porTarjeta.reduce((a, g) => a + g.total, 0) + reservaOcio;
  const monto = val('tarjetas', tPlan);
  const pagado = suma(pagosDelMes);
  const tarjetas = {
    id: 'tarjetas', nombre: 'Pago de tarjetas', plan: tPlan, monto, ajustado: aj.tarjetas != null, deudas, consumoPrevio, previo, porTarjeta,
    reservaOcio, reserva, faltaTarjetas: porTarjeta.reduce((a, g) => a + g.falta, 0),
    pagado, falta: Math.max(0, monto - pagado), pagadoAntes, adelantos,
    // Lo que sale de tu cuenta este mes por tarjetas: lo que se debe, menos lo que ya pagaste antes, más lo que adelantas para después.
    salida: monto - pagadoAntes + adelantos,
  };

  const rPlan = sueldo.monto * pct(config.ahorro.retiroPct);
  const retiro = { id: 'retiro', nombre: 'Apartar para retiro', icono: '🧓', plan: rPlan, monto: val('retiro', rPlan), ajustado: aj.retiro != null };

  const salidasDebito = suma(consumo.debito);
  const flujo = entra - salidasDebito - tarjetas.salida - retiro.monto;
  return {
    t, sueldo, bonos, ingresos, entra, recibidos, recibido: suma(recibidos), recibidoAntes, cobradoAdelantado, extras,
    consumo, salidasDebito, tarjetas, retiro,
    consumoTarjeta: suma(consumo.tarjeta), // se paga el mes siguiente
    totBonos: suma(bonos),
    queda: entra - salidasDebito - tarjetas.salida, // antes de retiro y rendimientos
    flujo,
  };
}

export function saldosActuales(config) {
  let general = 0;
  let retiro = 0;
  for (const c of config.ahorro.cuentas) {
    if (c.destino === 'retiro') retiro += c.saldo || 0;
    else general += c.saldo || 0;
  }
  return { general, retiro };
}

// Dinero con el que arranca el mes siguiente al corte: cuentas − lo que aún falta pagar ese mes.
export function arranque(config) {
  const s = saldosActuales(config);
  const pendientes = (config.ahorro.pendientes || []).reduce((a, p) => a + (p.monto || 0), 0);
  return { ...s, pendientes, general: s.general - pendientes, enCuentas: s.general };
}

// Dinero que tienes hoy en tus cuentas (sin retiro): lo que capturaste al cierre (o el saldo real
// que anotaste después) más lo que entró y menos lo que salió desde entonces: pagos de tarjeta
// hechos y gastos con débito/efectivo. Los pagos programados no cuentan hasta que los confirmas.
export function efectivoHoy(config, movs) {
  const cierreEn = config.ahorro.cierreEn || 0;
  const cuentas = saldosActuales(config).general;
  const ancla = config.efectivoReal && config.efectivoReal.al > cierreEn ? config.efectivoReal : null;
  const esTarjeta = (c) => config.tarjetas.some((k) => k.id === c);
  const vivos = (movs || []).filter((m) => !m.deleted && m.fecha && !(m.tipo === 'pago' && m.programado));
  const efecto = (m) => {
    const n = Number(m.monto) || 0;
    if (m.tipo === 'ingreso') return n;
    if (m.tipo === 'pago') return -n;
    if (m.tipo === 'gasto' && !esTarjeta(m.cuenta)) return -n;
    return 0;
  };
  // Un pago programado cuenta desde que confirmas que lo hiciste.
  const cuando = (m) => m.confirmadoEn || m.creado || 0;
  const entre = (desde, hasta) => vivos.filter((m) => cuando(m) > desde && cuando(m) <= hasta);
  const desde = ancla ? ancla.al : cierreEn;
  const base = ancla ? ancla.monto : cuentas;
  const despues = entre(desde, Infinity);
  const entradas = despues.filter((m) => efecto(m) > 0).reduce((a, m) => a + efecto(m), 0);
  const salidas = -despues.filter((m) => efecto(m) < 0).reduce((a, m) => a + efecto(m), 0);
  // Diferencia entre el saldo real que anotaste y lo que la app calculaba en ese momento (para la proyección).
  const calculadoAlAnclar = ancla ? cuentas + entre(cierreEn, ancla.al).reduce((a, m) => a + efecto(m), 0) : null;
  return { monto: base + entradas - salidas, base, entradas, salidas, ancla, diferencia: ancla ? ancla.monto - calculadoAlAnclar : 0, desde };
}

export function reparto(general, metas) {
  const fondo = Math.min(Math.max(general, 0), metas.fondo);
  const enganche = Math.max(0, general - metas.fondo);
  return { fondo, enganche };
}

export function proyectar(config, escOverride, movs) {
  const esc = escOverride || escenarioActivo(config);
  const idx = movs ? indexarGastos(movs) : idxPorDefecto();
  const pagos = movs ? pagosDeTarjeta(movs) : pagosPorDefecto();
  const cobros = movs ? ingresosRegistrados(movs) : ingresosPorDefecto();
  const programados = movs ? pagosProgramados(movs) : programadosPorDefecto();
  const inicio = addMonths(config.ahorro.fechaCorte, 1);
  const r = Math.pow(1 + pct(esc.rendimiento), 1 / 12) - 1;
  // Pagos hechos (con fecha hasta el mes del cierre) después de capturar tus saldos: ese dinero ya salió.
  const cierreEn = config.ahorro.cierreEn || 0;
  const pagosTrasCierre = suma(pagos.filter((p) => p.mesFecha <= config.ahorro.fechaCorte && (p.creado || 0) > cierreEn));
  const a = { ...arranque(config) };
  // Ingresos que llegaron (con fecha hasta el mes del cierre) después de capturar tus saldos.
  const cobrosTrasCierre = suma(cobros.filter((c) => c.mesFecha <= config.ahorro.fechaCorte && (c.creado || 0) > cierreEn));
  // Gastos con débito/efectivo del mes del cierre registrados después de capturar tus saldos.
  const fuenteMovs = movs || proveedorMovs();
  const esTarjeta = (c) => config.tarjetas.some((k) => k.id === c);
  const efectivoTrasCierre = suma((fuenteMovs || []).filter((m) => m.tipo === 'gasto' && !m.deleted && m.fecha && !esTarjeta(m.cuenta) && m.fecha.slice(0, 7) <= config.ahorro.fechaCorte && (m.creado || 0) > cierreEn).map((m) => ({ monto: Number(m.monto) || 0 })));
  a.pagosTrasCierre = pagosTrasCierre;
  a.cobrosTrasCierre = cobrosTrasCierre;
  a.efectivoTrasCierre = efectivoTrasCierre;
  a.general += cobrosTrasCierre - pagosTrasCierre - efectivoTrasCierre;
  // Si anotaste cuánto tienes de verdad, la proyección arranca corregida por la diferencia.
  a.ajusteReal = efectivoHoy(config, fuenteMovs).diferencia;
  a.general += a.ajusteReal;
  let general = a.general;
  let retiro = a.retiro;
  const porPagar = config.ahorro.tarjetasPorPagar || 0;
  // Lo cargado a tarjetas en el mes del cierre se paga el primer mes proyectado.
  let previo = consumoMes(config, esc, config.ahorro.fechaCorte, idx, true).tarjeta;
  if (porPagar) previo = [...previo, { id: 'cierre', nombre: 'Otros cargos del mes de cierre', tarjeta: null, monto: porPagar }];
  const meses = [];
  const hitos = { fondo: null, enganche: null, minimo: { t: null, saldo: Infinity }, negativos: [] };
  const metaTotal = config.metas.fondo + config.metas.enganche;
  if (general >= config.metas.fondo) hitos.fondo = config.ahorro.fechaCorte;
  if (general >= metaTotal) hitos.enganche = config.ahorro.fechaCorte;

  for (const t of rangoMeses(inicio, config.horizonte)) {
    const f = flujoMes(config, t, { esc, previo, idx, pagos, cobros, programados });
    const saldoInicial = general;
    const rendGeneral = general > 0 ? general * r : 0;
    const rendRetiro = retiro > 0 ? retiro * r : 0;
    general = general + rendGeneral + f.flujo;
    retiro = retiro + rendRetiro + f.retiro.monto;
    previo = f.consumo.tarjeta;
    meses.push({ ...f, saldoInicial, rendimiento: rendGeneral, rendRetiro, general, retiroSaldo: retiro, ...reparto(general, config.metas) });
    if (!hitos.fondo && general >= config.metas.fondo) hitos.fondo = t;
    if (!hitos.enganche && general >= metaTotal) hitos.enganche = t;
    if (general < hitos.minimo.saldo) hitos.minimo = { t, saldo: general };
    if (general < 0) hitos.negativos.push(t);
  }
  return { esc, inicio, meses, hitos, arranque: a };
}

export function resumenAnual(meses) {
  const porAnio = new Map();
  for (const m of meses) {
    const y = m.t.slice(0, 4);
    const a = porAnio.get(y) || { anio: y, ingresos: 0, salidas: 0, retiro: 0, flujo: 0, rendimiento: 0, general: 0, retiroSaldo: 0 };
    a.ingresos += m.entra;
    a.salidas += m.salidasDebito + m.tarjetas.salida;
    a.retiro += m.retiro.monto;
    a.flujo += m.flujo;
    a.rendimiento += m.rendimiento;
    a.general = m.general;
    a.retiroSaldo = m.retiroSaldo;
    porAnio.set(y, a);
  }
  return [...porAnio.values()];
}
