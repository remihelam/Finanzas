// Gastos: en qué se fue el mes, con qué lo pagaste y la lista de movimientos.
// Todo cuenta en el mes en que lo cuenta tu plan: lo que se paga con tarjeta en enero es gasto de diciembre.
import { html, useState, Pantalla, Banda, Tira, Regla, Vistas, subirAlContenido, Seccion, Plegable, Estado, Emoji, Dia, Medidor, Icono } from '../ui.js';
import { catalogo, nombreCuenta } from '../calculos.js';
import { consumoDelMes, ritmo } from '../resumen.js';
import { proyectar } from '../proyeccion.js';
import { mesConsumo, EXTRA } from '../modelo.js';
import { EditarPresupuesto } from './hojas.js';
import { dinero, nombreMes, mesSolo, mayus, ymActual, addMonths, rangoMeses, fechaCorta, fechaMini, fechaLimite, esMes, hoyIso } from '../fechas.js';

const suma = (xs) => xs.reduce((a, m) => a + (Number(m.monto) || 0), 0);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// Del primer mes con gastos (hasta un año atrás) a cinco meses adelante, o al último con algo cargado.
function mesesConGastos(movs) {
  const hoy = ymActual();
  const con = movs.filter((m) => m.tipo === 'gasto' && m.fecha).map(mesConsumo);
  const desde = [hoy, ...con].reduce((a, b) => (b < a ? b : a));
  const hasta = [addMonths(hoy, 5), ...con].reduce((a, b) => (b > a ? b : a));
  const tope = addMonths(hoy, -11);
  return rangoMeses(desde < tope ? tope : desde, hasta);
}

export function Gastos({ config, movs, ir, param, editar }) {
  const hoy = ymActual();
  const t = esMes(param) ? param : hoy;
  const [filtro, setFiltro] = useState(null); // { por: 'cat' | 'cuenta', id, nombre }
  const [editP, setEditP] = useState(null);
  const [vista, setVista] = useState('1');
  const elegir = (m) => { setFiltro(null); ir('gastos/' + m, { quieto: true }); };
  const filtrar = (f) => {
    const quitar = filtro && filtro.por === f.por && filtro.id === f.id;
    setFiltro(quitar ? null : f);
    // En el teléfono la lista está en otra vista: se abre ya filtrada.
    if (window.matchMedia('(max-width: 959px)').matches) { setFiltro(f); setVista('3'); subirAlContenido(); }
  };

  const c = consumoDelMes(config, movs, t);
  const presus = c.r.presupuestos;
  const total = { monto: presus.reduce((a, p) => a + p.monto, 0), gastado: presus.reduce((a, p) => a + p.gastado, 0) };
  total.restante = total.monto - total.gastado;
  const k = ritmo(total, t);
  const nombreP = presus.length === 1 ? presus[0].nombre.toLowerCase() : 'tus presupuestos';
  const de = `${dinero(Math.abs(total.restante))} de ${dinero(total.monto)}`;
  const cambiar = presus.length === 1 && html` <button class="enlace" onClick=${() => setEditP(presus[0])}>Cambiar presupuesto</button>`;
  const frase = html`${total.restante < 0 ? `Te pasaste por ${dinero(-total.restante)}. Tu presupuesto era de ${dinero(total.monto)}.`
    : t < hoy ? `Te sobraron ${de}, que se quedaron en tu ahorro.`
    : t === hoy ? `Te quedan ${de}${k.quedan > 1 ? `, unos ${dinero(k.porDia)} al día` : ''}.`
    : `Te quedan ${de}.`}${cambiar}`;
  const meses = mesesConGastos(movs);
  const todos = meses.includes(t) ? meses : [...meses, t].sort();
  const tira = todos.map((m) => {
    const ps = m === t ? presus : consumoDelMes(config, movs, m).r.presupuestos;
    const g = ps.reduce((a, p) => a + p.gastado, 0), mto = ps.reduce((a, p) => a + p.monto, 0);
    return { t: m, nombre: mayus(m === hoy ? `${mesSolo(m)}, hoy` : m.endsWith('-01') && m !== addMonths(hoy, 1) ? nombreMes(m, true) : mesSolo(m)), valor: dinero(g), nota: `de ${dinero(mto)}`, icono: g > mto ? 'alerta' : null };
  });

  return html`<${Pantalla} titulo="Gastos" tono=${k.estado} clase="ancha">
    <${Banda} etiqueta=${t === hoy ? `Llevas gastado en ${nombreP}` : t > hoy ? `Ya usaste para ${nombreP} de ${nombreMes(t, true)}` : `Gastaste en ${nombreP} en ${nombreMes(t, true)}`}
      cifra=${dinero(total.gastado)} icono=${k.estado === 'bien' ? 'bien' : 'alerta'} frase=${frase}
      despues=${html`<${Tira} etiqueta="Elegir mes" meses=${tira} sel=${t} onSel=${elegir} />`}>
      <${Regla} gastado=${total.gastado} monto=${total.monto} dia=${t === hoy ? k.dia : 0} dias=${k.dias} texto=${`${dinero(total.gastado)} de ${dinero(total.monto)}`} />
    <//>
    <${Vistas} etiqueta="Qué ver" valor=${vista} onCambio=${setVista} opciones=${['Categorías', 'Tarjetas', 'Movimientos']} />
    <div class="cuerpo dos inv" data-vista=${vista}>
      <div class="pila">
        ${presus.length > 1 && html`<${Seccion} v="1" titulo="Presupuestos">
          <ul class="lista">${presus.map((p) => html`<li><button class="bar-btn" onClick=${() => setEditP(p)}>
            <span class="bar-top"><b>${p.nombre}</b><span class="num">${dinero(p.gastado)} de ${dinero(p.monto)}</span></span>
            <${Medidor} valor=${p.gastado} max=${p.monto} tono=${{ bien: 'bien', ojo: 'ojo', mal: 'mal' }[ritmo(p, t).estado]} texto=${p.nombre} /></button></li>`)}</ul>
        <//>`}
        <${EnQueSeFue} config=${config} movs=${movs} t=${t} c=${c} filtro=${filtro} filtrar=${filtrar} editar=${editar} />
        <${ConQue} config=${config} movs=${movs} t=${t} filtro=${filtro} filtrar=${filtrar} />
      </div>
      <div class="pila">
        <${Lista} config=${config} movs=${movs} t=${t} delMesTotal=${c.total} filtro=${filtro} quitarFiltro=${() => setFiltro(null)} editar=${editar} />
      </div>
    </div>
    ${editP && html`<${EditarPresupuesto} config=${config} t=${t} id=${editP.id} monto=${editP.monto} gastado=${editP.gastado} onCerrar=${() => setEditP(null)} />`}
  <//>`;
}

// ---------- En qué se fue ----------
function EnQueSeFue({ config, movs, t, c, filtro, filtrar, editar }) {
  const [ab, setAb] = useState({});
  const cat = catalogo(config);
  const filas = [...c.r.porCat.entries()].filter(([id]) => id !== EXTRA).map(([id, v]) => ({ id, v, ...(cat.get(id) || { nombre: 'Otros', icono: '📦' }) })).sort((a, b) => b.v - a.v);
  const total = filas.reduce((a, f) => a + f.v, 0);
  const max = Math.max(1, ...filas.map((f) => f.v));
  const extras = movs.filter((m) => m.tipo === 'gasto' && m.categoria === EXTRA && mesConsumo(m) === t);
  const fijos = c.r.fijos.filter((f) => f.monto > 0);
  const hoy = ymActual();
  const primera = filas[0];
  const pct = primera && total > 0 ? Math.round((primera.v / total) * 100) : 0;
  const diaHoy = Number(hoyIso().slice(8, 10));
  // Lo que se paga con tarjeta se cobra solo: cuenta como cobrado cuando ya pasó su día.
  const cobrado = (f) => f.pagado || t < hoy || (t === hoy && f.pago === 'tarjeta' && (!f.dia || f.dia <= diaHoy));
  const porPagar = t === hoy ? fijos.filter((f) => !cobrado(f)).reduce((a, f) => a + f.monto, 0) : 0;
  const estadoFijo = (f) => {
    if (f.pagado) return html`<${Estado} tono="ok">${f.pago === 'tarjeta' ? `Cargado a ${nombreCuenta(config, f.tarjeta)}` : 'Pagado'}<//>`;
    if (f.pago === 'tarjeta') return `Se ${cobrado(f) && f.dia ? 'cargó' : 'carga'} a ${nombreCuenta(config, f.tarjeta)}${f.dia ? ` el día ${f.dia}` : ''}`;
    return t === hoy ? html`<${Estado} tono="ojo">Falta pagar${f.dia ? `, día ${f.dia}` : ''}<//>` : `De tu cuenta${f.dia ? `, día ${f.dia}` : ''}`;
  };
  return html`<${Seccion} v="1" titulo="En qué se fue" sub=${filas.length > 1 && pct >= 25 ? `${primera.nombre} es lo más grande, con ${pct}% del gasto. Toca una categoría para ver sus compras.` : null}>
    ${filas.length > 0
      ? html`<ul class=${'barras' + (filtro && filtro.por === 'cat' ? ' filtrada' : '')} style="margin-top:8px">${filas.map((f) => html`<li><button class="bar-btn" aria-pressed=${!!filtro && filtro.id === f.id} onClick=${() => filtrar({ por: 'cat', id: f.id, nombre: f.nombre })}>
          <span class="bar-top"><b>${f.icono} ${f.nombre}</b><span class="num">${dinero(f.v)}</span></span>
          <span class="bar-pista" style="display:block"><i style=${`width:${Math.max(0, (f.v / max) * 100)}%`}></i></span>
        </button></li>`)}</ul>`
      : html`<p class="vacio">Todavía no hay compras que cuenten en ${mesSolo(t)}.</p>`}
    <div class="cuenta">
      <h3 class="sub-tit">Fuera del presupuesto</h3>
      <ul class="lista">
        ${fijos.length > 0 && html`<${Plegable} abierto=${ab.fijos} onToggle=${() => setAb({ ...ab, fijos: !ab.fijos })} tit="Gastos fijos" sub=${`${plural(fijos.length, 'gasto', 'gastos')}${porPagar > 0.5 ? `, faltan ${dinero(porPagar)} por pagar` : ''}`} monto=${dinero(c.fijos)}>
          <div class="desglose">${fijos.map((f) => html`<div class="d-lin"><span>${f.nombre}<small>${estadoFijo(f)}</small></span><span class="num">${dinero(f.real || f.monto)}</span></div>`)}</div>
        <//>`}
        ${extras.length > 0 && html`<${Plegable} abierto=${ab.extras} onToggle=${() => setAb({ ...ab, extras: !ab.extras })} tit="Extraordinarios" sub=${plural(extras.length, 'compra', 'compras')} monto=${dinero(c.extras)}>
          <div class="desglose">${extras.map((m) => html`<button class="d-lin" onClick=${() => editar(m)}><span>${m.nota || 'Gasto extraordinario'}<small>${fechaCorta(m.fecha)}, ${nombreCuenta(config, m.cuenta)}</small></span><span class="num">${dinero(m.monto)}</span></button>`)}</div>
        <//>`}
      </ul>
      <div class="cuenta-total"><span>${t < hoy ? `${mayus(mesSolo(t))} te costó` : t === hoy ? (porPagar > 0.5 ? `${mayus(mesSolo(t))}, con todos tus fijos` : `Llevas en ${mesSolo(t)}`) : `Comprometido para ${mesSolo(t)}`}</span><strong>${dinero(c.total)}</strong></div>
    </div>
  <//>`;
}

// ---------- Con qué pagaste ----------
function ConQue({ config, movs, t, filtro, filtrar }) {
  const gastos = movs.filter((m) => m.tipo === 'gasto' && m.fecha && mesConsumo(m) === t);
  if (!gastos.length) return null;
  const sig = addMonths(t, 1);
  const mes = proyectar(config).meses.find((x) => x.t === sig);
  const grupos = new Map();
  for (const m of gastos) {
    const id = config.tarjetas.some((x) => x.id === m.cuenta) ? m.cuenta : 'efectivo';
    grupos.set(id, [...(grupos.get(id) || []), m]);
  }
  const estado = (id) => {
    if (id === 'efectivo') return html`<${Estado} tono="ok">Ya salió de tu cuenta<//>`;
    const g = mes && mes.tarjetas.porTarjeta.find((x) => x.id === id);
    const tj = config.tarjetas.find((x) => x.id === id);
    const limite = fechaLimite(sig, tj && tj.pago);
    const cuando = limite ? `el ${fechaMini(limite)}` : `en ${mesSolo(sig)}`;
    if (!g) return `Se pagó ${cuando}`;
    if (g.falta <= 0.5) {
      const ultimo = g.pagos.map((p) => p.fecha).sort().pop();
      return html`<${Estado} tono="ok">Ya pagado${ultimo ? ` el ${fechaMini(ultimo)}` : ''}<//>`;
    }
    if (g.pagado > 0) return html`<${Estado} tono="ojo">Faltan ${dinero(g.falta)} de la tarjeta, ${cuando}<//>`;
    return `Se paga ${cuando}`;
  };
  const filas = [...grupos.entries()].map(([id, ms]) => ({ id, n: ms.length, v: suma(ms), nombre: id === 'efectivo' ? 'Débito o efectivo' : nombreCuenta(config, id) })).sort((a, b) => b.v - a.v);
  return html`<${Seccion} v="2" titulo="Con qué pagaste" sub="Toca una para ver sus compras.">
    <ul class=${'lista' + (filtro && filtro.por === 'cuenta' ? ' filtrada' : '')}>${filas.map((f) => html`<li><button class="fila fila-btn fila-filtro" aria-pressed=${!!filtro && filtro.id === f.id} onClick=${() => filtrar({ por: 'cuenta', id: f.id, nombre: f.nombre })}>
      <span class="f-txt"><span class="f-tit">${f.nombre}</span><span class="f-sub">${estado(f.id)}</span></span>
      <span class="f-monto">${dinero(f.v)}<span class="f-sub">${plural(f.n, 'compra', 'compras')}</span></span>
    </button></li>`)}</ul>
  <//>`;
}

// ---------- Movimientos ----------
const quitarAcentos = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function Lista({ config, movs, t, delMesTotal, filtro, quitarFiltro, editar }) {
  const [tipo, setTipo] = useState('gasto');
  const [q, setQ] = useState('');
  const [otros, setOtros] = useState(false);
  const cat = catalogo(config);
  const nombreDe = (m) => (m.tipo === 'pago' ? 'Pago de tarjeta' : (cat.get(m.categoria) || { nombre: 'Sin categoría' }).nombre);
  const clave = quitarAcentos(q.trim());
  const buscando = clave.length > 1;
  const esTarjeta = (id) => config.tarjetas.some((x) => x.id === id);

  let lista, deOtros = [];
  if (buscando) {
    const numero = Number(clave.replace(/[$,\s]/g, ''));
    lista = movs.filter((m) => {
      const texto = quitarAcentos(`${nombreDe(m)} ${m.nota || ''} ${nombreCuenta(config, m.cuenta)} ${m.tipo === 'ingreso' ? 'ingreso' : ''}`);
      return clave.split(/\s+/).every((p) => texto.includes(p)) || (numero > 0 && Math.round(Math.abs(m.monto)) === Math.round(numero));
    });
  } else if (filtro || tipo === 'gasto') {
    const gastos = movs.filter((m) => m.tipo === 'gasto' && m.fecha);
    const pasa = (m) => !filtro || (filtro.por === 'cat' ? m.categoria === filtro.id : filtro.id === 'efectivo' ? !esTarjeta(m.cuenta) : m.cuenta === filtro.id);
    lista = gastos.filter((m) => mesConsumo(m) === t && pasa(m));
    if (!filtro) deOtros = gastos.filter((m) => m.fecha.startsWith(t) && mesConsumo(m) !== t);
  } else lista = movs.filter((m) => m.tipo === tipo && m.fecha.startsWith(t));

  const total = suma(lista.filter((m) => !(m.tipo === 'pago' && m.programado)));
  // Los fijos que se cobran solos cuentan en el mes aunque no haya un movimiento por cada uno.
  const aparte = !buscando && !filtro && tipo === 'gasto' ? Math.round(delMesTotal) - Math.round(total) : 0;
  const deAntes = !buscando && (filtro || tipo === 'gasto') ? lista.filter((m) => m.fecha.slice(0, 7) !== t) : [];
  const delMes = deAntes.length ? lista.filter((m) => m.fecha.slice(0, 7) === t) : lista;
  const nombreTipo = buscando ? ['movimiento', 'movimientos'] : filtro || tipo === 'gasto' ? ['gasto', 'gastos'] : tipo === 'pago' ? ['pago', 'pagos'] : ['ingreso', 'ingresos'];

  // Filtrada o buscando, la lista va corrida: el día queda a la izquierda, sin un encabezado por fecha.
  const corrida = buscando || !!filtro;
  const renglon = (m) => {
    const c = m.tipo === 'pago' ? null : cat.get(m.categoria) || { icono: '❔', nombre: 'Sin categoría' };
    const datos = [m.nota && m.tipo !== 'pago' && !(filtro && filtro.por === 'cat') ? c.nombre : null, m.tipo === 'pago' && m.nota ? m.nota : filtro && filtro.por === 'cuenta' ? null : nombreCuenta(config, m.cuenta)];
    if (corrida && m.fecha.slice(0, 4) !== ymActual().slice(0, 4)) datos.push(m.fecha.slice(0, 4));
    if (m.tipo === 'pago' && m.mesPago) datos.push(`cubre ${nombreMes(m.mesPago, true)}`);
    if (m.tipo === 'ingreso' && m.mesIngreso && m.mesIngreso !== m.fecha.slice(0, 7)) datos.push(`es de ${nombreMes(m.mesIngreso, true)}`);
    if (m.tipo === 'gasto' && esTarjeta(m.cuenta) && (buscando || mesConsumo(m) !== t)) datos.push(`cuenta en ${nombreMes(mesConsumo(m), true)}`);
    const n = Number(m.monto) || 0;
    const entra = m.tipo === 'ingreso' || n < 0;
    return html`<li key=${m.id}><button class="fila fila-btn" onClick=${() => editar(m)}>
      ${corrida ? html`<${Dia} fecha=${m.fecha} />` : c ? html`<${Emoji}>${c.icono}<//>` : html`<span class="f-ico"><${Icono} n="pagos" /></span>`}
      <span class="f-txt"><span class="f-tit">${corrida && c && !(filtro && filtro.por === 'cat') ? c.icono + ' ' : ''}${m.tipo === 'pago' ? nombreCuenta(config, m.cuenta) : m.nota || c.nombre}</span>
        <span class="f-sub">${m.programado ? html`<${Estado} tono="info">Programado<//> ` : ''}${datos.filter(Boolean).join(' · ')}</span></span>
      <span class=${'f-monto' + (entra ? ' pos' : '')}>${entra ? '+' : ''}${dinero(Math.abs(n))}</span>
    </button></li>`;
  };
  const porDia = (xs) => {
    if (corrida) return html`<ul class="lista" style="margin-top:8px">${xs.map(renglon)}</ul>`;
    const dias = new Map();
    for (const m of xs) dias.set(m.fecha, [...(dias.get(m.fecha) || []), m]);
    return [...dias.entries()].map(([dia, ms]) => html`<h3 class="dia-cab"><span>${mayus(fechaCorta(dia))}${dia.slice(0, 4) !== ymActual().slice(0, 4) ? ` ${dia.slice(0, 4)}` : ''}</span><span class="num">${dinero(suma(ms))}</span></h3><ul class="lista">${ms.map(renglon)}</ul>`);
  };

  return html`<${Seccion} v="3" titulo="Movimientos" clase="movs">
    <div class="buscador" style="margin-top:12px">
      <${Icono} n="buscar" t=${20} />
      <input type="text" inputmode="search" enterkeyhint="search" placeholder="Buscar nota, tienda o monto" aria-label="Buscar en todos los meses" value=${q} onInput=${(e) => setQ(e.target.value)} />
      ${q && html`<button class="ico-btn" aria-label="Borrar búsqueda" onClick=${() => setQ('')}><${Icono} n="cerrar" t=${18} /></button>`}
    </div>
    ${!buscando && html`<div class="chips" style="margin-top:12px">
      ${filtro
        ? html`<button class="chip activo" onClick=${quitarFiltro} aria-label=${`Quitar filtro ${filtro.nombre}`}>${filtro.nombre}<${Icono} n="cerrar" t=${15} /></button>`
        : [['gasto', 'Gastos'], ['pago', 'Pagos a tarjetas'], ['ingreso', 'Ingresos']].map(([v, x]) => html`<button class="chip" aria-pressed=${tipo === v} onClick=${() => setTipo(v)}>${x}</button>`)}
    </div>`}
    <p class="movs-res">${buscando ? 'En todos los meses: ' : ''}${lista.length ? html`${plural(lista.length, ...nombreTipo)}${buscando && new Set(lista.map((m) => m.tipo)).size > 1 ? '' : html` por <strong class="num">${dinero(total)}</strong>`}` : buscando ? 'nada coincide con tu búsqueda.' : `No hay ${nombreTipo[1]} en ${nombreMes(t, true)}.`}</p>
    ${aparte > 0 && html`<p class="movs-aparte">Aparte van ${dinero(aparte)} de gastos fijos que no están aquí uno por uno. Con ellos son los ${dinero(delMesTotal)} de ${mesSolo(t)}.</p>`}
    ${porDia(delMes)}
    ${deAntes.length > 0 && html`<div class="movs-grupo"><h3>De antes, por el corte de la tarjeta</h3><p class="f-sub">Las compraste en otro mes, pero se pagan en ${mesSolo(addMonths(t, 1))} y por eso cuentan en ${mesSolo(t)}.</p></div>${porDia(deAntes)}`}
    ${deOtros.length > 0 && html`<ul class="lista" style="margin-top:22px;border-top:1px solid var(--linea2);border-bottom:1px solid var(--linea)">
      <${Plegable} abierto=${otros} onToggle=${() => setOtros(!otros)} tit=${`${plural(deOtros.length, 'compra', 'compras')} de ${mesSolo(t)} ${deOtros.length === 1 ? 'cuenta' : 'cuentan'} en otro mes`} sub="Por el día de corte de la tarjeta" monto=${dinero(suma(deOtros))}>
        <ul class="lista">${deOtros.map(renglon)}</ul>
      <//></ul>`}
  <//>`;
}
