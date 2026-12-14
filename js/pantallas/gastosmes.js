// Compras del mes, tarjeta por tarjeta: en qué conceptos y cuándo se paga cada una
// (según el corte de la tarjeta o el mes de pago que elegiste al registrarla).
import { html, useState, Tarjeta } from '../ui.js';
import { catalogo } from '../calculos.js';
import { proyectar } from '../proyeccion.js';
import { explicaCorte } from '../modelo.js';
import { fechaLimite } from './pagar.js';
import { dinero, nombreMes, fechaCorta, addMonths } from '../fechas.js';

const mesCorto = (t) => nombreMes(t, true).split(' ')[0];
const suma = (xs) => xs.reduce((a, x) => a + (Number(x.monto) || 0), 0);

export function comprasDelMes(config, movs, t) {
  const cat = catalogo(config);
  const gastos = movs.filter((m) => m.tipo === 'gasto' && !m.deleted && m.fecha && m.fecha.startsWith(t));
  const grupos = new Map();
  for (const m of gastos) {
    const tj = config.tarjetas.find((x) => x.id === m.cuenta);
    const k = tj ? tj.id : 'efectivo';
    if (!grupos.has(k)) grupos.set(k, { id: k, tj, nombre: tj ? tj.nombre : 'Débito / efectivo', compras: [] });
    // Igual que en el plan: el mes de pago que quedó registrado, o el mes siguiente a la compra.
    const pagoMes = tj ? m.pagoMes || addMonths(m.fecha.slice(0, 7), 1) : null;
    grupos.get(k).compras.push({ ...m, monto: Number(m.monto) || 0, pagoMes, c: cat.get(m.categoria) || { icono: '📦', nombre: 'Otros' } });
  }
  return [...grupos.values()].map((g) => {
    const porPago = new Map();
    for (const k of g.compras) {
      const llave = k.pagoMes || 'ya';
      if (!porPago.has(llave)) porPago.set(llave, []);
      porPago.get(llave).push(k);
    }
    const pagos = [...porPago.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([mes, compras]) => {
      const conceptos = new Map();
      for (const k of compras) {
        const x = conceptos.get(k.categoria) || { ...k.c, monto: 0, n: 0 };
        x.monto += k.monto; x.n += 1;
        conceptos.set(k.categoria, x);
      }
      return {
        mes, compras: compras.sort((a, b) => (a.fecha < b.fecha ? 1 : -1)), total: suma(compras),
        conceptos: [...conceptos.values()].sort((a, b) => b.monto - a.monto),
        limite: mes !== 'ya' && g.tj ? fechaLimite(mes, g.tj.pago) : null,
      };
    });
    return { ...g, total: suma(g.compras), pagos };
  }).sort((a, b) => (a.tj ? 0 : 1) - (b.tj ? 0 : 1) || b.total - a.total);
}

const cuando = (p, est) => {
  if (p.mes === 'ya') return 'ya salió de tu cuenta';
  if (est && est.tipo === 'pagada') return `✓ ya pagado${est.fecha ? ' el ' + fechaCorta(est.fecha) : ''}`;
  return p.limite ? `se paga el ${fechaCorta(p.limite)}` : `se paga en ${mesCorto(p.mes)}`;
};

export function GastosPorTarjeta({ config, movs, t, editar, ir }) {
  const [abierta, setAbierta] = useState(null);
  const grupos = comprasDelMes(config, movs, t);
  if (!grupos.length) return null;
  // Pago completo de cada tarjeta en cada mes (con fijos, deudas y compras de otros meses), para no
  // confundir "lo que compraste" con "lo que vas a pagar".
  const proy = proyectar(config, null, movs);
  const pagoTotal = (id, mes) => {
    const m = proy.meses.find((x) => x.t === mes);
    const g = m && m.tarjetas.porTarjeta.find((x) => x.id === id);
    return g ? g.total : null;
  };
  // ¿Ya pagaste la tarjeta en ese mes? (compras que entraron en un corte que ya pagaste)
  const estado = (id, mes) => {
    const m = proy.meses.find((x) => x.t === mes);
    const g = m && m.tarjetas.porTarjeta.find((x) => x.id === id);
    if (!g || !(g.total > 0)) return null;
    const fecha = (g.pagos || []).map((p) => p.fecha).filter(Boolean).sort().pop() || null;
    if (g.pagado >= g.total - 0.5) return { tipo: 'pagada', fecha, total: g.total };
    if (g.pagado > 0) return { tipo: 'parcial', fecha, total: g.total, pagado: g.pagado };
    return { tipo: 'pendiente', total: g.total };
  };
  const est = (g, p) => (g.tj && p.mes !== 'ya' ? estado(g.id, p.mes) : null);
  const total = grupos.reduce((a, g) => a + g.total, 0);
  // Total por mes de pago (todas las tarjetas)
  const porMes = new Map();
  let yaPagado = 0;
  for (const g of grupos) for (const p of g.pagos) {
    if (p.mes === 'ya') continue;
    const e = est(g, p);
    if (e && e.tipo === 'pagada') yaPagado += p.total;
    else porMes.set(p.mes, (porMes.get(p.mes) || 0) + p.total);
  }
  return html`<${Tarjeta} titulo=${`Tus compras de ${mesCorto(t)}, por tarjeta`} accion=${html`<button class="enlace" onClick=${() => ir('deudas')}>Lo que debo</button>`}>
    <p class="muted chico">Llevas ${dinero(total)}.${yaPagado > 0 ? ` ${dinero(yaPagado)} ya los pagaste (entraron en un corte que ya cubriste).` : ''}${[...porMes.entries()].sort().map(([m, v]) => ` ${dinero(v)} se pagan en ${mesCorto(m)}.`).join('')}</p>
    <ul class="lista lista-tarjetas">
      ${grupos.map((g) => {
        const ab = abierta === g.id;
        return html`<li>
          <button class="fila fila-btn" aria-expanded=${ab} onClick=${() => setAbierta(ab ? null : g.id)}>
            <span class="ico-circ">${g.tj ? '💳' : '💵'}</span>
            <span class="fila-txt"><span class="fila-tit">${g.nombre}</span>
              <span class="fila-sub">${g.pagos.map((p) => {
                const e = est(g, p);
                const total = g.tj && p.mes !== 'ya' ? pagoTotal(g.id, p.mes) : null;
                const pagada = e && e.tipo === 'pagada';
                const txt = `${g.pagos.length > 1 ? dinero(p.total) + ' ' : ''}${cuando(p, e)}${!pagada && total != null && Math.round(total) !== Math.round(p.total) ? ` · pago total ${dinero(total)}` : ''}`;
                return html`<span class=${pagada ? 'pos' : ''}>${txt}</span>`;
              }).reduce((acc, x, i) => (i ? [...acc, ' · ', x] : [x]), [])}</span></span>
            <span class="fila-monto">${dinero(g.total)}<span class="fila-sub">${g.compras.length} ${g.compras.length === 1 ? 'compra' : 'compras'}</span>${(() => {
              const pag = g.pagos.filter((p) => { const e = est(g, p); return e && e.tipo === 'pagada'; }).reduce((a, p) => a + p.total, 0);
              return pag > 0 && pag < g.total - 0.5 ? html`<span class="fila-sub pos">${dinero(pag)} ya pagado</span>` : pag > 0 ? html`<span class="fila-sub pos">✓ pagado</span>` : '';
            })()}</span>
            <span class=${'chev-g' + (ab ? ' abierto' : '')} aria-hidden="true"></span>
          </button>
          ${ab && html`<ul class="detalle">
            ${g.tj && html`<li class="fila"><span class="fila-txt fila-sub">${explicaCorte(g.tj)}</span></li>`}
            ${g.pagos.map((p) => {
              const total = g.tj && p.mes !== 'ya' ? pagoTotal(g.id, p.mes) : null;
              const e = est(g, p);
              const otro = !(e && e.tipo === 'pagada') && total != null && Math.round(total) !== Math.round(p.total);
              return html`<li class="fila-bloque">
              <div class="fila"><span class="fila-txt"><span class=${'fila-tit' + (e && e.tipo === 'pagada' ? ' pos' : '')}>${p.mes === 'ya' ? 'Pagado con débito o efectivo'
                : e && e.tipo === 'pagada' ? `✓ Ya pagado${e.fecha ? ' el ' + fechaCorta(e.fecha) : ''}`
                : `Se paga ${p.limite ? 'el ' + fechaCorta(p.limite) : 'en ' + mesCorto(p.mes)}`}</span>
                <span class="fila-sub">${p.conceptos.map((c) => `${c.icono} ${c.nombre} ${dinero(c.monto)}`).join(' · ')}</span></span>
                <span class="fila-monto">${dinero(p.total)}</span></div>
              ${e && e.tipo === 'pagada' && html`<div class="fila"><span class="fila-txt fila-sub">Estas compras entraron en tu pago ${p.limite ? 'del ' + fechaCorta(p.limite) : 'de ' + mesCorto(p.mes)} de ${g.nombre} (${dinero(total)}), que ya hiciste. No las vuelves a pagar.</span></div>`}
              ${e && e.tipo === 'parcial' && html`<div class="fila"><span class="fila-txt fila-sub">De tu pago ${p.limite ? 'del ' + fechaCorta(p.limite) : 'de ' + mesCorto(p.mes)} (${dinero(e.total)}) ya abonaste ${dinero(e.pagado)}; te faltan <strong>${dinero(e.total - e.pagado)}</strong>.</span></div>`}
              ${otro && html`<div class="fila"><span class="fila-txt fila-sub">Tu pago completo ${p.limite ? 'del ' + fechaCorta(p.limite) : 'de ' + mesCorto(p.mes)} es <strong>${dinero(total)}</strong>: suma estas compras, tus fijos con ${g.nombre} y lo que compraste en otros meses que entra en ese corte. <button class="enlace" onClick=${() => ir('deudas')}>Ver desglose</button></span></div>`}
              <ul class="compras">
                ${p.compras.map((k) => html`<li><button class="compra-btn" onClick=${() => { const mov = movs.find((x) => x.id === k.id); if (mov && editar) editar(mov); }}>
                  <span>${fechaCorta(k.fecha)} · ${k.c.icono} ${k.c.nombre}${k.nota ? ' · ' + k.nota : ''}</span><span class="num">${dinero(k.monto)} ✎</span>
                </button></li>`)}
              </ul>
            </li>`;
            })}
          </ul>`}
        </li>`;
      })}
    </ul>
  <//>`;
}
