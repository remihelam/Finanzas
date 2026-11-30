// Registrar el pago de una tarjeta: pagar ahora, adelantar, o programar pagos (por ejemplo,
// un pago parcial hoy y el resto antes de la fecha límite para no generar intereses).
import { html, useState, Hoja, Campo, Num, toast } from '../ui.js';
import { agregarMov, borrarMov } from '../store.js';
import { dinero, nombreMes, hoyIso, fechaCorta } from '../fechas.js';

const soloMes = (t) => nombreMes(t, true).split(' ')[0];

// Cuenta de donde normalmente salen los pagos: la de menor rendimiento (la de nómina).
export function cuentaDePago(config) {
  const generales = config.ahorro.cuentas.filter((c) => c.destino !== 'retiro');
  return [...generales].sort((a, b) => (a.tasa || 0) - (b.tasa || 0))[0];
}

// Fecha límite (AAAA-MM-DD) de una tarjeta para el pago del mes `t`.
export function fechaLimite(t, dia) {
  if (!dia) return null;
  const [y, m] = t.split('-').map(Number);
  const d = Math.min(dia, new Date(y, m, 0).getDate());
  return `${t}-${String(d).padStart(2, '0')}`;
}

function sumarDias(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const x = new Date(y, m - 1, d + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

export function PagarTarjeta({ config, tarjeta, mesPago, onCerrar }) {
  const hoy = hoyIso();
  const pendiente = Math.max(0, (tarjeta.falta ?? tarjeta.total ?? 0) - (tarjeta.programado || 0));
  const [monto, setMonto] = useState(Math.round(pendiente));
  const [fecha, setFecha] = useState(hoy);
  const def = cuentaDePago(config);
  const [origen, setOrigen] = useState(def ? def.id : '');
  const limite = fechaLimite(mesPago, tarjeta.dia);
  const sugerida = limite && limite >= hoy ? (sumarDias(hoy, 10) < limite ? sumarDias(hoy, 10) : limite) : sumarDias(hoy, 10);
  const [programarResto, setProgramarResto] = useState(true);
  const [fechaResto, setFechaResto] = useState(sugerida);
  const generales = config.ahorro.cuentas.filter((c) => c.destino !== 'retiro');
  const n = Number(monto) || 0;
  const resto = Math.max(0, pendiente - n);
  const esProgramado = fecha > hoy;
  const adelantado = fecha.slice(0, 7) < mesPago;
  const nombreOrigen = (generales.find((c) => c.id === origen) || {}).nombre || 'tu cuenta';
  const tarde = (f) => limite && f > limite;

  const guardar = () => {
    if (!n) return;
    const ids = [];
    ids.push(agregarMov({ tipo: 'pago', monto: n, cuenta: tarjeta.id, fecha, mesPago, origen: origen || undefined, programado: esProgramado || undefined, nota: esProgramado ? `Pago programado de ${soloMes(mesPago)}` : adelantado ? `Pago adelantado de ${soloMes(mesPago)}` : undefined }));
    if (resto > 0 && programarResto) {
      ids.push(agregarMov({ tipo: 'pago', monto: resto, cuenta: tarjeta.id, fecha: fechaResto, mesPago, origen: origen || undefined, programado: true, nota: `Resto del pago de ${soloMes(mesPago)}` }));
    }
    const partes = [`${esProgramado ? 'Programaste' : 'Pagaste'} ${dinero(n)} de ${tarjeta.nombre}`];
    if (resto > 0 && programarResto) partes.push(`resto ${dinero(resto)} el ${fechaCorta(fechaResto)}`);
    else if (resto > 0) partes.push(`falta ${dinero(resto)}`);
    toast(partes.join(' · '), { texto: 'Deshacer', fn: () => ids.forEach((id) => borrarMov(id)) });
    onCerrar();
  };

  return html`<${Hoja} titulo=${`Pagar ${tarjeta.nombre}`} onCerrar=${onCerrar}>
    <div class="form">
      <p class="muted">Pago de <strong>${nombreMes(mesPago, true)}</strong>: ${dinero(tarjeta.total)}${limite ? ` · fecha límite ${fechaCorta(limite)}` : ''}.
        ${tarjeta.pagado ? ` Ya pagaste ${dinero(tarjeta.pagado)}.` : ''}${tarjeta.programado ? ` Tienes ${dinero(tarjeta.programado)} programado.` : ''}</p>
      <div class="dos-col">
        <${Campo} etiqueta="Monto"><${Num} valor=${monto} onCambio=${setMonto} /><//>
        <${Campo} etiqueta=${esProgramado ? 'Fecha (programado)' : 'Fecha del pago'}><input type="date" value=${fecha} onInput=${(e) => e.target.value && setFecha(e.target.value)} /><//>
      </div>
      ${esProgramado && html`<p class="muted chico">Con fecha futura queda como <strong>pago programado</strong>: no cuenta como pagado hasta que confirmes que lo hiciste.</p>`}
      ${tarde(fecha) && html`<p class="nota-alerta">⚠️ Esa fecha es después de la fecha límite (${fechaCorta(limite)}). Podrías pagar intereses.</p>`}
      ${generales.length > 0 && html`<${Campo} etiqueta="¿De qué cuenta sale?">
        <select value=${origen} onChange=${(e) => setOrigen(e.target.value)}>
          ${generales.map((c) => html`<option value=${c.id}>${c.nombre}</option>`)}
        </select>
      <//>`}

      ${resto > 0 && html`<div class="bloque-resto">
        <label class="interruptor"><input type="checkbox" checked=${programarResto} onChange=${(e) => setProgramarResto(e.target.checked)} />
          <span><strong>Programar el resto: ${dinero(resto)}</strong><br /><span class="muted chico">Para liquidar ${tarjeta.nombre} este mes sin intereses.</span></span></label>
        ${programarResto && html`<${Campo} etiqueta="Fecha del resto"><input type="date" value=${fechaResto} onInput=${(e) => e.target.value && setFechaResto(e.target.value)} /><//>`}
        ${programarResto && tarde(fechaResto) && html`<p class="nota-alerta">⚠️ Después de la fecha límite (${fechaCorta(limite)}) podrías pagar intereses. Te sugiero a más tardar el ${fechaCorta(limite)}.</p>`}
      </div>`}

      <div class="impacto">
        <strong>${esProgramado ? `Queda programado para el ${fechaCorta(fecha)}.` : adelantado ? `Pago adelantado: el dinero sale hoy de ${nombreOrigen}.` : `Pago de ${soloMes(mesPago)}.`}</strong>
        <span>${resto > 0
          ? programarResto ? `Pagas ${dinero(n)}${esProgramado ? ` el ${fechaCorta(fecha)}` : ' hoy'} y ${dinero(resto)} el ${fechaCorta(fechaResto)}: ${tarjeta.nombre} queda liquidada.` : `Te faltarán ${dinero(resto)} sin fecha de pago.`
          : `${tarjeta.nombre} queda liquidada.`}${adelantado && !esProgramado ? ` Arrancas ${soloMes(mesPago)} con menos, pero también pagas menos: tu ahorro al cierre no cambia.` : ''}</span>
      </div>
      <div class="acciones">
        <button class="btn" onClick=${onCerrar}>Cancelar</button>
        <button class="btn btn-primario" disabled=${!(n > 0)} onClick=${guardar}>${esProgramado ? 'Programar' : 'Registrar pago'}</button>
      </div>
    </div>
  <//>`;
}

// Confirmar que un pago programado ya se hizo: queda como pagado con la fecha de hoy.
export function confirmarProgramado(editarMov, p) {
  editarMov(p.id, { programado: false, fecha: hoyIso() });
}
