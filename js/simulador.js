// "¿Qué pasa si…?": arma una copia de tu configuración con los cambios que quieres probar.
// Es puro: nunca toca tus datos, solo devuelve otra configuración para proyectarla aparte.
import { addMonths, parseYm, rangoMeses } from './fechas.js';
import { escenarioActivo, sueldoPlan, montoFijo } from './proyeccion.js';

const n = (v) => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v));

// Meses desde `M` en los que solo te llega una parte del sueldo (una quincena, por ejemplo) porque así los
// dejaste a mano. La parte se mide contra los meses de alrededor. Devuelve { mes: fracción }.
export function mesesParciales(proy, M) {
  const ms = proy.meses;
  return Object.fromEntries(ms.flatMap((m, i) => {
    if (m.t < M || !m.sueldo.ajustado) return [];
    const cerca = ms.slice(Math.max(0, i - 3), i + 4).map((x) => x.sueldo.monto).sort((a, b) => a - b);
    const normal = cerca[Math.floor(cerca.length / 2)];
    return m.sueldo.monto < normal * 0.9 ? [[m.t, m.sueldo.monto / normal]] : [];
  }));
}

// Pone un sueldo nuevo desde el mes `M` en la configuración `c`.
// - Lo anterior a M queda escrito como estaba, también los bonos que se calculan por días de sueldo.
// - Desde M manda el sueldo nuevo, aunque hubieras cambiado algún mes a mano.
// - Los meses en que solo te llega una parte conservan esa proporción.
// `proy`: la proyección antes del cambio. `fijo`: sin el aumento de cada año.
export function cambiarSueldo(c, proy, M, monto, fijo = false) {
  const partes = mesesParciales(proy, M);
  const ajustar = (t, cambios) => {
    const a = Object.fromEntries(Object.entries({ ...(c.ajustes[t] || {}), ...cambios }).filter(([, v]) => v !== undefined));
    if (Object.keys(a).length) c.ajustes[t] = a;
    else delete c.ajustes[t];
  };
  c.ajustes = c.ajustes || {};
  for (const m of proy.meses.filter((x) => x.t < M)) ajustar(m.t, { sueldo: m.sueldo.monto, ...Object.fromEntries(m.bonos.map((b) => [b.id, b.monto])) });
  c.sueldo = { ...c.sueldo, neto: monto, base: M };
  const esc = escenarioActivo(c);
  for (const t of rangoMeses(M, c.horizonte)) {
    const completo = fijo ? monto : sueldoPlan(c, esc, t);
    ajustar(t, { sueldo: partes[t] != null ? Math.round(completo * partes[t]) : fijo ? monto : undefined });
  }
}

// s: { desde, sueldo, aumento, bonos: { id: monto | 0 }, ocio: { id: monto }, extra, fijos: [ids que quitas], compra: { monto, mes, pagos } }
export function hayCambios(s) {
  if (!s) return false;
  return n(s.sueldo) != null || Object.values(s.bonos || {}).some((v) => n(v) != null) || Object.values(s.ocio || {}).some((v) => n(v) != null)
    || (n(s.extra) || 0) > 0 || (s.fijos || []).length > 0 || (n((s.compra || {}).monto) || 0) > 0;
}

// `proy`: la proyección de tu plan actual, para dejar intactos los meses anteriores al cambio.
export function configSimulada(config, s, proy) {
  const c = structuredClone(config);
  const M = s.desde;
  c.ajustes = c.ajustes || {};
  const despues = rangoMeses(M, c.horizonte);
  const ponerAjuste = (t, id, monto) => { c.ajustes[t] = { ...(c.ajustes[t] || {}), [id]: monto }; };
  const quitarAjuste = (t, id) => { if (c.ajustes[t]) delete c.ajustes[t][id]; };

  const sueldo = n(s.sueldo);
  if (sueldo != null) cambiarSueldo(c, proy, M, sueldo, s.aumento === false);

  for (const [id, v] of Object.entries(s.bonos || {})) {
    const monto = n(v);
    const b = c.bonos.find((x) => x.id === id);
    if (monto == null || !b) continue;
    if (monto > 0) b.seguro = true; // si le pones monto, cuenta aunque en tu plan sea inseguro
    for (const t of despues) if (parseYm(t).m === b.mes) ponerAjuste(t, id, monto);
  }

  for (const [id, v] of Object.entries(s.ocio || {})) {
    const monto = n(v);
    const p = c.presupuestos.find((x) => x.id === id);
    if (monto == null || !p) continue;
    p.cambios = [...(p.cambios || []).filter((x) => x.desde < M), { desde: M, monto }];
    for (const t of despues) quitarAjuste(t, id);
  }

  for (const id of s.fijos || []) {
    const f = c.fijos.find((x) => x.id === id);
    if (!f) continue;
    const fin = addMonths(M, -1);
    f.hasta = f.hasta && f.hasta < fin ? f.hasta : fin;
    for (const t of despues) quitarAjuste(t, id);
  }

  const extra = n(s.extra) || 0;
  if (extra > 0) c.fijos.push({ id: 'f-sim-extra', nombre: 'Gastos nuevos', icono: '➕', monto: extra, frecuencia: 'mensual', pago: 'debito', base: M, desde: M, ajuste: { tipo: 'ninguno' } });

  const compra = s.compra || {};
  const precio = n(compra.monto) || 0;
  if (precio > 0) {
    const mes = compra.mes || M;
    const pagos = Math.max(1, Math.round(n(compra.pagos) || 1));
    c.fijos.push({ id: 'f-sim-compra', nombre: 'Compra', icono: '🛍️', monto: precio / pagos, frecuencia: 'mensual', pago: 'debito', base: mes, desde: mes, hasta: addMonths(mes, pagos - 1), ajuste: { tipo: 'ninguno' } });
  }
  return c;
}

// Lo que tu plan considera hoy, para mostrarlo junto a cada campo.
export function valoresActuales(config, proy, M) {
  const esc = escenarioActivo(config);
  const mes = proy.meses.find((m) => m.t === M) || proy.meses[0];
  const bonos = config.bonos.map((b) => {
    const m = proy.meses.find((x) => x.t >= M && x.bonos.some((y) => y.id === b.id));
    return { id: b.id, nombre: b.nombre, mes: b.mes, monto: m ? m.bonos.find((y) => y.id === b.id).monto : 0 };
  });
  const fijos = config.fijos.filter((f) => (!f.hasta || f.hasta >= M) && f.frecuencia !== 'anual')
    .map((f) => { const t = f.desde && f.desde > M ? f.desde : M; return { id: f.id, nombre: f.nombre, icono: f.icono, monto: montoFijo(f, t, esc), desde: f.desde && f.desde > M ? f.desde : null, hasta: f.hasta }; })
    .filter((f) => f.monto > 0).sort((a, b) => b.monto - a.monto);
  const presupuestos = config.presupuestos.map((p) => {
    const it = mes && mes.consumo.presupuestos.find((x) => x.ref === p.id);
    return { id: p.id, nombre: p.nombre, monto: it ? it.presupuesto : p.monto };
  });
  return { sueldo: sueldoPlan(config, esc, M), aumento: esc.aumento, mesAumento: config.sueldo.mesAumento || 1, bonos, fijos, presupuestos };
}
