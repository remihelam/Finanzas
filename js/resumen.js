// Cuentas que alimentan Hoy, Gastos y Pagos. No dibuja nada ni guarda nada: solo ordena lo que
// calcula el motor (proyeccion.js) para responder "cómo voy", "qué sigue" y "qué debo".
import { efectivoHoy, escenarioActivo, montoFijo } from './proyeccion.js';
import { resumenMes, catalogo, estadoTarjeta, mesDeTarjetas } from './calculos.js';
import { notaCorte } from './modelo.js';
import { addMonths, diasEnMes, dinero, fechaCorta, fechaLimite, hoyIso, mesSolo, ultimoDia, mayus } from './fechas.js';

const suma = (xs, k = 'monto') => xs.reduce((a, x) => a + (Number(x[k]) || 0), 0);

// ---------- Lo que falta por recibir ----------
// Quincenas y bonos de un mes proyectado que todavía no registras. La suma siempre es lo que el plan
// espera menos lo que ya llegó.
export function cobrosPendientes(m) {
  const out = [];
  const recibido = (id) => suma(m.recibidos.filter((c) => c.categoria === id));
  const s = m.sueldo.monto;
  if (s > 0) {
    const ya = recibido('i-sueldo');
    // Si ajustaste el sueldo del mes a una sola quincena, es un solo depósito.
    const quincena = (m.sueldo.plan || s) / 2;
    const de = mesSolo(m.t);
    if (s < quincena * 1.5) {
      if (s - ya > 1) out.push({ id: 'q', categoria: 'i-sueldo', nombre: `Quincena de ${de}`, monto: s - ya, fecha: `${m.t}-15` });
    } else {
      const q1 = Math.round(s / 2);
      if (ya < q1 - 1) out.push({ id: 'q1', categoria: 'i-sueldo', nombre: `Primera quincena de ${de}`, monto: q1 - ya, fecha: ultimoDia(addMonths(m.t, -1)) });
      const falta = s - Math.max(ya, q1);
      if (falta > 1) out.push({ id: 'q2', categoria: 'i-sueldo', nombre: `Segunda quincena de ${de}`, monto: falta, fecha: `${m.t}-15` });
    }
  }
  for (const b of m.bonos) {
    const ya = recibido(b.id);
    if (b.monto - ya <= 1) continue;
    // Un bono puede llegar en partes (aguinaldo primero, fondo de ahorro después): se muestra lo que falta.
    const partes = b.nombre.split('+').map((x) => x.trim()).filter(Boolean);
    const resto = ya > 0 && partes.length > 1 ? mayus(partes.slice(1).join(' + ')) : null;
    out.push({ id: b.id, categoria: b.id, nombre: resto || b.nombre, monto: b.monto - ya, fecha: null, nota: ya > 0 ? `Ya llegaron ${dinero(ya)}` : null });
  }
  return out.map((x) => ({ ...x, t: m.t }));
}

// Gastos fijos que salen de tu cuenta (no de una tarjeta) y aún no registras.
export function fijosPendientes(config, movs, t) {
  if (t <= config.ahorro.fechaCorte) return [];
  return resumenMes(config, movs, t).fijos.filter((f) => f.pago !== 'tarjeta' && !f.pagado && f.monto > 0);
}

// ---------- La cuenta del mes: de lo que tienes hoy a con cuánto cierras ----------
// Siempre termina en el mismo número que el Plan. `mt` es el mes en curso o el primero tras tu cierre.
export function cuentaDelMes(config, movs, proy) {
  const mt = mesDeTarjetas(config);
  const e = efectivoHoy(config, movs);
  const hasta = proy.meses.filter((x) => x.t <= mt);
  const m = hasta[hasta.length - 1];
  if (!m) return null;
  const tarjetas = hasta.reduce((a, x) => a + x.tarjetas.faltaTarjetas, 0);
  const nTarjetas = new Set(hasta.flatMap((x) => x.tarjetas.porTarjeta.filter((g) => g.falta > 0.5).map((g) => g.id))).size;
  const fijos = hasta.flatMap((x) => fijosPendientes(config, movs, x.t).map((f) => ({ ...f, t: x.t })));
  const pendientes = config.ahorro.pendientes || [];
  const cobros = hasta.flatMap(cobrosPendientes);
  // Ocio que el plan da por gastado y todavía no gastas.
  const ocioPorGastar = hasta.reduce((a, x) => a + (x.tarjetas.reservaOcio || 0), 0) + suma(m.consumo.debito.filter((x) => x.tipoLinea === 'porGastar'));
  const rendimiento = hasta.reduce((a, x) => a + x.rendimiento + x.rendRetiro, 0);
  const retiro = proy.arranque.retiro || 0;
  const faltaPagar = tarjetas + suma(fijos) + suma(pendientes);
  const faltaRecibir = suma(cobros);
  const cierre = m.general + m.retiroSaldo;
  const otros = cierre - (e.monto + retiro - faltaPagar - ocioPorGastar + faltaRecibir + rendimiento);
  return { mt, m, e, retiro, tarjetas, nTarjetas, fijos, pendientes, cobros, faltaPagar, faltaRecibir, ocioPorGastar, rendimiento, otros: Math.abs(otros) < 1 ? 0 : otros, cierre };
}

// ---------- Lo que sigue: pagos y depósitos en orden de fecha ----------
// Lo atrasado, lo de este mes y lo del siguiente.
export function agenda(config, movs, proy, hoy = hoyIso()) {
  const fin = addMonths(mesDeTarjetas(config), 1);
  const mesHoy = hoy.slice(0, 7);
  const items = (config.ahorro.pendientes || []).map((p, i) => ({ id: 'corte-' + i, tipo: 'corte', nombre: p.nombre, monto: p.monto, fecha: null, t: config.ahorro.fechaCorte, i }));
  for (const m of proy.meses.filter((x) => x.t <= fin)) {
    for (const g of m.tarjetas.porTarjeta) {
      if (!g.id || g.falta <= 0.5) continue;
      for (const p of g.programados) items.push({ id: p.id, tipo: 'programado', nombre: g.nombre, monto: p.monto, fecha: p.fecha, t: m.t, g, p });
      if (g.sinPlan > 0.5) items.push({ id: `${m.t}-${g.id}`, tipo: 'tarjeta', nombre: g.nombre, monto: g.sinPlan, fecha: fechaLimite(m.t, g.dia), t: m.t, g, estado: estadoTarjeta(m.t, g) });
    }
    for (const f of fijosPendientes(config, movs, m.t)) items.push({ id: `${m.t}-${f.id}`, tipo: 'fijo', nombre: f.nombre, icono: f.icono, monto: f.monto, fecha: fechaLimite(m.t, f.dia), t: m.t, f, sinAccion: m.t > mesHoy });
    for (const c of cobrosPendientes(m)) items.push({ ...c, id: `${m.t}-${c.id}`, tipo: 'ingreso' });
    if (m.retiro.monto > 0 && m.t <= addMonths(fin, -1)) items.push({ id: `${m.t}-retiro`, tipo: 'retiro', nombre: 'Apartar para tu retiro', monto: m.retiro.monto, fecha: null, t: m.t, sinAccion: true });
  }
  const orden = (x) => x.fecha || ultimoDia(x.t) + '~'; // sin fecha: al final de su mes
  return items.sort((a, b) => (orden(a) < orden(b) ? -1 : orden(a) > orden(b) ? 1 : 0));
}

// ---------- Ritmo del presupuesto ----------
// Compara cuánto llevas gastado con cuánto ha avanzado el mes.
export function ritmo(p, t, hoy = hoyIso()) {
  const dias = diasEnMes(t);
  const mesHoy = hoy.slice(0, 7);
  const dia = t === mesHoy ? Number(hoy.slice(8, 10)) : t < mesHoy ? dias : 0;
  const quedan = t === mesHoy ? dias - dia + 1 : t < mesHoy ? 0 : dias;
  const avance = dia / dias;
  const uso = p.monto > 0 ? p.gastado / p.monto : p.gastado > 0 ? 1 : 0;
  const porDia = quedan > 0 ? Math.max(0, p.restante) / quedan : 0;
  const parejo = p.monto * avance;
  let estado = 'bien';
  if (p.restante < 0) estado = 'mal';
  else if (t === mesHoy && uso > avance + 0.12) estado = 'ojo';
  const poco = estado === 'ojo' && porDia < (p.monto / dias) * 0.4;
  return { dias, dia, quedan, avance, uso, porDia, parejo, estado, poco };
}

// ---------- En qué se fue el mes ----------
// Todo lo que consumiste en `t`, como lo cuenta el plan: ocio, fijos y extraordinarios.
export function consumoDelMes(config, movs, t) {
  const r = resumenMes(config, movs, t);
  const c = r.flujo.consumo;
  const ocio = c.presupuestos.filter((x) => x.tipoLinea === 'cargado');
  return { r, ocio: suma(ocio), fijos: suma(c.fijos), extras: suma(c.extras), total: suma(ocio) + suma(c.fijos) + suma(c.extras) };
}

// ---------- Lo que debes ----------
// Para cada mes de pago y cada tarjeta, de qué se compone lo que debes. "Real" es lo que ya está en la
// tarjeta: saldos, compras registradas y los fijos cuyo día ya pasó. "Estimado" son los fijos que aún
// no se cobran.
export function filasDeMes(config, m, hoy = hoyIso(), cat = catalogo(config)) {
  const hoyMes = hoy.slice(0, 7);
  const hoyDia = Number(hoy.slice(8, 10));
  const ant = addMonths(m.t, -1);
  // Un fijo con tarjeta se cobra solo: si su día ya pasó (o es de este mes y no tiene día), ya está en la tarjeta.
  const yaCobrado = (dia) => ant < hoyMes || (ant === hoyMes && (!dia || dia <= hoyDia));
  return m.tarjetas.porTarjeta.map((g) => {
    const lineas = [];
    if (g.anclado) lineas.push({ tit: 'Saldo que anotaste de tu banco', sub: `Al ${fechaCorta(g.anclado.fecha)}; ya incluye lo que habías registrado antes`, monto: g.anclado.monto, saldo: true });
    for (const d of g.deudas) lineas.push({ tit: d.concepto, sub: 'Deuda que capturaste', monto: d.monto, deuda: d });
    const compras = [];
    for (const c of g.consumo) {
      if ((c.compras || []).length) {
        for (const k of c.compras) {
          const ca = cat.get(k.categoria) || { icono: '📦', nombre: 'Otros' };
          compras.push({ icono: ca.icono, tit: k.nota || ca.nombre, sub: [fechaCorta(k.fecha), k.nota ? ca.nombre : null, notaCorte(k.fecha, k.pagoMes)].filter(Boolean).join(' · '), monto: k.monto, movId: k.id, fecha: k.fecha });
        }
      } else {
        const ya = yaCobrado(c.dia);
        lineas.push({
          icono: c.icono || '📌', tit: c.nombre, monto: c.monto, linea: c, mesCargo: ant, estimado: !ya,
          sub: ya ? `Cargo automático de ${mesSolo(ant)}` : `Se cobrará ${c.dia ? `el ${c.dia} de ${mesSolo(ant)}` : `en ${mesSolo(ant)}`} (estimado)`,
        });
      }
    }
    compras.sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
    const todas = [...lineas.filter((l) => !l.estimado), ...compras, ...lineas.filter((l) => l.estimado)];
    const estimado = suma(todas.filter((l) => l.estimado));
    const real = Math.max(0, g.total - estimado);
    return {
      t: m.t, id: g.id, nombre: g.nombre, dia: g.dia, g, lineas: todas,
      total: g.total, real, estimado, pagado: g.pagado, programado: g.programado, falta: g.falta,
      faltaReal: Math.max(0, real - g.pagado), estado: estadoTarjeta(m.t, g),
    };
  });
}

export function armarDeudas(config, proy, hoy = hoyIso()) {
  const cat = catalogo(config);
  const filas = proy.meses.flatMap((m) => filasDeMes(config, m, hoy, cat));
  // Hasta el último mes con algo ya cargado (y al menos el mes que sigue, para ver lo que viene).
  const conReal = filas.filter((f) => f.real > 0 || f.pagado > 0 || f.programado > 0).map((f) => f.t);
  const primero = proy.meses.length ? proy.meses[0].t : null;
  const hasta = [...conReal, primero && addMonths(primero, 1)].filter(Boolean).sort().pop();
  const meses = proy.meses.filter((m) => m.t <= hasta).map((m) => ({ t: m.t, reservaOcio: m.tarjetas.reservaOcio || 0 }));
  return { filas: filas.filter((f) => f.total > 0 && f.t <= hasta), meses };
}

// ---------- Qué tan holgado cierra un mes ----------
// Apretado: cierra con menos de una semana de tu sueldo.
export const esApretado = (m) => m.general >= 0 && m.general < (m.sueldo.plan || 0) / 4;
export const claseMes = (m) => (m.general < 0 ? 'mal' : esApretado(m) ? 'ojo' : 'jade');
export const totalMes = (m) => m.general + m.retiroSaldo;

// ---------- Qué cambia en un mes respecto al anterior ----------
// Bonos, gastos que empiezan, terminan o suben, deudas que se acaban y cambios de presupuesto o sueldo.
// Lo que se carga a una tarjeta se compara en el mes en que lo pagas.
export function novedades(config, proy, t) {
  const i = proy.meses.findIndex((m) => m.t === t);
  const m = proy.meses[i];
  if (!m) return [];
  const antes = proy.meses[i - 1];
  const esc = escenarioActivo(config);
  const out = [];
  for (const b of m.bonos) if (b.monto > 0) out.push({ id: b.id, texto: b.nombre, sub: 'Llega este mes', monto: b.monto });
  if (antes && !m.sueldo.ajustado && !antes.sueldo.ajustado && Math.abs(m.sueldo.monto - antes.sueldo.monto) > 1) out.push({ id: 'sueldo', texto: 'Tu sueldo', sub: `Pasa de ${dinero(antes.sueldo.monto)} a ${dinero(m.sueldo.monto)}`, monto: m.sueldo.monto - antes.sueldo.monto });
  const de = (f, x) => { const a = ((config.ajustes || {})[x] || {})[f.id]; return a != null ? a : montoFijo(f, x, esc); };
  // Sin un mes anterior con qué comparar, los gastos fijos no son novedad.
  if (antes) for (const f of config.fijos) {
    const mes = f.pago === 'tarjeta' ? addMonths(t, -1) : t;
    const [v, w] = [de(f, mes), de(f, addMonths(mes, -1))];
    if (f.frecuencia === 'anual') { if (v > 0) out.push({ id: f.id, texto: f.nombre, sub: 'Se paga una vez al año', monto: -v }); continue; }
    if (v > 0 && !w) out.push({ id: f.id, texto: f.nombre, sub: 'Empiezas a pagarlo', monto: -v });
    else if (!v && w > 0) out.push({ id: f.id, texto: f.nombre, sub: 'Ya no lo pagas', monto: w });
    else if (Math.abs(v - w) > 1) out.push({ id: f.id, texto: f.nombre, sub: `${v > w ? 'Sube' : 'Baja'} de ${dinero(w)} a ${dinero(v)}`, monto: w - v });
  }
  if (antes) for (const tj of config.tarjetas) {
    const deuda = (x) => suma((x.tarjetas.porTarjeta.find((g) => g.id === tj.id) || { deudas: [] }).deudas);
    const [v, w] = [deuda(m), deuda(antes)];
    if (Math.abs(v - w) < 1) continue;
    const sigue = config.deudas.some((d) => d.tarjeta === tj.id && d.mes > t && !d.pagada);
    out.push({ id: tj.id, texto: `Deuda en ${tj.nombre}`, sub: !w ? 'Este mes toca un pago' : !v ? (sigue ? 'Este mes no toca pago' : 'Ya no la pagas') : `${v > w ? 'Sube' : 'Baja'} de ${dinero(w)} a ${dinero(v)}`, monto: w - v });
  }
  if (antes) {
    const presu = (x) => new Map(x.consumo.presupuestos.filter((y) => y.tipoLinea === 'porGastar').map((y) => [y.ref, y]));
    const [a, b] = [presu(antes), presu(m)];
    for (const [id, y] of b) if (a.has(id) && Math.abs(y.presupuesto - a.get(id).presupuesto) > 1) out.push({ id, texto: y.presupuestoNombre, sub: `Tu presupuesto ${y.presupuesto > a.get(id).presupuesto ? 'sube' : 'baja'} de ${dinero(a.get(id).presupuesto)} a ${dinero(y.presupuesto)}`, monto: a.get(id).presupuesto - y.presupuesto });
  }
  // Los ajustes de unos pesos por inflación solo hacen ruido.
  return out.filter((x) => Math.abs(x.monto) >= 100).sort((x, y) => Math.abs(y.monto) - Math.abs(x.monto));
}

// Compras que entran en el pago de una tarjeta en el mes `t`, según su corte (Amex, corte 4 y pago 10:
// el pago de diciembre cubre del 5 de noviembre al 4 de diciembre).
export function rangoCorte(tj, t) {
  if (!tj || !tj.corte) return null;
  const cierre = tj.pago && tj.pago > tj.corte ? t : addMonths(t, -1);
  const dia = (mes, d) => `${Math.min(d, diasEnMes(mes))} de ${mesSolo(mes)}`;
  return { desde: dia(addMonths(cierre, -1), tj.corte + 1), hasta: dia(cierre, tj.corte) };
}
