// Pagos: cuánto debes en tus tarjetas, qué toca pagar cada mes y cuándo terminas.
import { html, useState, useEffect, Pantalla, Banda, Tira, Vistas, subirAlContenido, Seccion, Plegable, Estado, Aviso, Medidor, Icono, Hoja, Campo, Num, Dia, toast, confirmar } from '../ui.js';
import { proyectar } from '../proyeccion.js';
import { armarDeudas } from '../resumen.js';
import { resumenMes } from '../calculos.js';
import { explicaCorte, mesConsumo } from '../modelo.js';
import { editarConfig, agregarMov, borrarMov } from '../store.js';
import { Columnas } from '../graficas.js';
import { PagarTarjeta, confirmarProgramado } from './pagar.js';
import { EditarDeuda, NuevaDeuda, AjustarSaldoReal, EditarLinea } from './hojas.js';
import { dinero, nombreMes, mesSolo, mayus, ymActual, addMonths, hoyIso, fechaDia, fechaMini, fechaLimite, uid, esMes } from '../fechas.js';

const sumar = (xs, k) => xs.reduce((a, x) => a + (x[k] || 0), 0);
const totalDe = (f) => Math.max(f.total, f.pagado);

export function Pagos({ config, movs, ir, ruta, param, editar }) {
  const proy = proyectar(config);
  const { filas, meses } = armarDeudas(config, proy);
  const pendientes = filas.filter((f) => f.falta > 0.5);
  const primero = pendientes.length ? pendientes[0].t : meses.length ? meses[0].t : ymActual();
  const [elegido, setElegido] = useState(null);
  const [vista, setVista] = useState(ruta === 'tarjetas' ? '2' : '1');
  const [abierta, setAbierta] = useState(null);
  const [hoja, setHoja] = useState(null);
  const pedido = esMes(param) ? param : elegido;
  const t = meses.some((m) => m.t === pedido) ? pedido : primero;
  useEffect(() => { if (ruta === 'tarjetas') setVista('2'); }, [ruta]);

  const debe = sumar(filas, 'faltaReal');
  const estimado = filas.reduce((a, f) => a + Math.max(0, f.falta - f.faltaReal), 0);
  const programado = sumar(filas, 'programado');
  const vencidas = pendientes.filter((f) => f.estado.clase === 'vencida');
  const urgentes = pendientes.filter((f) => f.estado.clase === 'urgente');
  const ultimo = filas.filter((f) => f.faltaReal > 0.5).map((f) => f.t).pop();
  const tono = vencidas.length ? 'mal' : urgentes.length ? 'ojo' : 'bien';
  const mesPagado = meses.length && filas.some((f) => f.t === meses[0].t) && !pendientes.some((f) => f.t === meses[0].t) ? meses[0].t : null;
  const prox = urgentes[0];
  const frase = vencidas.length === 1 ? `${vencidas[0].nombre} ya venció. Faltan ${dinero(vencidas[0].falta)}.`
    : vencidas.length ? `${vencidas.length} tarjetas ya vencieron. Faltan ${dinero(sumar(vencidas, 'falta'))}.`
    : prox ? `${prox.nombre} vence ${prox.estado.dias === 0 ? 'hoy' : prox.estado.dias === 1 ? 'mañana' : `en ${prox.estado.dias} días`}: ${dinero(prox.falta)}.`
    : debe < 1 ? 'No debes nada en tus tarjetas.'
    : `${mesPagado ? `${mayus(mesSolo(mesPagado))} ya quedó pagado. ` : ''}Lo que debes hoy lo terminas de pagar en ${nombreMes(ultimo, true)}.`;

  const tira = meses.filter((m) => filas.some((f) => f.t === m.t) || m.t === t).map((m) => {
    const fs = filas.filter((f) => f.t === m.t);
    const falta = sumar(fs, 'falta'), total = fs.reduce((a, f) => a + totalDe(f), 0);
    if (total > 0 && falta <= 0.5) return { t: m.t, nombre: mayus(mesSolo(m.t)), valor: 'Pagado', icono: 'listo', nota: dinero(total) };
    return { t: m.t, nombre: mayus(mesSolo(m.t)), valor: dinero(falta), nota: total - falta > 0.5 ? `de ${dinero(total)}` : 'por pagar', icono: fs.some((f) => f.estado.clase === 'vencida') ? 'alerta' : null };
  });
  const elegirMes = (m) => { setElegido(m); setAbierta(null); if (vista !== '1') setVista('1'); ir('pagos/' + m, { quieto: true }); };
  const pasarATarjetas = (v) => { setVista(v); ir(v === '2' ? 'tarjetas' : 'pagos/' + t, { quieto: true }); };
  const verPago = (f) => { elegirMes(f.t); setAbierta(f.id); subirAlContenido(); };

  return html`<${Pantalla} titulo="Pagos" tono=${tono} clase="ancha">
    <${Banda} etiqueta="Debes en tus tarjetas" cifra=${dinero(debe)} icono=${tono === 'bien' ? 'bien' : 'alerta'} frase=${frase}
      despues=${html`${programado > 0.5 && html`<p class="banda-nota">De eso, ${dinero(programado)} ya tienen fecha programada.</p>`}${tira.length > 0 && html`<${Tira} etiqueta="Elegir mes de pago" meses=${tira} sel=${t} onSel=${elegirMes} />`}`} />
    <${Vistas} etiqueta="Qué ver" valor=${vista} onCambio=${pasarATarjetas} opciones=${['Por mes', 'Por tarjeta']} />
    <div class="cuerpo dos" data-vista=${vista}>
      <div class="pila">
        <${DelMes} config=${config} movs=${movs} t=${t} filas=${filas.filter((f) => f.t === t)} reserva=${(meses.find((m) => m.t === t) || {}).reservaOcio || 0}
          abierta=${abierta} setAbierta=${setAbierta} setHoja=${setHoja} editar=${editar} />
      </div>
      <div class="pila">
        <${Baja} filas=${filas} meses=${meses} debe=${debe} ultimo=${ultimo} estimado=${estimado} />
        <${MisTarjetas} config=${config} filas=${filas} setHoja=${setHoja} verPago=${verPago} />
      </div>
    </div>
    <${HojasPago} config=${config} movs=${movs} hoja=${hoja} setHoja=${setHoja} />
  <//>`;
}

// Hojas que abre el detalle de un pago. `hoja`: { que: 'pagar' | 'saldo' | 'deuda' | 'linea' | 'nueva' | 'tarjeta', … }
export function HojasPago({ config, movs, hoja, setHoja }) {
  if (!hoja) return null;
  const cerrar = () => setHoja(null);
  switch (hoja.que) {
    case 'pagar': return html`<${PagarTarjeta} config=${config} tarjeta=${hoja.f.g} mesPago=${hoja.f.t} onCerrar=${cerrar} />`;
    case 'saldo': return html`<${AjustarSaldoReal} tarjeta=${hoja.f.g} mesPago=${hoja.f.t} onCerrar=${cerrar} />`;
    case 'deuda': return html`<${EditarDeuda} key=${hoja.d.id} config=${config} deuda=${hoja.d} onCerrar=${cerrar} />`;
    case 'linea': return html`<${EditarLinea} t=${hoja.t} item=${hoja.item} onCerrar=${cerrar} />`;
    case 'nueva': return html`<${NuevaDeuda} config=${config} tarjeta=${hoja.id} onCerrar=${cerrar} />`;
    case 'tarjeta': return html`<${EditarTarjeta} key=${hoja.id} config=${config} movs=${movs} id=${hoja.id} onCerrar=${cerrar} onDeuda=${(d) => setHoja({ que: 'deuda', d })} onNueva=${() => setHoja({ que: 'nueva', id: hoja.id })} />`;
    default: return null;
  }
}

// ---------- Los pagos de un mes ----------
function DelMes({ config, movs, t, filas, reserva, abierta, setAbierta, setHoja, editar }) {
  const ant = addMonths(t, -1);
  const total = filas.reduce((a, f) => a + totalDe(f), 0);
  const pagado = sumar(filas, 'pagado');
  const falta = sumar(filas, 'falta');
  const orden = [...filas].sort((a, b) => a.estado.orden - b.estado.orden);
  const deCuenta = t > config.ahorro.fechaCorte ? resumenMes(config, movs, t).fijos.filter((f) => f.pago !== 'tarjeta' && f.monto > 0) : [];
  return html`<${Seccion} v="1" titulo=${`Pagos de ${nombreMes(t, true)}`} sub=${filas.length ? `Lo que compraste en ${mesSolo(ant)} y las deudas que tocan en ${mesSolo(t)}.` : null}>
    ${filas.length > 0 && pagado > 0.5 && html`<div style="margin-top:14px">
      <${Medidor} valor=${pagado} max=${total} texto=${`Pagado ${dinero(pagado)} de ${dinero(total)}`} />
      ${falta > 0.5 ? html`<p class="f-sub">Ya pagaste <strong>${dinero(pagado)}</strong> de ${dinero(total)}. Faltan <strong>${dinero(falta)}</strong>.</p>` : html`<${Estado} tono="ok">Todo pagado: ${dinero(total)}<//>`}
    </div>`}
    ${filas.length > 0
      ? html`<ul class="lista" style="margin-top:10px">${orden.map((f) => html`<${FilaTarjeta} key=${f.t + f.id} f=${f} movs=${movs} abierta=${abierta === f.id} onToggle=${() => setAbierta(abierta === f.id ? null : f.id)} setHoja=${setHoja} editar=${editar} />`)}</ul>`
      : html`<p class="vacio">No hay pagos de tarjeta en ${nombreMes(t, true)}.</p>`}
    ${deCuenta.length > 0 && html`<h3 class="sub-tit">De tu cuenta<span>${dinero(deCuenta.reduce((a, f) => a + (f.real || f.monto), 0))}</span></h3>
      <ul class="lista">${deCuenta.map((f) => html`<${FijoDeCuenta} key=${f.id} f=${f} t=${t} movs=${movs} editar=${editar} />`)}</ul>`}
    ${reserva > 0.5 && html`<p class="nota-pie">Aparte, aún puedes gastar ${dinero(reserva)} de tu presupuesto de ${mesSolo(ant)}. Se suma a la tarjeta con la que lo pagues.</p>`}
  <//>`;
}

function FijoDeCuenta({ f, t, movs, editar }) {
  const mov = f.pagado && movs.find((m) => m.tipo === 'gasto' && m.categoria === f.id && m.fecha && mesConsumo(m) === t);
  const pagar = () => {
    const id = agregarMov({ tipo: 'gasto', categoria: f.id, monto: f.monto, cuenta: 'efectivo', fecha: hoyIso(), nota: `${f.nombre} de ${mesSolo(t)}` });
    toast(`${f.nombre}: ${dinero(f.monto)} pagado`, { texto: 'Deshacer', fn: () => borrarMov(id) });
  };
  const cont = html`<span class="f-ico" aria-hidden="true">${f.icono || '📌'}</span>
    <span class="f-txt"><span class="f-tit">${f.nombre}</span><span class="f-sub">${f.pagado ? html`<${Estado} tono="ok">Pagado${mov ? ` el ${fechaMini(mov.fecha)}` : ''}<//>` : f.dia ? `Día ${f.dia}` : 'Sin fecha'}</span></span>
    <span class="f-monto">${dinero(f.real || f.monto)}</span>`;
  if (mov) return html`<li><button class="fila fila-btn" onClick=${() => editar(mov)}>${cont}</button></li>`;
  return html`<li class="fila">${cont}${!f.pagado && t <= ymActual() && html`<button class="btn btn-ch" onClick=${pagar}>Ya lo pagué</button>`}</li>`;
}

function FilaTarjeta({ f, movs, abierta, onToggle, setHoja, editar }) {
  const g = f.g;
  const lista = f.falta <= 0.5;
  const ultimo = g.pagos.map((p) => p.fecha).sort().pop();
  const tono = { vencida: 'mal', urgente: 'ojo', plan: 'info' }[f.estado.clase];
  const sub = lista ? html`<span class="pos">Pagada${ultimo ? ` el ${fechaMini(ultimo)}` : ''}</span>` : tono ? html`<${Estado} tono=${tono}>${f.estado.texto}<//>` : f.estado.texto;
  return html`<${Plegable} abierto=${abierta} onToggle=${onToggle} ico=${lista ? html`<span class="f-ico f-listo"><${Icono} n="listo" /></span>` : html`<${Dia} fecha=${fechaLimite(f.t, f.dia)} />`} tit=${f.nombre} sub=${sub}
    monto=${html`${dinero(lista ? totalDe(f) : f.falta)}${!lista && f.pagado > 0.5 && html`<span class="f-sub">de ${dinero(f.total)}</span>`}`}>
    <${DetallePago} f=${f} movs=${movs} setHoja=${setHoja} editar=${editar} />
  <//>`;
}

// De qué se compone el pago de una tarjeta y qué se puede hacer con él.
export function DetallePago({ f, movs, setHoja, editar }) {
  const g = f.g;
  const linea = (l) => {
    const mov = l.movId && movs.find((x) => x.id === l.movId);
    const c = l.linea;
    const abrir = mov ? () => editar(mov)
      : l.deuda ? () => setHoja({ que: 'deuda', d: l.deuda })
      : l.saldo ? () => setHoja({ que: 'saldo', f })
      : c && c.editable ? () => setHoja({ que: 'linea', t: l.mesCargo, item: { ...c, contexto: `Es el cargo de ${nombreMes(l.mesCargo, true)} a ${f.nombre}. Lo pagas en ${mesSolo(f.t)}.` } }) : null;
    const cont = html`<span>${l.icono ? l.icono + ' ' : ''}${l.tit}<small>${l.sub}</small></span><span class="num">${dinero(l.monto)}</span>`;
    return abrir ? html`<button class=${'d-lin' + (l.estimado ? ' estimado' : '')} onClick=${abrir}>${cont}</button>` : html`<div class=${'d-lin' + (l.estimado ? ' estimado' : '')}>${cont}</div>`;
  };
  const guardarMinimo = (v) => editarConfig((c) => {
    c.pagosMinimos = c.pagosMinimos || {};
    c.pagosMinimos[f.t] = { ...(c.pagosMinimos[f.t] || {}) };
    if (v) c.pagosMinimos[f.t][g.id] = v;
    else delete c.pagosMinimos[f.t][g.id];
  });
  return html`
    ${(f.estado.avisos || []).map((a) => html`<div style="margin:0 0 12px"><${Aviso} tono="ojo" icono="alerta">${a}<//></div>`)}
    ${g.id && f.falta > 0.5 && html`<div class="d-acc" style="margin:2px 0 14px">
      ${g.sinPlan > 0.5 && html`<button class="btn btn-1" onClick=${() => setHoja({ que: 'pagar', f })}>Pagar o programar</button>`}
      <button class="btn" onClick=${() => setHoja({ que: 'saldo', f })}>¿No cuadra?</button>
    </div>`}
    <div class="desglose">
      ${f.lineas.map(linea)}
      <div class="d-lin total"><span>Total del pago</span><span class="num">${dinero(f.total)}</span></div>
      ${g.pagos.map((p) => {
        const mov = movs.find((x) => x.id === p.id);
        return html`<button class="d-lin" disabled=${!mov} onClick=${() => mov && editar(mov)}><span><${Estado} tono="ok">Pagaste el ${fechaDia(p.fecha)}<//>${p.nota && html`<small>${p.nota}</small>`}</span><span class="num">−${dinero(p.monto)}</span></button>`;
      })}
      ${g.programados.map((p) => {
        const mov = movs.find((x) => x.id === p.id);
        return html`<div class="d-lin d-prog"><span><${Estado} tono="info">Programado para el ${fechaDia(p.fecha)}<//></span><span class="num">${dinero(p.monto)}</span></div>
          <div class="d-acc" style="margin:0 0 10px"><button class="btn btn-ch" onClick=${() => confirmarProgramado(p, g.nombre)}>Ya lo pagué</button>${mov && html`<button class="btn btn-ch" onClick=${() => editar(mov)}>Cambiar</button>`}</div>`;
      })}
      ${(g.pagos.length > 0 || g.programados.length > 0) && f.falta > 0.5 && html`<div class="d-lin total"><span>Falta pagar</span><span class="num">${dinero(f.falta)}</span></div>`}
    </div>
    ${g.id && html`<details class="mas-info"><summary>Más opciones<${Icono} n="abajo" t=${16} /></summary>
      <div class="form" style="margin-top:8px">
        ${f.falta > 0.5 && html`<${Campo} etiqueta="Pago para no generar intereses" ayuda=${g.minimoAnotado && !g.minimo ? 'Es igual o mayor que lo que debes, así que no se usa: con pagar el total no generas intereses.' : 'Viene en tu estado de cuenta. Si es menor al total, el resto puede esperar.'}>
          <input type="number" inputmode="decimal" placeholder=${String(Math.round(g.total))} value=${g.minimoAnotado ?? ''} onChange=${(e) => guardarMinimo(e.target.value === '' ? null : Number(e.target.value))} />
        <//>`}
        <div class="d-acc" style="margin-top:0">
          <button class="btn btn-ch" onClick=${() => setHoja({ que: 'nueva', id: g.id })}>Agregar deuda</button>
          <button class="btn btn-ch" onClick=${() => setHoja({ que: 'tarjeta', id: g.id })}>Corte y fecha de pago</button>
        </div>
      </div></details>`}`;
}

// ---------- Cómo baja lo que debes ----------
function Baja({ filas, meses, debe, ultimo, estimado }) {
  if (debe < 1 || !ultimo) return null;
  const queda = (t) => filas.filter((f) => f.t > t).reduce((a, f) => a + f.faltaReal, 0);
  const datos = [{ t: 'hoy', nombre: 'hoy', largo: 'Hoy', valor: debe, clase: 'tinta' }];
  for (const m of meses) {
    if (m.t > ultimo) break;
    const v = queda(m.t);
    if (v >= debe - 0.5 && m.t !== ultimo) continue; // un mes ya pagado no cambia la cuenta
    datos.push({ t: m.t, nombre: nombreMes(m.t).split(' ')[0], largo: `Después de pagar ${nombreMes(m.t, true)}`, valor: v, clase: v < 1 ? 'jade' : 'tinta' });
  }
  if (datos.length < 3) return null;
  return html`<${Seccion} v="1" titulo="Así baja tu deuda" sub=${`Si pagas lo que toca cada mes, en ${nombreMes(ultimo, true)} quedas en cero. No incluye lo que compres de aquí en adelante${estimado > 0.5 ? ` ni unos ${dinero(estimado)} de gastos fijos que todavía no se cobran` : ''}.`}>
    <${Columnas} datos=${datos} etiqueta="Lo que debes después de cada mes de pago" />
  <//>`;
}

// ---------- Tarjeta por tarjeta ----------
const corteYPago = (tj) => (tj.corte && tj.pago ? `Corta el ${tj.corte}, se paga el ${tj.pago}` : tj.pago ? `Se paga el ${tj.pago}` : tj.corte ? `Corta el ${tj.corte}` : 'Sin fechas anotadas');

function MisTarjetas({ config, filas, setHoja, verPago }) {
  const [ab, setAb] = useState(null);
  const [nueva, setNueva] = useState('');
  const lista = config.tarjetas.map((tj) => {
    const fs = filas.filter((f) => f.id === tj.id);
    return { tj, fs: fs.filter((f) => f.falta > 0.5 || f.pagado > 0.5), debe: sumar(fs, 'faltaReal') };
  }).sort((a, b) => b.debe - a.debe);
  const agregar = () => {
    const id = 't-' + uid().slice(0, 8);
    editarConfig((c) => { c.tarjetas.push({ id, nombre: nueva.trim() }); });
    setNueva('');
    setHoja({ que: 'tarjeta', id });
  };
  return html`<${Seccion} v="2" titulo="Tus tarjetas">
    <ul class="lista" style="margin-top:8px">${lista.map(({ tj, fs, debe }) => html`<${Plegable} key=${tj.id} abierto=${ab === tj.id} onToggle=${() => setAb(ab === tj.id ? null : tj.id)}
      tit=${tj.nombre} sub=${corteYPago(tj)}
      monto=${debe > 0.5 ? dinero(debe) : html`<${Estado} tono="ok">Al corriente<//>`}>
      ${fs.length > 0 && html`<div class="desglose">${fs.map((f) => html`<button class="d-lin" onClick=${() => verPago(f)}><span>${mayus(nombreMes(f.t, true))}<small>${f.falta <= 0.5 ? 'Pagada' : f.faltaReal < f.falta - 0.5 ? `Incluye ${dinero(f.falta - f.faltaReal)} que aún no se cobran` : f.estado.texto.replace(' ✓', '')}</small></span><span class="num">${dinero(f.falta <= 0.5 ? totalDe(f) : f.falta)}</span></button>`)}</div>`}
      <p class="nota-pie" style="margin-top:10px">${explicaCorte(tj)}</p>
      <div class="d-acc">
        <button class="btn btn-ch" onClick=${() => setHoja({ que: 'tarjeta', id: tj.id })}>Configurar</button>
        <button class="btn btn-ch" onClick=${() => setHoja({ que: 'nueva', id: tj.id })}>Agregar deuda</button>
      </div>
    <//>`)}</ul>
    <form class="tres" style="margin-top:16px" onSubmit=${(e) => { e.preventDefault(); if (nueva.trim()) agregar(); }}>
      <input placeholder="Nueva tarjeta" aria-label="Nombre de la nueva tarjeta" value=${nueva} onInput=${(e) => setNueva(e.target.value)} />
      <button class="btn" disabled=${!nueva.trim()}>Agregar</button>
    </form>
  <//>`;
}

function EditarTarjeta({ config, movs, id, onCerrar, onDeuda, onNueva }) {
  const tj = config.tarjetas.find((x) => x.id === id);
  const [d, setD] = useState(tj ? { nombre: tj.nombre, corte: tj.corte ?? null, pago: tj.pago ?? null } : {});
  if (!tj) return null;
  const deudas = config.deudas.filter((x) => x.tarjeta === id && !x.pagada && x.mes >= ymActual()).sort((a, b) => (a.mes < b.mes ? -1 : 1));
  const usos = [...config.fijos.filter((x) => !x.hasta || x.hasta >= ymActual()), ...config.presupuestos].filter((x) => x.pago === 'tarjeta' && x.tarjeta === id);
  const dia = (v) => (v >= 1 && v <= 31 ? Math.round(v) : undefined);
  const guardar = () => {
    editarConfig((c) => { Object.assign(c.tarjetas.find((x) => x.id === id), { nombre: d.nombre.trim() || tj.nombre, corte: dia(d.corte), pago: dia(d.pago) }); });
    toast(`${d.nombre.trim() || tj.nombre}: cambios guardados`);
    onCerrar();
  };
  const quitar = async () => {
    const n = movs.filter((m) => m.cuenta === id).length;
    const si = await confirmar({ titulo: `¿Quitar ${tj.nombre}?`, boton: 'Quitar tarjeta', texto: [
      deudas.length > 0 && `Se borran ${deudas.length === 1 ? 'su deuda' : `sus ${deudas.length} deudas`} por ${dinero(sumar(deudas, 'monto'))}.`,
      n > 0 && `${n === 1 ? 'El movimiento que registraste' : `Los ${n} movimientos que registraste`} con ella ${n === 1 ? 'pasa' : 'pasan'} a contar como débito.`,
      !deudas.length && !n && 'No tiene deudas ni movimientos.',
    ].filter(Boolean).join(' ') });
    if (!si) return;
    const antes = { i: config.tarjetas.indexOf(tj), deudas: config.deudas.filter((x) => x.tarjeta === id) };
    editarConfig((c) => { c.tarjetas = c.tarjetas.filter((x) => x.id !== id); c.deudas = c.deudas.filter((x) => x.tarjeta !== id); });
    toast(`Quitaste ${tj.nombre}`, { texto: 'Deshacer', fn: () => editarConfig((c) => { c.tarjetas.splice(antes.i, 0, tj); c.deudas.push(...antes.deudas); }) });
    onCerrar();
  };
  return html`<${Hoja} titulo=${tj.nombre} onCerrar=${onCerrar}>
    <div class="form">
      <${Campo} etiqueta="Nombre"><input value=${d.nombre} onInput=${(e) => setD({ ...d, nombre: e.target.value })} /><//>
      <div class="dos-col">
        <${Campo} etiqueta="Día de corte"><${Num} valor=${d.corte} min="1" onCambio=${(v) => setD({ ...d, corte: v })} /><//>
        <${Campo} etiqueta="Día límite de pago"><${Num} valor=${d.pago} min="1" onCambio=${(v) => setD({ ...d, pago: v })} /><//>
      </div>
      <p class="explica"><span>${explicaCorte({ corte: dia(d.corte), pago: dia(d.pago) })}</span></p>
      ${usos.length > 0 && html`<p class="suave chico">Se cargan aquí: ${usos.map((x) => x.nombre).join(', ')}.</p>`}
      <div>
        <h3 class="sub-tit">Deudas que capturaste</h3>
        ${deudas.length ? html`<div>${deudas.map((x) => html`<button class="d-lin" onClick=${() => onDeuda(x)}><span>${x.concepto}<small>${nombreMes(x.mes, true)}</small></span><span class="num">${dinero(x.monto)}</span></button>`)}</div>` : html`<p class="suave chico" style="margin-top:10px">Ninguna.</p>`}
        <button class="btn btn-ch" style="margin-top:12px" onClick=${onNueva}>Agregar deuda</button>
      </div>
      <div class="acciones">
        <button class="btn btn-mal" onClick=${quitar}>Quitar</button>
        <button class="btn btn-1" onClick=${guardar}>Guardar</button>
      </div>
    </div>
  <//>`;
}
