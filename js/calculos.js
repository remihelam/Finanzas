// Cálculos sobre lo real (movimientos registrados) comparado con el plan.
import { flujoMes, proyectar, saldosActuales, reparto, arranque, indexarGastos, escenarioActivo, montoFijo } from './proyeccion.js';
import { categoriasVariables, mesConsumo, EXTRA, esFijoRetirado } from './modelo.js';
import { diasEnMes, hoyIso, ymActual, addMonths, nombreMes, dinero, fechaCorta } from './fechas.js';

const suma = (xs) => xs.reduce((a, m) => a + (Number(m.monto) || 0), 0);

// Un gasto fijo que ya quitaste de tu lista sigue mostrándose como gasto fijo (no como "Otros").
class Catalogo extends Map {
  get(id) {
    const v = super.get(id);
    if (v || typeof id !== 'string' || !id.startsWith('f-')) return v;
    return { id, nombre: 'Gasto fijo (ya no está en tu lista)', icono: '🧾', grupo: 'fijo', retirado: true };
  }
}

export function catalogo(config) {
  const cat = new Catalogo();
  for (const c of categoriasVariables(config)) cat.set(c.id, { ...c, grupo: 'variable' });
  for (const f of config.fijos) cat.set(f.id, { id: f.id, nombre: f.nombre, icono: f.icono || '📌', grupo: 'fijo' });
  cat.set(EXTRA, { id: EXTRA, nombre: 'Extraordinario', icono: '⚡', grupo: 'extra' });
  cat.set('i-sueldo', { id: 'i-sueldo', nombre: 'Quincena', icono: '💼', grupo: 'ingreso' });
  for (const b of config.bonos) cat.set(b.id, { id: b.id, nombre: b.nombre, icono: '🎁', grupo: 'ingreso' });
  cat.set('i-extra', { id: 'i-extra', nombre: 'Ingreso extra', icono: '➕', grupo: 'ingreso' });
  return cat;
}

export function cuentasPago(config) {
  return [{ id: 'efectivo', nombre: 'Débito / efectivo', icono: '💵' }, ...config.tarjetas.map((t) => ({ ...t, icono: '💳' }))];
}

export function nombreCuenta(config, id) {
  const c = cuentasPago(config).find((x) => x.id === id);
  return c ? c.nombre : id || '—';
}

// Flujo de un mes: si cae dentro de la proyección, trae su saldo inicial real.
export function flujoDelMes(config, t, proy) {
  if (t > config.ahorro.fechaCorte) {
    const p = proy || proyectar(config);
    const m = p.meses.find((x) => x.t === t);
    if (m) return m;
  }
  return flujoMes(config, t);
}

export function resumenMes(config, movs, t) {
  const idx = indexarGastos(movs);
  const f = flujoMes(config, t, { idx });
  const delMes = movs.filter((m) => m.fecha && (m.tipo === 'gasto' ? mesConsumo(m) === t : m.fecha.startsWith(t)));
  const gastos = delMes.filter((m) => m.tipo === 'gasto');
  const fijoIds = new Set(config.fijos.map((x) => x.id));
  const esFijo = (cat) => fijoIds.has(cat) || esFijoRetirado(config, cat, fijoIds);

  // Un renglón por presupuesto (aunque lo hayas pagado con varias tarjetas).
  const presupuestos = config.presupuestos.map((p) => {
    const items = f.consumo.presupuestos.filter((x) => x.ref === p.id);
    const def = items.find((x) => x.editable) || items[0] || {};
    const monto = def.presupuesto || 0;
    const gastado = def.gastado || 0;
    const porCuenta = items.filter((x) => x.tipoLinea === 'cargado').sort((a, b) => a.fueraDeHabitual - b.fueraDeHabitual || b.real - a.real).map((x) => ({ nombre: x.fueraDeHabitual ? (x.pago === 'tarjeta' ? (config.tarjetas.find((k) => k.id === x.tarjeta) || {}).nombre || 'Tarjeta' : 'Débito') : x.habitual, monto: x.real }));
    return { id: p.id, nombre: p.nombre, pago: p.pago, tarjeta: p.tarjeta, monto, gastado, restante: monto - gastado, porCuenta };
  });

  const porCat = new Map();
  for (const m of gastos.filter((x) => !esFijo(x.categoria))) porCat.set(m.categoria, (porCat.get(m.categoria) || 0) + Number(m.monto));

  // Un renglón por gasto fijo del mes: pagado si ya registraste su pago.
  const fijos = config.fijos
    .map((cf) => {
      const plan = flujoPlanFijo(f, cf.id, config, t);
      const real = suma(gastos.filter((m) => m.categoria === cf.id));
      if (!plan && !real) return null;
      return { id: cf.id, nombre: cf.nombre, icono: cf.icono, dia: cf.dia, pago: cf.pago || 'debito', tarjeta: cf.tarjeta, monto: plan || real, real, pagado: real > 0 };
    })
    .filter(Boolean);
  // Pagos de fijos que ya no están en tu lista: se muestran como fijos ya pagados.
  for (const it of f.consumo.fijos.filter((x) => x.retirado)) {
    const previo = fijos.find((x) => x.id === it.ref);
    if (previo) { previo.monto += it.real; previo.real += it.real; continue; }
    fijos.push({ id: it.ref, nombre: it.nombre, icono: it.icono, dia: it.dia, pago: it.pago, tarjeta: it.tarjeta, monto: it.real, real: it.real, pagado: true, retirado: true });
  }

  let diasRestantes = diasEnMes(t);
  if (t === ymActual()) diasRestantes = diasEnMes(t) - Number(hoyIso().slice(8, 10)) + 1;
  else if (t < ymActual()) diasRestantes = 0;

  return { t, flujo: f, movs: delMes, presupuestos, fijos, porCat, diasRestantes, totalGastos: suma(gastos) };
}

// Monto planeado de un fijo en el mes (aunque en el mes del cierre no cuente para la proyección).
function flujoPlanFijo(f, id, config, t) {
  const it = f.consumo.fijos.find((x) => x.ref === id);
  if (it) return it.plan;
  const cf = config.fijos.find((x) => x.id === id);
  const esc = escenarioActivo(config);
  const aj = ((config.ajustes || {})[t] || {})[id];
  return aj != null ? aj : montoFijo(cf, t, esc);
}

export function saldoTarjeta(config, movs, tarjetaId) {
  const deudas = config.deudas.filter((d) => d.tarjeta === tarjetaId && !d.pagada);
  const compras = suma(movs.filter((m) => m.tipo === 'gasto' && m.cuenta === tarjetaId));
  const pagos = suma(movs.filter((m) => m.tipo === 'pago' && m.cuenta === tarjetaId));
  return { deudas, deudaPlan: suma(deudas), compras, pagos, saldo: Math.max(0, suma(deudas) + compras - pagos) };
}

export function proximaFecha(dia) {
  if (!dia) return null;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const d = new Date(hoy.getFullYear(), hoy.getMonth(), Math.min(dia, 28));
  if (d < hoy) d.setMonth(d.getMonth() + 1);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { iso, dias: Math.round((d - hoy) / 86400000) };
}

export function metasActuales(config) {
  const a = arranque(config);
  return { ...a, ...reparto(a.general, config.metas) };
}

export function registroHoy(movs) {
  const hoy = hoyIso();
  return movs.some((m) => m.fecha === hoy || (m.creado && new Date(m.creado).toISOString().slice(0, 10) === hoy));
}

// Mes cuyo cierre conviene capturar: el anterior durante los primeros 10 días, si no el actual.
export function mesDeCierreSugerido() {
  const t = ymActual();
  const dia = Number(hoyIso().slice(8, 10));
  return dia <= 10 ? addMonths(t, -1) : t;
}

// Pagos de débito y deudas de un mes que aún no se registran como pagados (sugerencia para el cierre).
export function pendientesSugeridos(config, movs, t) {
  const r = resumenMes(config, movs, t);
  const out = r.fijos.filter((x) => x.pago !== 'tarjeta' && !x.pagado && x.monto > 0).map((x) => ({ nombre: `${x.nombre} de ${nombreMes(t, true)}`, monto: Math.round(x.monto) }));
  for (const d of config.deudas.filter((x) => x.mes === t && !x.pagada)) {
    const tj = config.tarjetas.find((x) => x.id === d.tarjeta);
    out.push({ nombre: `${tj ? tj.nombre : 'Tarjeta'}: ${d.concepto}`, monto: d.monto });
  }
  return out;
}

// Mes cuyos pagos de tarjeta conviene mostrar: el actual, o el primero después del cierre.
export function mesDeTarjetas(config) {
  const t = ymActual();
  return t > config.ahorro.fechaCorte ? t : addMonths(config.ahorro.fechaCorte, 1);
}

// Forma de pago sugerida para una categoría: la tarjeta asignada a su presupuesto o gasto fijo.
export function pagoSugerido(config, catId) {
  const p = config.presupuestos.find((x) => x.categorias.some((c) => c.id === catId));
  const f = config.fijos.find((x) => x.id === catId);
  const item = p || f;
  if (!item) return null;
  if (item.pago === 'tarjeta') return item.tarjeta || null;
  return 'efectivo';
}

// Texto de apoyo para un concepto: registrado vs. por gastar, o "registrado" si ya lo pagaste.
export function detalleConsumo(x) {
  if (x.esPresupuesto && x.tipoLinea === 'cargado') {
    const n = (x.compras || []).length;
    return `Ya cargado: ${n} ${n === 1 ? 'compra' : 'compras'}${x.fueraDeHabitual ? ` (lo usual es ${x.habitual})` : ''}`;
  }
  if (x.esPresupuesto && x.tipoLinea === 'porGastar') {
    if (x.cerrado) return x.noGastado ? `Mes cerrado: no gastaste ${dinero(x.noGastado)} (se queda en tu ahorro)` : 'Mes cerrado';
    return `Presupuesto ${dinero(x.presupuesto)} − ya usado ${dinero(x.gastado)}`;
  }
  if (x.esExtra) return 'Gasto extraordinario: no sale de tu ocio';
  if (x.registrado) return 'Pago registrado';
  return null;
}


// Fecha límite de pago de una tarjeta en el mes `t` y en qué estado está.
export function venceInfo(t, dia, falta, total) {
  if (total > 0 && falta <= 0) return { texto: '✓ Pagada', clase: 'ok', orden: 99 };
  if (!dia) return { texto: 'Sin fecha límite', clase: '', orden: 98 };
  const [y, m] = t.split('-').map(Number);
  const ultimo = new Date(y, m, 0).getDate();
  const diaReal = Math.min(dia, ultimo);
  const limite = new Date(y, m - 1, diaReal);
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const dias = Math.round((limite - hoy) / 86400000);
  const fecha = `${diaReal} ${nombreMes(t).split(' ')[0]}`;
  if (dias < 0) return { texto: `Venció el ${fecha}`, clase: 'vencida', orden: dias, dias };
  if (dias === 0) return { texto: 'Vence hoy', clase: 'urgente', orden: 0, dias };
  if (dias <= 7) return { texto: `Vence el ${fecha} · en ${dias} ${dias === 1 ? 'día' : 'días'}`, clase: 'urgente', orden: dias, dias };
  return { texto: `Vence el ${fecha} · en ${dias} días`, clase: '', orden: dias, dias };
}

// Estado de una tarjeta en el mes `t`, tomando en cuenta lo pagado y lo programado.
export function estadoTarjeta(t, g) {
  const base = venceInfo(t, g.dia, g.falta, g.total);
  if (base.clase === 'ok') return { ...base, avisos: [] };
  const [y, m] = t.split('-').map(Number);
  const limite = g.dia ? `${y}-${String(m).padStart(2, '0')}-${String(Math.min(g.dia, new Date(y, m, 0).getDate())).padStart(2, '0')}` : null;
  const hoy = hoyIso();
  // Lo que queda cubierto a tiempo: lo pagado más lo programado hasta la fecha límite.
  const aTiempo = g.pagado + g.programados.filter((p) => !limite || p.fecha <= limite).reduce((a, p) => a + p.monto, 0);
  const necesario = g.minimo ? Math.min(g.minimo, g.total) : g.total;
  const sinIntereses = aTiempo >= necesario - 1;
  const minimoPagado = g.minimo && g.pagado >= g.minimo - 1;
  const avisos = [];
  if (limite && !sinIntereses && g.programados.some((p) => p.fecha > limite)) {
    avisos.push(g.minimo
      ? `Para no generar intereses debes cubrir ${dinero(g.minimo)} antes del ${fechaCorta(limite)}.`
      : `Hay pagos programados después de la fecha límite (${fechaCorta(limite)}): podrías pagar intereses.`);
  }
  const sig = g.programados[0];
  const cuandoTexto = (p) => {
    const dias = Math.round((new Date(p.fecha + 'T00:00:00') - new Date(hoy + 'T00:00:00')) / 86400000);
    return { dias, txt: dias < 0 ? `debió pagarse el ${fechaCorta(p.fecha)}` : dias === 0 ? 'hoy' : `el ${fechaCorta(p.fecha)}` };
  };
  if (minimoPagado && g.falta > 0) {
    // Ya pagó lo necesario para no generar intereses: lo que sigue no es urgente.
    if (sig) {
      const c = cuandoTexto(sig);
      return { texto: `Sin intereses ✓ · resto ${dinero(sig.monto)} ${c.txt}`, clase: c.dias <= 0 ? 'urgente' : 'plan', orden: c.dias, avisos };
    }
    return { texto: `Sin intereses ✓ · falta liquidar ${dinero(g.falta)}`, clase: 'plan', orden: 40, avisos };
  }
  if (sig && g.sinPlan <= 0 && sinIntereses) {
    const c = cuandoTexto(sig);
    return { texto: `Plan completo · siguiente: ${dinero(sig.monto)} ${c.txt}`, clase: c.dias <= 0 ? 'urgente' : 'plan', orden: c.dias, avisos };
  }
  const extra = g.minimo && !minimoPagado ? ` · para no generar intereses: ${dinero(g.minimo)}` : '';
  if (g.programado > 0 && g.sinPlan > 0) return { ...base, texto: `${base.texto}${extra} · falta programar ${dinero(g.sinPlan)}`, avisos };
  return { ...base, texto: base.texto + extra, avisos };
}

export { saldosActuales };
