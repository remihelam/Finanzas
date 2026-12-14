import { html, useState, useRef, useEffect, Tarjeta, Seg, Hoja, Num, toast } from '../ui.js';
import { proyectar, resumenAnual } from '../proyeccion.js';
import { detalleConsumo, catalogo, nombreCuenta } from '../calculos.js';
import { editarConfig } from '../store.js';
import { AjustarSaldoReal, mesDePagoFuturo } from './ajustes.js';
import { dinero, dineroCorto, nombreMes, parseYm, addMonths, fechaCorta } from '../fechas.js';

let mesElegido = null; // recuerda el mes abierto en "Mes por mes" al cambiar de pantalla
const mesLargo = (t) => nombreMes(t, true);
const soloMes = (t) => nombreMes(t, true).split(' ')[0];

function Grafica({ meses, config }) {
  const [hover, setHover] = useState(null);
  const [W, setW] = useState(340);
  const ref = useRef();
  const caja = useRef();
  useEffect(() => {
    const medir = () => caja.current && setW(Math.max(280, caja.current.clientWidth));
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(caja.current);
    return () => ro.disconnect();
  }, []);
  const H = W < 500 ? 230 : 300, pl = 46, pr = 8, pt = 16, pb = 24;
  const serieA = meses.map((m) => m.general);
  const serieB = meses.map((m) => m.retiroSaldo);
  const metaTotal = config.metas.fondo + config.metas.enganche;
  const ymax = Math.max(...serieA, ...serieB, metaTotal) * 1.05;
  const ymin = Math.min(0, ...serieA);
  const x = (i) => pl + (i / Math.max(1, meses.length - 1)) * (W - pl - pr);
  const y = (v) => pt + (1 - (v - ymin) / (ymax - ymin)) * (H - pt - pb);
  const linea = (s) => s.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const paso = ymax > 2e6 ? 1e6 : ymax > 8e5 ? 5e5 : 1e5;
  const ticks = [];
  for (let v = Math.ceil(ymin / paso) * paso; v <= ymax; v += paso) ticks.push(v);
  const cadaAnios = W < 500 ? 2 : 1;
  const anios = meses.map((m, i) => ({ i, ...parseYm(m.t) })).filter((m) => m.m === 1 && m.y % cadaAnios === 0);

  // Puntos reales capturados en cada cierre de mes
  const hist = config.ahorro.historial || {};
  const reales = meses.map((m, i) => (hist[m.t] ? { i, v: hist[m.t].general } : null)).filter(Boolean);

  const mover = (e) => {
    const r = ref.current.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - pl) / (W - pl - pr)) * (meses.length - 1));
    setHover(Math.max(0, Math.min(meses.length - 1, i)));
  };
  const h = hover != null ? meses[hover] : null;

  return html`<div class="viz">
    <div class="leyenda">
      <span><i class="lg lg-a"></i>Ahorro (fondo + enganche)</span>
      <span><i class="lg lg-b"></i>Retiro</span>
      <span><i class="lg lg-meta"></i>Metas</span>
    </div>
    <div class="viz-caja" ref=${caja}>
      <svg ref=${ref} viewBox="0 0 ${W} ${H}" width=${W} height=${H} role="img" aria-label="Proyección de ahorro mes a mes"
        onPointerMove=${mover} onPointerDown=${mover} onPointerLeave=${() => setHover(null)}>
        ${ticks.map((v) => html`<g>
          <line x1=${pl} x2=${W - pr} y1=${y(v)} y2=${y(v)} class=${v === 0 ? 'eje' : 'rejilla-l'} />
          <text x=${pl - 6} y=${y(v) + 4} class="eje-txt" text-anchor="end">${dineroCorto(v)}</text>
        </g>`)}
        ${anios.map((a) => html`<text x=${x(a.i)} y=${H - 6} class="eje-txt" text-anchor="middle">${a.y}</text>`)}
        <line x1=${pl} x2=${W - pr} y1=${y(config.metas.fondo)} y2=${y(config.metas.fondo)} class="meta-l" />
        <text x=${W - pr} y=${y(config.metas.fondo) - 5} class="eje-txt" text-anchor="end">Fondo de emergencia</text>
        <line x1=${pl} x2=${W - pr} y1=${y(metaTotal)} y2=${y(metaTotal)} class="meta-l" />
        <text x=${pl + 4} y=${y(metaTotal) - 5} class="eje-txt">Fondo + enganche</text>
        <path d=${linea(serieB)} class="serie serie-b" />
        <path d=${linea(serieA)} class="serie serie-a" />
        ${reales.map((p) => html`<circle cx=${x(p.i)} cy=${y(p.v)} r="4.5" class="punto-real" />`)}
        ${h && html`<g>
          <line x1=${x(hover)} x2=${x(hover)} y1=${pt} y2=${H - pb} class="cruz" />
          <circle cx=${x(hover)} cy=${y(h.general)} r="4.5" class="punto-a" />
          <circle cx=${x(hover)} cy=${y(h.retiroSaldo)} r="4.5" class="punto-b" />
        </g>`}
      </svg>
      ${h && html`<div class="tooltip" style=${`left:${Math.min(Math.max(x(hover), 90), W - 90)}px`}>
        <strong>${nombreMes(h.t, true)}</strong>
        <span><i class="lg lg-a"></i>Ahorro ${dinero(h.general)}</span>
        <span><i class="lg lg-b"></i>Retiro ${dinero(h.retiroSaldo)}</span>
        <span><strong>Total ${dinero(h.general + h.retiroSaldo)}</strong></span>
        <span class="muted">Flujo del mes ${dinero(h.flujo)}</span>
      </div>`}
    </div>
  </div>`;
}

// ---------- Una línea editable ----------
function Linea({ item, signo, onEditar, sub }) {
  const contenido = html`
    <span class="fila-txt"><span class="fila-tit">${item.icono ? item.icono + ' ' : ''}${item.nombre}</span>${sub && html`<span class="fila-sub">${sub}</span>`}</span>
    ${item.ajustado && html`<span class="pill" title=${'Plan: ' + dinero(item.plan)}>ajustado</span>`}
    <span class=${'fila-monto ' + (signo === '+' ? 'pos' : '')}>${signo}${dinero(item.monto)}</span>`;
  if (item.editable === false) return html`<li class="fila linea">${contenido}<span class="lapiz" aria-hidden="true"></span></li>`;
  return html`<li><button class="fila fila-btn linea" onClick=${() => onEditar(item)}>
    ${contenido}
    <span class="lapiz" aria-hidden="true">✎</span>
  </button></li>`;
}

// Un renglón dentro de una tarjeta. Si se puede cambiar, se toca y muestra ✎.
function SubLinea({ texto, monto, onClick, ajustado }) {
  if (!onClick) return html`<div class="fila fila-sub"><span class="fila-txt">${texto}</span><span>${dinero(monto)}</span></div>`;
  return html`<button class="fila fila-sub sub-btn" onClick=${onClick}>
    <span class="fila-txt">${texto}${ajustado ? html` <span class="pill">ajustado</span>` : ''}</span>
    <span class="num">${dinero(monto)} <span class="lapiz-mini" aria-hidden="true">✎</span></span>
  </button>`;
}

// Cambiar una deuda capturada (saldo de estado de cuenta o MSI): monto, concepto o mes en que se paga.
function EditarDeuda({ config, deuda, onCerrar }) {
  const [monto, setMonto] = useState(deuda.monto);
  const [concepto, setConcepto] = useState(deuda.concepto || '');
  const [mes, setMes] = useState(deuda.mes);
  const tj = config.tarjetas.find((x) => x.id === deuda.tarjeta);
  const mesOk = mesDePagoFuturo(mes);
  const guardar = () => {
    editarConfig((c) => {
      const d = c.deudas.find((x) => x.id === deuda.id);
      if (d) Object.assign(d, { monto: Number(monto) || 0, concepto: concepto.trim() || 'Pago', mes: mesOk });
    });
    toast(`${tj ? tj.nombre + ': ' : ''}${concepto.trim() || 'Pago'} · ${dinero(monto)} en ${soloMes(mesOk)}`);
    onCerrar();
  };
  const quitar = () => {
    if (!confirm(`¿Quitar "${deuda.concepto}" de ${dinero(deuda.monto)}?`)) return;
    editarConfig((c) => { c.deudas = c.deudas.filter((x) => x.id !== deuda.id); });
    toast('Deuda quitada');
    onCerrar();
  };
  return html`<${Hoja} titulo=${`${tj ? tj.nombre : 'Tarjeta'} · ${deuda.concepto}`} onCerrar=${onCerrar}>
    <div class="form">
      <p class="impacto"><span>Es un saldo que capturaste (estado de cuenta o meses sin intereses). Se suma al pago de ${tj ? tj.nombre : 'la tarjeta'} del mes que elijas.</span></p>
      <div class="dos-col">
        <label class="campo"><span class="campo-etq">Monto</span><${Num} valor=${monto} onCambio=${setMonto} /></label>
        <label class="campo"><span class="campo-etq">Mes en que la pagas</span><input type="month" value=${mes} onInput=${(e) => e.target.value && setMes(e.target.value)} /></label>
      </div>
      ${mesOk !== mes && html`<p class="muted chico">${mesLargo(mes)} ya pasó; se toma como ${mesLargo(mesOk)}.</p>`}
      <label class="campo"><span class="campo-etq">Concepto</span><input value=${concepto} onInput=${(e) => setConcepto(e.target.value)} /></label>
      <div class="acciones">
        <button class="btn btn-peligro" onClick=${quitar}>Quitar</button>
        <button class="btn btn-primario" onClick=${guardar}>Guardar</button>
      </div>
    </div>
  <//>`;
}

function EditarLinea({ t, item, onCerrar }) {
  const [v, setV] = useState(Math.round(item.esPresupuesto ? item.presupuesto : item.monto));
  const guardar = () => {
    editarConfig((c) => {
      c.ajustes = c.ajustes || {};
      c.ajustes[t] = { ...(c.ajustes[t] || {}), [item.id]: Number(v) || 0 };
    });
    toast(`${item.nombre} de ${soloMes(t)}: ${dinero(v)}`);
    onCerrar();
  };
  const restablecer = () => {
    editarConfig((c) => {
      const a = { ...((c.ajustes || {})[t] || {}) };
      delete a[item.id];
      if (Object.keys(a).length) c.ajustes[t] = a;
      else delete c.ajustes[t];
    });
    toast('Regresó al monto del plan');
    onCerrar();
  };
  return html`<${Hoja} titulo=${`${item.nombre} · ${mesLargo(t)}`} onCerrar=${onCerrar}>
    <div class="form">
      ${item.contexto && html`<p class="impacto"><span>${item.contexto}</span></p>`}
      <label class="campo"><span class="campo-etq">${item.esPresupuesto ? 'Presupuesto' : 'Monto'} para ${mesLargo(t)}</span>
        <${Num} valor=${v} onCambio=${setV} /></label>
      ${item.id === 'sueldo' && item.recibidoAntes > 0 && html`<p class="nota-alerta">Ya registraste ${dinero(item.recibidoAntes)} de este sueldo como recibido; la app lo descuenta sola. Aquí pon el <strong>sueldo completo</strong> del mes, sin restar esa quincena.</p>`}
      ${item.id === 'tarjetas' && html`<p class="nota-alerta">Si fijas el total a mano, los gastos que registres con tarjeta ya no lo moverán. Mejor ajusta la deuda de cada tarjeta en <strong>Tarjetas</strong>.</p>`}
      <p class="muted chico">Monto del plan: <strong>${dinero(item.planBase != null ? item.planBase : item.plan)}</strong>. Este cambio aplica <strong>solo a ${mesLargo(t)}</strong>; los meses siguientes se recalculan solos. Para cambiarlo para siempre, ve a <strong>Más</strong>.</p>
      <div class="acciones">
        ${item.ajustado && html`<button class="btn" onClick=${restablecer}>Volver al plan</button>`}
        <button class="btn btn-primario" onClick=${guardar}>Guardar</button>
      </div>
    </div>
  <//>`;
}

// ---------- Mes por mes ----------
// Un renglón del resumen que se abre para mostrar (y editar) su detalle.
function Grupo({ etiqueta, signo, monto, abierto, onToggle, children, clase }) {
  return html`<li class=${'grupo ' + (clase || '')}>
    <button class="fila fila-btn grupo-cab" aria-expanded=${abierto} onClick=${onToggle}>
      <span class="fila-txt">${etiqueta}</span>
      <span class="fila-monto">${signo}${dinero(monto)}</span>
      <span class=${'chev-g' + (abierto ? ' abierto' : '')} aria-hidden="true"></span>
    </button>
    ${abierto && html`<ul class="detalle">${children}</ul>`}
  </li>`;
}

// Compras que entran en el pago de una tarjeta en el mes `t`, según su corte (p. ej. Amex, corte 4 y pago 10:
// el pago de diciembre cubre del 5 nov al 4 dic).
function rangoCorte(tj, t) {
  if (!tj || !tj.corte) return null;
  const cierre = tj.pago && tj.pago > tj.corte ? t : addMonths(t, -1);
  const desde = addMonths(cierre, -1);
  const dia = (mes, d) => { const [y, mm] = mes.split('-').map(Number); return `${Math.min(d, new Date(y, mm, 0).getDate())} ${nombreMes(mes).split(' ')[0]}`; };
  return { desde: dia(desde, tj.corte + 1), hasta: dia(cierre, tj.corte) };
}

// Estado de pago de una tarjeta en el mes: pagada, abonada o pendiente.
function estadoPago(g) {
  const ultimo = (g.pagos || []).map((p) => p.fecha).filter(Boolean).sort().pop() || null;
  if (g.total > 0 && g.pagado >= g.total - 0.5) return { tipo: 'pagada', fecha: ultimo };
  if (g.pagado > 0) return { tipo: 'parcial', fecha: ultimo, falta: g.total - g.pagado };
  return { tipo: 'pendiente' };
}

function MesPorMes({ config, ir, movs, editar }) {
  const proy = proyectar(config);
  const meses = proy.meses;
  const [t, setT] = useState(mesElegido && meses.some((m) => m.t === mesElegido) ? mesElegido : meses[0] && meses[0].t);
  const [edit, setEdit] = useState(null);
  const [deuda, setDeuda] = useState(null);
  const [saldo, setSaldo] = useState(null);
  const [abiertos, setAbiertos] = useState({});
  const tira = useRef();
  useEffect(() => {
    mesElegido = t;
    const el = tira.current && tira.current.querySelector('.activo');
    if (el) el.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [t]);
  if (!meses.length) return html`<p class="vacio">No hay meses por proyectar.</p>`;
  const i = Math.max(0, meses.findIndex((m) => m.t === t));
  const m = meses[i];
  const ant = addMonths(m.t, -1);
  const sigM = addMonths(m.t, 1);
  const nAjustes = Object.keys((config.ajustes || {})[m.t] || {}).length;
  const toggle = (k) => setAbiertos({ ...abiertos, [k]: !abiertos[k] });
  const esPrimero = i === 0;

  // Cada tarjeta muestra todo lo que le pagas (deudas, fijos y el ocio ya gastado con ella).
  // El grupo de ocio solo suma lo que aún no gastas, para no contar dos veces.
  const esOcio = (x) => x.esPresupuesto && x.tipoLinea !== 'porGastar';
  const ocioDe = (g) => g.consumo.filter(esOcio).reduce((s, x) => s + x.monto, 0);
  const ocioCargado = m.tarjetas.porTarjeta.reduce((a, g) => a + ocioDe(g), 0);
  const ocioPorGastar = m.tarjetas.reservaOcio || 0;
  const reservaItem = (m.tarjetas.reserva || [])[0];
  const presupuestoOcio = reservaItem ? reservaItem.presupuesto : null;
  const gastadoOcio = reservaItem ? reservaItem.gastado : ocioCargado;
  const ocioEnEfectivo = Math.max(0, gastadoOcio - ocioCargado);
  const presu = config.presupuestos[0];
  const cat = catalogo(config);
  const tarjetasTotal = m.tarjetas.salida - ocioPorGastar;
  const usual = presu && presu.pago === 'tarjeta' ? nombreCuenta(config, presu.tarjeta) : 'tu tarjeta';
  const porTarjetaOcio = m.tarjetas.porTarjeta.map((g) => ({ nombre: g.nombre, monto: ocioDe(g) })).filter((x) => x.monto > 0);
  const conPago = m.tarjetas.porTarjeta.filter((g) => g.total > 0);
  const pagadas = conPago.filter((g) => estadoPago(g).tipo === 'pagada');
  const pagadoTarjetas = conPago.reduce((a, g) => a + Math.min(g.pagado, g.total), 0);
  const totalTarjetas = conPago.reduce((a, g) => a + g.total, 0);
  const todasPagadas = conPago.length > 0 && pagadas.length === conPago.length;

  return html`
    <div class="tira" ref=${tira}>
      ${meses.map((x) => html`<button class=${'tira-mes' + (x.t === m.t ? ' activo' : '') + (x.general < 0 ? ' neg' : '')} onClick=${() => setT(x.t)}>
        <span>${nombreMes(x.t)}</span><strong>${dineroCorto(x.general + x.retiroSaldo)}</strong>
      </button>`)}
    </div>
    <div class="nav-mes">
      <button class="icono-btn" aria-label="Mes anterior" disabled=${i === 0} onClick=${() => setT(meses[i - 1].t)}>‹</button>
      <h2>${mesLargo(m.t)}</h2>
      <button class="icono-btn" aria-label="Mes siguiente" disabled=${i === meses.length - 1} onClick=${() => setT(meses[i + 1].t)}>›</button>
    </div>

    <section class="tarjeta resumen-mes">
      <ul class="lista">
        <li class="fila"><span class="fila-txt">Arrancas con<span class="fila-sub">${esPrimero ? `Tus cuentas menos lo pendiente de ${soloMes(ant)}` : `Lo que te quedó de ${soloMes(ant)}`}</span></span><span class=${'fila-monto ' + (m.saldoInicial < 0 ? 'neg' : '')}>${dinero(m.saldoInicial)}</span><span class="chev-vacio"></span></li>
        <${Grupo} etiqueta="Entra" signo="+" monto=${m.entra} abierto=${abiertos.entra} onToggle=${() => toggle('entra')} clase="pos">
          <${Linea} item=${{ ...m.sueldo, recibidoAntes: m.recibidoAntes }} signo="+" onEditar=${setEdit} />
          ${m.bonos.map((b) => html`<${Linea} item=${b} signo="+" onEditar=${setEdit} />`)}
          ${m.recibidoAntes > 0 && html`<li class="fila"><span class="fila-txt"><span class="fila-tit">✓ Ya te llegó antes de ${soloMes(m.t)}</span><span class="fila-sub">Ya está en tus cuentas; no se suma otra vez</span></span><span class="fila-monto">−${dinero(m.recibidoAntes)}</span></li>`}
          ${m.cobradoAdelantado > 0 && html`<li class="fila"><span class="fila-txt"><span class="fila-tit">Cobros adelantados de meses siguientes</span></span><span class="fila-monto pos">+${dinero(m.cobradoAdelantado)}</span></li>`}
          ${m.extras > 0 && html`<li class="fila"><span class="fila-txt"><span class="fila-tit">Ingresos extra</span></span><span class="fila-monto pos">+${dinero(m.extras)}</span></li>`}
        <//>
        <${Grupo} etiqueta="Sale de tu cuenta" signo="−" monto=${m.salidasDebito} abierto=${abiertos.cuenta} onToggle=${() => toggle('cuenta')}>
          ${m.consumo.debito.filter((x) => x.monto > 0 || x.editable).map((x) => html`<${Linea} item=${x} signo="−" onEditar=${setEdit} sub=${detalleConsumo(x)} />`)}
        <//>
        <${Grupo} etiqueta=${html`Tarjetas<span class=${'fila-sub' + (todasPagadas ? ' pos' : '')}>${todasPagadas ? (m.tarjetas.pagadoAntes > 0 ? `✓ Ya las pagaste todas: ${dinero(m.tarjetas.pagadoAntes)} en ${soloMes(ant)} y ${dinero(pagadoTarjetas - m.tarjetas.pagadoAntes)} en ${soloMes(m.t)}` : `✓ Ya las pagaste todas (${dinero(pagadoTarjetas)})`) : pagadoTarjetas > 0 ? `Ya pagaste ${dinero(pagadoTarjetas)} de ${dinero(totalTarjetas)} · ${pagadas.length} de ${conPago.length} tarjetas` : 'Lo que pagas a cada una, con el ocio ya gastado'}</span>`} signo="−" monto=${tarjetasTotal} abierto=${abiertos.tarjetas} onToggle=${() => toggle('tarjetas')}>
          ${m.tarjetas.porTarjeta.map((g) => {
            const otros = g.consumo.filter((c) => !esOcio(c));
            const ocio = g.consumo.filter(esOcio);
            const compras = ocio.flatMap((c) => c.compras || []).sort((x, y) => (x.fecha < y.fecha ? 1 : -1));
            const ocioMonto = ocio.reduce((a, c) => a + c.monto, 0);
            if (!g.total && !g.anclado) return null;
            const est = estadoPago(g);
            const tj = config.tarjetas.find((x) => x.id === g.id);
            const rango = rangoCorte(tj, m.t);
            const estado = est.tipo === 'pagada' ? html`<span class="fila-sub pos">✓ Pagada${est.fecha ? ' el ' + fechaCorta(est.fecha) : ''}${g.dia ? ` · vencía el día ${g.dia}` : ''}</span>`
              : est.tipo === 'parcial' ? html`<span class="fila-sub">Pagaste ${dinero(g.pagado)}${est.fecha ? ' el ' + fechaCorta(est.fecha) : ''} · <strong>faltan ${dinero(est.falta)}</strong>${g.dia ? ` el día ${g.dia}` : ''}</span>`
              : g.dia ? html`<span class="fila-sub">Por pagar · día ${g.dia}</span>` : html`<span class="fila-sub">Por pagar</span>`;
            return html`<li class=${'sub-grupo' + (est.tipo === 'pagada' ? ' tj-pagada' : '')}>
              <div class="fila"><span class="fila-txt"><strong>💳 ${g.nombre}</strong>${estado}</span><span class="fila-monto">${est.tipo === 'pagada' ? html`<span class="pill pill-ok">Pagada</span> ` : ''}${dinero(g.total)}</span></div>
              ${g.anclado && html`<${SubLinea} texto=${`Saldo real al ${fechaCorta(g.anclado.fecha)}`} monto=${g.anclado.monto} onClick=${() => setSaldo({ g, mes: m.t })} />`}
              ${g.deudas.map((d) => html`<${SubLinea} texto=${d.concepto} monto=${d.monto} onClick=${() => setDeuda(d)} />`)}
              ${otros.map((c) => {
                const texto = `${c.nombre} (cargo de ${soloMes(ant)})`;
                const compras = c.compras || [];
                const mov = compras.length === 1 && (movs || []).find((x) => x.id === compras[0].id);
                // Fijo planeado: se cambia solo ese mes. Compra registrada: se edita la compra.
                const abrir = c.editable ? () => setEdit({ ...c, _mes: ant, contexto: `Es el cargo de ${mesLargo(ant)} a ${g.nombre}, que pagas en ${mesLargo(m.t)}. Solo cambia este mes.` })
                  : mov && editar ? () => editar(mov) : null;
                return html`<${SubLinea} texto=${texto} monto=${c.monto} onClick=${abrir} ajustado=${c.ajustado} />
                  ${!mov && compras.length > 1 && html`<ul class="compras">${compras.map((k) => {
                    const mk = (movs || []).find((x) => x.id === k.id);
                    return html`<li><button class="compra-btn" disabled=${!mk} onClick=${() => mk && editar && editar(mk)}><span>${fechaCorta(k.fecha)}${k.nota ? ' · ' + k.nota : ''}</span><span class="num">${dinero(k.monto)}</span></button></li>`;
                  })}</ul>`}`;
              })}
              ${ocioMonto > 0 && html`<div class="fila fila-sub"><span class="fila-txt">🎉 Ocio de ${soloMes(ant)} · ${compras.length} ${compras.length === 1 ? 'compra' : 'compras'}${rango ? html`<br /><span class="muted">Compras del ${rango.desde} al ${rango.hasta} (corte del día ${tj.corte})${est.tipo === 'pagada' ? ': ya incluidas en el pago que hiciste' : ''}</span>` : ''}</span><span>${dinero(ocioMonto)}</span></div>
              <ul class="compras">
                ${compras.map((k) => {
                  const ca = cat.get(k.categoria) || { icono: '📦', nombre: 'Otros' };
                  const mov = (movs || []).find((x) => x.id === k.id);
                  return html`<li><button class="compra-btn" disabled=${!mov} onClick=${() => mov && editar && editar(mov)}><span>${fechaCorta(k.fecha)} · ${ca.icono} ${ca.nombre}${k.nota ? ' · ' + k.nota : ''}</span><span class="num">${dinero(k.monto)}</span></button></li>`;
                })}
              </ul>`}
            </li>`;
          })}
          ${m.tarjetas.pagadoAntes > 0 && html`<li class="fila"><span class="fila-txt"><span class="fila-tit">✓ Ya pagado por adelantado</span><span class="fila-sub">Salió de tus cuentas antes de ${soloMes(m.t)}</span></span><span class="fila-monto pos">+${dinero(m.tarjetas.pagadoAntes)}</span></li>`}
          ${m.tarjetas.adelantos > 0 && html`<li class="fila"><span class="fila-txt"><span class="fila-tit">Adelantos de meses siguientes</span><span class="fila-sub">Pagos que hiciste este mes por adelantado</span></span><span class="fila-monto">−${dinero(m.tarjetas.adelantos)}</span></li>`}
          <${Linea} item=${{ ...m.tarjetas, nombre: 'Total de tarjetas (con ocio)' }} signo="−" onEditar=${setEdit} sub=${m.tarjetas.ajustado ? `Fijado a mano · calculado: ${dinero(m.tarjetas.plan)}` : 'Para cambiar algo, toca su renglón arriba (✎)'} />
        <//>
        ${(ocioPorGastar > 0 || gastadoOcio > 0) && html`<${Grupo} etiqueta=${html`Ocio de ${soloMes(ant)}: aún por gastar<span class="fila-sub">${presupuestoOcio != null ? `Presupuesto ${dinero(presupuestoOcio)} · ` : ''}ya gastaste ${dinero(gastadoOcio)}</span>`} signo="−" monto=${ocioPorGastar} abierto=${abiertos.ocio} onToggle=${() => toggle('ocio')}>
          ${ocioCargado > 0 && html`<li class="fila"><span class="fila-txt"><span class="fila-tit">Ya gastado con tarjeta</span><span class="fila-sub">${porTarjetaOcio.map((x) => `${x.nombre} ${dinero(x.monto)}`).join(' · ')} — ya está sumado en cada tarjeta, arriba</span></span><span class="fila-monto fila-sub">${dinero(ocioCargado)}</span></li>`}
          ${ocioEnEfectivo > 0 && html`<li class="fila"><span class="fila-txt"><span class="fila-tit">Ya gastado con débito</span><span class="fila-sub">Ya salió de tu cuenta</span></span><span class="fila-monto fila-sub">${dinero(ocioEnEfectivo)}</span></li>`}
          ${reservaItem
            ? html`<${Linea} item=${{ ...reservaItem, nombre: 'Aún por gastar', icono: null, monto: ocioPorGastar, contexto: `Tu presupuesto de ocio de ${mesLargo(ant)} (lo pagas en ${mesLargo(m.t)}). Lo que no gastes se queda en tu ahorro.` }} signo="" onEditar=${(x) => setEdit({ ...x, nombre: presu ? presu.nombre : 'Ocio', _mes: ant })}
                sub=${`Presupuesto ${dinero(reservaItem.presupuesto)} − ya gastado ${dinero(reservaItem.gastado)}. Toca para cambiar el presupuesto de ${soloMes(ant)}`} />`
            : html`<li class="fila"><span class="fila-txt"><span class="fila-tit">Aún por gastar</span><span class="fila-sub">${ocioPorGastar > 0 ? `Se sumará a la tarjeta con la que pagues (lo usual: ${usual}); baja con cada gasto que registras` : 'Ya gastaste todo el presupuesto'}</span></span><span class="fila-monto">${dinero(ocioPorGastar)}</span></li>`}
          <li><button class="enlace" onClick=${() => ir('disponible')}>Ver ocio por mes</button></li>
        <//>`}
        <li class="fila fila-total"><span class="fila-txt">Te queda</span><span class=${'fila-monto grande ' + (m.saldoInicial + m.queda < 0 ? 'neg' : '')}>${dinero(m.saldoInicial + m.queda)}</span><span class="chev-vacio"></span></li>
        <${Linea} item=${m.retiro} signo="−" onEditar=${setEdit} sub=${config.ahorro.retiroPct + '% del sueldo, a tu cuenta de retiro'} />
        <li class="fila"><span class="fila-txt fila-sub">Rendimientos estimados (${proy.esc.rendimiento}% anual)</span><span class="fila-monto fila-sub">+${dinero(m.rendimiento)}</span><span class="chev-vacio"></span></li>
        <li class="fila fila-total"><span class="fila-txt"><span class="fila-tit">Ahorro al cierre</span><span class="fila-sub">Incluye tu cuenta de retiro (${dinero(m.retiroSaldo)})</span></span><span class=${'fila-monto grande ' + (m.general + m.retiroSaldo < 0 ? 'neg' : 'pos')}>${dinero(m.general + m.retiroSaldo)}</span><span class="chev-vacio"></span></li>
        <li class="fila"><span class="fila-txt"><span class="fila-tit">Disponible (sin retiro)</span><span class="fila-sub">Lo que puedes usar: fondo de emergencia y enganche</span></span><span class=${'fila-monto ' + (m.general < 0 ? 'neg' : '')}>${dinero(m.general)}</span><span class="chev-vacio"></span></li>
      </ul>
      ${ocioPorGastar > 0 && html`<p class="impacto"><strong>Si no gastas los ${dinero(ocioPorGastar)} que te quedan de ocio de ${soloMes(ant)}, cerrarías ${soloMes(m.t)} con ${dinero(m.general + m.retiroSaldo + ocioPorGastar)}.</strong><span>El plan supone que gastas todo tu presupuesto. Cada gasto que registras baja lo que queda por gastar; si te pasas, baja el ahorro.</span></p>`}
      ${m.general < 0 && html`<p class="nota-alerta">⚠️ Terminas ${soloMes(m.t)} en negativo. Prueba bajar el ocio o el retiro de este mes, o mover un pago a un mes con bono.</p>`}
      ${nAjustes > 0 && html`<p class="muted chico">${nAjustes} ${nAjustes === 1 ? 'monto ajustado' : 'montos ajustados'} a mano este mes.</p>`}
    </section>

    <p class="muted chico">Toca un monto con ✎ para cambiarlo solo en ese mes; los meses siguientes se recalculan solos. Lo que cargues a tus tarjetas en ${soloMes(m.t)} (doctorado, internet, compras…) se paga en ${soloMes(sigM)}: lo ves en ${i < meses.length - 1 ? html`<button class="enlace" onClick=${() => setT(meses[i + 1].t)}>${mesLargo(sigM)} → Tarjetas</button>` : `${mesLargo(sigM)} → Tarjetas`}.</p>

    ${edit && html`<${EditarLinea} t=${edit._mes || m.t} item=${edit} onCerrar=${() => setEdit(null)} />`}
    ${deuda && html`<${EditarDeuda} config=${config} deuda=${deuda} onCerrar=${() => setDeuda(null)} />`}
    ${saldo && html`<${AjustarSaldoReal} tarjeta=${saldo.g} mesPago=${saldo.mes} onCerrar=${() => setSaldo(null)} />`}
  `;
}

// ---------- Siete años ----------
function SieteAnios({ config, ir }) {
  const [abierto, setAbierto] = useState(null);
  const proy = proyectar(config);
  const anual = resumenAnual(proy.meses);
  const fin = proy.meses[proy.meses.length - 1];
  const esc = proy.esc;
  const comp = Object.entries(config.escenarios).map(([k, e]) => {
    const p = proyectar(config, e);
    const u = p.meses[p.meses.length - 1];
    return { k, nombre: e.nombre, enganche: p.hitos.enganche, final: u ? u.general : 0, total: u ? u.general + u.retiroSaldo : 0 };
  });

  return html`
    <${Seg} etiqueta="Escenario" valor=${config.escenario} onCambio=${(v) => editarConfig((c) => { c.escenario = v; })}
      opciones=${Object.entries(config.escenarios).map(([k, e]) => ({ valor: k, texto: e.nombre }))} />
    <p class="supuestos">Sueldo +${esc.aumento}% al año · inflación ${esc.inflacion}% · rendimiento ${esc.rendimiento}% · doctorado +${esc.doctorado}% al año</p>
    <label class="interruptor">
      <input type="checkbox" checked=${config.incluirInciertos} onChange=${(e) => editarConfig((c) => { c.incluirInciertos = e.target.checked; })} />
      <span>Incluir ingresos no seguros (bono de marzo)</span>
    </label>

    <div class="hitos">
      <div class="hito"><span class="hito-ico">🛟</span><span class="muted">Fondo de emergencia</span><strong>${proy.hitos.fondo ? mesLargo(proy.hitos.fondo) : 'No se alcanza'}</strong></div>
      <div class="hito"><span class="hito-ico">🏡</span><span class="muted">Enganche de ${dineroCorto(config.metas.enganche)}</span><strong>${proy.hitos.enganche ? mesLargo(proy.hitos.enganche) : 'No se alcanza'}</strong></div>
      <div class="hito"><span class="hito-ico">💰</span><span class="muted">Ahorro en ${config.horizonte.slice(0, 4)}</span><strong>${dinero(fin ? fin.general : 0)}</strong></div>
      <div class="hito"><span class="hito-ico">🧓</span><span class="muted">Retiro en ${config.horizonte.slice(0, 4)}</span><strong>${dinero(fin ? fin.retiroSaldo : 0)}</strong></div>
      <div class="hito hito-ancho"><span class="hito-ico">💼</span><span class="muted">Total en ${config.horizonte.slice(0, 4)} (ahorro + retiro)</span><strong>${dinero(fin ? fin.general + fin.retiroSaldo : 0)}</strong></div>
    </div>

    ${proy.hitos.negativos.length > 0 &&
    html`<div class="aviso aviso-critico">
      <span>⚠️ <strong>Saldo negativo en ${proy.hitos.negativos.length} ${proy.hitos.negativos.length === 1 ? 'mes' : 'meses'}</strong>, el primero ${mesLargo(proy.hitos.negativos[0])}. Lo más bajo: ${dinero(proy.hitos.minimo.saldo)} en ${mesLargo(proy.hitos.minimo.t)}.</span>
      <button class="btn btn-chico" onClick=${() => { mesElegido = proy.hitos.negativos[0]; ir('meses'); }}>Ver</button>
    </div>`}

    <${Tarjeta} titulo="Ahorro proyectado">
      <${Grafica} meses=${proy.meses} config=${config} />
      <p class="muted chico">Toca la gráfica para ver cada mes. Los puntos son tus cierres reales.</p>
    <//>

    <${Tarjeta} titulo="Comparar escenarios">
      <table class="tabla">
        <thead><tr><th>Escenario</th><th>Enganche</th><th>Ahorro ${config.horizonte.slice(0, 4)}</th><th>Con retiro</th></tr></thead>
        <tbody>${comp.map((c) => html`<tr class=${c.k === config.escenario ? 'sel' : ''}><td>${c.nombre}</td><td>${c.enganche ? nombreMes(c.enganche) : '—'}</td><td class="num">${dineroCorto(c.final)}</td><td class="num"><strong>${dineroCorto(c.total)}</strong></td></tr>`)}</tbody>
      </table>
    <//>

    <${Tarjeta} titulo="Año por año">
      <p class="muted chico">Toca un año para ver sus meses, y un mes para abrirlo en “Mes por mes”.</p>
      <div class="tabla-scroll">
        <table class="tabla">
          <thead><tr><th>Año</th><th>Entra</th><th>Sale</th><th>Ahorro neto</th><th>Total</th></tr></thead>
          <tbody>
            ${anual.map((a) => html`
              <tr class="clic" onClick=${() => setAbierto(abierto === a.anio ? null : a.anio)}>
                <td><strong>${abierto === a.anio ? '▾' : '▸'} ${a.anio}</strong></td>
                <td class="num">${dineroCorto(a.ingresos)}</td>
                <td class="num">${dineroCorto(a.salidas)}</td>
                <td class=${'num ' + (a.flujo < 0 ? 'neg' : '')}>${dineroCorto(a.flujo)}</td>
                <td class=${'num ' + (a.general + a.retiroSaldo < 0 ? 'neg' : '')}><strong>${dineroCorto(a.general + a.retiroSaldo)}</strong></td>
              </tr>
              ${abierto === a.anio && proy.meses.filter((m) => m.t.startsWith(a.anio)).map((m) => html`<tr class="sub-fila clic" onClick=${() => { mesElegido = m.t; ir('meses'); }}>
                <td>${nombreMes(m.t)}</td>
                <td class="num">${dineroCorto(m.entra)}${m.totBonos ? ' 🎁' : ''}</td>
                <td class="num">${dineroCorto(m.salidasDebito + m.tarjetas.salida)}</td>
                <td class=${'num ' + (m.flujo < 0 ? 'neg' : '')}>${dineroCorto(m.flujo)}</td>
                <td class=${'num ' + (m.general + m.retiroSaldo < 0 ? 'neg' : '')}>${dineroCorto(m.general + m.retiroSaldo)}</td>
              </tr>`)}
            `)}
          </tbody>
        </table>
      </div>
      <p class="muted chico">🎁 mes con bono. El ahorro neto ya descuenta tu aportación al retiro. “Total” es todo lo que tendrías al cierre: tu ahorro más tu cuenta de retiro. Tu ahorro sin retiro lo ves en cada mes, en “Mes por mes”.</p>
    <//>
  `;
}

export function Plan({ config, ir, ruta, movs, editar }) {
  const modo = ruta === 'meses' ? 'meses' : 'plan';
  return html`<div class="pantalla">
    <h2 class="titulo-pant">Plan</h2>
    <${Seg} etiqueta="Vista" valor=${modo} onCambio=${(v) => ir(v)}
      opciones=${[{ valor: 'meses', texto: 'Mes por mes' }, { valor: 'plan', texto: `A ${config.horizonte.slice(0, 4)}` }]} />
    ${modo === 'meses' ? html`<${MesPorMes} config=${config} ir=${ir} movs=${movs} editar=${editar} />` : html`<${SieteAnios} config=${config} ir=${ir} />`}
  </div>`;
}
