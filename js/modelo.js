// Normaliza la configuración a la forma actual (sin perder datos de versiones anteriores).
// No cambia `updatedAt`: migrar no cuenta como una edición del usuario.
export function migrar(c) {
  if (!c) return c;
  const x = { ...c };
  if (!x.presupuestos) {
    const v = x.variable || { monto: 0, crece: true, categorias: [] };
    x.presupuestos = [{ id: 'p-ocio', nombre: 'Ocio', monto: v.monto, pago: 'tarjeta', crece: v.crece !== false, base: v.base, categorias: v.categorias || [] }];
  }
  x.presupuestos = x.presupuestos.map((p) => ({ cambios: [], ...p }));
  delete x.variable;
  x.fijos = (x.fijos || []).map((f) => ({ pago: 'debito', ...f }));
  x.ajustes = x.ajustes || {};
  x.pagosMinimos = x.pagosMinimos || {};
  x.saldosReales = x.saldosReales || {};
  x.ahorro = { pendientes: [], tarjetasPorPagar: 0, ...x.ahorro };
  return x;
}

// Gasto extraordinario: una compra única que no es ocio ni gasto fijo. Cuenta tal cual en la
// cuenta o tarjeta con que la pagaste (no baja ningún presupuesto).
export const EXTRA = 'g-extra';

// Categoría de un gasto fijo que ya no está en la lista de fijos (los fijos tienen id "f-…").
// Sus pagos registrados siguen siendo gasto fijo: no deben caer en ningún presupuesto.
export function esFijoRetirado(config, catId, fijoIds = null) {
  if (typeof catId !== 'string' || !catId.startsWith('f-')) return false;
  return fijoIds ? !fijoIds.has(catId) : !config.fijos.some((f) => f.id === catId);
}

// Nombre para mostrar un pago de un fijo retirado: la nota del movimiento, sin el "Cargo de … de diciembre".
export function nombreFijoRetirado(m) {
  const nota = ((m && m.nota) || '').trim();
  const limpio = nota.replace(/^(cargo|pago)\s+(de|del)\s+/i, '').replace(/\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b.*$/i, '').trim();
  return limpio ? limpio.charAt(0).toUpperCase() + limpio.slice(1) : 'Gasto fijo';
}

// Todas las categorías de gasto variable (de todos los presupuestos).
export function categoriasVariables(config) {
  return config.presupuestos.flatMap((p) => p.categorias.map((c) => ({ ...c, presupuesto: p.id })));
}

export function presupuestoDeCategoria(config, catId) {
  const p = config.presupuestos.find((x) => x.categorias.some((c) => c.id === catId));
  return p ? p.id : null;
}

// Mes al que "pertenece" un gasto para presupuesto y tarjeta.
// Normalmente es el mes de la compra; si se paga en un mes posterior (compra después del corte),
// cuenta como consumo del mes anterior al pago (mes vencido).
export function mesConsumo(m) {
  if (m.pagoMes) {
    const [y, mm] = m.pagoMes.split('-').map(Number);
    const total = y * 12 + (mm - 1) - 1;
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
  }
  return m.fecha.slice(0, 7);
}

// Mes en que se paga una compra con tarjeta, según su día de corte y su día de pago.
// - Sin corte: lo de cada mes se paga el mes siguiente.
// - El estado de cuenta que cierra el día de corte se paga el mismo mes si el día de pago es después
//   del corte (Amex: corte 4, pago 10), o el mes siguiente si no (Banamex: corte 15, pago 5).
// - Una compra después del corte entra en el estado de cuenta del mes siguiente.
export function mesDePagoAuto(config, cuenta, fecha) {
  const tj = config.tarjetas.find((x) => x.id === cuenta);
  if (!tj) return null;
  const [y, m, d] = fecha.split('-').map(Number);
  let salto = 1;
  if (tj.corte) {
    const cierra = d > tj.corte ? 1 : 0; // 0: el corte de este mes; 1: el del mes siguiente
    const pagaMismoMes = tj.pago && tj.pago > tj.corte;
    salto = cierra + (pagaMismoMes ? 0 : 1);
  }
  const total = y * 12 + (m - 1) + salto;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

// Explicación en palabras del corte de una tarjeta.
export function explicaCorte(tj) {
  if (!tj || !tj.corte) return 'Sin día de corte: lo que compras cada mes se paga el mes siguiente.';
  const pago = tj.pago ? `el día ${tj.pago}` : 'en la fecha de pago';
  if (tj.pago && tj.pago > tj.corte) return `Lo que compres hasta el día ${tj.corte} se paga ${pago} de ese mismo mes (cuenta como gasto del mes anterior). Del ${tj.corte + 1} en adelante, ${pago} del mes siguiente.`;
  return `Lo que compres hasta el día ${tj.corte} se paga ${pago} del mes siguiente. Del ${tj.corte + 1} en adelante, un mes después.`;
}

// Cómo se compara el mes de pago de una compra con lo normal (el mes siguiente a la compra).
export function notaCorte(fecha, pagoMes) {
  if (!pagoMes || !fecha) return '';
  const [y, m] = fecha.split('-').map(Number);
  const normal = `${m === 12 ? y + 1 : y}-${String((m % 12) + 1).padStart(2, '0')}`;
  if (pagoMes > normal) return 'después del corte';
  if (pagoMes < normal) return 'antes del corte: cuenta como gasto del mes anterior';
  return '';
}
