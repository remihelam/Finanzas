// Cálculos sobre lo real (movimientos registrados) comparado con el plan.
import { flujoMes, saldosActuales, indexarGastos, escenarioActivo, montoFijo } from './proyeccion.js';
import { categoriasVariables, mesConsumo, EXTRA, esFijoRetirado } from './modelo.js';
import { diasEnMes, hoyIso, ymActual, addMonths, nombreMes, dinero, fechaDia, fechaLimite, diasEntre } from './fechas.js';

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

export function registroHoy(movs) {
  const hoy = hoyIso();
  return movs.some((m) => m.fecha === hoy || (m.creado && new Date(m.creado).toISOString().slice(0, 10) === hoy));
}

// Mes cuyo cierre conviene capturar: el anterior si sigue abierto o si apenas van 10 días del mes; si no, el actual.
export function mesDeCierreSugerido(config) {
  const t = ymActual();
  const anterior = addMonths(t, -1);
  const dia = Number(hoyIso().slice(8, 10));
  return config.ahorro.fechaCorte < anterior || dia <= 10 ? anterior : t;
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

// Cómo va el pago de una tarjeta en el mes `t`, tomando en cuenta lo pagado y lo programado.
// clase: 'ok' pagada, 'vencida', 'urgente' (una semana o menos), 'plan' (cubierta con lo programado) o ''.
export function estadoTarjeta(t, g) {
  if (g.total > 0 && g.falta <= 0) return { texto: 'Pagada', clase: 'ok', orden: 99, avisos: [] };
  const hoy = hoyIso();
  const limite = fechaLimite(t, g.dia);
  const dias = limite ? diasEntre(hoy, limite) : null;
  const base = !limite ? { texto: 'Sin fecha límite', clase: '', orden: 98 }
    : { dias, orden: dias, clase: dias < 0 ? 'vencida' : dias <= 7 ? 'urgente' : '', texto: dias < 0 ? `Venció hace ${-dias} ${dias === -1 ? 'día' : 'días'}` : dias === 0 ? 'Vence hoy' : dias === 1 ? 'Vence mañana' : `Vence en ${dias} días` };
  // Lo que queda cubierto a tiempo: lo pagado más lo programado hasta la fecha límite.
  const aTiempo = g.pagado + g.programados.filter((p) => !limite || p.fecha <= limite).reduce((a, p) => a + p.monto, 0);
  const necesario = g.minimo ? Math.min(g.minimo, g.total) : g.total;
  const sinIntereses = aTiempo >= necesario - 1;
  const minimoPagado = g.minimo && g.pagado >= g.minimo - 1;
  const avisos = [];
  if (limite && !sinIntereses && g.programados.some((p) => p.fecha > limite)) {
    avisos.push(g.minimo
      ? `Para no generar intereses cubre ${dinero(g.minimo)} a más tardar el ${fechaDia(limite)}.`
      : `Tienes un pago programado después del ${fechaDia(limite)}, tu fecha límite. Podrías pagar intereses.`);
  }
  const sig = g.programados[0];
  const dSig = sig ? diasEntre(hoy, sig.fecha) : null;
  if (minimoPagado && g.falta > 0) {
    // Ya pagó lo necesario para no generar intereses: lo que sigue no es urgente.
    if (sig) return { ...base, texto: `Sin intereses. ${dSig < 0 ? `El resto era para el ${fechaDia(sig.fecha)}` : `El resto, ${dSig === 0 ? 'hoy' : `el ${fechaDia(sig.fecha)}`}`}`, clase: dSig <= 0 ? 'urgente' : 'plan', orden: dSig, avisos };
    return { ...base, texto: 'Sin intereses. Falta liquidar el resto', clase: 'plan', orden: 40, avisos };
  }
  if (sig && g.sinPlan <= 0 && sinIntereses) {
    const varios = g.programados.length > 1 ? `, ${g.programados.length} pagos` : '';
    return { ...base, texto: dSig < 0 ? `Lo programaste para el ${fechaDia(sig.fecha)}` : `Programado para ${dSig === 0 ? 'hoy' : `el ${fechaDia(sig.fecha)}`}${varios}`, clase: dSig <= 0 ? 'urgente' : 'plan', orden: dSig, avisos };
  }
  const extra = [g.minimo && !minimoPagado ? `Con ${dinero(g.minimo)} no generas intereses` : null, g.programado > 0 && g.sinPlan > 0 ? `Falta programar ${dinero(g.sinPlan)}` : null].filter(Boolean);
  return { ...base, texto: [base.texto, ...extra].join('. '), avisos };
}

export { saldosActuales };
