// "Lo que debo": todo lo pendiente de tus tarjetas en un solo lugar, mes por mes o tarjeta por tarjeta,
// con qué es cada cantidad y si ya está pagada, programada o pendiente.
import { html, useState, Seg, Barra, toast } from '../ui.js';
import { proyectar } from '../proyeccion.js';
import { catalogo, estadoTarjeta } from '../calculos.js';
import { editarMov } from '../store.js';
import { PagarTarjeta, confirmarProgramado } from './pagar.js';
import { notaCorte } from '../modelo.js';
import { dinero, nombreMes, fechaCorta, addMonths, hoyIso } from '../fechas.js';
import { AjustarSaldoReal } from './ajustes.js';

const soloMes = (t) => nombreMes(t, true).split(' ')[0];
const suma = (xs) => xs.reduce((a, x) => a + (x.monto || 0), 0);

// Arma, para cada mes de pago y cada tarjeta, el desglose de lo que se debe.
// "Real" es lo que ya está en la tarjeta: saldos, deudas, compras registradas y los cargos
// automáticos de fijos cuyo día ya pasó (doctorado, internet...). "Estimado" son los fijos que
// todavía no se cobran (p. ej. los de enero, que pagas en febrero).
export function armarDeudas(config, proy, hoy = hoyIso()) {
  const cat = catalogo(config);
  const filas = [];
  const hoyMes = hoy.slice(0, 7);
  const hoyDia = Number(hoy.slice(8, 10));
  for (const m of proy.meses) {
    const ant = addMonths(m.t, -1);
    for (const g of m.tarjetas.porTarjeta) {
      const lineas = [];
      if (g.anclado) lineas.push({ tit: 'Saldo que anotaste de tu banca', sub: `Al ${fechaCorta(g.anclado.fecha)} · ya incluye lo que habías registrado antes`, monto: g.anclado.monto });
      for (const d of g.deudas) lineas.push({ tit: d.concepto, sub: 'Saldo que capturaste de tu estado de cuenta', monto: d.monto });
      const compras = [];
      // Un fijo con tarjeta se cobra solo: si su día ya pasó (o es de este mes y no tiene día), ya está en la tarjeta.
      const yaCobrado = (dia) => ant < hoyMes || (ant === hoyMes && (!dia || dia <= hoyDia));
      for (const c of g.consumo) {
        if ((c.compras || []).length) {
          for (const k of c.compras) {
            const ca = cat.get(k.categoria) || { icono: '📦', nombre: 'Otros' };
            const corte = notaCorte(k.fecha, k.pagoMes);
            compras.push({ tit: `${ca.icono} ${ca.nombre}`, sub: [`Compra del ${fechaCorta(k.fecha)}`, corte, k.nota].filter(Boolean).join(' · '), monto: k.monto, movId: k.id, fecha: k.fecha });
          }
        } else if (yaCobrado(c.dia)) {
          lineas.push({ tit: `${c.icono || '📌'} ${c.nombre}`, sub: `Cargo automático de ${soloMes(ant)}${c.dia ? `, día ${c.dia}` : ''} · ya está en tu tarjeta`, monto: c.monto });
        } else {
          lineas.push({ tit: `${c.icono || '📌'} ${c.nombre}`, sub: `Se cobrará ${c.dia ? `el día ${c.dia} de ${soloMes(ant)}` : `en ${soloMes(ant)}`} · estimado`, monto: c.monto, estimado: true });
        }
      }
      compras.sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
      const todas = [...lineas.filter((l) => !l.estimado), ...compras, ...lineas.filter((l) => l.estimado)];
      const estimado = suma(todas.filter((l) => l.estimado));
      const real = Math.max(0, g.total - estimado);
      filas.push({
        t: m.t, id: g.id, nombre: g.nombre, dia: g.dia, g, lineas: todas,
        total: g.total, real, estimado, pagado: g.pagado, programado: g.programado, falta: g.falta,
        faltaReal: Math.max(0, real - g.pagado), estado: estadoTarjeta(m.t, g),
      });
    }
  }
  // Hasta el último mes con algo ya cargado (y al menos el mes que sigue, para ver lo que viene).
  const conReal = filas.filter((f) => f.real > 0 || f.pagado > 0 || f.programado > 0).map((f) => f.t);
  const primero = proy.meses.length ? proy.meses[0].t : null;
  const hasta = [...conReal, primero && addMonths(primero, 1)].filter(Boolean).sort().pop();
  const visibles = filas.filter((f) => f.total > 0 && f.t <= hasta);
  const meses = proy.meses.filter((m) => m.t <= hasta).map((m) => ({ t: m.t, reservaOcio: m.tarjetas.reservaOcio || 0 }));
  return { filas: visibles, meses };
}

export function Deudas({ config, movs, ir, editar }) {
  const [vista, setVista] = useState('mes');
  const [abierta, setAbierta] = useState(null);
  const [pagar, setPagar] = useState(null);
  const [saldo, setSaldo] = useState(null);
  const proy = proyectar(config);
  const { filas, meses } = armarDeudas(config, proy);
  const faltaReal = filas.reduce((a, f) => a + f.faltaReal, 0);
  const estimado = filas.reduce((a, f) => a + Math.max(0, f.falta - f.faltaReal), 0);
  const programado = filas.reduce((a, f) => a + f.programado, 0);
  const primero = meses.length ? meses[0].t : null;
  const delPrimero = filas.filter((f) => f.t === primero);
  const pagadoPrimero = delPrimero.reduce((a, f) => a + f.pagado, 0);
  const totalPrimero = delPrimero.reduce((a, f) => a + Math.max(f.total, f.pagado), 0);
  const porMes = meses.map((m) => ({ ...m, filas: filas.filter((f) => f.t === m.t) })).filter((m) => m.filas.length);
  const tarjetas = [...new Set(filas.map((f) => f.id))].map((id) => {
    const fs = filas.filter((f) => f.id === id);
    return { id, nombre: fs[0].nombre, filas: fs, faltaReal: fs.reduce((a, f) => a + f.faltaReal, 0), estimado: fs.reduce((a, f) => a + Math.max(0, f.falta - f.faltaReal), 0) };
  }).sort((a, b) => b.faltaReal - a.faltaReal);
  const llave = (f) => f.t + '|' + f.id;
  const toggle = (f) => setAbierta(abierta === llave(f) ? null : llave(f));

  const fila = (f, titulo) => html`<${FilaDeuda} f=${f} titulo=${titulo} abierta=${abierta === llave(f)} onToggle=${() => toggle(f)} movs=${movs} editar=${editar} onPagar=${() => setPagar(f)} onSaldo=${() => setSaldo(f)} />`;

  return html`<div class="pantalla">
    <button class="volver" onClick=${() => ir('mas')}>‹ Más</button>
    <h2 class="titulo-pant">Lo que debo</h2>
    <div class="kpi-grande">
      <span class="kpi-etq">Debes hoy en tus tarjetas</span>
      <strong>${dinero(faltaReal)}</strong>
      <span class="muted chico">Todo lo ya cargado que falta pagar, de ${soloMes(primero)} en adelante.${programado > 0 ? ` De eso, ${dinero(programado)} ya tiene fecha programada.` : ''}</span>
      ${pagadoPrimero > 0 && html`<span class="muted chico">En ${soloMes(primero)} ya pagaste ${dinero(pagadoPrimero)} de ${dinero(totalPrimero)}.</span>`}
      ${pagadoPrimero > 0 && html`<div class="barra-pagos"><${Barra} valor=${pagadoPrimero} max=${totalPrimero} estado="bien" /></div>`}
      ${estimado > 0 && html`<span class="muted chico">Además vienen ~${dinero(estimado)} de gastos fijos que aún no se cobran (estimado).</span>`}
    </div>
    <${Seg} etiqueta="Ver por" valor=${vista} onCambio=${(v) => { setVista(v); setAbierta(null); }} opciones=${[{ valor: 'mes', texto: 'Por mes' }, { valor: 'tarjeta', texto: 'Por tarjeta' }]} />

    ${vista === 'mes' && porMes.map((m) => {
      const falta = m.filas.reduce((a, f) => a + f.falta, 0);
      const pagado = m.filas.reduce((a, f) => a + f.pagado, 0);
      return html`<section class="bloque-deuda">
        <div class="cab-deuda"><h3>Pagos de ${nombreMes(m.t, true)}</h3><span class="cab-monto">${falta > 0 ? `falta ${dinero(falta)}` : html`<span class="pagada">✓ Todo pagado</span>`}</span></div>
        <p class="muted chico">Lo que compraste en ${soloMes(addMonths(m.t, -1))} (y deudas de ese mes).${pagado > 0 ? ` Ya pagaste ${dinero(pagado)}.` : ''}</p>
        <ul class="lista tarjeta lista-tarjetas">
          ${[...m.filas].sort((a, b) => a.estado.orden - b.estado.orden).map((f) => fila(f, f.nombre))}
        </ul>
        ${m.reservaOcio > 0 && html`<p class="muted chico">Aparte: aún puedes gastar hasta ${dinero(m.reservaOcio)} de ocio de ${soloMes(addMonths(m.t, -1))}; se sumará a la tarjeta con la que lo pagues.</p>`}
      </section>`;
    })}

    ${vista === 'tarjeta' && tarjetas.map((k) => html`<section class="bloque-deuda">
      <div class="cab-deuda"><h3>💳 ${k.nombre}</h3><span class="cab-monto">${k.faltaReal > 0 ? `debes ${dinero(k.faltaReal)}` : html`<span class="pagada">✓ Al corriente</span>`}</span></div>
      ${k.estimado > 0 && html`<p class="muted chico">Más ~${dinero(k.estimado)} de fijos que se cargarán (estimado).</p>`}
      <ul class="lista tarjeta lista-tarjetas">
        ${k.filas.map((f) => fila(f, `Pago de ${soloMes(f.t)}`))}
      </ul>
    </section>`)}

    ${filas.length === 0 && html`<p class="vacio">No tienes nada pendiente en tus tarjetas.</p>`}
    <p class="muted chico">Para anotar lo que dice tu banca o configurar el corte de una tarjeta, ve a <button class="enlace" onClick=${() => ir('tarjetas')}>Tarjetas</button>.</p>
    ${pagar && html`<${PagarTarjeta} config=${config} tarjeta=${pagar.g} mesPago=${pagar.t} onCerrar=${() => setPagar(null)} />`}
    ${saldo && html`<${AjustarSaldoReal} tarjeta=${saldo.g} mesPago=${saldo.t} onCerrar=${() => setSaldo(null)} />`}
  </div>`;
}

function FilaDeuda({ f, titulo, abierta, onToggle, movs, editar, onPagar, onSaldo }) {
  const g = f.g;
  const montoDerecha = f.total > 0 && f.falta <= 0
    ? html`<span class="pagada">✓ Pagada</span>`
    : html`${dinero(f.falta)}${f.estimado > 0 && f.faltaReal < f.falta ? html`<span class="fila-sub">${f.faltaReal > 0 ? `${dinero(f.faltaReal)} ya cargado` : 'estimado'}</span>` : ''}${f.pagado > 0 ? html`<span class="fila-sub">pagado ${dinero(f.pagado)}</span>` : ''}`;
  return html`<li>
    <button class="fila fila-btn" aria-expanded=${abierta} onClick=${onToggle}>
      <span class="ico-circ">💳</span>
      <span class="fila-txt"><span class="fila-tit">${titulo}</span><span class=${'fila-sub estado-' + f.estado.clase}>${f.estado.clase === 'ok' ? (f.dia ? `Fecha límite: día ${f.dia}` : 'Pagada') : f.estado.texto}</span></span>
      <span class="fila-monto">${montoDerecha}</span>
      <span class=${'chev-g' + (abierta ? ' abierto' : '')} aria-hidden="true"></span>
    </button>
    ${abierta && html`<ul class="detalle">
      <li class="fila"><span class="fila-txt"><span class="fila-tit">¿De qué es?</span></span></li>
      ${f.lineas.map((l) => {
        const mov = l.movId && movs.find((x) => x.id === l.movId);
        const cuerpo = html`<span class="fila-txt"><span class=${'fila-tit' + (l.estimado ? ' estimado' : '')}>${l.tit}</span><span class="fila-sub">${l.sub}</span></span><span class=${'fila-monto' + (l.estimado ? ' estimado' : '')}>${dinero(l.monto)}${mov ? ' ✎' : ''}</span>`;
        return html`<li>${mov ? html`<button class="fila fila-btn" onClick=${() => editar(mov)}>${cuerpo}</button>` : html`<div class="fila">${cuerpo}</div>`}</li>`;
      })}
      <li class="fila fila-total"><span class="fila-txt">Total del pago</span><span class="fila-monto">${dinero(f.total)}</span></li>
      ${g.pagos.map((p) => html`<li class="fila"><span class="fila-txt"><span class="fila-tit pagada">✓ Pagaste</span><span class="fila-sub">${fechaCorta(p.fecha)}${p.nota ? ' · ' + p.nota : ''}</span></span><span class="fila-monto">−${dinero(p.monto)}</span></li>`)}
      ${g.programados.map((p) => html`<li class="fila">
        <span class="fila-txt"><span class="fila-tit programado">🗓️ Programado ${fechaCorta(p.fecha)}</span><span class="fila-sub">${p.nota || 'Pago programado'}</span></span>
        <span class="fila-monto">${dinero(p.monto)}</span>
        <button class="btn btn-chico" onClick=${() => { confirmarProgramado(editarMov, p); toast(`${g.nombre}: ${dinero(p.monto)} pagado`); }}>Ya lo pagué</button>
      </li>`)}
      ${f.falta > 0 && html`<li class="fila fila-total"><span class="fila-txt">Falta pagar</span><span class="fila-monto">${dinero(f.falta)}</span></li>`}
      ${g.id && g.sinPlan > 0 && html`<li class="fila"><button class="btn btn-primario btn-ancho" onClick=${onPagar}>Pagar o programar ${g.nombre} · ${dinero(g.sinPlan)}</button></li>`}
      ${g.id && (f.real > 0 || g.anclado) && f.falta > 0 && html`<li class="fila"><span class="fila-txt fila-sub">¿Tu banco dice otra cantidad? <button class="enlace" onClick=${onSaldo}>${g.anclado ? 'Actualizar' : 'Anotar'} lo que dice tu banco</button>; desde ahí se suman tus compras nuevas.</span></li>`}
    </ul>`}
  </li>`;
}
