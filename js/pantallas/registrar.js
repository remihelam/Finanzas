// Registro rápido: monto → categoría → forma de pago (se guarda solo).
import { html, useState, Hoja, Seg, Campo, toast } from '../ui.js';
import { agregarMov, editarMov, borrarMov, getState, movimientos } from '../store.js';
import { catalogo, cuentasPago, pagoSugerido, resumenMes, mesDeTarjetas } from '../calculos.js';
import { mesConsumo, mesDePagoAuto, EXTRA } from '../modelo.js';
import { dinero, hoyIso, fechaCorta, nombreMes, addMonths } from '../fechas.js';

const soloMes = (t) => nombreMes(t, true).split(' ')[0];

function ayer() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function Registrar({ config, onCerrar, tipoInicial = 'gasto', prellenado }) {
  const [tipo, setTipo] = useState(tipoInicial);
  const [monto, setMonto] = useState(prellenado && prellenado.monto ? String(Math.round(prellenado.monto)) : '');
  const [paso, setPaso] = useState(prellenado && prellenado.categoria ? 3 : 1);
  const [categoria, setCategoria] = useState(prellenado ? prellenado.categoria : null);
  const [fecha, setFecha] = useState(hoyIso());
  const [nota, setNota] = useState('');
  const [pago, setPago] = useState(null); // null = automático; si no, 'AAAA-MM' en que se paga con tarjeta
  const [otroMes, setOtroMes] = useState(false);
  const ultima = (getState().prefs || {}).ultimaCuenta;
  const sugerida = (categoria && pagoSugerido(config, categoria)) || ultima;

  const n = Number(monto) || 0;
  const tecla = (k) => {
    if (k === '⌫') return setMonto((m) => m.slice(0, -1));
    if (k === '.' && monto.includes('.')) return;
    if (monto.replace('.', '').length >= 8) return;
    setMonto((m) => (m === '0' && k !== '.' ? k : m + k));
  };

  // Mes en que se paga: el elegido, o el automático según el día de corte de la tarjeta.
  const mesCompra = fecha.slice(0, 7);
  const tarjetaUsual = config.tarjetas.some((x) => x.id === sugerida) ? sugerida : null;
  const autoMes = (tarjetaUsual && mesDePagoAuto(config, tarjetaUsual, fecha)) || addMonths(mesCompra, 1);
  const mesElegido = pago || autoMes;
  const mesPago = (cuenta) => pago || mesDePagoAuto(config, cuenta, fecha);

  // ¿De qué presupuesto sale? Del mes anterior al pago (mes vencido).
  const impacto = (() => {
    if (tipo !== 'gasto' || !categoria) return null;
    const mesP = addMonths(mesElegido, -1);
    const presu = config.presupuestos.find((p) => p.categorias.some((c) => c.id === categoria));
    const fijo = config.fijos.find((f) => f.id === categoria);
    if (presu) {
      const r = resumenMes(config, movimientos(), mesP).presupuestos.find((x) => x.id === presu.id);
      const queda = (r ? r.restante : 0) - n;
      return { mes: mesP, texto: `Sale de tu presupuesto de ${soloMes(mesP)}`, detalle: queda >= 0 ? `Te quedarían ${dinero(queda)} de ${dinero(r ? r.monto : 0)}` : `Te pasarías por ${dinero(-queda)}`, alerta: queda < 0 };
    }
    if (fijo) return { mes: mesP, texto: `Cuenta como ${fijo.nombre} de ${soloMes(mesP)}`, detalle: null };
    if (categoria === EXTRA) return { mes: mesP, texto: 'Gasto extraordinario: no sale de tu ocio', detalle: `Con tarjeta se suma a su pago de ${soloMes(mesElegido)} y baja lo que te queda ese mes. Con débito sale hoy de tu cuenta.` };
    return null;
  })();

  const guardar = (cuenta) => {
    const tj = config.tarjetas.find((x) => x.id === cuenta);
    const pm = tipo === 'gasto' && tj ? mesPago(cuenta) : null;
    const normal = addMonths(fecha.slice(0, 7), 1);
    const mov = { tipo, monto: n, categoria: tipo === 'pago' ? null : categoria, cuenta, fecha, nota: nota.trim() || undefined };
    if (pm && pm !== normal) mov.pagoMes = pm;
    if (tipo === 'pago') mov.mesPago = mesDeTarjetas(config);
    const id = agregarMov(mov);
    const cat = catalogo(config).get(categoria);
    let texto = tipo === 'pago' ? `Pago de ${dinero(n)} registrado` : `${dinero(n)} · ${cat ? cat.nombre : ''}`;
    if (tipo === 'gasto') {
      const t = mesConsumo(mov);
      const r = resumenMes(config, movimientos(), t);
      const pres = r.presupuestos.find((x) => config.presupuestos.find((p) => p.id === x.id && p.categorias.some((c) => c.id === categoria)));
      if (tj) texto += ` · se paga con ${tj.nombre} en ${soloMes(pm || normal)} (Plan → ${soloMes(pm || normal)})`;
      if (pres) texto += ` · te quedan ${dinero(pres.restante)} de ocio de ${soloMes(t)}`;
    }
    toast(texto, { texto: 'Deshacer', fn: () => borrarMov(id) });
    onCerrar();
  };

  const cat = catalogo(config);
  const variables = config.presupuestos.flatMap((p) => p.categorias);
  const fijos = config.fijos;
  const ingresos = [...cat.values()].filter((c) => c.grupo === 'ingreso');

  const titulo = { gasto: 'Nuevo gasto', ingreso: 'Nuevo ingreso', pago: 'Pago de tarjeta' }[tipo];

  return html`<${Hoja} titulo=${titulo} onCerrar=${onCerrar} completa>
    ${paso === 1 &&
    html`<div class="registro">
      <${Seg} etiqueta="Tipo de movimiento" valor=${tipo} onCambio=${setTipo}
        opciones=${[{ valor: 'gasto', texto: 'Gasto' }, { valor: 'ingreso', texto: 'Ingreso' }, { valor: 'pago', texto: 'Pagar tarjeta' }]} />
      <div class="monto-grande" aria-live="polite"><span class="moneda">$</span>${monto ? Number(monto).toLocaleString('es-MX', { maximumFractionDigits: 2 }) + (monto.endsWith('.') ? '.' : '') : '0'}</div>
      <div class="teclado">
        ${['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'].map(
          (k) => html`<button class="tecla" aria-label=${k === '⌫' ? 'Borrar' : k} onClick=${() => tecla(k)}>${k}</button>`
        )}
      </div>
      <button class="btn btn-primario btn-grande" disabled=${!n} onClick=${() => setPaso(tipo === 'pago' ? 3 : 2)}>Continuar</button>
    </div>`}

    ${paso === 2 &&
    html`<div class="registro">
      <button class="volver" onClick=${() => setPaso(1)}>‹ ${dinero(n)}</button>
      <h3 class="paso-titulo">¿En qué?</h3>
      ${tipo === 'gasto'
        ? html`
          <div class="rejilla">
            ${variables.map((c) => html`<button class="opcion" onClick=${() => { setCategoria(c.id); setPaso(3); }}><span class="op-ico">${c.icono}</span>${c.nombre}</button>`)}
          </div>
          <h4 class="sub">Gastos fijos</h4>
          <div class="rejilla">
            ${fijos.map((c) => html`<button class="opcion opcion-sec" onClick=${() => { setCategoria(c.id); setPaso(3); }}><span class="op-ico">${c.icono || '📌'}</span>${c.nombre}</button>`)}
          </div>
          <h4 class="sub">Fuera de presupuesto</h4>
          <div class="rejilla">
            <button class="opcion opcion-sec" onClick=${() => { setCategoria(EXTRA); setPaso(3); }}><span class="op-ico">⚡</span>Extraordinario</button>
          </div>
          <p class="muted chico">Extraordinario: una compra única que no es ocio ni gasto fijo. Se suma a la tarjeta con que la pagues, sin tocar tu ocio.</p>`
        : html`<div class="rejilla">
            ${ingresos.map((c) => html`<button class="opcion" onClick=${() => { setCategoria(c.id); setPaso(3); }}><span class="op-ico">${c.icono}</span>${c.nombre}</button>`)}
          </div>`}
    </div>`}

    ${paso === 3 &&
    html`<div class="registro">
      <button class="volver" onClick=${() => setPaso(tipo === 'pago' ? 1 : 2)}>‹ ${dinero(n)}${categoria && cat.get(categoria) ? ' · ' + cat.get(categoria).nombre : ''}</button>
      <div class="fila-fecha">
        <button class=${'chip' + (fecha === hoyIso() ? ' activo' : '')} onClick=${() => setFecha(hoyIso())}>Hoy</button>
        <button class=${'chip' + (fecha === ayer() ? ' activo' : '')} onClick=${() => setFecha(ayer())}>Ayer</button>
        <input class="chip-fecha" type="date" value=${fecha} aria-label="Otra fecha" onInput=${(e) => e.target.value && setFecha(e.target.value)} />
      </div>
      ${tipo === 'gasto' && html`<div class="fila-fecha" role="group" aria-label="Con tarjeta se paga en">
        <span class="etq-fila">Con tarjeta se paga en</span>
        ${(autoMes === mesCompra ? [0, 1, 2] : [1, 2, 3]).map((k) => {
          const mes = addMonths(mesCompra, k);
          return html`<button class=${'chip' + (mesElegido === mes && !otroMes ? ' activo' : '')} onClick=${() => { setPago(mes === autoMes ? null : mes); setOtroMes(false); }}>
            ${soloMes(mes)}${mes === autoMes ? html`<span class="chip-auto"> · auto</span>` : ''}
          </button>`;
        })}
        ${otroMes
          ? html`<input class="chip-fecha" type="month" value=${mesElegido} aria-label="Mes de pago" onInput=${(e) => e.target.value && setPago(e.target.value)} />`
          : html`<button class="chip" onClick=${() => setOtroMes(true)}>Otro</button>`}
      </div>`}
      ${impacto && html`<div class=${'impacto' + (impacto.alerta ? ' alerta' : '')}>
        <strong>${impacto.texto}</strong>
        ${impacto.detalle && html`<span>${impacto.detalle}</span>`}
      </div>`}
      <input class="nota" placeholder="Nota (opcional)" value=${nota} onInput=${(e) => setNota(e.target.value)} />
      <h3 class="paso-titulo">${tipo === 'pago' ? '¿Qué tarjeta pagaste?' : tipo === 'ingreso' ? '¿A dónde llegó?' : '¿Cómo pagaste?'}</h3>
      <div class="rejilla">
        ${(tipo === 'pago' ? config.tarjetas.map((t) => ({ ...t, icono: '💳' })) : cuentasPago(config)).map(
          (c) => html`<button class=${'opcion' + (tipo === 'gasto' && c.id === sugerida ? ' sugerida' : '')} onClick=${() => guardar(c.id)}><span class="op-ico">${c.icono}</span>${c.nombre}${tipo === 'gasto' && c.id === sugerida ? html`<span class="op-usual">usual</span>` : ''}</button>`
        )}
      </div>
      ${tipo === 'gasto' && html`<p class="muted chico">${categoria === EXTRA ? 'Con débito sale de tu cuenta hoy.' : `Con débito sale de tu cuenta hoy y cuenta en tu presupuesto de ${soloMes(mesCompra)}.`}</p>`}
    </div>`}
  <//>`;
}

export function EditarMov({ config, mov, onCerrar }) {
  const [m, setM0] = useState({ ...mov });
  // Al cambiar la fecha o la tarjeta, el mes de pago vuelve a calcularse con el corte de la tarjeta.
  const setM = (y) => setM0((x) => (y.fecha !== x.fecha || y.cuenta !== x.cuenta ? { ...y, pagoMes: (y.fecha && mesDePagoAuto(config, y.cuenta, y.fecha)) || undefined } : y));
  const autoPago = m.fecha ? mesDePagoAuto(config, m.cuenta, m.fecha) || addMonths(m.fecha.slice(0, 7), 1) : null;
  const cat = catalogo(config);
  const opcionesCat = [...cat.values()].filter((c) => (m.tipo === 'ingreso' ? c.grupo === 'ingreso' : c.grupo !== 'ingreso'));
  const cuentas = m.tipo === 'pago' ? config.tarjetas : cuentasPago(config);
  const guardar = () => {
    const esTarjeta = config.tarjetas.some((x) => x.id === m.cuenta);
    const normal = addMonths((m.fecha || hoyIso()).slice(0, 7), 1);
    const pagoMes = m.tipo === 'gasto' && esTarjeta && m.pagoMes && m.pagoMes !== normal ? m.pagoMes : undefined;
    const extra = m.tipo === 'pago' ? { mesPago: m.mesPago || m.fecha.slice(0, 7), programado: m.programado || undefined } : m.tipo === 'ingreso' ? { mesIngreso: m.mesIngreso || m.fecha.slice(0, 7) } : {};
    editarMov(mov.id, { monto: Number(m.monto) || 0, categoria: m.categoria, cuenta: m.cuenta, fecha: m.fecha, nota: m.nota, pagoMes, ...extra });
    toast('Cambios guardados');
    onCerrar();
  };
  const eliminar = () => {
    borrarMov(mov.id);
    toast('Movimiento eliminado', { texto: 'Deshacer', fn: () => editarMov(mov.id, { deleted: false }) });
    onCerrar();
  };
  return html`<${Hoja} titulo="Editar movimiento" onCerrar=${onCerrar}>
    <div class="form">
      <${Campo} etiqueta="Monto"><input type="number" inputmode="decimal" value=${m.monto} onInput=${(e) => setM({ ...m, monto: e.target.value })} /><//>
      ${m.tipo !== 'pago' &&
      html`<${Campo} etiqueta="Categoría">
        <select value=${m.categoria} onChange=${(e) => setM({ ...m, categoria: e.target.value })}>
          ${opcionesCat.map((c) => html`<option value=${c.id}>${c.icono} ${c.nombre}</option>`)}
        </select>
      <//>`}
      <${Campo} etiqueta=${m.tipo === 'pago' ? 'Tarjeta' : 'Forma de pago'}>
        <select value=${m.cuenta} onChange=${(e) => setM({ ...m, cuenta: e.target.value })}>
          ${cuentas.map((c) => html`<option value=${c.id}>${c.nombre}</option>`)}
        </select>
      <//>
      <${Campo} etiqueta="Fecha de la compra"><input type="date" value=${m.fecha} onInput=${(e) => setM({ ...m, fecha: e.target.value })} /><//>
      ${m.tipo === 'ingreso' && html`<${Campo} etiqueta="Corresponde a" ayuda="Por ejemplo, la quincena de diciembre que te llegó el 30 de noviembre corresponde a diciembre.">
        <input type="month" value=${m.mesIngreso || m.fecha.slice(0, 7)} onInput=${(e) => e.target.value && setM({ ...m, mesIngreso: e.target.value })} />
      <//>`}
      ${m.tipo === 'pago' && html`<label class="interruptor"><input type="checkbox" checked=${!!m.programado} onChange=${(e) => setM({ ...m, programado: e.target.checked })} /><span>Programado (todavía no lo pago)</span></label>`}
      ${m.tipo === 'pago' && html`<${Campo} etiqueta="Cubre el pago de" ayuda="El mes cuyo pago de tarjeta estás cubriendo (puedes adelantarlo).">
        <input type="month" value=${m.mesPago || m.fecha.slice(0, 7)} onInput=${(e) => e.target.value && setM({ ...m, mesPago: e.target.value })} />
      <//>`}
      ${m.tipo === 'gasto' && config.tarjetas.some((x) => x.id === m.cuenta) && html`<${Campo} etiqueta="Se paga en" ayuda=${`Según el corte de la tarjeta: ${soloMes(autoPago)}. Cámbialo solo si tu estado de cuenta dice otra cosa.`}>
        <input type="month" value=${m.pagoMes || autoPago} onInput=${(e) => e.target.value && setM({ ...m, pagoMes: e.target.value })} />
      <//>`}
      ${m.tipo === 'gasto' && m.fecha && m.categoria === EXTRA && html`<p class="impacto"><strong>Gasto extraordinario: no sale de tu ocio</strong><span>${config.tarjetas.some((x) => x.id === m.cuenta) ? `Se suma a tu pago de ${soloMes(m.pagoMes || autoPago)}.` : 'Sale de tu cuenta el día de la compra.'}</span></p>`}
      ${m.tipo === 'gasto' && m.fecha && m.categoria !== EXTRA && html`<p class="impacto"><strong>Cuenta en tu presupuesto de ${soloMes(config.tarjetas.some((x) => x.id === m.cuenta) ? addMonths(m.pagoMes || autoPago, -1) : m.fecha.slice(0, 7))}</strong></p>`}
      <${Campo} etiqueta="Nota"><input value=${m.nota || ''} onInput=${(e) => setM({ ...m, nota: e.target.value })} /><//>
      <p class="muted">Registrado: ${fechaCorta(mov.fecha)}</p>
      <div class="acciones">
        <button class="btn btn-peligro" onClick=${eliminar}>Eliminar</button>
        <button class="btn btn-primario" onClick=${guardar}>Guardar</button>
      </div>
    </div>
  <//>`;
}
