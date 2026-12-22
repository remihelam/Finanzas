// Lo que da forma al plan: sueldo y bonos, gastos fijos y presupuestos.
import { html, useState, Pantalla, Seccion, Hoja, Campo, Num, Seg, Interruptor, Icono, Emoji, toast } from '../ui.js';
import { proyectar, escenarioActivo, sueldoPlan, montoFijo, presupuestoPlan } from '../proyeccion.js';
import { resumenMes } from '../calculos.js';
import { cambiarSueldo, mesesParciales } from '../simulador.js';
import { editarConfig } from '../store.js';
import { EditarPresupuesto } from './hojas.js';
import { dinero, nombreMes, mesSolo, mayus, MESES_LARGOS, uid, ymActual, addMonths, rangoMeses } from '../fechas.js';

export const VOLVER = { ruta: 'ajustes', nombre: 'Ajustes' };
export const n0 = (v) => (v == null || isNaN(Number(v)) ? 0 : Number(v));
const MESES_OPC = MESES_LARGOS.map((m, i) => html`<option value=${i + 1}>${mayus(m)}</option>`);
const mayor = (a, b) => (a && a > b ? a : b);

// Quita algo de una lista de la configuración y ofrece regresarlo a su lugar.
export function quitarDe(sacar, texto) {
  let i = -1, x = null;
  editarConfig((c) => { const lista = sacar.lista(c); i = lista.findIndex((k) => k.id === sacar.id); if (i >= 0) [x] = lista.splice(i, 1); });
  toast(texto, { texto: 'Deshacer', fn: () => x && editarConfig((c) => { const lista = sacar.lista(c); if (!lista.some((k) => k.id === x.id)) lista.splice(i, 0, x); }) });
}

// Montos que no siguen la regla. Los bonos los llevan por año; los gastos fijos, por periodo de meses.
const aFilas = (obj) => Object.entries(obj || {}).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => ({ k, v }));
const aObjeto = (filas) => Object.fromEntries(filas.filter((f) => f.k && f.v != null).map((f) => [String(f.k), f.v]));
// Junta en un periodo los meses seguidos que tienen el mismo monto.
export function aPeriodos(obj) {
  const out = [];
  for (const { k, v } of aFilas(obj)) {
    const u = out[out.length - 1];
    if (u && u.v === v && addMonths(u.a, 1) === k) u.a = k;
    else out.push({ de: k, a: k, v });
  }
  return out;
}
export function dePeriodos(ps) {
  const o = {};
  for (const p of ps) if (p.de && p.v != null) for (const t of rangoMeses(p.de, p.a && p.a > p.de ? p.a : p.de).slice(0, 240)) o[t] = p.v;
  return Object.keys(o).length ? o : undefined;
}

function OtrosAnios({ filas, onCambio }) {
  const poner = (i, x) => onCambio(filas.map((f, j) => (j === i ? { ...f, ...x } : f)));
  return html`<div role="group" aria-label="Años con otro monto">
    <p class="campo-etq">Años con otro monto</p>
    ${filas.map((f, i) => html`<div class="tres" style="margin-bottom:8px">
      <input type="number" inputmode="numeric" placeholder="Año" aria-label="Año" value=${f.k} onInput=${(e) => poner(i, { k: e.target.value })} />
      <${Num} etiqueta=${`Monto en ${f.k || 'ese año'}`} clase="monto-in" valor=${f.v} onCambio=${(v) => poner(i, { v })} />
      <button class="ico-btn" aria-label=${`Quitar ${f.k}`} onClick=${() => onCambio(filas.filter((_, j) => j !== i))}><${Icono} n="cerrar" t=${18} /></button>
    </div>`)}
    <button class="enlace" onClick=${() => onCambio([...filas, { k: String(Number(ymActual().slice(0, 4)) + 1), v: null }])}>Agregar un año</button>
    <p class="campo-ayuda">Por ejemplo, el año en que te toca solo una parte.</p>
  </div>`;
}

function OtrosMeses({ periodos, onCambio }) {
  const poner = (i, x) => onCambio(periodos.map((p, j) => (j === i ? { ...p, ...x } : p)));
  return html`<div role="group" aria-label="Meses con otro monto">
    <p class="campo-etq">Meses con otro monto</p>
    ${periodos.map((p, i) => html`<div class="periodo">
      <div class="dos-col">
        <${Campo} etiqueta="Desde"><input type="month" value=${p.de} onInput=${(e) => poner(i, { de: e.target.value, a: p.a < e.target.value ? e.target.value : p.a })} /><//>
        <${Campo} etiqueta="Hasta"><input type="month" value=${p.a} min=${p.de} onInput=${(e) => poner(i, { a: e.target.value })} /><//>
      </div>
      <div class="tres"><span class="suave">Cada mes</span><${Num} etiqueta="Monto de cada mes" valor=${p.v} min="0" onCambio=${(v) => poner(i, { v })} />
        <button class="ico-btn" aria-label="Quitar estos meses" onClick=${() => onCambio(periodos.filter((_, j) => j !== i))}><${Icono} n="cerrar" t=${18} /></button></div>
    </div>`)}
    <button class="enlace" onClick=${() => { const m = addMonths(ymActual(), 1); onCambio([...periodos, { de: m, a: m, v: null }]); }}>Agregar meses</button>
    <p class="campo-ayuda">Sirve para pausarlo (con 0) o para meses en que pagas otra cantidad.</p>
  </div>`;
}

// De dónde sale: tu cuenta o una tarjeta.
function FormaDePago({ config, item, onCambio }) {
  const valor = item.pago === 'tarjeta' ? item.tarjeta || 'tarjeta' : 'debito';
  return html`<${Campo} etiqueta="Cómo se paga" ayuda=${item.pago === 'tarjeta' ? 'Lo que se carga este mes lo pagas el siguiente.' : 'Sale de tu cuenta el mismo mes.'}>
    <select value=${valor} onChange=${(e) => { const v = e.target.value; onCambio(v === 'debito' ? { pago: 'debito', tarjeta: undefined } : { pago: 'tarjeta', tarjeta: v === 'tarjeta' ? undefined : v }); }}>
      <option value="debito">De mi cuenta (débito o efectivo)</option>
      ${config.tarjetas.map((t) => html`<option value=${t.id}>Con ${t.nombre}</option>`)}
      ${valor === 'tarjeta' && html`<option value="tarjeta">Con tarjeta, sin elegir cuál</option>`}
      ${valor !== 'debito' && valor !== 'tarjeta' && !config.tarjetas.some((t) => t.id === valor) && html`<option value=${valor}>Con una tarjeta que ya quitaste</option>`}
    </select>
  <//>`;
}
const conQue = (config, x) => (x.pago !== 'tarjeta' ? 'De tu cuenta' : `Con ${(config.tarjetas.find((k) => k.id === x.tarjeta) || { nombre: 'tarjeta' }).nombre}`);

export const Botones = ({ onQuitar, onGuardar, listo = true, quitar = 'Quitar', guardar = 'Guardar' }) => html`<div class="acciones">
  ${onQuitar && html`<button class="btn btn-mal" onClick=${onQuitar}>${quitar}</button>`}
  <button class="btn btn-1" disabled=${!listo} onClick=${onGuardar}>${guardar}</button>
</div>`;

// ---------- Sueldo y bonos ----------
export function Sueldo({ config }) {
  const [hoja, setHoja] = useState(null); // 'sueldo' | 'nuevo' | id de un bono
  const t = ymActual();
  const esc = escenarioActivo(config);
  const neto = sueldoPlan(config, esc, t);
  const proy = proyectar(config);
  const proximo = (b) => { const m = proy.meses.find((x) => x.t >= t && x.bonos.some((y) => y.id === b.id)); return m && { t: m.t, monto: m.bonos.find((y) => y.id === b.id).monto }; };
  const anio = proy.meses.filter((m) => m.t >= t).slice(0, 12);
  const entra = anio.reduce((a, m) => a + m.sueldo.monto + m.totBonos, 0);
  return html`<${Pantalla} titulo="Sueldo y bonos" volver=${VOLVER}>
    <${Seccion}>
      <div class="cuenta-ini" style="padding-bottom:4px"><p>Tu sueldo neto al mes<strong>${dinero(neto)}</strong></p><button class="btn" onClick=${() => setHoja('sueldo')}>Cambiar</button></div>
      <p class="nota-pie">Son ${dinero(neto / 2)} por quincena. ${esc.aumento > 0 ? `El plan supone que sube ${esc.aumento}% cada ${MESES_LARGOS[(config.sueldo.mesAumento || 1) - 1]}.` : 'El plan supone que no sube.'}${anio.length === 12 ? ` Con tus bonos, en los próximos 12 meses te entran ${dinero(entra)}.` : ''}</p>
    <//>
    <${Seccion} titulo="Bonos" sub="Toca uno para cambiarlo.">
      <ul class="lista">${[...config.bonos].sort((a, b) => a.mes - b.mes).map((b) => {
        const p = proximo(b);
        return html`<li key=${b.id}><button class="fila fila-btn" onClick=${() => setHoja(b.id)}>
          <span class="f-txt"><span class="f-tit">${b.nombre}</span><span class="f-sub">${[`Cada ${MESES_LARGOS[b.mes - 1]}`, !b.seguro && 'no es seguro'].filter(Boolean).join(', ')}</span></span>
          <span class="f-monto">${p ? html`${dinero(p.monto)}<span class="f-sub">${nombreMes(p.t, true)}</span>` : html`<span class="suave">No cuenta</span>`}</span><${Icono} n="der" t=${18} clase="f-chev" /></button></li>`;
      })}</ul>
      <button class="btn btn-ancho" style="margin-top:14px" onClick=${() => setHoja('nuevo')}><${Icono} n="mas" t=${20} />Agregar bono</button>
    <//>
    ${hoja === 'sueldo' && html`<${EditarSueldo} config=${config} neto=${neto} proy=${proy} onCerrar=${() => setHoja(null)} />`}
    ${hoja && hoja !== 'sueldo' && html`<${EditarBono} key=${hoja} config=${config} id=${hoja === 'nuevo' ? null : hoja} onCerrar=${() => setHoja(null)} />`}
  <//>`;
}

function EditarSueldo({ config, neto, proy, onCerrar }) {
  const hoy = ymActual();
  const [v, setV] = useState(Math.round(neto));
  // Si el sueldo de este mes ya te llegó completo, lo normal es que el nuevo empiece el que sigue.
  const [desde, setDesde] = useState(() => {
    const m = proy.meses.find((x) => x.t === hoy);
    const ya = m ? m.recibidos.filter((x) => x.categoria === 'i-sueldo').reduce((a, x) => a + x.monto, 0) : 0;
    return ya > 0 && ya >= m.sueldo.monto - 1 ? addMonths(hoy, 1) : hoy;
  });
  const [mes, setMes] = useState(config.sueldo.mesAumento || 1);
  const cambio = Math.round(n0(v)) !== Math.round(neto);
  // Meses en que solo te llega una parte: se avisa en cuánto quedan.
  const parciales = cambio && v > 0 ? Object.keys(mesesParciales(proy, desde)) : [];
  const nuevo = structuredClone(config);
  if (parciales.length) cambiarSueldo(nuevo, proy, desde, n0(v));
  const guardar = () => {
    const antes = { sueldo: config.sueldo, ajustes: config.ajustes };
    editarConfig((c) => {
      if (cambio) cambiarSueldo(c, proy, desde, n0(v));
      c.sueldo.mesAumento = Number(mes);
    });
    toast(cambio ? `Tu sueldo: ${dinero(v)} desde ${nombreMes(desde, true)}` : 'Cambios guardados', { texto: 'Deshacer', fn: () => editarConfig((c) => { c.sueldo = antes.sueldo; c.ajustes = antes.ajustes; }) });
    onCerrar();
  };
  return html`<${Hoja} titulo="Tu sueldo" onCerrar=${onCerrar}><div class="form">
    <${Campo} etiqueta="Sueldo neto al mes" ayuda=${v > 0 ? `Son ${dinero(v / 2)} por quincena.` : null}><${Num} valor=${v} min="0" onCambio=${setV} /><//>
    ${cambio && html`<${Campo} etiqueta="Desde" ayuda=${desde > hoy ? 'Los meses anteriores conservan tu sueldo de ahora.' : null}><input type="month" min=${hoy} value=${desde} onInput=${(e) => e.target.value && setDesde(mayor(e.target.value, hoy))} /><//>`}
    ${parciales.map((t) => html`<p class="explica" key=${t}>En ${nombreMes(t, true)} solo te llega una parte del sueldo. Pasa de ${dinero(config.ajustes[t].sueldo)} a ${dinero(nuevo.ajustes[t].sueldo)}.</p>`)}
    <${Campo} etiqueta="Mes en que te suben el sueldo" ayuda="Cuánto sube depende del escenario."><select value=${mes} onChange=${(e) => setMes(e.target.value)}>${MESES_OPC}</select><//>
    ${cambio && html`<p class="explica">Para comparar antes de cambiarlo, pruébalo en <a href="#simular" onClick=${onCerrar}>Simular</a>. Ahí no se guarda nada en tu plan.</p>`}
    <${Botones} listo=${v > 0} onGuardar=${guardar} />
  </div><//>`;
}

function EditarBono({ config, id, onCerrar }) {
  const anio = Number(ymActual().slice(0, 4)) + 1;
  const original = config.bonos.find((x) => x.id === id);
  const [b, setB] = useState(() => (original ? { ...original } : { nombre: '', mes: 6, monto: null, anioBase: anio, crece: false, seguro: true, desde: ymActual() }));
  const [modo, setModo] = useState(original && original.dias ? 'dias' : 'monto');
  const [exc, setExc] = useState(() => aFilas(b.montosPorAnio));
  const [nuevoId] = useState(() => 'b-' + uid().slice(0, 8));
  const pon = (x) => setB({ ...b, ...x });
  const porDias = (config.sueldo.neto / 30) * n0(b.dias);
  const guardar = () => {
    const limpio = { ...b, nombre: b.nombre.trim() || 'Bono', mes: Number(b.mes), dias: modo === 'dias' ? n0(b.dias) || undefined : undefined, monto: n0(b.monto), anioBase: n0(b.anioBase) || anio, montosPorAnio: aObjeto(exc), desde: b.desde || undefined };
    editarConfig((c) => {
      const x = c.bonos.find((y) => y.id === id);
      if (x) Object.assign(x, limpio);
      else c.bonos.push({ ...limpio, id: nuevoId });
    });
    toast(`${limpio.nombre} guardado`);
    onCerrar();
  };
  const quitar = () => { quitarDe({ lista: (c) => c.bonos, id }, `Quitaste ${original.nombre}`); onCerrar(); };
  return html`<${Hoja} titulo=${original ? original.nombre : 'Nuevo bono'} onCerrar=${onCerrar}><div class="form">
    <${Campo} etiqueta="Nombre"><input value=${b.nombre} placeholder="Ej. Bono de productividad" onInput=${(e) => pon({ nombre: e.target.value })} /><//>
    <${Campo} etiqueta="Mes en que llega"><select value=${b.mes} onChange=${(e) => pon({ mes: Number(e.target.value) })}>${MESES_OPC}</select><//>
    <${Seg} etiqueta="Cómo se calcula" valor=${modo} onCambio=${setModo} opciones=${[{ valor: 'monto', texto: 'Un monto' }, { valor: 'dias', texto: 'Días de sueldo' }]} />
    ${modo === 'dias'
      ? html`<${Campo} etiqueta="Cuántos días" ayuda=${b.dias ? `Son ${dinero(porDias)} con tu sueldo actual, y suben con cada aumento.` : null}><${Num} valor=${b.dias} min="0" onCambio=${(v) => pon({ dias: v })} /><//>`
      : html`<${Campo} etiqueta=${`Monto en ${b.anioBase}`}><${Num} valor=${b.monto} min="0" onCambio=${(v) => pon({ monto: v })} /><//>
          <${Interruptor} valor=${b.crece} onCambio=${(v) => pon({ crece: v })}>Sube igual que tu sueldo<//>`}
    <${Interruptor} valor=${b.seguro} onCambio=${(v) => pon({ seguro: v })}>Es seguro<small>${b.seguro ? 'Siempre cuenta en tu plan' : 'Solo cuenta si activas los ingresos no seguros'}</small><//>
    <details class="mas-info"><summary>Más opciones<${Icono} n="abajo" t=${16} /></summary><div class="form" style="margin-top:10px">
      <div class="dos-col">
        ${modo === 'monto' && html`<${Campo} etiqueta="Año del monto"><${Num} valor=${b.anioBase} onCambio=${(v) => pon({ anioBase: v })} /><//>`}
        <${Campo} etiqueta="Empieza en"><input type="month" value=${b.desde || ''} onInput=${(e) => pon({ desde: e.target.value })} /><//>
      </div>
      <${OtrosAnios} filas=${exc} onCambio=${setExc} />
      <${Campo} etiqueta="Nota"><input value=${b.nota || ''} onInput=${(e) => pon({ nota: e.target.value || undefined })} /><//>
    </div></details>
    <${Botones} onQuitar=${original && quitar} onGuardar=${guardar} />
  </div><//>`;
}

// ---------- Gastos fijos ----------
const AJUSTES = [
  ['ninguno', 'Siempre cuesta lo mismo'],
  ['inflacion', 'Sube con la inflación cada enero'],
  ['escalon', 'Sube una cantidad cada año'],
  ['porcentaje', 'Sube un porcentaje cada año'],
  ['colegiatura', 'Es colegiatura (según el escenario)'],
];
// Lo que cuesta hoy según su regla de aumentos, sin contar los meses con otro monto.
const montoDeHoy = (f, t, esc) => montoFijo({ ...f, desde: undefined, hasta: undefined, overrides: undefined, frecuencia: 'mensual' }, mayor(f.desde, t), esc);

export function Fijos({ config, movs }) {
  const [hoja, setHoja] = useState(null);
  const t = ymActual();
  const esc = escenarioActivo(config);
  const delMes = new Map(resumenMes(config, movs, t).fijos.map((f) => [f.id, f.monto]));
  const con = config.fijos.map((f) => ({ f, este: delMes.get(f.id) || 0, normal: montoDeHoy(f, t, esc) }));
  const vigente = (x) => !x.f.hasta || x.f.hasta >= t;
  const cadaMes = con.filter((x) => vigente(x) && x.f.frecuencia !== 'anual' && !(x.f.desde > t)).sort((a, b) => b.normal - a.normal);
  const alAnio = con.filter((x) => vigente(x) && x.f.frecuencia === 'anual' && !(x.f.desde > t));
  const luego = con.filter((x) => vigente(x) && x.f.desde > t);
  const fin = con.filter((x) => !vigente(x));
  const suma = (xs) => xs.reduce((a, x) => a + x.este, 0);
  const total = suma(con);
  const conTj = suma(con.filter((x) => x.f.pago === 'tarjeta'));
  const vuelve = (f) => rangoMeses(addMonths(t, 1), config.horizonte).find((m) => montoFijo(f, m, esc) > 0);

  const fila = ({ f, este, normal }) => {
    const anual = f.frecuencia === 'anual';
    const muestraMes = !anual && vigente({ f }) && !(f.desde > t);
    const sub = [conQue(config, f), anual ? `cada ${MESES_LARGOS[(f.mes || 1) - 1]}` : f.dia && `día ${f.dia}`, f.desde > t ? `desde ${nombreMes(f.desde, true)}` : f.hasta && `hasta ${nombreMes(f.hasta, true)}`].filter(Boolean).join(', ');
    const v = muestraMes && !este && vuelve(f);
    const nota = !muestraMes ? null : !este ? (v ? `En pausa, vuelve en ${nombreMes(v, true)}` : 'Este mes no se paga') : Math.abs(este - normal) >= 1 ? `Lo normal son ${dinero(normal)}` : null;
    return html`<li key=${f.id}><button class="fila fila-btn" onClick=${() => setHoja(f.id)}>
      <${Emoji}>${f.icono || '📌'}<//>
      <span class="f-txt"><span class="f-tit">${f.nombre}</span><span class="f-sub">${sub}</span>${nota && html`<span class="f-sub">${nota}</span>`}</span>
      <span class="f-monto">${dinero(muestraMes ? este : normal)}</span><${Icono} n="der" t=${18} clase="f-chev" /></button></li>`;
  };
  const grupo = (tit, xs) => xs.length > 0 && html`<${Seccion} titulo=${tit}><ul class="lista">${xs.map(fila)}</ul><//>`;
  return html`<${Pantalla} titulo="Gastos fijos" volver=${VOLVER}>
    <${Seccion}>
      <div class="cuenta-ini" style="padding-bottom:4px"><p>En ${mesSolo(t)} suman<strong>${dinero(total)}</strong></p><button class="btn" onClick=${() => setHoja('nuevo')}><${Icono} n="mas" t=${20} />Agregar</button></div>
      ${total > 0 && html`<p class="nota-pie">${conTj < 1 ? 'Todos salen de tu cuenta.' : total - conTj < 1 ? 'Todos se cargan a tarjetas.' : `${dinero(Math.round(total) - Math.round(conTj))} salen de tu cuenta y ${dinero(conTj)} se cargan a tarjetas.`}</p>`}
    <//>
    ${grupo('Cada mes', cadaMes)}${grupo('Una vez al año', alAnio)}${grupo('Empiezan después', luego)}${grupo('Ya terminaron', fin)}
    ${hoja && html`<${EditarFijo} key=${hoja} config=${config} id=${hoja === 'nuevo' ? null : hoja} onCerrar=${() => setHoja(null)} />`}
  <//>`;
}

function EditarFijo({ config, id, onCerrar }) {
  const t = ymActual();
  const esc = escenarioActivo(config);
  const original = config.fijos.find((x) => x.id === id);
  const montoIni = original ? Math.round(montoDeHoy(original, t, esc) * 100) / 100 : null;
  const [f, setF] = useState(() => (original ? { ...original, monto: Math.round(montoIni) } : { nombre: '', icono: '', monto: null, frecuencia: 'mensual', pago: 'debito', base: t, desde: t, ajuste: { tipo: 'ninguno' } }));
  const [exc, setExc] = useState(() => aPeriodos(original && original.overrides));
  const [nuevoId] = useState(() => 'f-' + uid().slice(0, 8));
  const pon = (x) => setF({ ...f, ...x });
  const a = f.ajuste || { tipo: 'ninguno' };
  const ponA = (x) => pon({ ajuste: { ...a, ...x } });
  const tarjeta = f.pago === 'tarjeta';
  const excHoy = exc.find((x) => x.de <= t && (x.a || x.de) >= t && x.v != null);
  const aMano = original && ((config.ajustes || {})[t] || {})[original.id];
  const guardar = () => {
    const cambioMonto = !original || Math.round(montoIni) !== n0(f.monto);
    const limpio = { ...f, nombre: f.nombre.trim() || 'Gasto fijo', icono: f.icono || '📌', dia: f.dia ? Math.min(31, Math.max(1, Math.round(n0(f.dia)))) : undefined, desde: f.desde || undefined, hasta: f.hasta || undefined, overrides: dePeriodos(exc), mes: f.frecuencia === 'anual' ? Number(f.mes || 1) : f.mes };
    if (a.tipo !== 'ninguno' || original) limpio.ajuste = { ...a, ...(a.valor != null ? { valor: n0(a.valor) } : {}), ...(a.mes ? { mes: Number(a.mes) } : {}) };
    // El monto que escribes es el de hoy: los aumentos se cuentan desde ahora.
    if (cambioMonto) { limpio.monto = n0(f.monto); limpio.base = mayor(limpio.desde, t); } else { limpio.monto = original.monto; limpio.base = original.base || (limpio.ajuste.tipo !== (original.ajuste || {}).tipo ? t : undefined); }
    editarConfig((c) => {
      const x = c.fijos.find((y) => y.id === id);
      if (x) Object.assign(x, limpio);
      else c.fijos.push({ ...limpio, id: nuevoId });
    });
    toast(`${limpio.nombre} guardado`);
    onCerrar();
  };
  const quitar = () => { quitarDe({ lista: (c) => c.fijos, id }, `Quitaste ${original.nombre}`); onCerrar(); };
  return html`<${Hoja} titulo=${original ? original.nombre : 'Nuevo gasto fijo'} onCerrar=${onCerrar}><div class="form">
    <div class="tres" style="align-items:end">
      <${Campo} etiqueta="Ícono"><input class="ico-in" value=${f.icono || ''} placeholder="📌" maxlength="8" onInput=${(e) => pon({ icono: e.target.value })} /><//>
      <div style="flex:1"><${Campo} etiqueta="Nombre"><input value=${f.nombre} placeholder="Ej. Seguro del coche" onInput=${(e) => pon({ nombre: e.target.value })} /><//></div>
    </div>
    <div class="dos-col">
      <${Campo} etiqueta="Monto"><${Num} valor=${f.monto} min="0" onCambio=${(v) => pon({ monto: v })} /><//>
      <${Campo} etiqueta="Cada cuándo"><select value=${f.frecuencia} onChange=${(e) => pon({ frecuencia: e.target.value, mes: f.mes || 1 })}><option value="mensual">Cada mes</option><option value="anual">Una vez al año</option></select><//>
    </div>
    ${(aMano != null || excHoy) && html`<p class="explica">${aMano != null ? `En ${mesSolo(t)} son ${dinero(aMano)} porque lo cambiaste a mano en Plan, solo para ese mes. Aquí va el monto normal.` : `En ${mesSolo(t)} son ${dinero(excHoy.v)}. Está anotado abajo, en los meses con otro monto. Aquí va el monto normal.`}</p>`}
    <${FormaDePago} config=${config} item=${f} onCambio=${pon} />
    <div class="dos-col">
      ${f.frecuencia === 'anual'
        ? html`<${Campo} etiqueta="En qué mes"><select value=${f.mes || 1} onChange=${(e) => pon({ mes: Number(e.target.value) })}>${MESES_OPC}</select><//>`
        : html`<${Campo} etiqueta=${tarjeta ? 'Día en que se cobra' : 'Día de pago'}><${Num} valor=${f.dia} min="1" placeholder="Sin fecha" onCambio=${(v) => pon({ dia: v })} /><//>`}
      <${Campo} etiqueta=${tarjeta ? 'Último cargo' : 'Último mes'}><input type="month" value=${f.hasta || ''} onInput=${(e) => pon({ hasta: e.target.value })} /><//>
    </div>
    ${tarjeta && f.hasta && html`<p class="suave chico">El último cargo es en ${nombreMes(f.hasta, true)} y lo pagas en ${nombreMes(addMonths(f.hasta, 1), true)}.</p>`}
    <details class="mas-info"><summary>Más opciones<${Icono} n="abajo" t=${16} /></summary><div class="form" style="margin-top:10px">
      <${Campo} etiqueta=${tarjeta ? 'Primer cargo' : 'Empieza en'}><input type="month" value=${f.desde || ''} onInput=${(e) => pon({ desde: e.target.value })} /><//>
      <${Campo} etiqueta="Cómo cambia con los años"><select value=${a.tipo} onChange=${(e) => ponA({ tipo: e.target.value })}>${AJUSTES.map(([v, x]) => html`<option value=${v}>${x}</option>`)}</select><//>
      ${['escalon', 'porcentaje', 'colegiatura'].includes(a.tipo) && html`<div class="dos-col">
        ${a.tipo !== 'colegiatura' && html`<${Campo} etiqueta=${a.tipo === 'escalon' ? 'Cuántos pesos sube' : 'Qué porcentaje sube'}><${Num} valor=${a.valor} onCambio=${(v) => ponA({ valor: v })} /><//>`}
        <${Campo} etiqueta="Mes en que sube"><select value=${a.mes || 1} onChange=${(e) => ponA({ mes: Number(e.target.value) })}>${MESES_OPC}</select><//>
      </div>`}
    </div></details>
    <${OtrosMeses} periodos=${exc} onCambio=${setExc} />
    <${Botones} onQuitar=${original && quitar} listo=${n0(f.monto) > 0 || !!original} onGuardar=${guardar} />
  </div><//>`;
}

// ---------- Presupuestos ----------
export function Presupuestos({ config, movs }) {
  const [hoja, setHoja] = useState(null); // { que: 'monto' | 'datos' | 'cat' | 'cambio', p, … }
  const t = ymActual();
  const gastado = (p, x) => (resumenMes(config, movs, x).presupuestos.find((y) => y.id === p.id) || { gastado: 0 }).gastado;
  const esc = escenarioActivo(config);
  const monto = (p, x = t) => { const a = ((config.ajustes || {})[x] || {})[p.id]; return a != null ? a : presupuestoPlan(p, x, esc); };
  const cerrar = () => setHoja(null);
  const quitarCambio = (p, c) => {
    editarConfig((x) => { const q = x.presupuestos.find((y) => y.id === p.id); q.cambios = q.cambios.filter((y) => !(y.desde === c.desde && y.monto === c.monto)); });
    toast(`Quitaste el cambio de ${nombreMes(c.desde, true)}`, { texto: 'Deshacer', fn: () => editarConfig((x) => { x.presupuestos.find((y) => y.id === p.id).cambios.push(c); }) });
  };
  return html`<${Pantalla} titulo="Presupuestos" volver=${VOLVER}>
    ${config.presupuestos.map((p) => {
      const fijado = ((config.ajustes || {})[t] || {})[p.id] != null;
      const cambios = [...(p.cambios || [])].sort((a, b) => (a.desde < b.desde ? -1 : 1));
      const soloMes = Object.entries(config.ajustes || {}).filter(([k, a]) => k > t && a[p.id] != null).sort();
      return html`<${Seccion} key=${p.id} titulo=${p.nombre} accion=${html`<button class="enlace" onClick=${() => setHoja({ que: 'datos', p })}>Editar</button>`} sub=${`${conQue(config, p)}. ${p.crece ? 'Sube con la inflación cada enero.' : 'No sube con la inflación.'}`}>
        <div class="cuenta-ini" style="padding:14px 0 4px"><p>En ${mesSolo(t)}<strong>${dinero(monto(p))}</strong></p><button class="btn" onClick=${() => setHoja({ que: 'monto', p })}>Cambiar</button></div>
        ${fijado && html`<p class="nota-pie">Cambiaste solo ${mesSolo(t)}. Lo normal son ${dinero(presupuestoPlan(p, t, esc))}.</p>`}

        <h3 class="sub-tit">Cambios que vienen</h3>
        <ul class="lista">
          ${soloMes.map(([k, a]) => html`<li class="fila"><span class="f-txt"><span class="f-tit">${mayus(nombreMes(k, true))}</span><span class="f-sub">Solo ese mes</span></span><button class="f-monto editable" onClick=${() => setHoja({ que: 'monto', p, t: k })}>${dinero(a[p.id])}</button></li>`)}
          ${cambios.map((c) => html`<li class="fila"><span class="f-txt"><span class="f-tit">Desde ${nombreMes(c.desde, true)}</span>${c.desde <= t && html`<span class="f-sub">Ya empezó</span>`}</span><span class="f-monto">${dinero(c.monto)}</span><button class="ico-btn" aria-label=${`Quitar el cambio de ${nombreMes(c.desde, true)}`} onClick=${() => quitarCambio(p, c)}><${Icono} n="cerrar" t=${18} /></button></li>`)}
        </ul>
        ${!cambios.length && !soloMes.length && html`<p class="suave" style="padding:10px 0 4px">Todos los meses siguen igual.</p>`}
        <p style="padding-top:10px"><button class="enlace" onClick=${() => setHoja({ que: 'cambio', p })}>Programar un cambio</button></p>

        <h3 class="sub-tit">Categorías</h3>
        <ul class="lista">${p.categorias.map((c) => html`<li key=${c.id}><button class="fila fila-btn" onClick=${() => setHoja({ que: 'cat', p, c })}><${Emoji}>${c.icono}<//><span class="f-txt f-tit">${c.nombre}</span><${Icono} n="der" t=${18} clase="f-chev" /></button></li>`)}</ul>
        <p style="padding-top:10px"><button class="enlace" onClick=${() => setHoja({ que: 'cat', p, c: null })}>Agregar categoría</button></p>
      <//>`;
    })}
    <${Seccion}>
      <p class="sec-sub" style="margin:0 0 14px">Un presupuesto es lo que te permites gastar al mes en algo que varía.</p>
      <button class="btn btn-ancho" onClick=${() => setHoja({ que: 'datos', p: null })}><${Icono} n="mas" t=${20} />Agregar presupuesto</button>
    <//>
    ${hoja && hoja.que === 'monto' && html`<${EditarPresupuesto} config=${config} t=${hoja.t || t} id=${hoja.p.id} monto=${monto(hoja.p, hoja.t || t)} gastado=${gastado(hoja.p, hoja.t || t)} onCerrar=${cerrar} />`}
    ${hoja && hoja.que === 'datos' && html`<${EditarDatosPresu} config=${config} p=${hoja.p} onCerrar=${cerrar} />`}
    ${hoja && hoja.que === 'cat' && html`<${EditarCategoria} p=${hoja.p} c=${hoja.c} onCerrar=${cerrar} />`}
    ${hoja && hoja.que === 'cambio' && html`<${ProgramarCambio} p=${hoja.p} onCerrar=${cerrar} />`}
  <//>`;
}

function EditarDatosPresu({ config, p, onCerrar }) {
  const [x, setX] = useState(() => (p ? { nombre: p.nombre, pago: p.pago, tarjeta: p.tarjeta, crece: p.crece } : { nombre: '', pago: 'debito', crece: true, monto: null }));
  const guardar = () => {
    editarConfig((c) => {
      const q = p && c.presupuestos.find((y) => y.id === p.id);
      const datos = { ...x, nombre: x.nombre.trim() || 'Presupuesto' };
      if (q) Object.assign(q, datos);
      else c.presupuestos.push({ ...datos, monto: n0(x.monto), id: 'p-' + uid().slice(0, 8), base: ymActual(), cambios: [], categorias: [] });
    });
    toast(p ? 'Cambios guardados' : 'Presupuesto agregado. Falta agregarle categorías.');
    onCerrar();
  };
  const quitar = () => { quitarDe({ lista: (c) => c.presupuestos, id: p.id }, `Quitaste ${p.nombre}`); onCerrar(); };
  return html`<${Hoja} titulo=${p ? p.nombre : 'Nuevo presupuesto'} onCerrar=${onCerrar}><div class="form">
    <${Campo} etiqueta="Nombre"><input value=${x.nombre} placeholder="Ej. Viajes" onInput=${(e) => setX({ ...x, nombre: e.target.value })} /><//>
    ${!p && html`<${Campo} etiqueta="Cuánto al mes"><${Num} valor=${x.monto} min="0" onCambio=${(v) => setX({ ...x, monto: v })} /><//>`}
    <${FormaDePago} config=${config} item=${x} onCambio=${(v) => setX({ ...x, ...v })} />
    <${Interruptor} valor=${x.crece} onCambio=${(v) => setX({ ...x, crece: v })}>Sube con la inflación cada enero<//>
    <${Botones} onQuitar=${p && config.presupuestos.length > 1 && quitar} onGuardar=${guardar} />
  </div><//>`;
}

function EditarCategoria({ p, c, onCerrar }) {
  const [x, setX] = useState({ icono: c ? c.icono : '', nombre: c ? c.nombre : '' });
  const guardar = () => {
    editarConfig((k) => {
      const cs = k.presupuestos.find((y) => y.id === p.id).categorias;
      const y = c && cs.find((z) => z.id === c.id);
      const datos = { nombre: x.nombre.trim(), icono: x.icono.trim() || '🏷️' };
      if (y) Object.assign(y, datos);
      else cs.push({ id: 'c-' + uid().slice(0, 8), ...datos });
    });
    toast(c ? 'Cambios guardados' : `${x.nombre.trim()} agregada`);
    onCerrar();
  };
  const quitar = () => { quitarDe({ lista: (k) => k.presupuestos.find((y) => y.id === p.id).categorias, id: c.id }, `Quitaste ${c.nombre}. Sus gastos se conservan.`); onCerrar(); };
  return html`<${Hoja} titulo=${c ? c.nombre : 'Nueva categoría'} sub=${p.nombre} onCerrar=${onCerrar}><div class="form">
    <div class="tres" style="align-items:end">
      <${Campo} etiqueta="Ícono"><input class="ico-in" value=${x.icono} placeholder="🏷️" maxlength="8" onInput=${(e) => setX({ ...x, icono: e.target.value })} /><//>
      <div style="flex:1"><${Campo} etiqueta="Nombre"><input value=${x.nombre} placeholder="Ej. Transporte" onInput=${(e) => setX({ ...x, nombre: e.target.value })} /><//></div>
    </div>
    <p class="suave chico">El ícono es un emoji. En el Mac se abren con Control + Comando + Espacio.</p>
    <${Botones} onQuitar=${c && quitar} listo=${!!x.nombre.trim()} onGuardar=${guardar} />
  </div><//>`;
}

function ProgramarCambio({ p, onCerrar }) {
  const [x, setX] = useState({ desde: addMonths(ymActual(), 1), monto: null });
  const guardar = () => {
    editarConfig((c) => { const q = c.presupuestos.find((y) => y.id === p.id); q.cambios = [...(q.cambios || []).filter((y) => y.desde !== x.desde), { desde: x.desde, monto: n0(x.monto) }]; });
    toast(`${p.nombre}: ${dinero(x.monto)} desde ${nombreMes(x.desde, true)}`);
    onCerrar();
  };
  return html`<${Hoja} titulo="Programar un cambio" sub=${p.nombre} onCerrar=${onCerrar}><div class="form">
    <p class="suave">Sirve, por ejemplo, para subirlo cuando termines de pagar algo.</p>
    <div class="dos-col">
      <${Campo} etiqueta="Desde"><input type="month" value=${x.desde} onInput=${(e) => e.target.value && setX({ ...x, desde: e.target.value })} /><//>
      <${Campo} etiqueta="Cuánto al mes"><${Num} valor=${x.monto} min="0" onCambio=${(v) => setX({ ...x, monto: v })} /><//>
    </div>
    <${Botones} listo=${x.monto != null} onGuardar=${guardar} />
  </div><//>`;
}
