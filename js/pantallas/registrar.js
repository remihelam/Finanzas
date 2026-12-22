// Registro rápido: cuánto, en qué y con qué. Al tocar la forma de pago se guarda.
import { html, useState, useEffect, useRef, Hoja, Seg, Campo, Num, Interruptor, Dia, Icono, toast } from '../ui.js';
import { agregarMov, editarMov, borrarMov, getState, movimientos } from '../store.js';
import { catalogo, cuentasPago, pagoSugerido, resumenMes, mesDeTarjetas } from '../calculos.js';
import { mesConsumo, mesDePagoAuto, EXTRA } from '../modelo.js';
import { proyectar } from '../proyeccion.js';
import { armarDeudas } from '../resumen.js';
import { PagarTarjeta, cuentaDePago } from './pagar.js';
import { dinero, hoyIso, fechaCorta, fechaLimite, nombreMes, mesSolo, mayus, addMonths, parseYm } from '../fechas.js';

function ayer() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Mes al que corresponde un ingreso. La quincena que llega a fin de mes es la primera del mes siguiente,
// y un bono cuenta en su mes aunque se adelante o se atrase un poco.
function mesIngresoAuto(config, categoria, fecha) {
  const t = fecha.slice(0, 7);
  if (categoria === 'i-sueldo') return Number(fecha.slice(8, 10)) >= 28 ? addMonths(t, 1) : t;
  const b = config.bonos.find((x) => x.id === categoria);
  const k = b && [0, 1, -1, 2, -2].find((n) => parseYm(addMonths(t, n)).m === b.mes);
  return k ? addMonths(t, k) : t;
}

// "1234.5" → "1,234.5", conservando lo que se va escribiendo.
function conComas(m) {
  if (!m) return '0';
  const [e, d] = m.split('.');
  return (e ? Number(e).toLocaleString('es-MX') : '0') + (d !== undefined ? '.' + d : '');
}

// Flechas para moverse entre las opciones de una rejilla.
function flechas(e) {
  const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 'col', ArrowUp: '-col' }[e.key];
  if (!d || !e.target.classList.contains('opcion')) return;
  const ops = [...e.currentTarget.querySelectorAll('.opcion:not([disabled])')];
  const i = ops.indexOf(e.target);
  let j = i + d;
  if (typeof d === 'string') {
    // La más cercana en la fila de arriba o de abajo.
    const [y, x] = [e.target.offsetTop, e.target.offsetLeft];
    const otras = ops.filter((o) => (d === 'col' ? o.offsetTop > y : o.offsetTop < y));
    if (!otras.length) return;
    const fila = d === 'col' ? Math.min(...otras.map((o) => o.offsetTop)) : Math.max(...otras.map((o) => o.offsetTop));
    const cerca = otras.filter((o) => o.offsetTop === fila).sort((a, b) => Math.abs(a.offsetLeft - x) - Math.abs(b.offsetLeft - x))[0];
    j = ops.indexOf(cerca);
  }
  if (ops[j]) { e.preventDefault(); ops[j].focus(); }
}

const TECLAS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'borrar'];

export function Registrar({ config, onCerrar, prellenado }) {
  const [tipo, setTipo] = useState('gasto');
  const [monto, setMonto] = useState(prellenado && prellenado.monto ? String(Math.round(prellenado.monto)) : '');
  const [paso, setPaso] = useState(prellenado && prellenado.categoria ? 3 : 1);
  const [categoria, setCategoria] = useState(prellenado ? prellenado.categoria : null);
  const [fecha, setFecha] = useState(hoyIso());
  const [nota, setNota] = useState('');
  const [pago, setPago] = useState(null); // null: según el corte de cada tarjeta; si no, el mes que elegiste
  const [verMes, setVerMes] = useState(false);
  const [mesIng, setMesIng] = useState(null);
  const [tarjeta, setTarjeta] = useState(null);
  const caja = useRef();
  const n = Number(monto) || 0;
  const cat = catalogo(config);
  const elegida = cat.get(categoria);

  const tecla = (k) => setMonto((m) => {
    if (k === 'borrar') return m.slice(0, -1);
    if (k === '.') return m.includes('.') ? m : (m || '0') + '.';
    if (m.includes('.') ? m.split('.')[1].length >= 2 : m.length >= 8) return m;
    return m === '0' ? k : m + k;
  });
  const seguir = () => n > 0 && setPaso(2);

  // En la computadora se escribe el monto con el teclado y Enter avanza.
  useEffect(() => {
    if (paso !== 1 || tipo === 'pago') return;
    const k = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('.hoja-cab, input, select')) return;
      if (/^[0-9.]$/.test(e.key)) tecla(e.key);
      else if (e.key === 'Backspace') tecla('borrar');
      else if (e.key === 'Enter' && !e.target.closest('.seg')) seguir();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [paso, tipo, n]);
  useEffect(() => {
    const op = paso > 1 && caja.current && caja.current.querySelector('.opcion');
    if (op && window.matchMedia('(pointer: fine)').matches) op.focus({ preventScroll: true });
    const cuerpo = caja.current && caja.current.closest('.hoja-cuerpo');
    if (cuerpo) cuerpo.scrollTop = 0;
  }, [paso]);

  if (tarjeta) return html`<${PagarTarjeta} config=${config} tarjeta=${tarjeta.g} mesPago=${tarjeta.t} onCerrar=${onCerrar} />`;

  const elegir = (id) => { setCategoria(id); setPago(null); setVerMes(false); setMesIng(null); setPaso(3); };
  const guardarIngreso = () => {
    const id = agregarMov({ tipo: 'ingreso', monto: n, categoria, cuenta: 'efectivo', fecha, mesIngreso: mesIng || mesIngresoAuto(config, categoria, fecha), nota: nota.trim() || undefined });
    toast(`${elegida ? elegida.nombre : 'Ingreso'}: ${dinero(n)} recibido`, { texto: 'Deshacer', fn: () => borrarMov(id) });
    onCerrar();
  };

  const titulo = paso === 1 ? 'Registrar' : paso === 2 ? (tipo === 'ingreso' ? '¿Qué te llegó?' : '¿En qué lo gastaste?') : tipo === 'ingreso' ? '¿Cuándo llegó?' : '¿Cómo pagaste?';
  const sub = paso === 1 ? null : `${dinero(n)}${paso === 3 && elegida ? ` en ${elegida.nombre}` : ''}`;
  const atras = paso > 1 ? () => setPaso(prellenado && prellenado.categoria ? 1 : paso - 1) : null;

  return html`<${Hoja} titulo=${titulo} sub=${paso === 3 && tipo === 'ingreso' && elegida ? `${dinero(n)}, ${elegida.nombre}` : sub} onCerrar=${onCerrar} atras=${atras} completa>
    <div class="registro" ref=${caja} onKeyDown=${flechas}>
      ${paso === 1 && html`
        <${Seg} etiqueta="Qué quieres registrar" valor=${tipo} onCambio=${setTipo}
          opciones=${[{ valor: 'gasto', texto: 'Gasto' }, { valor: 'ingreso', texto: 'Ingreso' }, { valor: 'pago', texto: 'Pagar tarjeta' }]} />
        ${tipo === 'pago'
          ? html`<${ElegirTarjeta} config=${config} onElegir=${setTarjeta} />`
          : html`<div class=${'monto-grande' + (n ? '' : ' cero')} aria-live="polite" aria-label=${dinero(n)}><span class="cifra"><span class="peso">$</span>${conComas(monto)}</span></div>
            <div class="teclado">${TECLAS.map((k) => html`<button class="tecla" aria-label=${k === 'borrar' ? 'Borrar' : k === '.' ? 'Punto' : k} onClick=${() => tecla(k)}>${k === 'borrar' ? html`<${Icono} n="borrar" t=${26} />` : k}</button>`)}</div>
            <button class="btn btn-1 btn-ancho" style="min-height:54px" disabled=${!n} onClick=${seguir}>Continuar</button>`}`}
      ${paso === 2 && html`<${ElegirCategoria} config=${config} tipo=${tipo} onElegir=${elegir} />`}
      ${paso === 3 && html`
        <div class="chips">
          <button class="chip" aria-pressed=${fecha === hoyIso()} onClick=${() => setFecha(hoyIso())}>Hoy</button>
          <button class="chip" aria-pressed=${fecha === ayer()} onClick=${() => setFecha(ayer())}>Ayer</button>
          <input class="chip-fecha" type="date" value=${fecha} aria-label="Otra fecha" onInput=${(e) => e.target.value && setFecha(e.target.value)} />
        </div>
        <input placeholder="Nota (opcional)" aria-label="Nota" value=${nota} onInput=${(e) => setNota(e.target.value)} />
        ${tipo === 'ingreso'
          ? html`<${Corresponde} valor=${mesIng || mesIngresoAuto(config, categoria, fecha)} fecha=${fecha} extra=${categoria === 'i-extra'} onCambio=${setMesIng} />
              <button class="btn btn-1 btn-ancho" style="min-height:54px;margin-top:auto" onClick=${guardarIngreso}>Guardar ingreso</button>`
          : html`<${ElegirPago} config=${config} categoria=${categoria} n=${n} fecha=${fecha} nota=${nota} pago=${pago} setPago=${setPago} verMes=${verMes} setVerMes=${setVerMes} onCerrar=${onCerrar} />`}`}
    </div>
  <//>`;
}

function ElegirCategoria({ config, tipo, onElegir }) {
  const opcion = (c, nota) => html`<button class="opcion" key=${c.id} onClick=${() => onElegir(c.id)}><span class="op-ico">${c.icono || '📌'}</span>${c.nombre}${nota && html`<small>${nota}</small>`}</button>`;
  if (tipo === 'ingreso') return html`<div class="rejilla">${[...catalogo(config).values()].filter((c) => c.grupo === 'ingreso').map((c) => opcion(c))}</div>`;
  const t = hoyIso().slice(0, 7);
  const fijos = resumenMes(config, movimientos(), t).fijos.filter((f) => !f.retirado);
  const delMes = new Set(fijos.map((f) => f.id));
  const otros = config.fijos.filter((f) => !delMes.has(f.id) && (!f.hasta || f.hasta >= addMonths(t, -1)));
  return html`
    ${config.presupuestos.map((p) => html`${config.presupuestos.length > 1 && html`<h3 class="grupo-op">${p.nombre}</h3>`}<div class="rejilla">${p.categorias.map((c) => opcion(c))}</div>`)}
    <h3 class="grupo-op">Una compra que no es de tu presupuesto</h3>
    <div class="rejilla una">
      <button class="opcion ancha" onClick=${() => onElegir(EXTRA)}><span class="op-ico">⚡</span><span>Extraordinario<small>Se suma a la tarjeta con que lo pagues, sin tocar tu presupuesto.</small></span></button>
    </div>
    ${(fijos.length > 0 || otros.length > 0) && html`<h3 class="grupo-op">Gastos fijos de ${mesSolo(t)}</h3>
      <div class="rejilla">
        ${fijos.map((f) => opcion(f, f.pagado ? html`<span class="pos">Ya registrado</span>` : dinero(f.monto)))}
        ${otros.map((f) => opcion(f))}
      </div>`}`;
}

// Con qué pagaste. Debajo de cada tarjeta va el mes en que la pagas, según su corte.
function ElegirPago({ config, categoria, n, fecha, nota, pago, setPago, verMes, setVerMes, onCerrar }) {
  const usual = pagoSugerido(config, categoria) || (getState().prefs || {}).ultimaCuenta;
  const cuentas = cuentasPago(config);
  const orden = [...cuentas.filter((c) => c.id === usual), ...cuentas.filter((c) => c.id !== usual)];
  const mesCompra = fecha.slice(0, 7);
  const esTj = (id) => config.tarjetas.some((x) => x.id === id);
  const mesPago = (id) => (esTj(id) ? pago || mesDePagoAuto(config, id, fecha) : null);
  const autoUsual = (esTj(usual) && mesDePagoAuto(config, usual, fecha)) || addMonths(mesCompra, 1);

  // De qué presupuesto sale: el del mes anterior al pago (o el de la compra, si es con débito).
  const presu = config.presupuestos.find((p) => p.categorias.some((c) => c.id === categoria));
  const mesDe = (id) => (mesPago(id) ? addMonths(mesPago(id), -1) : mesCompra);
  const mesUsual = mesDe(usual);
  const r = presu && resumenMes(config, movimientos(), mesUsual).presupuestos.find((x) => x.id === presu.id);
  const queda = r ? r.restante - n : 0;

  const guardar = (id) => {
    const tj = config.tarjetas.find((x) => x.id === id);
    const pm = mesPago(id);
    const mov = { tipo: 'gasto', monto: n, categoria, cuenta: id, fecha, nota: nota.trim() || undefined };
    if (pm && pm !== addMonths(mesCompra, 1)) mov.pagoMes = pm;
    const idMov = agregarMov(mov);
    const c = catalogo(config).get(categoria);
    let texto = `${dinero(n)} en ${c ? c.nombre : 'gasto'}.`;
    if (presu) {
      const t = mesConsumo(mov);
      const p = resumenMes(config, movimientos(), t).presupuestos.find((x) => x.id === presu.id);
      texto += p.restante >= 0 ? ` Te quedan ${dinero(p.restante)} de ${mesSolo(t)}.` : ` Te pasaste por ${dinero(-p.restante)} en ${mesSolo(t)}.`;
    }
    if (tj && (!presu || pm !== addMonths(mesCompra, 1))) texto += ` Lo pagas con ${tj.nombre} en ${mesSolo(pm)}.`;
    toast(texto, { texto: 'Deshacer', fn: () => borrarMov(idMov) });
    onCerrar();
  };

  return html`
    ${presu && html`<p class=${'explica' + (queda < 0 ? ' ojo-f' : '')}>${queda >= 0 ? html`Te quedarían <b>${dinero(queda)}</b> de tu presupuesto de ${mesSolo(mesUsual)}.` : html`Te pasarías por <b>${dinero(-queda)}</b> en tu presupuesto de ${mesSolo(mesUsual)}.`}</p>`}
    <div class="rejilla cuentas">
      ${orden.map((c) => html`<button key=${c.id} class=${'opcion' + (c.id === usual ? ' usual' : '')} onClick=${() => guardar(c.id)}>${c.nombre}<small>${mesPago(c.id) ? `${c.id === usual ? 'se paga ' : ''}en ${mesSolo(mesPago(c.id))}` : fecha === hoyIso() ? 'sale hoy' : 'sale de tu cuenta'}</small></button>`)}
    </div>
    ${config.tarjetas.length > 0 && (verMes
      ? html`<div><p class="campo-etq">Con tarjeta se paga en</p><div class="chips" role="group" aria-label="Mes en que se paga">
          <button class="chip" aria-pressed=${!pago} onClick=${() => setPago(null)}>Según su corte</button>
          ${(autoUsual === mesCompra ? [0, 1, 2] : [1, 2, 3]).map((k) => { const m = addMonths(mesCompra, k); return html`<button class="chip" aria-pressed=${pago === m} onClick=${() => setPago(m)}>${mayus(mesSolo(m))}</button>`; })}
          <input class="chip-fecha" type="month" value=${pago || ''} aria-label="Otro mes" onInput=${(e) => e.target.value && setPago(e.target.value)} />
        </div></div>`
      : html`<p class="chico"><button class="enlace suave" onClick=${() => setVerMes(true)}>Cambiar el mes en que se paga</button></p>`)}`;
}

function Corresponde({ valor, fecha, extra, onCambio }) {
  const t = fecha.slice(0, 7);
  const ops = [...new Set([addMonths(t, -1), t, addMonths(t, 1), valor])].sort();
  return html`<div>
    <p class="campo-etq">Corresponde a</p>
    <div class="chips" role="group" aria-label="Mes al que corresponde">${ops.map((m) => html`<button class="chip" aria-pressed=${m === valor} onClick=${() => onCambio(m)}>${mayus(mesSolo(m))}</button>`)}</div>
    <p class="campo-ayuda">${extra ? 'Se suma a lo que entra ese mes en tu plan.' : 'Es el mes de tu plan donde lo esperabas. La quincena que llega a fin de mes es la primera del mes siguiente.'}</p>
  </div>`;
}

// Las tarjetas con algo por pagar, en orden de fecha.
function ElegirTarjeta({ config, onElegir }) {
  const filas = armarDeudas(config, proyectar(config)).filas.filter((f) => f.id && f.faltaReal > 0.5 && f.g.sinPlan > 0.5)
    .sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : (a.dia || 99) - (b.dia || 99)));
  const con = new Set(filas.map((f) => f.id));
  const sin = config.tarjetas.filter((x) => !con.has(x.id));
  const mt = mesDeTarjetas(config);
  const vacia = (tj) => ({ t: mt, g: { id: tj.id, nombre: tj.nombre, dia: tj.pago, total: 0, falta: 0, pagado: 0, programado: 0, programados: [], pagos: [] } });
  return html`<div>
    ${filas.length ? html`<ul class="lista">${filas.slice(0, 12).map((f) => html`<li key=${f.t + f.id}><button class="fila fila-btn" onClick=${() => onElegir(f)}>
      <${Dia} fecha=${fechaLimite(f.t, f.dia)} /><span class="f-txt"><span class="f-tit">${f.nombre}</span><span class="f-sub">Pago de ${nombreMes(f.t, f.t.slice(0, 4) !== hoyIso().slice(0, 4))}</span></span><span class="f-monto">${dinero(f.g.sinPlan || f.falta)}</span><${Icono} n="der" t=${18} clase="f-chev" /></button></li>`)}</ul>`
      : html`<p class="vacio">No tienes pagos de tarjeta pendientes.</p>`}
    ${sin.length > 0 && html`<h3 class="grupo-op" style="margin:18px 0 10px">Sin pagos pendientes</h3>
      <div class="chips">${sin.map((tj) => html`<button class="chip" onClick=${() => onElegir(vacia(tj))}>${tj.nombre}</button>`)}</div>`}
  </div>`;
}

// ---------- Editar un movimiento ----------
const CAMPOS = ['monto', 'categoria', 'cuenta', 'fecha', 'nota', 'pagoMes', 'mesPago', 'programado', 'mesIngreso', 'origen'];
export function EditarMov({ config, mov, onCerrar }) {
  const [m, setM0] = useState({ ...mov });
  // Al cambiar la fecha o la tarjeta, el mes de pago vuelve a calcularse con el corte.
  const setM = (y) => setM0((x) => (y.fecha !== x.fecha || y.cuenta !== x.cuenta ? { ...y, pagoMes: (y.fecha && mesDePagoAuto(config, y.cuenta, y.fecha)) || undefined } : y));
  const autoPago = m.fecha ? mesDePagoAuto(config, m.cuenta, m.fecha) || addMonths(m.fecha.slice(0, 7), 1) : null;
  const cat = catalogo(config);
  const grupo = (g) => [...cat.values()].filter((c) => c.grupo === g);
  const conTarjeta = config.tarjetas.some((x) => x.id === m.cuenta);
  const cuentas = config.ahorro.cuentas.filter((c) => c.destino !== 'retiro');
  const hay = (id, xs) => xs.some((c) => c.id === id);
  const opcion = (c) => html`<option value=${c.id}>${c.icono ? c.icono + ' ' : ''}${c.nombre}</option>`;

  const guardar = () => {
    const antes = Object.fromEntries(CAMPOS.map((k) => [k, mov[k]]));
    const normal = addMonths(m.fecha.slice(0, 7), 1);
    const pagoMes = m.tipo === 'gasto' && conTarjeta && m.pagoMes && m.pagoMes !== normal ? m.pagoMes : undefined;
    const extra = m.tipo === 'pago' ? { mesPago: m.mesPago || m.fecha.slice(0, 7), programado: m.programado || undefined, origen: m.origen || undefined } : m.tipo === 'ingreso' ? { mesIngreso: m.mesIngreso || m.fecha.slice(0, 7) } : {};
    editarMov(mov.id, { monto: Number(m.monto) || 0, categoria: m.categoria, cuenta: m.cuenta, fecha: m.fecha, nota: (m.nota || '').trim() || undefined, pagoMes, ...extra });
    toast('Cambios guardados', { texto: 'Deshacer', fn: () => editarMov(mov.id, antes) });
    onCerrar();
  };
  const eliminar = () => {
    borrarMov(mov.id);
    toast(`Eliminaste ${dinero(mov.monto)}`, { texto: 'Deshacer', fn: () => editarMov(mov.id, { deleted: false }) });
    onCerrar();
  };

  const mesP = conTarjeta ? addMonths(m.pagoMes || autoPago || addMonths(hoyIso().slice(0, 7), 1), -1) : (m.fecha || hoyIso()).slice(0, 7);
  const impacto = m.tipo !== 'gasto' || !m.fecha ? null
    : m.categoria === EXTRA ? `No sale de tu presupuesto. ${conTarjeta ? `Se suma al pago de ${mesSolo(m.pagoMes || autoPago)}.` : 'Sale de tu cuenta el día de la compra.'}`
    : (cat.get(m.categoria) || {}).grupo === 'fijo' ? `Cuenta como gasto fijo de ${mesSolo(mesP)}.`
    : `Cuenta en tu presupuesto de ${mesSolo(mesP)}.`;

  return html`<${Hoja} titulo=${{ gasto: 'Editar gasto', ingreso: 'Editar ingreso', pago: 'Editar pago de tarjeta' }[m.tipo]} sub=${fechaCorta(mov.fecha) + (mov.nota ? `, ${mov.nota}` : '')} onCerrar=${onCerrar}>
    <div class="form">
      <div class="dos-col">
        <${Campo} etiqueta="Monto"><${Num} valor=${m.monto} onCambio=${(v) => setM({ ...m, monto: v })} /><//>
        <${Campo} etiqueta=${m.tipo === 'gasto' ? 'Fecha de la compra' : 'Fecha'}><input type="date" value=${m.fecha} onInput=${(e) => e.target.value && setM({ ...m, fecha: e.target.value })} /><//>
      </div>
      ${m.tipo === 'gasto' && html`<${Campo} etiqueta="Categoría"><select value=${m.categoria} onChange=${(e) => setM({ ...m, categoria: e.target.value })}>
        ${!cat.has(m.categoria) && html`<option value=${m.categoria}>${(cat.get(m.categoria) || { nombre: 'Sin categoría' }).nombre}</option>`}
        ${config.presupuestos.map((p) => html`<optgroup label=${p.nombre}>${p.categorias.map(opcion)}</optgroup>`)}
        <optgroup label="Fuera del presupuesto">${grupo('extra').map(opcion)}${grupo('fijo').map(opcion)}</optgroup>
      </select><//>`}
      ${m.tipo === 'ingreso' && html`<${Campo} etiqueta="Qué es"><select value=${m.categoria} onChange=${(e) => setM({ ...m, categoria: e.target.value })}>
        ${!hay(m.categoria, grupo('ingreso')) && html`<option value=${m.categoria}>Ingreso</option>`}${grupo('ingreso').map(opcion)}
      </select><//>`}
      ${m.tipo === 'gasto' && html`<${Campo} etiqueta="Cómo pagaste"><select value=${m.cuenta} onChange=${(e) => setM({ ...m, cuenta: e.target.value })}>
        ${!hay(m.cuenta, cuentasPago(config)) && html`<option value=${m.cuenta}>Una tarjeta que ya quitaste</option>`}
        ${cuentasPago(config).map((c) => html`<option value=${c.id}>${c.nombre}</option>`)}</select><//>`}
      ${m.tipo === 'pago' && html`
        <div class="dos-col">
          <${Campo} etiqueta="Tarjeta"><select value=${m.cuenta} onChange=${(e) => setM({ ...m, cuenta: e.target.value })}>
            ${!hay(m.cuenta, config.tarjetas) && html`<option value=${m.cuenta}>Una que ya quitaste</option>`}
            ${config.tarjetas.map((c) => html`<option value=${c.id}>${c.nombre}</option>`)}</select><//>
          <${Campo} etiqueta="Pago de"><input type="month" value=${m.mesPago || m.fecha.slice(0, 7)} onInput=${(e) => e.target.value && setM({ ...m, mesPago: e.target.value })} /><//>
        </div>
        ${cuentas.length > 1 && html`<${Campo} etiqueta="De qué cuenta salió"><select value=${m.origen || (cuentaDePago(config) || {}).id} onChange=${(e) => setM({ ...m, origen: e.target.value })}>${cuentas.map((c) => html`<option value=${c.id}>${c.nombre}</option>`)}</select><//>`}
        <${Interruptor} valor=${m.programado} onCambio=${(v) => setM({ ...m, programado: v })}>Está programado, todavía no lo pago<//>`}
      ${m.tipo === 'ingreso' && html`<${Campo} etiqueta="Corresponde a" ayuda="La quincena de diciembre que te llegó el 30 de noviembre corresponde a diciembre."><input type="month" value=${m.mesIngreso || m.fecha.slice(0, 7)} onInput=${(e) => e.target.value && setM({ ...m, mesIngreso: e.target.value })} /><//>`}
      ${m.tipo === 'gasto' && conTarjeta && html`<${Campo} etiqueta="Mes en que la pagas" ayuda=${`Según el corte de la tarjeta es ${mesSolo(autoPago)}. Cámbialo solo si tu estado de cuenta dice otra cosa.`}><input type="month" value=${m.pagoMes || autoPago} onInput=${(e) => e.target.value && setM({ ...m, pagoMes: e.target.value })} /><//>`}
      <${Campo} etiqueta="Nota"><input value=${m.nota || ''} onInput=${(e) => setM({ ...m, nota: e.target.value })} /><//>
      ${impacto && html`<p class="explica">${impacto}</p>`}
      <div class="acciones">
        <button class="btn btn-mal" onClick=${eliminar}>Eliminar</button>
        <button class="btn btn-1" onClick=${guardar}>Guardar</button>
      </div>
    </div>
  <//>`;
}
