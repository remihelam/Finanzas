import { html, useState, Tarjeta, Barra, Hoja, Campo, Num, toast } from '../ui.js';
import { PagarTarjeta, confirmarProgramado } from './pagar.js';
import { resumenMes, catalogo, metasActuales, registroHoy, mesDeCierreSugerido, flujoDelMes, mesDeTarjetas, venceInfo, estadoTarjeta } from '../calculos.js';
import { proyectar, pagosProgramados, efectivoHoy } from '../proyeccion.js';
import { editarConfig, agregarMov, borrarMov, editarMov } from '../store.js';
import { ocioDelMes } from './disponible.js';
import { GastosPorTarjeta } from './gastosmes.js';
import { dinero, dineroCorto, nombreMes, ymActual, addMonths, hoyIso, fechaCorta } from '../fechas.js';

const uidCorto = () => Math.random().toString(36).slice(2, 8);
const mesCorto = (t) => nombreMes(t, true).split(' ')[0];
const cifra = (n) => (Math.abs(n) >= 1e6 ? dineroCorto(n) : dinero(n));

export function Inicio({ config, movs, abrirRegistro, ir, editar }) {
  const t = ymActual();
  const r = resumenMes(config, movs, t);
  const cat = catalogo(config);
  const hora = new Date().getHours();
  const proy = proyectar(config);
  const sig = proy.meses[0];
  const metas = metasActuales(config);
  const cierre = mesDeCierreSugerido();

  const principal = r.presupuestos.find((p) => p.pago === 'tarjeta') || r.presupuestos[0];
  const otros = r.presupuestos.filter((p) => p !== principal);
  const estadoDe = (p) => (p.gastado > p.monto ? 'critico' : p.gastado > p.monto * 0.85 ? 'alerta' : 'bien');
  const porDia = principal && r.diasRestantes > 0 ? principal.restante / r.diasRestantes : 0;
  const tjPrincipal = principal && config.tarjetas.find((x) => x.id === principal.tarjeta);

  // En el mes del cierre mandan los pendientes que anotaste; después, los del plan.
  const enCorte = t <= config.ahorro.fechaCorte;
  const pendientes = enCorte
    ? (config.ahorro.pendientes || []).map((p, i) => ({ tipo: 'corte', i, ...p }))
    : [
        ...r.fijos.filter((f) => f.pago !== 'tarjeta' && !f.pagado && f.monto > 0).map((f) => ({ tipo: 'fijo', ...f })),
      ].sort((a, b) => (a.dia || 99) - (b.dia || 99));
  const pagarFijo = (p) => {
    const id = agregarMov({ tipo: 'gasto', categoria: p.id, monto: p.monto, cuenta: 'efectivo', fecha: hoyIso(), nota: `${p.nombre} de ${mesCorto(t)}` });
    toast(`${p.nombre}: ${dinero(p.monto)} pagado`, { texto: 'Deshacer', fn: () => borrarMov(id) });
  };

  // Pagar un pendiente del cierre: sale de tu cuenta de nómina, así el arranque no cambia.
  const pagarPendiente = (p) => {
    const antes = structuredClone(config.ahorro);
    editarConfig((c) => {
      c.ahorro.pendientes = c.ahorro.pendientes.filter((_, j) => j !== p.i);
      const generales = c.ahorro.cuentas.filter((x) => x.destino !== 'retiro');
      const cuenta = generales.sort((a, b) => (a.tasa || 0) - (b.tasa || 0))[0];
      if (cuenta) cuenta.saldo = (cuenta.saldo || 0) - p.monto;
    });
    toast(`${p.nombre}: pagado. Cuando puedas, actualiza tus saldos reales.`, { texto: 'Deshacer', fn: () => editarConfig((c) => { c.ahorro = antes; }) });
  };

  // Pagos de tarjeta del mes en curso (o del primero después del cierre)
  const mt = mesDeTarjetas(config);
  const fT = flujoDelMes(config, mt, proy);
  const pagosTj = fT.tarjetas.porTarjeta;
  const [pagar, setPagar] = useState(null);
  const conEstado = pagosTj.filter((g) => g.id && g.total > 0).map((g) => ({ g, v: estadoTarjeta(mt, g) }));
  // Pagos programados que tocan hoy o ya pasaron (de cualquier mes).
  const hoy = hoyIso();
  const tocaHoy = pagosProgramados(movs).filter((p) => p.fecha <= hoy).map((p) => ({ ...p, tarjeta: (config.tarjetas.find((x) => x.id === p.cuenta) || {}).nombre || 'Tarjeta' }));
  const porPagar = conEstado.filter(({ v }) => v.clase !== 'ok').sort((a, b) => a.v.orden - b.v.orden);
  const pagadas = conEstado.filter(({ v }) => v.clase === 'ok');

  // Ingresos del mes: quincenas y bonos, con lo que ya llegó.
  const recibidoSueldo = fT.recibidos.filter((c) => c.categoria === 'i-sueldo').reduce((a, c) => a + c.monto, 0);
  const q = Math.round(fT.sueldo.monto / 2);
  const ingresosMes = fT.sueldo.monto > 0 ? [
    { id: 'q1', categoria: 'i-sueldo', nombre: 'Primera quincena', monto: q, recibido: recibidoSueldo >= q - 1, sub: `Llega a fin de ${mesCorto(addMonths(mt, -1))}` },
    { id: 'q2', categoria: 'i-sueldo', nombre: 'Segunda quincena', monto: fT.sueldo.monto - q, recibido: recibidoSueldo >= fT.sueldo.monto - 1, sub: `Llega a mediados de ${mesCorto(mt)}` },
    // Un bono puede llegar en partes (p. ej. aguinaldo primero y fondo de ahorro después): se muestra lo que falta.
    ...fT.bonos.map((b) => {
      const r = fT.recibidos.filter((c) => c.categoria === b.id).reduce((a, c) => a + c.monto, 0);
      const completo = r >= b.monto - 1;
      const partes = b.nombre.split('+').map((x) => x.trim()).filter(Boolean);
      const parcial = r > 0 && !completo;
      const falta = parcial && partes.length > 1 ? partes.slice(1).join(' + ') : null;
      const nombre = falta ? falta.charAt(0).toUpperCase() + falta.slice(1) : b.nombre;
      const sub = parcial ? (falta ? `${partes[0]} ya llegó (${dinero(r)}); solo falta esto` : `Ya llegaron ${dinero(r)} · falta ${dinero(b.monto - r)}`) : 'Bono';
      return { id: b.id, categoria: b.id, nombre, monto: parcial ? b.monto - r : b.monto, recibido: completo, sub };
    }),
  ] : [];
  const recibir = (x) => {
    const id = agregarMov({ tipo: 'ingreso', categoria: x.categoria, monto: x.monto, fecha: hoyIso(), mesIngreso: mt, cuenta: 'efectivo', nota: `${x.nombre} de ${mesCorto(mt)}` });
    toast(`${x.nombre} de ${mesCorto(mt)}: ${dinero(x.monto)} recibido`, { texto: 'Deshacer', fn: () => borrarMov(id) });
  };

  // Meses en negativo en los próximos 12
  const negativos = proy.meses.slice(0, 12).filter((m) => m.general < 0);
  const peor = negativos.reduce((a, m) => (!a || m.general < a.general ? m : a), null);

  return html`<div class="pantalla">
    ${hora >= 19 && !registroHoy(movs) &&
    html`<div class="aviso aviso-info"><span>📝 Hoy no has registrado gastos.</span><button class="btn btn-chico" onClick=${() => abrirRegistro()}>Registrar</button></div>`}
    ${config.ahorro.fechaCorte < cierre &&
    html`<div class="aviso aviso-info"><span>📅 Actualiza tus saldos al cierre de ${nombreMes(cierre, true)}.</span><button class="btn btn-chico" onClick=${() => ir('ahorro')}>Actualizar</button></div>`}

    <${TuDinero} config=${config} movs=${movs} mt=${mt} fT=${fT} pendientes=${enCorte ? [] : pendientes} ingresos=${ingresosMes} cat=${cat}
      onPagarFijo=${pagarFijo} onRecibir=${recibir} ir=${ir} editar=${editar} cierreMes=${sig && sig.t === mt ? sig.general : null} />

    ${principal && html`<section class="hero">
      <p class="hero-etq">Te quedan para ${principal.nombre.toLowerCase()} en ${mesCorto(t)}</p>
      <p class=${'hero-num ' + (principal.restante < 0 ? 'negativo' : '')}>${dinero(principal.restante)}</p>
      <${Barra} valor=${principal.gastado} max=${principal.monto} estado=${estadoDe(principal)} />
      <p class="hero-sub">
        ${r.diasRestantes > 0 && principal.restante > 0 ? html`<strong>${dinero(porDia)}</strong> por día · ${r.diasRestantes} ${r.diasRestantes === 1 ? 'día' : 'días'} · ` : ''}
        llevas ${dinero(principal.gastado)} de ${dinero(principal.monto)}
        ${principal.restante < 0 ? html` · <strong class="neg">te pasaste ${dinero(-principal.restante)}</strong>` : ''}
      </p>
      ${principal.porCuenta && principal.porCuenta.length > 0 && html`<div class="chips-cuenta" aria-label="Lo gastado por tarjeta">
        ${principal.porCuenta.map((c) => html`<span class=${'chip-pago' + (c.nombre === 'Débito' ? '' : ' tarjeta')}>${c.nombre === 'Débito' ? '💵' : '💳'} ${c.nombre} ${dinero(c.monto)}</span>`)}
      </div>`}
      ${principal && html`<div class="proximos">
        <span class="etq-fila">Disponible en los próximos meses</span>
        <div class="proximos-fila">
          ${[1, 2, 3].map((k) => {
            const m = ocioDelMes(config, movs, addMonths(t, k), principal.id);
            return m && html`<button class="prox" onClick=${() => ir('disponible')}>
              <span>${mesCorto(m.t)}</span><strong class=${m.disponible < 0 ? 'neg' : ''}>${dinero(m.disponible)}</strong>
              ${m.comprometido > 0 && html`<small>${dinero(m.comprometido)} ya usado</small>`}
            </button>`;
          })}
        </div>
        <button class="enlace" onClick=${() => ir('disponible')}>Ver ocio por mes y en qué se fue</button>
      </div>`}
      ${principal.pago === 'tarjeta' && html`<p class="hero-nota">Lo que gastes con tarjeta en ${mesCorto(t)} lo pagas en ${mesCorto(addMonths(t, 1))}, en la tarjeta que hayas usado (lo usual: ${tjPrincipal ? tjPrincipal.nombre : 'tu tarjeta'}).</p>`}
      ${otros.map((p) => html`<div class="mini-presu">
        <div class="meta-top"><span>${p.nombre}</span><span class="num">${dinero(p.restante)} disponibles</span></div>
        <${Barra} valor=${p.gastado} max=${p.monto} estado=${estadoDe(p)} />
      </div>`)}
    </section>`}

    ${tocaHoy.map((p) => html`<div class=${'aviso ' + (p.fecha < hoy ? 'aviso-critico' : 'aviso-info')}>
      <span>💳 ${p.fecha < hoy ? `Tenías programado pagar ${dinero(p.monto)} de ${p.tarjeta} el ${fechaCorta(p.fecha)}.` : `Hoy toca pagar ${dinero(p.monto)} de ${p.tarjeta}.`}</span>
      <button class="btn btn-chico" onClick=${() => { confirmarProgramado(editarMov, p); toast(`${p.tarjeta}: ${dinero(p.monto)} pagado`); }}>Ya lo pagué</button>
    </div>`)}

    ${negativos.length > 0 && html`<div class="aviso aviso-critico">
      <span>⚠️ ${negativos.length === 1 ? `${mesCorto(negativos[0].t)} cierra` : `${negativos.length} meses cierran`} en negativo; lo más bajo, ${dinero(peor.general)} en ${mesCorto(peor.t)}.</span>
      <button class="btn btn-chico" onClick=${() => ir('meses')}>Revisar</button>
    </div>`}

    ${enCorte && pendientes.length > 0 &&
    html`<${Tarjeta} titulo=${'Por pagar en ' + mesCorto(t)}>
      <ul class="lista lista-pend">
        ${pendientes.map(
          (p) => html`<li class="fila">
            <div class="fila-txt">
              <span class="fila-tit">${p.tipo === 'fijo' ? (cat.get(p.id) || {}).icono + ' ' : p.tipo === 'corte' ? '📌 ' : '💳 '}${p.nombre}</span>
              <span class="fila-sub">${p.tipo === 'corte' ? 'Anotado en tu cierre' : p.dia ? `Día ${p.dia}` : p.tipo === 'deuda' ? 'Pago de tarjeta' : 'Este mes'}</span>
            </div>
            <span class="fila-monto">${dinero(p.monto)}</span>
            ${p.tipo === 'corte'
              ? html`<button class="btn btn-chico" onClick=${() => pagarPendiente(p)}>Ya lo pagué</button>`
              : p.tipo === 'fijo'
              ? html`<button class="btn btn-chico" onClick=${() => abrirRegistro({ categoria: p.id, monto: p.monto })}>Pagar</button>`
              : html`<button class="btn btn-chico" onClick=${() => {
                  editarConfig((c) => { const d = c.deudas.find((x) => x.id === p.id); if (d) d.pagada = true; });
                  toast('Pago marcado', { texto: 'Deshacer', fn: () => editarConfig((c) => { const d = c.deudas.find((x) => x.id === p.id); if (d) d.pagada = false; }) });
                }}>Pagada</button>`}
          </li>`
        )}
      </ul>
    <//>`}

    <${GastosPorTarjeta} config=${config} movs=${movs} t=${t} editar=${editar} ir=${ir} />

    ${pagosTj.length > 0 && html`<${Tarjeta} titulo=${'Pagos de tarjeta · ' + mesCorto(mt)} accion=${html`<button class="enlace" onClick=${() => ir('tarjetas')}>Detalle</button>`}>
      <p class="muted chico">En orden de fecha límite. ${fT.tarjetas.pagado ? `Ya pagaste ${dinero(fT.tarjetas.pagado)} de ${dinero(fT.tarjetas.faltaTarjetas + fT.tarjetas.pagado)}.` : ''}</p>
      <ul class="lista lista-compacta lista-pagos">
        ${porPagar.map(({ g, v }) => html`<li class="fila">
          <span class=${'punto-estado ' + v.clase} aria-hidden="true"></span>
          <span class="fila-txt"><span class="fila-tit">${g.nombre}</span><span class=${'fila-sub estado-' + v.clase}>${v.texto}</span></span>
          <span class="fila-monto">${dinero(g.falta)}${g.programado > 0 ? html`<span class="fila-sub">programado ${dinero(g.programado)}</span>` : ''}</span>
          ${g.sinPlan > 0 ? html`<button class="btn btn-chico" onClick=${() => setPagar(g)}>Pagar</button>` : html`<button class="btn btn-chico" onClick=${() => ir('tarjetas')}>Ver</button>`}
        </li>`)}
        ${pagadas.length > 0 && html`<li class="fila"><span class="punto-estado ok" aria-hidden="true"></span><span class="fila-txt"><span class="fila-tit pagada">✓ Pagadas</span><span class="fila-sub">${pagadas.map(({ g }) => g.nombre).join(', ')}</span></span><span class="fila-monto pos">${dinero(pagadas.reduce((a, { g }) => a + g.total, 0))}</span></li>`}
        <li class="fila fila-total"><span class="fila-txt">Te falta pagar</span><span class="fila-monto">${dinero(fT.tarjetas.faltaTarjetas)}</span></li>
        ${fT.tarjetas.reservaOcio > 0 && html`<li class="fila"><span class="fila-txt fila-sub">Aparte, ocio que aún puedes gastar</span><span class="fila-monto fila-sub">${dinero(fT.tarjetas.reservaOcio)}</span></li>`}
        <li><button class="enlace" onClick=${() => ir('deudas')}>Ver todo lo que debo, mes por mes →</button></li>
      </ul>
    <//>`}

    ${pagar && html`<${PagarTarjeta} config=${config} tarjeta=${pagar} mesPago=${mt} onCerrar=${() => setPagar(null)} />`}

    <${Tarjeta} titulo="Mis metas" accion=${html`<button class="enlace" onClick=${() => ir('plan')}>Plan</button>`}>
      <div class="meta">
        <div class="meta-top"><span>🛟 Fondo de emergencia</span><span class="num">${dineroCorto(metas.fondo)} / ${dineroCorto(config.metas.fondo)}</span></div>
        <${Barra} valor=${metas.fondo} max=${config.metas.fondo} estado="bien" />
        <span class="meta-sub">${proy.hitos.fondo ? `Completo en ${nombreMes(proy.hitos.fondo, true)}` : 'No se completa en el plan'}</span>
      </div>
      <div class="meta">
        <div class="meta-top"><span>🏡 Enganche</span><span class="num">${dineroCorto(metas.enganche)} / ${dineroCorto(config.metas.enganche)}</span></div>
        <${Barra} valor=${metas.enganche} max=${config.metas.enganche} estado="bien" />
        <span class="meta-sub">${proy.hitos.enganche ? `Listo en ${nombreMes(proy.hitos.enganche, true)}` : 'No se alcanza antes de ' + nombreMes(config.horizonte, true)}</span>
      </div>
      <div class="meta">
        <div class="meta-top"><span>🧓 Retiro</span><span class="num">${dineroCorto(metas.retiro)}</span></div>
        <span class="meta-sub">${config.ahorro.retiroPct}% de tu sueldo cada mes</span>
      </div>
    <//>

    ${r.porCat.size > 0 &&
    html`<${Tarjeta} titulo=${'¿En qué se fue ' + mesCorto(t) + '?'} accion=${html`<button class="enlace" onClick=${() => ir('movs')}>Ver todo</button>`}>
      <ul class="lista lista-compacta">
        ${[...r.porCat.entries()].sort((a, b) => b[1] - a[1]).map(([id, v]) => {
          const c = cat.get(id) || { nombre: 'Otros', icono: '📦' };
          const tot = [...r.porCat.values()].reduce((a, x) => a + x, 0);
          return html`<li class="fila-cat">
            <div class="fila-cat-top"><span>${c.icono} ${c.nombre}</span><span class="num">${dinero(v)}</span></div>
            <${Barra} valor=${v} max=${tot} />
          </li>`;
        })}
      </ul>
    <//>`}
  </div>`;
}

// Cuánto dinero tienes hoy, qué falta pagar y recibir este mes, y con cuánto te quedarías.
function TuDinero({ config, movs, mt, fT, pendientes, ingresos, cat, onPagarFijo, onRecibir, ir, editar, cierreMes }) {
  const [ajustar, setAjustar] = useState(false);
  const e = efectivoHoy(config, movs);
  const tarjetasFalta = fT.tarjetas.faltaTarjetas;
  const nTarjetas = fT.tarjetas.porTarjeta.filter((g) => g.id && g.falta > 0).length;
  const retiro = fT.retiro && fT.retiro.monto > 0 ? fT.retiro.monto : 0;
  const fijos = pendientes.filter((p) => p.tipo === 'fijo');
  const faltaPagar = tarjetasFalta + fijos.reduce((a, p) => a + p.monto, 0) + retiro;
  const porRecibir = ingresos.filter((x) => !x.recibido);
  const faltaRecibir = porRecibir.reduce((a, x) => a + x.monto, 0);
  const quedaria = e.monto - faltaPagar + faltaRecibir;
  const nombres = config.ahorro.cuentas.filter((c) => c.destino !== 'retiro').map((c) => c.nombre.split(' ')[0]).join(', ');
  return html`<section class="dinero">
    <div class="dinero-top">
      <div>
        <p class="hero-etq">Tienes hoy en tus cuentas</p>
        <p class=${'hero-num ' + (e.monto < 0 ? 'negativo' : '')}>${dinero(e.monto)}</p>
      </div>
      <button class="enlace" onClick=${() => setAjustar(true)}>¿No cuadra?</button>
    </div>
    ${e.ancla && e.ancla.cuentas && html`<div class="chips-cuenta">${Object.entries(e.ancla.cuentas).filter(([, v]) => v).map(([id, v]) => html`<span class="chip-pago">🏦 ${(config.ahorro.cuentas.find((c) => c.id === id) || {}).nombre || id} ${dinero(v)}</span>`)}</div>`}
    <p class="muted chico">En ${nombres}. ${e.ancla ? `Tomando el saldo que anotaste el ${fechaCorta(e.ancla.fecha)} (${dinero(e.ancla.monto)})` : 'Desde tu último cierre'}: entró ${dinero(e.entradas)} y salió ${dinero(e.salidas)}. Baja cada vez que registras un pago o un gasto con débito.</p>
    <ul class="lista lista-compacta dinero-lista">
      <li class="fila sub-cab"><span class="fila-txt">Falta pagar en ${mesCorto(mt)}</span><span class="fila-monto">−${dinero(faltaPagar)}</span></li>
      ${tarjetasFalta > 0 && html`<li><button class="fila fila-btn" onClick=${() => ir('deudas')}>
        <span class="fila-txt"><span class="fila-tit">💳 Tarjetas</span><span class="fila-sub">${nTarjetas} ${nTarjetas === 1 ? 'tarjeta' : 'tarjetas'} por pagar · detalle abajo</span></span>
        <span class="fila-monto">${dinero(tarjetasFalta)}</span></button></li>`}
      ${fijos.map((p) => html`<li class="fila">
        <span class="fila-txt"><span class="fila-tit">${(cat.get(p.id) || {}).icono || '📌'} ${p.nombre}</span><span class="fila-sub">${p.dia ? `Día ${p.dia} · ` : ''}con débito; si ya lo pagaste, márcalo</span></span>
        <span class="fila-monto">${dinero(p.monto)}</span>
        <button class="btn btn-chico" onClick=${() => onPagarFijo(p)}>Ya lo pagué</button>
      </li>`)}
      ${retiro > 0 && html`<li class="fila"><span class="fila-txt"><span class="fila-tit">🧓 Apartar para retiro</span></span><span class="fila-monto">${dinero(retiro)}</span></li>`}
      ${faltaPagar <= 0 && html`<li class="fila"><span class="fila-txt fila-sub">✓ Ya pagaste todo lo de ${mesCorto(mt)}</span></li>`}
      <li class="fila sub-cab"><span class="fila-txt">Falta recibir en ${mesCorto(mt)}</span><span class="fila-monto pos">+${dinero(faltaRecibir)}</span></li>
      ${porRecibir.map((x) => html`<li class="fila">
        <span class="fila-txt"><span class="fila-tit">${x.categoria === 'i-sueldo' ? '💼' : '🎁'} ${x.nombre}</span><span class="fila-sub">${x.sub}</span></span>
        <span class="fila-monto">${dinero(x.monto)}</span>
        <button class="btn btn-chico" onClick=${() => onRecibir(x)}>Ya llegó</button>
      </li>`)}
      ${fT.recibidos.map((c) => {
        const mov = movs.find((x) => x.id === c.id);
        return html`<li><button class="fila fila-btn" disabled=${!mov} onClick=${() => mov && editar && editar(mov)}>
          <span class="fila-txt"><span class="fila-tit pagada">✓ ${c.nota || (cat.get(c.categoria) || {}).nombre || 'Ingreso'}</span><span class="fila-sub">Llegó el ${fechaCorta(c.fecha)} · toca para corregir el monto</span></span>
          <span class="fila-monto pos">${dinero(c.monto)} ✎</span></button></li>`;
      })}
      ${faltaRecibir <= 0 && porRecibir.length === 0 && html`<li class="fila"><span class="fila-txt fila-sub">Ya te llegó todo lo de ${mesCorto(mt)}</span></li>`}
      <li class="fila fila-total"><span class="fila-txt">Te quedaría al cerrar ${mesCorto(mt)}<span class="fila-sub">Si no gastas nada más con débito</span></span><span class=${'fila-monto grande ' + (quedaria < 0 ? 'neg' : 'pos')}>${dinero(quedaria)}</span></li>
    </ul>
    ${cierreMes != null && Math.abs(cierreMes - quedaria) > 1000 && html`<p class="muted chico">En el Plan cierras ${mesCorto(mt)} con ${dinero(cierreMes)}: además de esto cuenta el ocio que aún puedes gastar y los rendimientos.</p>`}
    ${ajustar && html`<${AjustarEfectivo} config=${config} actual=${e.monto} ancla=${e.ancla} onCerrar=${() => setAjustar(false)} />`}
  </section>`;
}

function AjustarEfectivo({ config, actual, ancla, onCerrar }) {
  const generales = config.ahorro.cuentas.filter((c) => c.destino !== 'retiro');
  const previos = (ancla && ancla.cuentas) || Object.fromEntries(generales.map((c) => [c.id, c.saldo || 0]));
  const [vals, setVals] = useState(Object.fromEntries(generales.map((c) => [c.id, previos[c.id] ?? 0])));
  const [nueva, setNueva] = useState('');
  const total = Object.values(vals).reduce((a, v) => a + (Number(v) || 0), 0);
  const agregarCuenta = () => {
    const nombre = nueva.trim();
    if (!nombre) return;
    const id = 'a-' + uidCorto();
    editarConfig((c) => { c.ahorro.cuentas.push({ id, nombre, saldo: 0, tasa: 0, destino: 'general' }); });
    setVals({ ...vals, [id]: 0 });
    setNueva('');
  };
  const guardar = () => {
    const cuentas = Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, Number(v) || 0]));
    editarConfig((c) => { c.efectivoReal = { monto: total, al: Date.now(), fecha: hoyIso(), cuentas }; });
    toast(`Tienes hoy: ${dinero(total)}`);
    onCerrar();
  };
  const cuentas = config.ahorro.cuentas.filter((c) => c.destino !== 'retiro');
  return html`<${Hoja} titulo="¿Cuánto tienes hoy?" onCerrar=${onCerrar}>
    <div class="form">
      <p class="muted chico">Escribe lo que ves hoy en cada cuenta. La app calculaba ${dinero(actual)}.</p>
      ${cuentas.map((c) => html`<${Campo} etiqueta=${c.nombre}><${Num} valor=${vals[c.id] ?? 0} onCambio=${(v) => setVals({ ...vals, [c.id]: v })} /><//>`)}
      <div class="fila-nueva">
        <input placeholder="Otra cuenta (ej. Mercado Pago, efectivo)" value=${nueva} onInput=${(e) => setNueva(e.target.value)} />
        <button class="btn" disabled=${!nueva.trim()} onClick=${agregarCuenta}>Agregar</button>
      </div>
      <p class="impacto"><strong>Total: ${dinero(total)}</strong><span>${Math.abs(total - actual) >= 1 ? `${total > actual ? 'Tienes' : 'Te faltan'} ${dinero(Math.abs(total - actual))} ${total > actual ? 'más de lo que calculaba la app' : 'respecto a lo que calculaba la app'}. ` : 'Coincide con lo que calculaba la app. '}Desde ahora se parte de este total: cada pago o gasto con débito lo baja y cada ingreso lo sube. La proyección se corrige por la diferencia.</span></p>
      <div class="acciones">
        ${ancla && html`<button class="btn" onClick=${() => { editarConfig((c) => { delete c.efectivoReal; }); toast('Se quitó el saldo anotado'); onCerrar(); }}>Quitar ajuste</button>`}
        <button class="btn btn-primario" onClick=${guardar}>Guardar</button>
      </div>
    </div>
  <//>`;
}
