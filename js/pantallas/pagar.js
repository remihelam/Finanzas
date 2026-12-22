// Registrar el pago de una tarjeta: pagar ahora, adelantar, o programar pagos (por ejemplo,
// una parte hoy y el resto antes de la fecha límite para no generar intereses).
import { html, useState, Hoja, Campo, Num, Interruptor, toast } from '../ui.js';
import { agregarMov, borrarMov, editarMov } from '../store.js';
import { dinero, nombreMes, hoyIso, fechaDia, mesSolo, fechaLimite } from '../fechas.js';

// Cuenta de donde normalmente salen los pagos: la de menor rendimiento (la de nómina).
export function cuentaDePago(config) {
  const generales = config.ahorro.cuentas.filter((c) => c.destino !== 'retiro');
  return [...generales].sort((a, b) => (a.tasa || 0) - (b.tasa || 0))[0];
}

function sumarDias(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const x = new Date(y, m - 1, d + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

export function PagarTarjeta({ config, tarjeta, mesPago, onCerrar }) {
  const hoy = hoyIso();
  const pendiente = Math.max(0, (tarjeta.falta ?? tarjeta.total ?? 0) - (tarjeta.programado || 0));
  const minimo = tarjeta.minimo || null;
  const faltaMinimo = minimo ? Math.max(0, minimo - (tarjeta.pagado || 0) - (tarjeta.programado || 0)) : 0;
  const [monto, setMonto] = useState(Math.round(faltaMinimo > 0 && faltaMinimo < pendiente ? faltaMinimo : pendiente));
  const [fecha, setFecha] = useState(hoy);
  const def = cuentaDePago(config);
  const [origen, setOrigen] = useState(def ? def.id : '');
  const limite = fechaLimite(mesPago, tarjeta.dia);
  // Fechas sugeridas para el resto: la fecha límite, o mediados de mes (cuando llega la quincena).
  const mediados = `${mesPago}-15` > hoy ? `${mesPago}-15` : sumarDias(hoy, 10);
  const sugerida = minimo ? mediados : limite && limite >= hoy ? limite : sumarDias(hoy, 10);
  const [programarResto, setProgramarResto] = useState(true);
  const [fechaResto, setFechaResto] = useState(sugerida);
  const generales = config.ahorro.cuentas.filter((c) => c.destino !== 'retiro');
  const n = Number(monto) || 0;
  const resto = Math.max(0, pendiente - n);
  const esProgramado = fecha > hoy;
  const adelantado = fecha.slice(0, 7) < mesPago;
  const nombreOrigen = (generales.find((c) => c.id === origen) || {}).nombre || 'tu cuenta';
  // ¿Queda cubierto a tiempo lo necesario para no generar intereses?
  const necesario = minimo ? Math.min(minimo, tarjeta.total || minimo) : tarjeta.total || 0;
  const programadoATiempo = (tarjeta.programados || []).filter((p) => !limite || p.fecha <= limite).reduce((a, p) => a + p.monto, 0);
  const cubiertoSinResto = (tarjeta.pagado || 0) + programadoATiempo + (!limite || fecha <= limite ? n : 0) >= necesario - 1;
  const tarde = (f, esResto) => limite && f > limite && !(esResto ? cubiertoSinResto : (tarjeta.pagado || 0) + programadoATiempo >= necesario - 1);

  const guardar = () => {
    if (!n) return;
    const ids = [];
    ids.push(agregarMov({ tipo: 'pago', monto: n, cuenta: tarjeta.id, fecha, mesPago, origen: origen || undefined, programado: esProgramado || undefined, nota: esProgramado ? `Pago programado de ${mesSolo(mesPago)}` : adelantado ? `Pago adelantado de ${mesSolo(mesPago)}` : undefined }));
    if (resto > 0 && programarResto) {
      ids.push(agregarMov({ tipo: 'pago', monto: resto, cuenta: tarjeta.id, fecha: fechaResto, mesPago, origen: origen || undefined, programado: true, nota: `Resto del pago de ${mesSolo(mesPago)}` }));
    }
    let texto = `${esProgramado ? 'Programaste' : 'Pagaste'} ${dinero(n)} de ${tarjeta.nombre}.`;
    if (resto > 0 && programarResto) texto += ` El resto, ${dinero(resto)}, queda para el ${fechaDia(fechaResto)}.`;
    else if (resto > 0) texto += ` Faltan ${dinero(resto)}.`;
    toast(texto, { texto: 'Deshacer', fn: () => ids.forEach((id) => borrarMov(id)) });
    onCerrar();
  };

  return html`<${Hoja} titulo=${`Pagar ${tarjeta.nombre}`} sub=${`Pago de ${nombreMes(mesPago, true)}${limite ? `, vence el ${fechaDia(limite)}` : ''}`} onCerrar=${onCerrar}>
    <div class="form">
      ${(tarjeta.pagado > 0 || tarjeta.programado > 0 || minimo) && html`<p class="suave">Total ${dinero(tarjeta.total)}.${tarjeta.pagado ? ` Ya pagaste ${dinero(tarjeta.pagado)}.` : ''}${tarjeta.programado ? ` Tienes ${dinero(tarjeta.programado)} programado.` : ''}${minimo ? ` Para no generar intereses: ${dinero(minimo)}.` : ''}</p>`}
      <div class="dos-col">
        <${Campo} etiqueta="Cuánto"><${Num} valor=${monto} onCambio=${setMonto} /><//>
        <${Campo} etiqueta="Cuándo"><input type="date" value=${fecha} onInput=${(e) => e.target.value && setFecha(e.target.value)} /><//>
      </div>
      ${tarde(fecha, false) && html`<p class="explica ojo-f">Esa fecha es después del ${fechaDia(limite)}, tu fecha límite. Podrías pagar intereses.</p>`}
      ${generales.length > 1 && html`<${Campo} etiqueta="De qué cuenta sale">
        <select value=${origen} onChange=${(e) => setOrigen(e.target.value)}>${generales.map((c) => html`<option value=${c.id}>${c.nombre}</option>`)}</select>
      <//>`}

      ${resto > 0 && html`<div class="form">
        <${Interruptor} valor=${programarResto} onCambio=${setProgramarResto}>Programar los ${dinero(resto)} que faltan<//>
        ${programarResto && html`<div class="chips">
          ${limite && limite >= hoy && html`<button class="chip" aria-pressed=${fechaResto === limite} onClick=${() => setFechaResto(limite)}>En la fecha límite (${fechaDia(limite)})</button>`}
          <button class="chip" aria-pressed=${fechaResto === mediados} onClick=${() => setFechaResto(mediados)}>Con la quincena (${fechaDia(mediados)})</button>
        </div>
        <${Campo} etiqueta="Fecha del resto"><input type="date" value=${fechaResto} onInput=${(e) => e.target.value && setFechaResto(e.target.value)} /><//>`}
        ${programarResto && tarde(fechaResto, true) && html`<p class="explica ojo-f">Después del ${fechaDia(limite)} podrías pagar intereses. ${minimo ? `Cubre al menos ${dinero(minimo)} antes de esa fecha.` : 'Si tu estado de cuenta trae un pago para no generar intereses menor al total, anótalo en la tarjeta.'}</p>`}
        ${programarResto && limite && fechaResto > limite && !tarde(fechaResto, true) && html`<p class="suave chico">Con este pago cubres a tiempo lo necesario${minimo ? ` (${dinero(minimo)})` : ''}, así que no generas intereses.</p>`}
      </div>`}

      <div class="explica">
        <strong>${esProgramado ? `Queda programado para el ${fechaDia(fecha)}.` : `Hoy salen ${dinero(n)} de ${nombreOrigen}.`}</strong>
        <span>${resto > 0
          ? programarResto ? `Con los ${dinero(resto)} del ${fechaDia(fechaResto)}, ${tarjeta.nombre} queda liquidada.` : `Te faltarán ${dinero(resto)}, sin fecha de pago.`
          : `${tarjeta.nombre} queda liquidada.`}${esProgramado ? ' No cuenta como pagado hasta que confirmes que lo hiciste.' : adelantado ? ` Es un pago adelantado: ${mesSolo(mesPago)} empieza con menos dinero, pero también paga menos.` : ''}</span>
      </div>
      <div class="acciones">
        <button class="btn" onClick=${onCerrar}>Cancelar</button>
        <button class="btn btn-1" disabled=${!(n > 0)} onClick=${guardar}>${esProgramado ? 'Programar pago' : 'Registrar pago'}</button>
      </div>
    </div>
  <//>`;
}

// Un pago programado que ya se hizo: queda como pagado con la fecha de hoy.
export function confirmarProgramado(p, nombre) {
  const antes = { programado: true, fecha: p.fecha, confirmadoEn: undefined };
  editarMov(p.id, { programado: false, fecha: hoyIso(), confirmadoEn: Date.now() });
  toast(`${nombre}: ${dinero(p.monto)} pagado`, { texto: 'Deshacer', fn: () => editarMov(p.id, antes) });
}
