import { html, useState, Tarjeta, Barra, toast } from '../ui.js';
import { PagarTarjeta, confirmarProgramado } from './pagar.js';
import { resumenMes, catalogo, metasActuales, registroHoy, mesDeCierreSugerido, flujoDelMes, mesDeTarjetas, venceInfo, estadoTarjeta } from '../calculos.js';
import { proyectar, pagosProgramados } from '../proyeccion.js';
import { editarConfig, agregarMov, borrarMov, editarMov } from '../store.js';
import { ocioDelMes } from './disponible.js';
import { dinero, dineroCorto, nombreMes, ymActual, addMonths, hoyIso, fechaCorta } from '../fechas.js';

const mesCorto = (t) => nombreMes(t, true).split(' ')[0];
const cifra = (n) => (Math.abs(n) >= 1e6 ? dineroCorto(n) : dinero(n));

export function Inicio({ config, movs, abrirRegistro, ir }) {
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
        ...config.deudas.filter((d) => d.mes === t && !d.pagada).map((d) => ({ tipo: 'deuda', ...d, nombre: `${(config.tarjetas.find((x) => x.id === d.tarjeta) || {}).nombre || 'Tarjeta'}: ${d.concepto}` })),
      ].sort((a, b) => (a.dia || 99) - (b.dia || 99));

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
      return { id: b.id, categoria: b.id, nombre: b.nombre, monto: completo || r <= 0 ? b.monto : b.monto - r, recibido: completo, sub: r > 0 && !completo ? `Ya llegaron ${dinero(r)} · falta ${dinero(b.monto - r)}` : 'Bono' };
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

    ${sig && html`<section class="kpis-caja">
      <h3 class="kpis-cab">${nombreMes(sig.t, true)} de un vistazo</h3>
      <div class="kpis">
        <button class="kpi" onClick=${() => ir('ahorro')}><span class="kpi-etq">Arrancas con</span><strong>${cifra(sig.saldoInicial)}</strong></button>
        <button class="kpi" onClick=${() => ir('tarjetas')}><span class="kpi-etq">${sig.tarjetas.pagado ? 'Falta tarjetas' : 'Pagas de tarjetas'}</span><strong>${cifra(sig.tarjetas.faltaTarjetas)}</strong></button>
        <button class="kpi" onClick=${() => ir('meses')}><span class="kpi-etq">Cierras con</span><strong class=${sig.general < 0 ? 'neg' : 'pos'}>${cifra(sig.general)}</strong></button>
      </div>
    </section>`}

    ${pendientes.length > 0 &&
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

    ${ingresosMes.length > 0 && html`<${Tarjeta} titulo=${'Ingresos de ' + mesCorto(mt)}>
      <ul class="lista lista-compacta lista-pagos">
        ${ingresosMes.map((x) => html`<li class="fila">
          <span class=${'punto-estado ' + (x.recibido ? 'ok' : '')} aria-hidden="true"></span>
          <span class="fila-txt"><span class=${'fila-tit' + (x.recibido ? ' pagada' : '')}>${x.recibido ? '✓ ' : ''}${x.nombre}</span>${x.sub && html`<span class="fila-sub">${x.sub}</span>`}</span>
          <span class=${'fila-monto' + (x.recibido ? ' pos' : '')}>${dinero(x.monto)}</span>
          ${!x.recibido && html`<button class="btn btn-chico" onClick=${() => recibir(x)}>Ya llegó</button>`}
        </li>`)}
        <li class="fila fila-total"><span class="fila-txt">Te falta recibir</span><span class="fila-monto">${dinero(ingresosMes.filter((x) => !x.recibido).reduce((a, x) => a + x.monto, 0))}</span></li>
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
