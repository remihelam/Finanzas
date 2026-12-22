// Plan: con cuánto cierras cada mes, cómo crece tu ahorro y qué pasaría si cambias algo.
import { html, useState, useEffect, Pantalla, Banda, Tira, Seccion, Plegable, Estado, Icono, Seg, Hoja, Interruptor } from '../ui.js';
import { proyectar, resumenAnual } from '../proyeccion.js';
import { editarConfig } from '../store.js';
import { filasDeMes, novedades, claseMes, esApretado, totalMes, rangoCorte } from '../resumen.js';
import { Columnas, Lineas } from '../graficas.js';
import { DetallePago, HojasPago } from './pagos.js';
import { EditarLinea, EditarPresupuesto } from './hojas.js';
import { Simular } from './simular.js';
import { dinero, dineroCorto, nombreMes, mesSolo, mayus, ymActual, addMonths, fechaMini, esMes, enumerar } from '../fechas.js';

export function Plan(props) {
  if (props.ruta === 'futuro') return html`<${LargoPlazo} ...${props} />`;
  if (props.ruta === 'simular') return html`<${Simular} ...${props} />`;
  return html`<${MesPorMes} ...${props} />`;
}

// Las tres vistas de esta sección, dentro de la banda.
export function VistaPlan({ ruta, ir }) {
  return html`<${Seg} etiqueta="Vista del plan" valor=${ruta} onCambio=${(v) => ir(v, { quieto: true })}
    opciones=${[{ valor: 'plan', texto: 'Mes por mes' }, { valor: 'futuro', texto: 'Largo plazo' }, { valor: 'simular', texto: 'Simular' }]} />`;
}

// Año que más interesa: el actual, o el siguiente si ya casi se acaba.
export const anioDeInteres = (meses) => {
  const hoy = ymActual();
  const y = String(Number(hoy.slice(0, 4)) + (Number(hoy.slice(5)) >= 11 ? 1 : 0));
  return meses.some((m) => m.t.startsWith(y)) ? y : meses.length ? meses[meses.length - 1].t.slice(0, 4) : y;
};

let mesElegido = null; // el mes abierto, para volver a él al cambiar de vista

// ---------- Mes por mes ----------
function MesPorMes({ config, movs, ir, ruta, param, editar }) {
  const proy = proyectar(config);
  const meses = proy.meses;
  const pedido = esMes(param) ? param : mesElegido;
  const hoy = ymActual();
  const t = [pedido, hoy].find((x) => meses.some((m) => m.t === x)) || (meses.length ? meses[0].t : null);
  useEffect(() => { mesElegido = t; }, [t]);
  if (!t) return html`<${Pantalla} titulo="Plan"><p class="vacio" style="padding-inline:var(--margen)">No hay meses por proyectar. Revisa hasta cuándo quieres proyectar en Ajustes, Escenarios.</p><//>`;
  const i = meses.findIndex((m) => m.t === t);
  const m = meses[i];
  const elegir = (x) => ir('plan/' + x, { quieto: true });
  const arranque = i ? totalMes(meses[i - 1]) : m.saldoInicial + (proy.arranque.retiro || 0);
  const cierre = totalMes(m);
  const dif = Math.round(cierre) - Math.round(arranque);
  const clase = claseMes(m);
  const mes = mesSolo(t);
  const yaPaso = t < hoy;
  const frase = yaPaso ? html`${Math.abs(dif) < 1 ? 'Salió lo mismo que entró.' : dif > 0 ? `Ahorraste ${dinero(dif)}.` : `Salieron ${dinero(-dif)} más de los que entraron.`} Es lo que da tu plan: para que sea exacto, <a class="enlace" href="#ahorro">cierra el mes</a> con tus saldos.`
    : m.general < 0 ? `Te faltan ${dinero(-m.general)} para cubrir ${mes}. Mueve un pago a un mes con bono o baja un gasto.`
    : `${esApretado(m) ? 'Queda apretado: es menos de una semana de tu sueldo. ' : ''}${Math.abs(dif) < 1 ? 'Sale lo mismo que entra.' : dif > 0 ? `Ahorras ${dinero(dif)} este mes.` : `Este mes sale ${dinero(-dif)} más de lo que entra.`}`;
  const tira = meses.map((x) => ({ t: x.t, nombre: mayus(x.t.endsWith('-01') ? nombreMes(x.t, true) : mesSolo(x.t)), valor: dineroCorto(totalMes(x)), icono: claseMes(x) === 'jade' ? null : 'alerta' }));
  const delAnio = meses.filter((x) => x.t.slice(0, 4) === t.slice(0, 4));
  const grafica = delAnio.length >= 6 ? delAnio : meses.slice(i, i + 12);
  const cambios = novedades(config, proy, t);

  return html`<${Pantalla} titulo="Plan" tono=${{ jade: 'bien', ojo: 'ojo', mal: 'mal' }[clase]} clase="ancha">
    <${Banda} antes=${html`<${VistaPlan} ruta=${ruta} ir=${ir} />`} etiqueta=${`${yaPaso ? 'Cerraste' : 'Cierras'} ${nombreMes(t, true)} con`} cifra=${dinero(cierre)} icono=${clase !== 'jade' ? 'alerta' : dif >= 0 ? 'bien' : 'info'} frase=${frase}
      despues=${html`<${Tira} etiqueta="Elegir mes" meses=${tira} sel=${t} onSel=${elegir} />`} />
    <div class="cuerpo dos">
      <div class="pila">
        <${CuentaMes} key=${t} config=${config} movs=${movs} m=${m} arranque=${arranque} cierre=${cierre} primero=${i === 0} ir=${ir} editar=${editar} />
      </div>
      <div class="pila">
        ${cambios.length > 0 && html`<${Seccion} titulo=${`Lo que más cambia en ${mes}`}>
          <ul class="lista" style="margin-top:6px">${cambios.slice(0, 6).map((c) => html`<li class="fila"><span class="f-txt"><span class="f-tit">${c.texto}</span><span class="f-sub">${c.sub}</span></span><span class=${'f-monto' + (c.monto > 0 ? ' pos' : '')}>${c.monto > 0 ? '+' : ''}${dinero(c.monto)}</span></li>`)}</ul>
        <//>`}
        <${Seccion} titulo=${delAnio.length >= 6 ? `Con cuánto cierras en ${t.slice(0, 4)}` : 'Con cuánto cierras cada mes'}>
          <${Columnas} etiqueta="Dinero al cierre de cada mes" sel=${t} onSel=${elegir}
            datos=${grafica.map((x) => ({ t: x.t, nombre: nombreMes(x.t).split(' ')[0], largo: nombreMes(x.t, true), valor: totalMes(x), clase: claseMes(x) }))} />
          <p class="nota-pie">Ámbar: cierras con menos de una semana de sueldo. Rojo: te falta dinero.</p>
        <//>
      </div>
    </div>
  <//>`;
}

function CuentaMes({ config, movs, m, arranque, cierre, primero, ir, editar }) {
  const [ab, setAb] = useState({});
  const [linea, setLinea] = useState(null);
  const [presu, setPresu] = useState(null);
  const [detalle, setDetalle] = useState(null); // tarjeta abierta
  const [hoja, setHoja] = useState(null);
  const t = m.t;
  const ant = addMonths(t, -1);
  const mes = mesSolo(t);
  const toggle = (k) => setAb({ ...ab, [k]: !ab[k] });
  const T = m.tarjetas;
  const filas = filasDeMes(config, m).filter((f) => f.total > 0 || f.pagado > 0);
  const porGastar = T.reservaOcio || 0;
  const salenTarjetas = T.salida - porGastar;
  const faltan = filas.filter((f) => f.falta > 0.5);
  const pagado = filas.reduce((a, f) => a + Math.min(f.pagado, Math.max(f.total, f.pagado)), 0);
  const total = filas.reduce((a, f) => a + Math.max(f.total, f.pagado), 0);
  const rend = m.rendimiento + m.rendRetiro;
  const nAjustes = Object.keys((config.ajustes || {})[t] || {}).length;
  const movDe = (x) => (x.compras || []).length === 1 && movs.find((y) => y.id === x.compras[0].id);
  const nota = (x) => (x.ajustado ? html`<span class="ajustado">Cambiado a mano. En tu plan son ${dinero(x.planBase != null ? x.planBase : x.plan)}</span>` : null);

  // Un renglón del desglose: si se puede cambiar, se toca.
  const Lin = ({ tit, sub, monto, signo = '', abrir, tono }) => {
    const c = html`<span>${tit}${sub && html`<small>${sub}</small>`}</span><span class=${'num ' + (tono || '')}>${signo}${dinero(monto)}</span>`;
    return abrir ? html`<button class="d-lin" onClick=${abrir}>${c}</button>` : html`<div class="d-lin">${c}</div>`;
  };
  const llego = (id, monto) => {
    const ya = m.recibidos.filter((c) => c.categoria === id).reduce((a, c) => a + c.monto, 0);
    return ya >= monto - 1 && ya > 0 ? html`<${Estado} tono="ok">Ya llegó<//>` : ya > 0 ? `Ya llegaron ${dinero(ya)}` : null;
  };
  const debito = m.consumo.debito.filter((x) => x.monto > 0 || x.ajustado);

  return html`<${Seccion} clase="primera" titulo=${`Las cuentas de ${mes}`}>
    <div class="cuenta">
      <div class="cuenta-ini"><p>${primero ? 'Arrancaste con' : `Empiezas ${mes} con`}<strong class=${arranque < 0 ? 'neg' : ''}>${dinero(arranque)}</strong></p></div>
      <ul class="lista">
        <${Plegable} abierto=${ab.entra} onToggle=${() => toggle('entra')} ico=${html`<span class="signo">+</span>`} tit="Entra" monto=${html`<span class="pos">${dinero(m.entra)}</span>`}
          sub=${[m.sueldo.monto > 0 && 'Sueldo', ...m.bonos.filter((b) => b.monto > 0).map((b) => b.nombre), m.extras > 0 && 'ingresos extra'].filter(Boolean).join(', ')}>
          <div class="desglose">
            <${Lin} tit="Sueldo" sub=${nota(m.sueldo) || llego('i-sueldo', m.sueldo.monto)} monto=${m.sueldo.monto} abrir=${() => setLinea({ ...m.sueldo, recibidoAntes: m.recibidoAntes })} />
            ${m.bonos.map((b) => html`<${Lin} tit=${b.nombre} sub=${nota(b) || llego(b.id, b.monto) || (b.seguro ? null : 'No es seguro')} monto=${b.monto} abrir=${() => setLinea(b)} />`)}
            ${m.extras > 0 && html`<${Lin} tit="Ingresos extra" monto=${m.extras} />`}
            ${m.cobradoAdelantado > 0 && html`<${Lin} tit="Cobros adelantados" sub="De meses siguientes" monto=${m.cobradoAdelantado} />`}
            ${m.recibidoAntes > 0 && html`<${Lin} tit=${`Ya te llegó antes de ${mes}`} sub="Está en tus cuentas y no se suma otra vez" signo="−" monto=${m.recibidoAntes} />`}
          </div>
        <//>
        <${Plegable} abierto=${ab.cuenta} onToggle=${() => toggle('cuenta')} ico=${html`<span class="signo">−</span>`} tit="Sale de tu cuenta" monto=${dinero(m.salidasDebito)}
          sub=${enumerar(debito.filter((x) => x.monto > 0).map((x) => x.presupuestoNombre || x.nombre))}>
          <div class="desglose">
            ${debito.map((x) => {
              const mov = movDe(x);
              const abrir = x.tipoLinea === 'porGastar' ? () => setPresu({ t, id: x.ref, monto: x.presupuesto, gastado: x.gastado }) : x.editable ? () => setLinea(x) : mov ? () => editar(mov) : null;
              const sub = nota(x) || (x.registrado ? html`<${Estado} tono="ok">Pagado${mov ? ` el ${fechaMini(mov.fecha)}` : ''}<//>` : x.tipoLinea === 'cargado' ? `${x.compras.length} ${x.compras.length === 1 ? 'compra' : 'compras'} con débito` : x.tipoLinea === 'porGastar' ? `Lo que falta de tus ${dinero(x.presupuesto)}` : x.dia ? `Día ${x.dia}` : null);
              return html`<${Lin} tit=${x.presupuestoNombre || x.nombre} sub=${sub} monto=${x.monto} abrir=${abrir} />`;
            })}
            ${!debito.length && html`<p class="suave chico">Nada.</p>`}
          </div>
        <//>
        <${Plegable} abierto=${ab.tarjetas} onToggle=${() => toggle('tarjetas')} ico=${html`<span class="signo">−</span>`} tit="Tarjetas" monto=${dinero(salenTarjetas)}
          sub=${!filas.length ? 'Sin pagos' : !faltan.length ? html`<${Estado} tono="ok">Ya las pagaste todas<//>` : pagado > 0.5 ? `Ya pagaste ${dinero(pagado)} de ${dinero(total)}` : `Lo que cargaste en ${mesSolo(ant)}, ${filas.length} ${filas.length === 1 ? 'tarjeta' : 'tarjetas'}`}>
          <div class="desglose">
            ${filas.map((f) => {
              const ult = f.g.pagos.map((p) => p.fecha).sort().pop();
              return html`<${Lin} tit=${f.nombre} monto=${Math.max(f.total, f.pagado)} abrir=${() => setDetalle(f.id)}
                sub=${f.falta <= 0.5 ? html`<${Estado} tono="ok">Pagada${ult ? ` el ${fechaMini(ult)}` : ''}<//>` : `${f.pagado > 0.5 ? `Faltan ${dinero(f.falta)}` : 'Por pagar'}${f.dia ? `, día ${f.dia}` : ''}`} />`;
            })}
            ${T.pagadoAntes > 0.5 && html`<${Lin} tit=${`Pagado antes de ${mes}`} sub="Ya había salido de tus cuentas" signo="−" monto=${T.pagadoAntes} />`}
            ${T.adelantos > 0.5 && html`<${Lin} tit="Adelantos" sub="Pagos de meses siguientes que hiciste este mes" monto=${T.adelantos} />`}
            ${T.ajustado && Math.abs(T.monto - T.plan) > 0.5 && html`<${Lin} tit="Diferencia por el total fijado a mano" monto=${T.monto - T.plan} />`}
            <div class="d-lin total"><span>Salen en ${mes}</span><span class="num">${dinero(salenTarjetas)}</span></div>
            <p class="chico" style="padding-bottom:6px"><button class="enlace suave" onClick=${() => setLinea({ ...T, nombre: 'Total de tarjetas' })}>${T.ajustado ? 'Cambiar el total fijado a mano' : 'Fijar el total a mano'}</button></p>
          </div>
        <//>
        ${porGastar > 0.5 && T.reserva.map((r) => html`<li><button class="fila fila-btn" onClick=${() => setPresu({ t: ant, id: r.ref, monto: r.presupuesto, gastado: r.gastado })}>
          <span class="signo">−</span>
          <span class="f-txt"><span class="f-tit">${r.presupuestoNombre}, por gastar</span><span class="f-sub">${ant >= ymActual() ? `Tu presupuesto de ${mesSolo(ant)} es de ${dinero(r.presupuesto)}${r.gastado > 0 ? ` y ya usaste ${dinero(r.gastado)}` : ''}` : `De ${mesSolo(ant)}`}</span></span>
          <span class="f-monto">${dinero(r.monto)}</span><${Icono} n="lapiz" t=${16} clase="f-chev" /></button></li>`)}
        ${rend >= 1 && html`<li class="fila"><span class="signo">+</span><span class="f-txt"><span class="f-tit">Rendimientos</span></span><span class="f-monto">${dinero(rend)}</span></li>`}
      </ul>
      <div class="cuenta-total"><span>${t < ymActual() ? 'Cerraste' : 'Cierras'} ${mes} con</span><strong class=${cierre < 0 ? 'neg' : ''}>${dinero(cierre)}</strong></div>
      ${(m.retiro.monto > 0 || m.retiro.plan > 0 || m.retiroSaldo > 0) && html`<button class="d-lin" style="margin-top:10px" onClick=${() => setLinea({ ...m.retiro, nombre: 'Lo que apartas para tu retiro' })}><span>Apartas para tu retiro<small>${m.retiroSaldo >= 1 ? `Con eso llevas ${dinero(m.retiroSaldo)} en esa cuenta. Ya están en el cierre.` : `Nada en ${mes}. Toca el monto para cambiarlo.`}</small></span><span class="num">${dinero(m.retiro.monto)}</span></button>`}
    </div>
    ${porGastar > 0.5 && html`<p class="nota-pie">El plan supone que gastas todo tu presupuesto. Si no usas esos ${dinero(porGastar)}, cierras con ${dinero(Math.round(cierre) + Math.round(porGastar))}.</p>`}
    ${nAjustes > 0 && html`<p class="nota-pie">${nAjustes === 1 ? 'Hay un monto cambiado' : `Hay ${nAjustes} montos cambiados`} a mano en ${mes}. Los cambios que haces aquí aplican solo a este mes.</p>`}
    ${linea && html`<${EditarLinea} t=${t} item=${linea} onCerrar=${() => setLinea(null)} />`}
    ${presu && html`<${EditarPresupuesto} config=${config} ...${presu} onCerrar=${() => setPresu(null)} />`}
    ${detalle && html`<${HojaTarjeta} config=${config} movs=${movs} f=${filas.find((x) => x.id === detalle)} setHoja=${setHoja} editar=${editar} onCerrar=${() => setDetalle(null)} />`}
    <${HojasPago} config=${config} movs=${movs} hoja=${hoja} setHoja=${setHoja} />
  <//>`;
}

function HojaTarjeta({ config, movs, f, setHoja, editar, onCerrar }) {
  useEffect(() => { if (!f) onCerrar(); }, [!f]);
  if (!f) return null;
  const rango = rangoCorte(config.tarjetas.find((x) => x.id === f.id), f.t);
  return html`<${Hoja} titulo=${f.nombre} sub=${`Pago de ${nombreMes(f.t, true)}${rango ? `. Cubre del ${rango.desde} al ${rango.hasta}` : ''}`} onCerrar=${onCerrar}>
    <${DetallePago} f=${f} movs=${movs} setHoja=${setHoja} editar=${editar} />
  <//>`;
}

// ---------- Largo plazo ----------
function LargoPlazo({ config, ir, ruta, param }) {
  const [abierto, setAbierto] = useState(null);
  const proy = proyectar(config);
  const meses = proy.meses;
  if (!meses.length) return html`<${MesPorMes} config=${config} movs=${[]} ir=${ir} ruta="plan" />`;
  const anual = resumenAnual(meses);
  const y = anual.some((a) => a.anio === param) ? param : anioDeInteres(meses);
  const i = anual.findIndex((a) => a.anio === y);
  const a = anual[i];
  const total = (x) => x.general + x.retiroSaldo;
  const antes = i ? total(anual[i - 1]) : meses[0].saldoInicial + (proy.arranque.retiro || 0);
  const dif = total(a) - antes;
  const neg = proy.hitos.negativos.filter((t) => t.startsWith(y));
  const { fondo, enganche } = proy.hitos;
  const logros = [fondo && fondo.startsWith(y) && fondo > config.ahorro.fechaCorte && `en ${mesSolo(fondo)} completas tu fondo de emergencia`, enganche && enganche.startsWith(y) && enganche > config.ahorro.fechaCorte && `en ${mesSolo(enganche)} juntas el enganche`].filter(Boolean);
  const frase = neg.length ? `${neg.length === 1 ? `${mayus(mesSolo(neg[0]))} cierra` : `${neg.length} meses cierran`} en negativo. Hay que mover un pago o bajar un gasto.`
    : `${i ? 'Ese año' : 'En lo que queda del año'} ${dif >= 0 ? `ahorras ${dinero(dif)}` : `gastas ${dinero(-dif)} más de lo que entra`}${logros.length ? `, y ${logros.join(' y ')}` : ''}.`;
  const hist = config.ahorro.historial || {};
  const reales = meses.map((m, k) => (hist[m.t] ? { i: k, v: hist[m.t].general } : null)).filter(Boolean);
  const comp = Object.entries(config.escenarios).map(([k, e]) => {
    const p = k === config.escenario ? proy : proyectar(config, e);
    const u = p.meses[p.meses.length - 1];
    return { k, nombre: e.nombre, enganche: p.hitos.enganche, total: u.general + u.retiroSaldo };
  });
  const hor = config.horizonte.slice(0, 4);
  const esc = proy.esc;
  const meta = (icono, tit, monto, fecha, no) => html`<li class="fila"><span class="f-ico"><${Icono} n=${icono} /></span><span class="f-txt"><span class="f-tit">${tit}</span><span class="f-sub">${dinero(monto)}</span></span><span class="f-monto">${fecha ? (fecha <= config.ahorro.fechaCorte ? html`<${Estado} tono="ok">Ya lo tienes<//>` : mayus(nombreMes(fecha, true))) : html`<span class="suave">${no}</span>`}</span></li>`;

  return html`<${Pantalla} titulo="Plan" tono=${neg.length ? 'mal' : 'bien'} clase="ancha">
    <${Banda} antes=${html`<${VistaPlan} ruta=${ruta} ir=${ir} />`} etiqueta=${`Al cerrar ${y} tendrías`} cifra=${dinero(total(a))} icono=${neg.length ? 'alerta' : 'bien'} frase=${frase}
      despues=${html`<${Tira} etiqueta="Elegir año" sel=${y} onSel=${(v) => ir('futuro/' + v, { quieto: true })} meses=${anual.map((x) => ({ t: x.anio, nombre: x.anio, valor: dineroCorto(total(x)), icono: proy.hitos.negativos.some((t) => t.startsWith(x.anio)) ? 'alerta' : null }))} />`} />
    <div class="cuerpo dos">
      <div class="pila">
        <${Seccion} orden=${1} clase="primera" titulo=${`Tu ahorro hasta ${hor}`}>
          <${Lineas} etiqueta=${`Ahorro y retiro mes por mes hasta ${hor}`} meses=${meses.map((m) => m.t)}
            series=${[{ nombre: 'Ahorro', valores: meses.map((m) => m.general), clase: 'a' }, { nombre: 'Retiro', valores: meses.map((m) => m.retiroSaldo), clase: 'b' }]}
            metas=${[config.metas.fondo > 0 && { nombre: 'Fondo', valor: config.metas.fondo }, config.metas.enganche > 0 && { nombre: 'Enganche', valor: config.metas.fondo + config.metas.enganche }].filter(Boolean)}
            reales=${reales} extra=${(k) => [['Total', dinero(totalMes(meses[k]))]]} />
          <p class="nota-pie">Toca la gráfica para ver un mes.${reales.length ? ' Los círculos son tus cierres reales.' : ''}</p>
        <//>
        <${Seccion} orden=${3} titulo="Año por año" sub="Toca un año para ver sus meses.">
          <div class="tabla-caja"><table class="tabla">
            <thead><tr><th>Año</th><th>Entra</th><th>Sale</th><th>Ahorras</th><th>Total</th></tr></thead>
            <tbody>${anual.map((x, k) => html`<tr class=${x.anio === y ? 'sel' : ''}>
                <td><button aria-expanded=${abierto === x.anio} onClick=${() => setAbierto(abierto === x.anio ? null : x.anio)}>${x.anio}<${Icono} n="abajo" t=${14} /></button></td>
                <td>${dineroCorto(x.ingresos)}</td><td>${dineroCorto(x.salidas)}</td>
                <td class=${total(x) < (k ? total(anual[k - 1]) : antes) ? 'neg' : ''}>${dineroCorto(total(x) - (k ? total(anual[k - 1]) : meses[0].saldoInicial + (proy.arranque.retiro || 0)))}</td><td><strong>${dineroCorto(total(x))}</strong></td></tr>
              ${abierto === x.anio && meses.filter((m) => m.t.startsWith(x.anio)).map((m) => {
                const j = meses.indexOf(m), previo = j ? totalMes(meses[j - 1]) : m.saldoInicial + (proy.arranque.retiro || 0);
                return html`<tr class="hija"><td><a href=${'#plan/' + m.t}>${mayus(nombreMes(m.t).split(' ')[0])}</a></td><td>${dineroCorto(m.entra)}</td><td>${dineroCorto(m.salidasDebito + m.tarjetas.salida)}</td><td class=${totalMes(m) < previo ? 'neg' : ''}>${dineroCorto(totalMes(m) - previo)}</td><td>${dineroCorto(totalMes(m))}</td></tr>`;
              })}`)}</tbody>
          </table></div>
          <p class="nota-pie">Lo que ahorras incluye tus rendimientos. El total suma tu cuenta de retiro.</p>
        <//>
      </div>
      <div class="pila">
        <${Seccion} orden=${2} titulo="Tus metas" accion=${html`<a class="enlace" href="#metas">Cambiar</a>`}>
          <ul class="lista" style="margin-top:6px">
            ${config.metas.fondo > 0 && meta('escudo', 'Fondo de emergencia', config.metas.fondo, fondo, `No antes de ${hor}`)}
            ${config.metas.enganche > 0 && meta('casa', 'Enganche de casa', config.metas.enganche, enganche, `No antes de ${hor}`)}
            <li><a class="fila fila-btn" style="text-decoration:none" href=${'#plan/' + proy.hitos.minimo.t}><span class="f-ico"><${Icono} n="alerta" /></span><span class="f-txt"><span class="f-tit">Tu mes más bajo</span><span class="f-sub">${dinero(proy.hitos.minimo.saldo)} al cierre</span></span><span class="f-monto">${mayus(nombreMes(proy.hitos.minimo.t, true))}</span></a></li>
          </ul>
        <//>
        <${Seccion} orden=${4} titulo="Supuestos" accion=${html`<a class="enlace" href="#escenarios">Cambiar</a>`}>
          <div style="margin-top:12px"><${Seg} etiqueta="Escenario" valor=${config.escenario} onCambio=${(v) => editarConfig((c) => { c.escenario = v; })} opciones=${Object.entries(config.escenarios).map(([k, e]) => ({ valor: k, texto: e.nombre }))} /></div>
          <p class="nota-pie">Cada año: sueldo +${esc.aumento}%, precios +${esc.inflacion}%, colegiatura +${esc.doctorado}%. Tus ahorros rinden ${esc.rendimiento}%.</p>
          <div style="margin-top:6px"><${Interruptor} valor=${config.incluirInciertos} onCambio=${(v) => editarConfig((c) => { c.incluirInciertos = v; })}>Contar los ingresos que no son seguros${config.bonos.some((b) => !b.seguro) ? ` (${config.bonos.filter((b) => !b.seguro).map((b) => b.nombre.replace(/\s*\(no seguro\)/i, '')).join(', ')})` : ''}<//></div>
          <div class="tabla-caja"><table class="tabla">
            <thead><tr><th>Escenario</th><th>Enganche</th><th>Total en ${hor}</th></tr></thead>
            <tbody>${comp.map((c) => html`<tr class=${c.k === config.escenario ? 'sel' : ''}><td>${c.nombre}</td><td>${c.enganche ? nombreMes(c.enganche) : 'No'}</td><td>${dineroCorto(c.total)}</td></tr>`)}</tbody>
          </table></div>
        <//>
      </div>
    </div>
  <//>`;
}
