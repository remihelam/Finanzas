// Ocio por mes: cuánto queda disponible en cada mes y qué gastos lo componen.
// Regla: cada gasto cuenta en el presupuesto del mes anterior a cuando lo pagas;
// con débito, en el mes de la compra.
import { html, useState, Barra, Hoja, Num, toast } from '../ui.js';
import { resumenMes, catalogo, nombreCuenta } from '../calculos.js';
import { mesConsumo } from '../modelo.js';
import { editarConfig } from '../store.js';
import { dinero, nombreMes, ymActual, addMonths, fechaCorta, rangoMeses } from '../fechas.js';

const soloMes = (t) => nombreMes(t, true).split(' ')[0];

// Meses a mostrar: del actual a 5 más, y hasta el último con gastos comprometidos.
export function mesesDeOcio(config, movs) {
  const desde = ymActual();
  let hasta = addMonths(desde, 5);
  const cats = new Set(config.presupuestos.flatMap((p) => p.categorias.map((c) => c.id)));
  for (const m of movs) if (m.tipo === 'gasto' && cats.has(m.categoria) && mesConsumo(m) > hasta) hasta = mesConsumo(m);
  return rangoMeses(desde, hasta);
}

// Resumen de un presupuesto en un mes: monto, comprometido, disponible y los gastos que lo forman.
export function ocioDelMes(config, movs, t, presuId) {
  const p = config.presupuestos.find((x) => x.id === presuId) || config.presupuestos[0];
  if (!p) return null;
  const r = resumenMes(config, movs, t).presupuestos.find((x) => x.id === p.id);
  const cats = new Set(p.categorias.map((c) => c.id));
  const gastos = movs
    .filter((m) => m.tipo === 'gasto' && cats.has(m.categoria) && mesConsumo(m) === t)
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
  return { t, presupuesto: p, monto: r.monto, comprometido: r.gastado, disponible: r.restante, gastos };
}

function EditarPresupuesto({ t, presu, monto, onCerrar }) {
  const [v, setV] = useState(Math.round(monto));
  const guardar = () => {
    editarConfig((c) => {
      c.ajustes = c.ajustes || {};
      c.ajustes[t] = { ...(c.ajustes[t] || {}), [presu.id]: Number(v) || 0 };
    });
    toast(`${presu.nombre} de ${soloMes(t)}: ${dinero(v)}`);
    onCerrar();
  };
  return html`<${Hoja} titulo=${`${presu.nombre} · ${nombreMes(t, true)}`} onCerrar=${onCerrar}>
    <div class="form">
      <label class="campo"><span class="campo-etq">Presupuesto para ${nombreMes(t, true)}</span><${Num} valor=${v} onCambio=${setV} /></label>
      <p class="muted chico">Solo cambia este mes. Para cambiarlo de aquí en adelante, ve a Más → Ocio y gasolina.</p>
      <div class="acciones"><button class="btn btn-primario" onClick=${guardar}>Guardar</button></div>
    </div>
  <//>`;
}

// "Se paga en enero: Santander $1,615 · Banamex $1,309 · y $6,927 aún por gastar (apartado en Amex)".
function comoSePaga(config, m) {
  const porCuenta = new Map();
  for (const g of m.gastos) {
    const k = config.tarjetas.some((x) => x.id === g.cuenta) ? g.cuenta : 'efectivo';
    porCuenta.set(k, (porCuenta.get(k) || 0) + Number(g.monto));
  }
  const partes = [...porCuenta.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k === 'efectivo' ? 'débito' : nombreCuenta(config, k)} ${dinero(v)}`);
  const usual = m.presupuesto.pago === 'tarjeta' ? nombreCuenta(config, m.presupuesto.tarjeta) : 'tu cuenta';
  const cerrado = m.t < ymActual();
  const resto = Math.max(0, m.disponible);
  let txt = `Ya cargado: ${partes.length ? partes.join(' · ') : 'nada aún'}.`;
  if (!cerrado && resto > 0) txt += ` Faltan ${dinero(resto)} por gastar, apartados en ${usual}.`;
  return `${txt} Todo se paga en ${soloMes(addMonths(m.t, 1))}.`;
}

export function Disponible({ config, movs, ir, editar }) {
  const [abierto, setAbierto] = useState(ymActual());
  const [edit, setEdit] = useState(null);
  const cat = catalogo(config);
  const presu = config.presupuestos[0];
  if (!presu) return html`<div class="pantalla"><p class="vacio">No tienes presupuestos.</p></div>`;
  const meses = mesesDeOcio(config, movs).map((t) => ocioDelMes(config, movs, t, presu.id));
  const tjUsual = config.tarjetas.find((x) => x.id === presu.tarjeta);

  return html`<div class="pantalla">
    <button class="volver" onClick=${() => ir('inicio')}>‹ Inicio</button>
    <h2 class="titulo-pant">${presu.nombre} por mes</h2>
    <div class="impacto">
      <strong>Cada gasto cuenta en el presupuesto del mes anterior a cuando lo pagas.</strong>
      <span>Si se paga en enero, sale de diciembre; si se paga en febrero, de enero. Con débito cuenta en el mes de la compra.${tjUsual ? ` Lo usual es pagarlo con ${tjUsual.nombre}.` : ''}</span>
    </div>
    <ul class="lista tarjeta lista-meses">
      ${meses.map((m) => {
        const ab = abierto === m.t;
        const estado = m.disponible < 0 ? 'critico' : m.comprometido > m.monto * 0.85 ? 'alerta' : 'bien';
        return html`<li>
          <button class="fila fila-btn mes-ocio" aria-expanded=${ab} onClick=${() => setAbierto(ab ? null : m.t)}>
            <span class="fila-txt">
              <span class="fila-tit">${nombreMes(m.t, true)}${m.t === ymActual() ? ' · este mes' : ''}</span>
              <span class="fila-sub">Se paga en ${soloMes(addMonths(m.t, 1))} · ${m.gastos.length} ${m.gastos.length === 1 ? 'gasto' : 'gastos'} · ${dinero(m.comprometido)} de ${dinero(m.monto)}</span>
              <${Barra} valor=${m.comprometido} max=${m.monto} estado=${estado} />
            </span>
            <span class=${'fila-monto ' + (m.disponible < 0 ? 'neg' : 'pos')}>${dinero(m.disponible)}<span class="fila-sub">disponible</span></span>
            <span class=${'chev-g' + (ab ? ' abierto' : '')} aria-hidden="true"></span>
          </button>
          ${ab && html`<ul class="detalle">
            <li class="fila"><span class="fila-txt fila-sub">${comoSePaga(config, m)}</span></li>
            ${m.gastos.map((g) => {
              const c = cat.get(g.categoria) || { icono: '📦', nombre: 'Otros' };
              return html`<li><button class="fila fila-btn" onClick=${() => editar(g)}>
                <span class="fila-txt"><span class="fila-tit">${c.icono} ${c.nombre}${g.nota ? ' · ' + g.nota : ''}</span>
                  <span class="fila-sub">Compra ${fechaCorta(g.fecha)} · ${nombreCuenta(config, g.cuenta)}${g.pagoMes ? ` · se paga en ${soloMes(g.pagoMes)}` : ''}</span></span>
                <span class="fila-monto">${dinero(g.monto)}</span>
              </button></li>`;
            })}
            ${!m.gastos.length && html`<li class="fila"><span class="fila-txt fila-sub">Todavía no hay gastos en este presupuesto.</span></li>`}
            <li><button class="enlace" onClick=${() => setEdit(m)}>Cambiar el presupuesto de ${soloMes(m.t)} (${dinero(m.monto)})</button></li>
          </ul>`}
        </li>`;
      })}
    </ul>
    ${edit && html`<${EditarPresupuesto} t=${edit.t} presu=${presu} monto=${edit.monto} onCerrar=${() => setEdit(null)} />`}
  </div>`;
}
