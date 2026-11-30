// Registrar el pago (o un pago adelantado) de una tarjeta.
import { html, useState, Hoja, Campo, Num, toast } from '../ui.js';
import { agregarMov, borrarMov } from '../store.js';
import { dinero, nombreMes, hoyIso } from '../fechas.js';

const soloMes = (t) => nombreMes(t, true).split(' ')[0];

// Cuenta de donde normalmente salen los pagos: la de menor rendimiento (la de nómina).
export function cuentaDePago(config) {
  const generales = config.ahorro.cuentas.filter((c) => c.destino !== 'retiro');
  return [...generales].sort((a, b) => (a.tasa || 0) - (b.tasa || 0))[0];
}

export function PagarTarjeta({ config, tarjeta, mesPago, onCerrar }) {
  const [monto, setMonto] = useState(Math.round(tarjeta.falta ?? tarjeta.total ?? 0));
  const [fecha, setFecha] = useState(hoyIso());
  const def = cuentaDePago(config);
  const [origen, setOrigen] = useState(def ? def.id : '');
  const generales = config.ahorro.cuentas.filter((c) => c.destino !== 'retiro');
  const adelantado = fecha.slice(0, 7) < mesPago;
  const nombreOrigen = (generales.find((c) => c.id === origen) || {}).nombre || 'tu cuenta';
  const falta = Math.max(0, (tarjeta.falta ?? tarjeta.total ?? 0) - (Number(monto) || 0));

  const guardar = () => {
    const n = Number(monto) || 0;
    if (!n) return;
    const id = agregarMov({ tipo: 'pago', monto: n, cuenta: tarjeta.id, fecha, mesPago, origen: origen || undefined, nota: adelantado ? `Pago adelantado de ${soloMes(mesPago)}` : undefined });
    toast(`Pagaste ${dinero(n)} de ${tarjeta.nombre} (pago de ${soloMes(mesPago)})${falta ? ` · falta ${dinero(falta)}` : ' · ✓ pagada'}`, { texto: 'Deshacer', fn: () => borrarMov(id) });
    onCerrar();
  };

  return html`<${Hoja} titulo=${`Pagar ${tarjeta.nombre}`} onCerrar=${onCerrar}>
    <div class="form">
      <p class="muted">Pago de <strong>${nombreMes(mesPago, true)}</strong>: ${dinero(tarjeta.total)}${tarjeta.pagado ? ` · ya pagaste ${dinero(tarjeta.pagado)}` : ''}.</p>
      <div class="dos-col">
        <${Campo} etiqueta="Monto que pagas"><${Num} valor=${monto} onCambio=${setMonto} /><//>
        <${Campo} etiqueta="Fecha del pago"><input type="date" value=${fecha} onInput=${(e) => e.target.value && setFecha(e.target.value)} /><//>
      </div>
      ${generales.length > 0 && html`<${Campo} etiqueta="¿De qué cuenta sale?">
        <select value=${origen} onChange=${(e) => setOrigen(e.target.value)}>
          ${generales.map((c) => html`<option value=${c.id}>${c.nombre}</option>`)}
        </select>
      <//>`}
      <div class="impacto">
        <strong>${adelantado ? `Pago adelantado: el dinero sale hoy de ${nombreOrigen}.` : `Pago de ${soloMes(mesPago)}.`}</strong>
        <span>${adelantado
          ? `Tu pago de ${soloMes(mesPago)} de ${tarjeta.nombre} baja ${dinero(Number(monto) || 0)}${falta ? ` y te faltarán ${dinero(falta)}` : ' y queda en ceros'}. Arrancas ${soloMes(mesPago)} con menos, pero también pagas menos: tu ahorro al cierre no cambia.`
          : falta ? `Te faltarán ${dinero(falta)} de este pago.` : 'Con esto la tarjeta queda pagada este mes.'}</span>
      </div>
      <div class="acciones">
        <button class="btn" onClick=${onCerrar}>Cancelar</button>
        <button class="btn btn-primario" disabled=${!(Number(monto) > 0)} onClick=${guardar}>Registrar pago</button>
      </div>
    </div>
  <//>`;
}
