// Hojas de edición que usan varias pantallas.
import { html, useState, Hoja, Campo, Num, Seg, toast } from '../ui.js';
import { editarConfig } from '../store.js';
import { dinero, nombreMes, mesSolo, ymActual, addMonths, hoyIso, uid } from '../fechas.js';

// En el iPhone el selector de mes conserva el año actual: elegir "enero" en diciembre daría el enero
// que ya pasó, y esa deuda no se vería en ningún lado. Un pago nuevo siempre es de este mes en adelante.
export function mesDePagoFuturo(mes, desde = ymActual()) {
  let m = mes;
  while (m && m < desde) m = addMonths(m, 12);
  return m;
}

// ---------- ¿Cuánto tienes hoy? ----------
export function AjustarEfectivo({ config, actual, ancla, onCerrar }) {
  const cuentas = config.ahorro.cuentas.filter((c) => c.destino !== 'retiro');
  const previos = (ancla && ancla.cuentas) || Object.fromEntries(cuentas.map((c) => [c.id, c.saldo || 0]));
  const [vals, setVals] = useState(Object.fromEntries(cuentas.map((c) => [c.id, previos[c.id] ?? 0])));
  const [nueva, setNueva] = useState('');
  const total = Object.values(vals).reduce((a, v) => a + (Number(v) || 0), 0);
  const dif = Math.round(total - actual);
  const agregarCuenta = () => {
    const nombre = nueva.trim();
    if (!nombre) return;
    const id = 'a-' + uid().slice(0, 8);
    editarConfig((c) => { c.ahorro.cuentas.push({ id, nombre, saldo: 0, tasa: 0, destino: 'general' }); });
    setVals({ ...vals, [id]: 0 });
    setNueva('');
  };
  const guardar = () => {
    const porCuenta = Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, Number(v) || 0]));
    editarConfig((c) => { c.efectivoReal = { monto: total, al: Date.now(), fecha: hoyIso(), cuentas: porCuenta }; });
    toast(`Tienes hoy ${dinero(total)}`);
    onCerrar();
  };
  return html`<${Hoja} titulo="¿Cuánto tienes hoy?" sub=${`La app calcula ${dinero(actual)}`} onCerrar=${onCerrar}>
    <div class="form">
      <p class="suave">Escribe el saldo que ves en cada cuenta.</p>
      ${cuentas.map((c) => html`<${Campo} etiqueta=${c.nombre}><${Num} valor=${vals[c.id] ?? 0} onCambio=${(v) => setVals({ ...vals, [c.id]: v })} /><//>`)}
      <div class="tres">
        <input placeholder="Otra cuenta (Mercado Pago, efectivo…)" aria-label="Nombre de otra cuenta" value=${nueva} onInput=${(e) => setNueva(e.target.value)} />
        <button class="btn" disabled=${!nueva.trim()} onClick=${agregarCuenta}>Agregar</button>
      </div>
      <div class=${'explica' + (Math.abs(dif) >= 1 ? ' ojo-f' : '')}>
        <strong>Suman ${dinero(total)}</strong>
        <span>${Math.abs(dif) >= 1 ? `Son ${dinero(Math.abs(dif))} ${dif > 0 ? 'más' : 'menos'} de lo que calculaba la app. Al guardar, tu plan se corrige por esa diferencia.` : 'Coincide con lo que calculaba la app.'}</span>
      </div>
      <div class="acciones">
        ${ancla && html`<button class="btn" onClick=${() => { editarConfig((c) => { delete c.efectivoReal; }); toast('Se quitó el saldo que habías anotado'); onCerrar(); }}>Quitar ajuste</button>`}
        <button class="btn btn-1" onClick=${guardar}>Guardar</button>
      </div>
    </div>
  <//>`;
}

// ---------- Presupuesto de un mes ----------
export function EditarPresupuesto({ config, t, id, monto, gastado, onCerrar }) {
  const presu = config.presupuestos.find((x) => x.id === id);
  const [v, setV] = useState(Math.round(monto));
  const [alcance, setAlcance] = useState('mes');
  if (!presu) return null;
  const mesDicho = nombreMes(t, true);
  const ajustado = ((config.ajustes || {})[t] || {})[id] != null;
  const n = Number(v) || 0;
  const quitarAjuste = (c) => {
    const a = { ...((c.ajustes || {})[t] || {}) };
    delete a[id];
    if (Object.keys(a).length) c.ajustes[t] = a;
    else if (c.ajustes) delete c.ajustes[t];
  };
  const guardar = () => {
    editarConfig((c) => {
      if (alcance === 'mes') {
        c.ajustes = c.ajustes || {};
        c.ajustes[t] = { ...(c.ajustes[t] || {}), [id]: n };
      } else {
        const p = c.presupuestos.find((x) => x.id === id);
        p.cambios = [...(p.cambios || []).filter((x) => x.desde !== t), { desde: t, monto: n }];
        quitarAjuste(c);
      }
    });
    toast(`${presu.nombre}: ${dinero(n)} ${alcance === 'mes' ? `en ${mesSolo(t)}` : `desde ${mesDicho}`}`);
    onCerrar();
  };
  return html`<${Hoja} titulo="Cambiar presupuesto" sub=${`${presu.nombre}, ${mesDicho}`} onCerrar=${onCerrar}>
    <div class="form">
      <${Campo} etiqueta="Cuánto puedes gastar al mes"><${Num} valor=${v} onCambio=${setV} /><//>
      <${Seg} etiqueta="Desde cuándo aplica" valor=${alcance} onCambio=${setAlcance} opciones=${[{ valor: 'mes', texto: `Solo ${mesSolo(t)}` }, { valor: 'desde', texto: `Desde ${mesSolo(t)}` }]} />
      <p class="explica"><span>${gastado > 0 ? `Ya llevas ${dinero(gastado)}: ${n >= gastado ? `te quedarían ${dinero(n - gastado)}.` : `te pasarías por ${dinero(gastado - n)}.`}` : `Todavía no gastas nada de ${mesSolo(t)}.`}${alcance === 'desde' ? ' Los meses que ya cambiaste a mano conservan su monto.' : ''}</span></p>
      <div class="acciones">
        ${ajustado && html`<button class="btn" onClick=${() => { editarConfig(quitarAjuste); toast('Regresó al monto de siempre'); onCerrar(); }}>Volver al de siempre</button>`}
        <button class="btn btn-1" onClick=${guardar}>Guardar</button>
      </div>
    </div>
  <//>`;
}

// ---------- Un renglón del plan, solo en un mes ----------
export function EditarLinea({ t, item, onCerrar }) {
  const [v, setV] = useState(Math.round(item.monto));
  const guardar = () => {
    editarConfig((c) => {
      c.ajustes = c.ajustes || {};
      c.ajustes[t] = { ...(c.ajustes[t] || {}), [item.id]: Number(v) || 0 };
    });
    toast(`${item.nombre} de ${mesSolo(t)}: ${dinero(v)}`);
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
  return html`<${Hoja} titulo=${item.nombre} sub=${nombreMes(t, true)} onCerrar=${onCerrar}>
    <div class="form">
      ${item.contexto && html`<p class="suave">${item.contexto}</p>`}
      <${Campo} etiqueta=${`Monto en ${mesSolo(t)}`} ayuda=${`En tu plan son ${dinero(item.planBase != null ? item.planBase : item.plan)}. El cambio aplica solo a ${nombreMes(t, true)}.`}><${Num} valor=${v} onCambio=${setV} /><//>
      ${item.id === 'sueldo' && item.recibidoAntes > 0 && html`<p class="explica ojo-f">Ya registraste ${dinero(item.recibidoAntes)} de este sueldo y la app los descuenta sola. Aquí va el sueldo completo del mes.</p>`}
      ${item.id === 'tarjetas' && html`<p class="explica ojo-f">Si fijas el total a mano, los gastos que registres con tarjeta ya no lo moverán. Casi siempre conviene cambiar la tarjeta que no cuadra, en Pagos.</p>`}
      <div class="acciones">
        ${item.ajustado && html`<button class="btn" onClick=${restablecer}>Volver al plan</button>`}
        <button class="btn btn-1" onClick=${guardar}>Guardar</button>
      </div>
    </div>
  <//>`;
}

// ---------- Deudas capturadas ----------
export function EditarDeuda({ config, deuda, onCerrar }) {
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
    toast(`${tj ? tj.nombre + ': ' : ''}${dinero(monto)} en ${mesSolo(mesOk)}`);
    onCerrar();
  };
  const quitar = () => {
    editarConfig((c) => { c.deudas = c.deudas.filter((x) => x.id !== deuda.id); });
    toast(`Quitaste ${dinero(deuda.monto)} de ${tj ? tj.nombre : 'la tarjeta'}`, { texto: 'Deshacer', fn: () => editarConfig((c) => { c.deudas.push(deuda); }) });
    onCerrar();
  };
  return html`<${Hoja} titulo=${`Deuda en ${tj ? tj.nombre : 'tarjeta'}`} sub="Un saldo o meses sin intereses que capturaste" onCerrar=${onCerrar}>
    <div class="form">
      <div class="dos-col">
        <${Campo} etiqueta="Monto"><${Num} valor=${monto} onCambio=${setMonto} /><//>
        <${Campo} etiqueta="Mes en que la pagas"><input type="month" value=${mes} onInput=${(e) => e.target.value && setMes(e.target.value)} /><//>
      </div>
      ${mesOk !== mes && html`<p class="suave chico">${nombreMes(mes, true)} ya pasó, se toma como ${nombreMes(mesOk, true)}.</p>`}
      <${Campo} etiqueta="Concepto"><input value=${concepto} onInput=${(e) => setConcepto(e.target.value)} /><//>
      <div class="acciones">
        <button class="btn btn-mal" onClick=${quitar}>Quitar</button>
        <button class="btn btn-1" onClick=${guardar}>Guardar</button>
      </div>
    </div>
  <//>`;
}

export function NuevaDeuda({ config, tarjeta, onCerrar }) {
  const [d, setD] = useState({ mes: addMonths(ymActual(), 1), monto: null, concepto: '' });
  const tj = config.tarjetas.find((x) => x.id === tarjeta);
  const mes = mesDePagoFuturo(d.mes);
  const guardar = () => {
    const id = 'd-' + uid().slice(0, 8);
    editarConfig((c) => c.deudas.push({ id, tarjeta, mes, monto: d.monto, concepto: d.concepto.trim() || 'Pago' }));
    toast(`${tj ? tj.nombre + ': ' : ''}${dinero(d.monto)} en ${mesSolo(mes)}`, { texto: 'Deshacer', fn: () => editarConfig((c) => { c.deudas = c.deudas.filter((x) => x.id !== id); }) });
    onCerrar();
  };
  return html`<${Hoja} titulo=${`Agregar deuda${tj ? ' en ' + tj.nombre : ''}`} sub="Un saldo que ya traías o meses sin intereses" onCerrar=${onCerrar}>
    <div class="form">
      <div class="dos-col">
        <${Campo} etiqueta="Monto"><${Num} valor=${d.monto} onCambio=${(v) => setD({ ...d, monto: v })} /><//>
        <${Campo} etiqueta="Mes en que la pagas"><input type="month" value=${d.mes} onInput=${(e) => setD({ ...d, mes: e.target.value })} /><//>
      </div>
      ${mes && mes !== d.mes && html`<p class="suave chico">${nombreMes(d.mes, true)} ya pasó, se toma como ${nombreMes(mes, true)}.</p>`}
      <${Campo} etiqueta="Concepto"><input value=${d.concepto} placeholder="Ej. Pantalla a meses" onInput=${(e) => setD({ ...d, concepto: e.target.value })} /><//>
      <p class="explica"><span>Las compras nuevas no van aquí. Regístralas con el botón + para que cuenten en tu presupuesto y en el pago de la tarjeta.</span></p>
      <div class="acciones">
        <button class="btn" onClick=${onCerrar}>Cancelar</button>
        <button class="btn btn-1" disabled=${!d.monto || !d.mes} onClick=${guardar}>Guardar</button>
      </div>
    </div>
  <//>`;
}

// ---------- Lo que dice tu banco ----------
// Desde que lo anotas, solo se suman las compras nuevas con esa tarjeta.
export function AjustarSaldoReal({ tarjeta, mesPago, onCerrar }) {
  const [v, setV] = useState(Math.round(tarjeta.total));
  const guardar = () => {
    editarConfig((c) => {
      c.saldosReales = c.saldosReales || {};
      c.saldosReales[mesPago] = { ...(c.saldosReales[mesPago] || {}), [tarjeta.id]: { monto: Number(v) || 0, al: Date.now(), fecha: hoyIso() } };
    });
    toast(`${tarjeta.nombre}: tu banco dice ${dinero(v)}`);
    onCerrar();
  };
  const quitar = () => {
    editarConfig((c) => {
      const m = { ...((c.saldosReales || {})[mesPago] || {}) };
      delete m[tarjeta.id];
      c.saldosReales[mesPago] = m;
    });
    toast(`${tarjeta.nombre}: vuelve a lo que calcula la app`);
    onCerrar();
  };
  return html`<${Hoja} titulo=${`¿Qué dice tu banco de ${tarjeta.nombre}?`} sub=${`Pago de ${nombreMes(mesPago, true)}. La app calcula ${dinero(tarjeta.total)}`} onCerrar=${onCerrar}>
    <div class="form">
      <${Campo} etiqueta="Lo que debes pagar según tu banco"><${Num} valor=${v} onCambio=${setV} /><//>
      <p class="explica"><span>Este monto reemplaza lo que habías registrado, incluidos los fijos que ya se cobraron. Desde hoy, cada compra nueva con ${tarjeta.nombre} que entre en este pago se suma.</span></p>
      <div class="acciones">
        ${tarjeta.anclado && html`<button class="btn" onClick=${quitar}>Quitar ajuste</button>`}
        <button class="btn btn-1" onClick=${guardar}>Guardar</button>
      </div>
    </div>
  <//>`;
}
