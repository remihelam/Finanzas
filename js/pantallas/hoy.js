// Hoy: cuánto puedes gastar, con cuánto cierras el mes, qué sigue y cómo vienen los próximos meses.
import { html, useState, Pantalla, Banda, Tira, Regla, Seccion, Plegable, Estado, Aviso, Medidor, Icono, Dia, toast } from '../ui.js';
import { proyectar, pagosProgramados } from '../proyeccion.js';
import { resumenMes, catalogo, registroHoy, mesDeCierreSugerido } from '../calculos.js';
import { cuentaDelMes, agenda, ritmo, claseMes, totalMes } from '../resumen.js';
import { editarConfig, agregarMov, borrarMov } from '../store.js';
import { Columnas } from '../graficas.js';
import { PagarTarjeta, confirmarProgramado } from './pagar.js';
import { AjustarEfectivo } from './hojas.js';
import { dinero, dineroCorto, nombreMes, mesSolo, mayus, ymActual, addMonths, hoyIso, fechaDia, fechaLarga, fechaMini, diasEntre, ultimoDia, enumerar } from '../fechas.js';

const TONO = { bien: 'bien', ojo: 'ojo', mal: 'mal' };

// Qué significa la cifra del presupuesto, en una oración.
export function fraseRitmo(p, k, t) {
  const fin = Number(ultimoDia(t).slice(8));
  if (!(p.monto > 0) && !(p.gastado > 0)) return 'No tienes presupuesto para este mes.';
  if (p.restante < 0) return k.quedan > 1 ? `Lo que gastes de aquí al ${fin} sale de tu ahorro.` : 'Lo que gastaste de más sale de tu ahorro.';
  if (p.restante < 1) return 'Ya usaste todo el presupuesto del mes.';
  if (k.quedan <= 1) return 'Hoy es el último día del mes.';
  const dias = `en los ${k.quedan} días que faltan`;
  if (k.estado === 'ojo') return `Vas más rápido que el mes. Te alcanza para ${dinero(k.porDia)} al día ${dias}.`;
  return `Vas bien: puedes gastar ${dinero(k.porDia)} al día ${dias}.`;
}

export function Hoy({ config, movs, ir, abrirRegistro, editar }) {
  const t = ymActual();
  const hoy = hoyIso();
  const proy = proyectar(config);
  const r = resumenMes(config, movs, t);
  const [principal, ...otros] = r.presupuestos;
  const k = principal && ritmo(principal, t, hoy);
  const cuenta = cuentaDelMes(config, movs, proy);
  const [pagar, setPagar] = useState(null);

  const sigue = agenda(config, movs, proy, hoy);
  const tocaHoy = pagosProgramados(movs).filter((p) => p.fecha <= hoy);
  const vencidas = sigue.filter((x) => x.tipo === 'tarjeta' && x.estado.clase === 'vencida');
  const negativos = proy.meses.slice(0, 13).filter((m) => m.general < 0);
  // El mes anterior se pide hasta que lo cierres; el actual, desde el día 28.
  const cierre = mesDeCierreSugerido(config);
  const tocaCierre = config.ahorro.fechaCorte < cierre && (cierre < hoy.slice(0, 7) || Number(hoy.slice(8, 10)) >= 28);
  const sinRegistro = new Date().getHours() >= 19 && !registroHoy(movs);
  const nombreTj = (id) => (config.tarjetas.find((x) => x.id === id) || {}).nombre || 'Tarjeta';
  const hayAvisos = tocaHoy.length || vencidas.length || negativos.length || tocaCierre || sinRegistro;

  const proximos = [1, 2, 3].map((n) => {
    const m = addMonths(t, n);
    const x = principal && resumenMes(config, movs, m).presupuestos.find((y) => y.id === principal.id);
    return { t: m, nombre: mayus(mesSolo(m)), valor: dinero(x ? x.restante : 0), nota: x && x.gastado > 0 ? `ya usaste ${dinero(x.gastado)}` : null };
  });

  return html`<${Pantalla} titulo=${mayus(fechaLarga(hoy))} tono=${k ? TONO[k.estado] : 'bien'} clase="ancha">
    <div class="cuerpo dos">
      <div class="pila">
        ${principal && html`<${Banda} orden=${0}
          etiqueta=${principal.restante < 0 ? `Te pasaste en ${principal.nombre.toLowerCase()}` : `Te quedan para ${principal.nombre.toLowerCase()}`}
          cifra=${dinero(Math.abs(principal.restante))}
          icono=${k.estado === 'bien' ? 'bien' : 'alerta'} frase=${fraseRitmo(principal, k, t)}
          despues=${html`<${Tira} etiqueta="Presupuesto de los próximos meses" meses=${proximos} onSel=${(m) => ir('gastos/' + m)} />`}>
          <${Regla} gastado=${principal.gastado} monto=${principal.monto} dia=${k.dia} dias=${k.dias}
            texto=${`Llevas ${dinero(principal.gastado)} de ${dinero(principal.monto)}. Hoy es día ${k.dia} de ${k.dias}.`} />
          <p class="banda-lleva">Llevas ${dinero(principal.gastado)} de ${dinero(principal.monto)}</p>
        <//>`}

        ${hayAvisos ? html`<div class="avisos" style="order:1">
          ${tocaHoy.map((p) => html`<${Aviso} tono=${p.fecha < hoy ? 'mal' : 'ojo'} accion=${{ texto: 'Ya lo pagué', fn: () => confirmarProgramado(p, nombreTj(p.cuenta)) }}>
            ${p.fecha < hoy ? `Programaste ${dinero(p.monto)} de ${nombreTj(p.cuenta)} para el ${fechaDia(p.fecha)}. ¿Lo pagaste?` : `Hoy toca pagar ${dinero(p.monto)} de ${nombreTj(p.cuenta)}.`}<//>`)}
          ${vencidas.length > 0 && html`<${Aviso} tono="mal" accion=${{ texto: 'Ver', fn: () => ir('pagos/' + vencidas[0].t) }}>
            ${vencidas.length === 1 ? `${vencidas[0].nombre} venció el ${fechaMini(vencidas[0].fecha)}: faltan ${dinero(vencidas[0].monto)}.` : `${vencidas.length} tarjetas vencidas sin marcar como pagadas: ${dinero(vencidas.reduce((a, x) => a + x.monto, 0))}.`}<//>`}
          ${negativos.length > 0 && html`<${Aviso} tono="mal" accion=${{ texto: 'Revisar', fn: () => ir('plan/' + negativos[0].t) }}>
            ${negativos.length === 1 ? `Con tu plan, ${nombreMes(negativos[0].t, true)} cierra en ${dinero(negativos[0].general)}.` : `Con tu plan, ${negativos.length} meses cierran en negativo. El primero es ${nombreMes(negativos[0].t, true)}.`}<//>`}
          ${tocaCierre && html`<${Aviso} icono="calendario" accion=${{ texto: 'Cerrar mes', fn: () => ir('ahorro') }}>Anota tus saldos para cerrar ${mesSolo(cierre)}.<//>`}
          ${sinRegistro && html`<${Aviso} icono="gastos" accion=${{ texto: 'Registrar', fn: () => abrirRegistro() }}>Hoy no has registrado gastos.<//>`}
        </div>` : ''}

        <${Sigue} config=${config} items=${sigue} hoy=${hoy} onPagar=${setPagar} />
      </div>

      <div class="pila">
        ${cuenta && html`<${TuDinero} config=${config} movs=${movs} c=${cuenta} ir=${ir} editar=${editar} primera=${!hayAvisos} />`}
        ${otros.length > 0 && html`<${Seccion} orden=${4} titulo="Otros presupuestos">
          <ul class="lista">${otros.map((p) => html`<li><a class="bar-btn" href="#gastos" style="text-decoration:none">
            <span class="bar-top"><b>${p.nombre}</b><span class="num">${dinero(p.restante)}</span></span>
            <${Medidor} valor=${p.gastado} max=${p.monto} tono=${{ bien: 'bien', ojo: 'ojo', mal: 'mal' }[ritmo(p, t, hoy).estado]} texto=${`Llevas ${dinero(p.gastado)} de ${dinero(p.monto)}`} />
            <span class="f-sub">${`Llevas ${dinero(p.gastado)} de ${dinero(p.monto)}`}</span></a></li>`)}</ul>
        <//>`}
        <${Cierres} proy=${proy} ir=${ir} />
        <${Ahorro} config=${config} proy=${proy} />
      </div>
    </div>
    ${pagar && html`<${PagarTarjeta} config=${config} tarjeta=${pagar.g} mesPago=${pagar.t} onCerrar=${() => setPagar(null)} />`}
  <//>`;
}

// ---------- Tu dinero ----------
function TuDinero({ config, movs, c, ir, editar, primera }) {
  const [ab, setAb] = useState({});
  const [ajustar, setAjustar] = useState(false);
  const cat = catalogo(config);
  const mes = mesSolo(c.mt);
  const toggle = (k) => setAb({ ...ab, [k]: !ab[k] });
  const cuentas = c.e.ancla && c.e.ancla.cuentas ? Object.entries(c.e.ancla.cuentas).filter(([, v]) => v).map(([id, v]) => ({ nombre: (config.ahorro.cuentas.find((x) => x.id === id) || {}).nombre || 'Cuenta', v })) : [];
  const recibidos = c.m.recibidos;
  return html`<${Seccion} orden=${2} clase=${primera ? 'primera' : ''} titulo="Tu dinero" accion=${html`<button class="enlace" onClick=${() => setAjustar(true)}>¿No cuadra?</button>`}>
    <div class="cuenta">
      <div class="cuenta-ini"><p>Tienes hoy en tus cuentas<strong class=${c.e.monto < 0 ? 'neg' : ''}>${dinero(c.e.monto)}</strong></p></div>
      <ul class="lista">
        ${c.faltaPagar > 0
          ? html`<${Plegable} abierto=${ab.pagar} onToggle=${() => toggle('pagar')} ico=${html`<span class="signo">−</span>`} tit=${`Falta pagar en ${mes}`} monto=${dinero(c.faltaPagar)}
              sub=${[c.nTarjetas > 0 && `${c.nTarjetas} ${c.nTarjetas === 1 ? 'tarjeta' : 'tarjetas'}`, c.fijos.length > 0 && enumerar(c.fijos.map((f) => f.nombre)), c.pendientes.length > 0 && 'pendientes del cierre'].filter(Boolean).join(' · ')}>
              <div class="desglose">
                ${c.tarjetas > 0 && html`<button class="d-lin" onClick=${() => ir('pagos/' + c.mt)}><span>Tarjetas</span><span class="num">${dinero(c.tarjetas)}</span></button>`}
                ${c.fijos.map((f) => html`<div class="d-lin"><span>${f.nombre}${f.t < c.mt ? ` de ${mesSolo(f.t)}` : ''}</span><span class="num">${dinero(f.monto)}</span></div>`)}
                ${c.pendientes.map((f) => html`<div class="d-lin"><span>${f.nombre}</span><span class="num">${dinero(f.monto)}</span></div>`)}
              </div>
            <//>`
          : html`<li class="fila"><span class="signo">−</span><span class="f-txt"><span class="f-tit">Falta pagar en ${mes}</span><${Estado} tono="ok">Ya pagaste todo<//></span><span class="f-monto">$0</span></li>`}
        ${c.ocioPorGastar > 0.5 && html`<li class="fila"><span class="signo">−</span><span class="f-txt"><span class="f-tit">Lo que aún puedes gastar</span><span class="f-sub">De tu presupuesto; si no lo usas, se queda en tu ahorro</span></span><span class="f-monto">${dinero(c.ocioPorGastar)}</span></li>`}
        ${c.cobros.length > 0 || recibidos.length > 0
          ? html`<${Plegable} abierto=${ab.recibir} onToggle=${() => toggle('recibir')} ico=${html`<span class="signo">+</span>`} tit=${`Falta recibir en ${mes}`} monto=${html`<span class=${c.faltaRecibir > 0 ? 'pos' : ''}>${dinero(c.faltaRecibir)}</span>`}
              sub=${c.faltaRecibir > 0 ? enumerar(c.cobros.map((x) => x.nombre), 2) : html`<${Estado} tono="ok">Ya te llegó todo<//>`}>
              <div class="desglose">
                ${c.cobros.map((x) => html`<div class="d-lin"><span>${x.nombre}${x.nota && html`<small>${x.nota}</small>`}</span><span class="num">${dinero(x.monto)}</span></div>`)}
                ${recibidos.map((x) => {
                  const mov = movs.find((y) => y.id === x.id);
                  return html`<button class="d-lin" disabled=${!mov} onClick=${() => mov && editar(mov)}><span>${x.nota || (cat.get(x.categoria) || {}).nombre || 'Ingreso'}<small>Llegó el ${fechaDia(x.fecha)}</small></span><span class="num pos">${dinero(x.monto)}</span></button>`;
                })}
              </div>
            <//>`
          : html`<li class="fila"><span class="signo">+</span><span class="f-txt"><span class="f-tit">Falta recibir en ${mes}</span></span><span class="f-monto">$0</span></li>`}
        ${Math.abs(c.rendimiento + c.otros) >= 1 && html`<li class="fila"><span class="signo">${c.rendimiento + c.otros < 0 ? '−' : '+'}</span><span class="f-txt"><span class="f-tit">Rendimientos${c.otros ? ' y otros ajustes' : ''}</span></span><span class="f-monto">${dinero(Math.abs(c.rendimiento + c.otros))}</span></li>`}
      </ul>
      <div class="cuenta-total"><span>Cierras ${mes} con</span><strong class=${c.cierre < 0 ? 'neg' : ''}>${dinero(c.cierre)}</strong></div>
    </div>
    <details class="mas-info"><summary>De dónde sale<${Icono} n="abajo" t=${16} /></summary>
      <p>${c.e.ancla ? `El ${fechaDia(c.e.ancla.fecha)} anotaste ${dinero(c.e.ancla.monto)}${cuentas.length > 1 ? ` (${cuentas.map((x) => `${x.nombre} ${dinero(x.v)}`).join(', ')})` : ''}.` : `Partes de tus saldos al cierre de ${nombreMes(config.ahorro.fechaCorte, true)}.`} Desde entonces entraron ${dinero(c.e.entradas)} y salieron ${dinero(c.e.salidas)}. Baja con cada pago o gasto con débito que registras; lo que compras con tarjeta baja hasta que la pagas.</p>
    </details>
    ${ajustar && html`<${AjustarEfectivo} config=${config} actual=${c.e.monto} ancla=${c.e.ancla} onCerrar=${() => setAjustar(false)} />`}
  <//>`;
}

// ---------- Lo que sigue ----------
const TOPE = 7;
function Sigue({ config, items, hoy, onPagar }) {
  const [todo, setTodo] = useState(false);
  const mesHoy = hoy.slice(0, 7);
  const grupos = new Map();
  for (const x of items) {
    const g = x.fecha && x.fecha < hoy ? 'atrasado' : x.fecha ? x.fecha.slice(0, 7) : x.t < mesHoy ? 'atrasado' : x.t;
    if (!grupos.has(g)) grupos.set(g, []);
    grupos.get(g).push(x);
  }
  const mt = config.ahorro.fechaCorte >= mesHoy ? addMonths(config.ahorro.fechaCorte, 1) : mesHoy;
  const listo = !items.some((x) => x.t <= mt && x.tipo !== 'ingreso' && x.tipo !== 'retiro');
  let van = 0;
  const visibles = [...grupos.entries()].sort(([a], [b]) => (a === 'atrasado' ? -1 : b === 'atrasado' ? 1 : a < b ? -1 : 1));
  return html`<${Seccion} orden=${3} titulo="Lo que sigue" accion=${html`<a class="enlace" href="#pagos">Ver pagos</a>`}>
    ${listo && html`<p class="sec-sub"><${Estado} tono="ok">${mayus(mesSolo(mt))} ya quedó pagado<//></p>`}
    ${!items.length && html`<p class="vacio">No hay pagos ni depósitos pendientes.</p>`}
    ${visibles.map(([g, xs]) => {
      if (!todo && van >= TOPE) return null;
      const ver = todo ? xs : xs.slice(0, TOPE - van);
      van += ver.length;
      const sale = xs.filter((x) => x.tipo !== 'ingreso').reduce((a, x) => a + x.monto, 0);
      const entra = xs.filter((x) => x.tipo === 'ingreso').reduce((a, x) => a + x.monto, 0);
      return html`<h3 class="sub-tit">${g === 'atrasado' ? 'Atrasado' : mayus(mesSolo(g))}<span>${[sale > 0 && `salen ${dinero(sale)}`, entra > 0 && `entran ${dinero(entra)}`].filter(Boolean).join(' · ')}</span></h3>
        <ul class="lista">${ver.map((x) => html`<${Pendiente} key=${x.id} x=${x} hoy=${hoy} config=${config} onPagar=${onPagar} />`)}</ul>`;
    })}
    ${!todo && items.length > TOPE && html`<button class="btn btn-ancho" style="margin-top:14px" onClick=${() => setTodo(true)}>Ver ${items.length - TOPE} más</button>`}
  <//>`;
}

function Pendiente({ x, hoy, config, onPagar }) {
  const dias = x.fecha ? diasEntre(hoy, x.fecha) : null;
  const cuando = dias == null ? 'Sin fecha' : dias < 0 ? `Hace ${-dias} ${dias === -1 ? 'día' : 'días'}` : dias === 0 ? 'Hoy' : dias === 1 ? 'Mañana' : `En ${dias} días`;
  const mes = mesSolo(x.t);

  // Lo de un mes que ya pasó se guarda con fecha de ese mes, para que cuente donde tocaba.
  const pagarFijo = () => {
    const fecha = x.t < hoy.slice(0, 7) ? x.fecha || ultimoDia(x.t) : hoy;
    const id = agregarMov({ tipo: 'gasto', categoria: x.f.id, monto: x.monto, cuenta: 'efectivo', fecha, nota: `${x.nombre} de ${mes}` });
    toast(`${x.nombre}: ${dinero(x.monto)} pagado`, { texto: 'Deshacer', fn: () => borrarMov(id) });
  };
  const recibir = () => {
    const id = agregarMov({ tipo: 'ingreso', categoria: x.categoria, monto: x.monto, fecha: hoy, mesIngreso: x.t, cuenta: 'efectivo', nota: x.categoria === 'i-sueldo' ? x.nombre : `${x.nombre} de ${mes}` });
    toast(`${x.nombre}: ${dinero(x.monto)} recibido`, { texto: 'Deshacer', fn: () => borrarMov(id) });
  };
  // Un pendiente del cierre sale de tu cuenta de menor rendimiento, así el arranque no cambia.
  const pagarCorte = () => {
    const antes = structuredClone(config.ahorro);
    editarConfig((c) => {
      c.ahorro.pendientes = c.ahorro.pendientes.filter((_, j) => j !== x.i);
      const cuenta = c.ahorro.cuentas.filter((y) => y.destino !== 'retiro').sort((a, b) => (a.tasa || 0) - (b.tasa || 0))[0];
      if (cuenta) cuenta.saldo = (cuenta.saldo || 0) - x.monto;
    });
    toast(`${x.nombre}: ${dinero(x.monto)} pagado`, { texto: 'Deshacer', fn: () => editarConfig((c) => { c.ahorro = antes; }) });
  };

  const tono = x.tipo === 'ingreso' || x.sinAccion ? null : dias != null && dias < 0 ? 'mal' : dias != null && dias <= 7 ? 'ojo' : null;
  let sub = tono ? html`<${Estado} tono=${tono}>${cuando}<//>` : cuando;
  let accion = null;
  if (x.tipo === 'programado') {
    sub = html`<${Estado} tono=${dias < 0 ? 'mal' : dias === 0 ? 'ojo' : 'info'}>${dias < 0 ? `Lo programaste para el ${fechaDia(x.fecha)}` : `Programado, ${cuando.toLowerCase()}`}<//>`;
    accion = html`<button class="btn btn-ch" onClick=${() => confirmarProgramado(x.p, x.nombre)}>Ya lo pagué</button>`;
  } else if (x.tipo === 'tarjeta') {
    if (x.estado.clase === 'plan') sub = html`<${Estado} tono="info">${x.estado.texto}<//>`;
    accion = html`<button class="btn btn-ch" onClick=${() => onPagar(x)}>Pagar</button>`;
  } else if (x.tipo === 'fijo') {
    if (!x.sinAccion) accion = html`<button class="btn btn-ch" onClick=${pagarFijo}>Ya lo pagué</button>`;
    else sub = `${cuando}, de tu cuenta`;
  } else if (x.tipo === 'ingreso') {
    if (dias == null) sub = x.nota || `Te llega en ${mes}`;
    if (dias == null ? x.t <= hoy.slice(0, 7) : dias <= 5) accion = html`<button class="btn btn-ch" onClick=${recibir}>Ya llegó</button>`;
    if (dias != null && dias < 0) sub = 'Ya debió llegar';
  } else if (x.tipo === 'corte') {
    sub = 'Lo anotaste en tu cierre';
    accion = html`<button class="btn btn-ch" onClick=${pagarCorte}>Ya lo pagué</button>`;
  } else if (x.tipo === 'retiro') sub = 'A tu cuenta de retiro';
  return html`<li class="fila">
    <${Dia} fecha=${x.fecha} />
    <span class="f-txt"><span class="f-tit">${x.nombre}</span><span class="f-sub">${sub}</span></span>
    <span class=${'f-monto' + (x.tipo === 'ingreso' ? ' pos' : '')}>${x.tipo === 'ingreso' ? '+' : ''}${dinero(x.monto)}</span>
    ${accion}
  </li>`;
}

// ---------- Cómo cierran tus próximos meses ----------
function Cierres({ proy, ir }) {
  const meses = proy.meses.filter((m) => m.t >= addMonths(ymActual(), 0)).slice(0, 6);
  if (meses.length < 2) return null;
  const peor = meses.reduce((a, m) => (m.general < a.general ? m : a));
  const clase = claseMes(peor);
  const frase = peor.general < 0 ? `${mayus(mesSolo(peor.t))} cierra en negativo: ${dinero(peor.general)}. Conviene mover un pago o bajar un gasto antes.`
    : clase === 'ojo' ? `${mayus(mesSolo(peor.t))} es el mes más apretado: cierras con ${dinero(peor.general)}, menos de una semana de sueldo.`
    : `Lo más bajo es ${mesSolo(peor.t)}, con ${dinero(peor.general)}. Ningún mes queda apretado.`;
  return html`<${Seccion} orden=${5} titulo="Con cuánto cierras cada mes" sub=${frase} accion=${html`<a class="enlace" href="#plan">Ver plan</a>`}>
    <${Columnas} etiqueta="Dinero al cierre de los próximos meses" onSel=${(t) => ir('plan/' + t)}
      datos=${meses.map((m) => ({ t: m.t, nombre: nombreMes(m.t).split(' ')[0], largo: nombreMes(m.t, true), valor: totalMes(m), clase: claseMes(m) }))} />
  <//>`;
}

// ---------- Tu ahorro ----------
function Ahorro({ config, proy }) {
  if (!proy.meses.length) return null;
  const anio = Number(ymActual().slice(0, 4)) + (Number(ymActual().slice(5)) >= 11 ? 1 : 0);
  const fin = proy.meses.find((m) => m.t === `${anio}-12`);
  const ahora = proy.meses.find((m) => m.t === ymActual()) || proy.meses[0];
  const { fondo, enganche } = config.metas;
  const llevaFondo = Math.min(fondo, Math.max(0, ahora.general));
  const llevaEng = Math.max(0, ahora.general - fondo);
  return html`<${Seccion} orden=${6} titulo="Tu ahorro" accion=${html`<a class="enlace" href=${`#futuro/${anio}`}>Largo plazo</a>`}>
    ${fin && html`<div class="cuenta"><div class="cuenta-ini" style="padding-bottom:6px"><p>Al cerrar ${anio} tendrías<strong>${dinero(totalMes(fin))}</strong></p></div></div>`}
    ${fondo > 0 && html`<div style="margin-top:14px"><div class="bar-top"><b>Fondo de emergencia</b><span class="num">${dineroCorto(llevaFondo)} de ${dineroCorto(fondo)}</span></div>
      <${Medidor} valor=${llevaFondo} max=${fondo} texto="Avance del fondo de emergencia" />
      <p class="f-sub">${llevaFondo >= fondo ? 'Completo' : proy.hitos.fondo ? `Lo completas en ${nombreMes(proy.hitos.fondo, true)}` : 'Tu plan no alcanza a completarlo'}</p></div>`}
    ${enganche > 0 && html`<div style="margin-top:16px"><div class="bar-top"><b>Enganche de casa</b><span class="num">${llevaEng > 0 ? `${dineroCorto(llevaEng)} de ` : ''}${dineroCorto(enganche)}</span></div>
      ${llevaEng > 0 && html`<${Medidor} valor=${llevaEng} max=${enganche} texto="Avance del enganche" />`}
      <p class="f-sub">${proy.hitos.enganche ? `Lo juntas en ${nombreMes(proy.hitos.enganche, true)}` : `Tu plan no lo junta antes de ${config.horizonte.slice(0, 4)}`}</p></div>`}
  <//>`;
}
