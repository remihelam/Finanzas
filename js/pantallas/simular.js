// "¿Qué pasa si…?": cambia tu sueldo, tus bonos o tus gastos y compara con tu plan. No guarda nada en tus datos.
import { html, useState, useEffect, Pantalla, Banda, Tira, Seccion, Plegable, Campo, Num, Interruptor } from '../ui.js';
import { proyectar } from '../proyeccion.js';
import { totalMes } from '../resumen.js';
import { configSimulada, hayCambios, valoresActuales, mesesParciales } from '../simulador.js';
import { Lineas } from '../graficas.js';
import { pref, guardarPref } from '../prefs.js';
import { VistaPlan, anioDeInteres } from './plan.js';
import { dinero, dineroCorto, nombreMes, mesSolo, mayus, ymActual, esMes, MESES_LARGOS } from '../fechas.js';

const miles = (n) => dinero(n).replace('$', '');
const signo = (n, f = dinero) => (n > 0 ? '+' : '') + f(n);

// El resultado se queda a la vista en el teléfono cuando la banda ya salió de la pantalla.
function BarraFija({ children }) {
  const [fuera, setFuera] = useState(false);
  useEffect(() => {
    const banda = document.querySelector('.banda');
    if (!banda || !window.IntersectionObserver) return;
    const io = new IntersectionObserver(([e]) => setFuera(!e.isIntersecting));
    io.observe(banda);
    return () => io.disconnect();
  }, []);
  return fuera ? html`<div class="sim-fija" aria-hidden="true">${children}</div>` : null;
}

export function Simular({ config, ir, ruta, param }) {
  const [s, setS0] = useState(() => pref('sim', {}));
  const [ab, setAb] = useState(false);
  const setS = (x) => { setS0(x); guardarPref('sim', x); };
  const plan = proyectar(config);
  const meses = plan.meses;
  const M = esMes(s.desde) && meses.some((m) => m.t === s.desde) ? s.desde : (meses.find((m) => m.t > ymActual()) || meses[0] || {}).t;
  if (!M) return html`<${Pantalla} titulo="Plan"><p class="vacio" style="padding-inline:var(--margen)">No hay meses por proyectar.</p><//>`;
  const activo = hayCambios(s);
  const sim = activo ? proyectar(configSimulada(config, { ...s, desde: M }, plan)) : plan;
  const act = valoresActuales(config, plan, M);
  // Meses en que solo llega una parte del sueldo: se dice cuánto cuenta, para que la suma no sorprenda.
  const partes = s.sueldo != null ? Object.keys(mesesParciales(plan, M)).map((t) => ` En ${nombreMes(t, true)} entra solo una parte, como en tu plan: ${dinero(sim.meses.find((m) => m.t === t).sueldo.monto)}.`) : [];
  const anios = [...new Set(meses.map((m) => m.t.slice(0, 4)))].map((y) => {
    const k = meses.map((m) => m.t.slice(0, 4)).lastIndexOf(y);
    return { y, plan: totalMes(meses[k]), sim: totalMes(sim.meses[k]) };
  });
  const y = anios.some((a) => a.y === param) ? param : anioDeInteres(meses);
  const a = anios.find((x) => x.y === y);
  const dif = a.sim - a.plan;
  const nuevosNeg = sim.hitos.negativos;
  const tono = nuevosNeg.length ? 'mal' : dif < -0.5 ? 'ojo' : 'bien';
  const frase = !activo ? 'Es tu plan actual. Cambia algo abajo y aquí ves la diferencia.'
    : `${Math.abs(dif) < 1 ? 'Quedas igual que con tu plan' : `Son ${dinero(Math.abs(dif))} ${dif > 0 ? 'más' : 'menos'} que con tu plan`}${nuevosNeg.length ? `, ${dif > 0 ? 'pero' : 'y'} ${nuevosNeg.length === 1 ? `${nombreMes(nuevosNeg[0], true)} cierra` : `${nuevosNeg.length} meses cierran`} en negativo${nuevosNeg.length > 1 ? ` a partir de ${nombreMes(nuevosNeg[0], true)}` : ''}` : ''}.`;
  const poner = (k, v) => setS({ ...s, [k]: v });
  const enMapa = (k, id, v) => { const x = { ...(s[k] || {}) }; if (v === undefined) delete x[id]; else x[id] = v; poner(k, x); };
  const compra = s.compra || {};
  const quitados = s.fijos || [];
  const ahorroFijos = act.fijos.filter((f) => quitados.includes(f.id)).reduce((x, f) => x + f.monto, 0);
  const meta = (tit, p, q) => html`<li class="fila"><span class="f-txt"><span class="f-tit">${tit}</span><span class="f-sub">En tu plan: ${p ? nombreMes(p, true) : `no antes de ${config.horizonte.slice(0, 4)}`}</span></span><span class=${'f-monto' + (q && (!p || q < p) ? ' pos' : p && (!q || q > p) ? ' ojo' : '')}>${q ? mayus(nombreMes(q, true)) : `No antes de ${config.horizonte.slice(0, 4)}`}</span></li>`;

  return html`<${Pantalla} titulo="Plan" tono=${tono} clase="ancha">
    <${Banda} antes=${html`<${VistaPlan} ruta=${ruta} ir=${ir} />`} etiqueta=${activo ? `Con estos cambios, al cerrar ${y} tendrías` : `Al cerrar ${y} tendrías`} cifra=${dinero(a.sim)} icono=${activo ? (tono === 'bien' ? 'bien' : 'alerta') : 'info'} frase=${frase}
      despues=${html`<${Tira} etiqueta="Elegir año" sel=${y} onSel=${(v) => ir('simular/' + v, { quieto: true })} meses=${anios.map((x) => ({ t: x.y, nombre: x.y, valor: dineroCorto(x.sim), nota: activo ? signo(x.sim - x.plan, dineroCorto) : null }))} />`} />
    ${activo && html`<${BarraFija}><span>Al cerrar ${y}</span><strong class="num">${dinero(a.sim)}</strong><span class=${'num ' + (dif < 0 ? 'neg' : 'pos')}>${signo(dif)}</span><//>`}
    <div class="cuerpo dos">
      <div class="pila">
        <${Seccion} orden=${1} clase="primera" titulo="Qué quieres probar" accion=${activo && html`<button class="enlace" onClick=${() => setS({})}>Empezar de nuevo</button>`} sub="Nada de esto cambia tu plan ni tus datos.">
          <div class="form" style="margin-top:16px">
            <${Campo} etiqueta="Los cambios empiezan en"><select value=${M} onChange=${(e) => poner('desde', e.target.value)}>${meses.slice(0, 36).map((m) => html`<option value=${m.t}>${mayus(nombreMes(m.t, true))}</option>`)}</select><//>

            <div><h3 class="sub-tit">Lo que entra</h3>
              <div class="form" style="margin-top:14px">
                <${Campo} etiqueta="Sueldo neto al mes" ayuda=${`En tu plan son ${dinero(act.sueldo)}.${partes.join('')}`}><${Num} valor=${s.sueldo} min="0" placeholder=${miles(act.sueldo)} onCambio=${(v) => poner('sueldo', v)} /><//>
                ${s.sueldo != null && act.aumento > 0 && html`<${Interruptor} valor=${s.aumento !== false} onCambio=${(v) => poner('aumento', v)}>Sube ${act.aumento}% cada ${MESES_LARGOS[act.mesAumento - 1]}, como en tu plan<//>`}
              </div>
              ${act.bonos.length > 0 && html`<ul class="lista" style="margin-top:10px">${act.bonos.map((b) => {
                const v = (s.bonos || {})[b.id];
                const recibe = v !== 0 && (v != null || b.monto > 0);
                return html`<li class="sim-lin" key=${b.id}>
                  <${Interruptor} valor=${recibe} onCambio=${(si) => enMapa('bonos', b.id, si ? (b.monto > 0 ? undefined : 1000) : b.monto > 0 ? 0 : undefined)}>${b.nombre}<small>${recibe ? `Cada ${MESES_LARGOS[b.mes - 1]}` : 'No lo recibes'}</small><//>
                  ${recibe && html`<${Num} etiqueta=${'Monto de ' + b.nombre} valor=${v} min="0" placeholder=${miles(b.monto)} onCambio=${(x) => enMapa('bonos', b.id, x == null ? undefined : x)} />`}
                </li>`;
              })}</ul>`}
            </div>

            <div><h3 class="sub-tit">Lo que sale</h3>
              <div class="form" style="margin-top:14px">
                ${act.presupuestos.map((p) => html`<${Campo} etiqueta=${`${p.nombre} al mes`} ayuda=${`En tu plan son ${dinero(p.monto)}.`}><${Num} valor=${(s.ocio || {})[p.id]} min="0" placeholder=${miles(p.monto)} onCambio=${(v) => enMapa('ocio', p.id, v == null ? undefined : v)} /><//>`)}
                <${Campo} etiqueta="Gastos nuevos al mes" ayuda="Por ejemplo, una renta más alta o la mensualidad de un coche."><${Num} valor=${s.extra} min="0" placeholder="0" onCambio=${(v) => poner('extra', v)} /><//>
              </div>
              ${act.fijos.length > 0 && html`<ul class="lista" style="margin-top:12px;border-block:1px solid var(--linea)"><${Plegable} abierto=${ab} onToggle=${() => setAb(!ab)} tit="Quitar gastos fijos" sub=${quitados.length ? act.fijos.filter((f) => quitados.includes(f.id)).map((f) => f.nombre).join(', ') : 'Apaga los que dejarías de pagar'} monto=${ahorroFijos > 0 ? html`<span class="pos">${dinero(ahorroFijos)}</span>` : ''}>
                <ul class="lista">${act.fijos.map((f) => html`<li class="sim-lin" key=${f.id}>
                  <${Interruptor} valor=${!quitados.includes(f.id)} onCambio=${(si) => poner('fijos', si ? quitados.filter((x) => x !== f.id) : [...quitados, f.id])}>${f.nombre}<small>${f.desde ? `Desde ${nombreMes(f.desde, true)}` : f.hasta ? `Hasta ${nombreMes(f.hasta, true)}` : 'Cada mes'}</small><//>
                  <span class="num">${dinero(f.monto)}</span></li>`)}</ul>
              <//></ul>`}
            </div>

            <div><h3 class="sub-tit">Una compra grande</h3>
              <div class="form" style="margin-top:14px">
                <div class="dos-col">
                  <${Campo} etiqueta="Cuánto cuesta"><${Num} valor=${compra.monto} min="0" placeholder="0" onCambio=${(v) => poner('compra', { ...compra, monto: v })} /><//>
                  <${Campo} etiqueta="En cuántos meses"><${Num} valor=${compra.pagos} min="1" placeholder="1" onCambio=${(v) => poner('compra', { ...compra, pagos: v })} /><//>
                </div>
                ${compra.monto > 0 && html`<${Campo} etiqueta="Primer pago" ayuda=${compra.pagos > 1 ? `${compra.pagos} pagos de ${dinero(compra.monto / compra.pagos)}, sin intereses.` : null}><select value=${compra.mes || M} onChange=${(e) => poner('compra', { ...compra, mes: e.target.value })}>${meses.slice(0, 48).map((m) => html`<option value=${m.t}>${mayus(nombreMes(m.t, true))}</option>`)}</select><//>`}
              </div>
            </div>
          </div>
        <//>
      </div>
      <div class="pila">
        <${Seccion} orden=${2} titulo=${activo ? 'Comparado con tu plan' : 'Tu plan'}>
          <${Lineas} etiqueta="Ahorro total mes por mes, con cambios y sin cambios" meses=${meses.map((m) => m.t)}
            series=${activo ? [{ nombre: 'Con los cambios', valores: sim.meses.map(totalMes), clase: 'a' }, { nombre: 'Tu plan', valores: meses.map(totalMes), clase: 'gris' }] : [{ nombre: 'Tu plan', valores: meses.map(totalMes), clase: 'gris' }]}
            extra=${activo ? (k) => [['Diferencia', signo(totalMes(sim.meses[k]) - totalMes(meses[k]))]] : null} />
          ${activo && html`<div class="tabla-caja"><table class="tabla">
            <thead><tr><th>Al cierre de</th><th>Tu plan</th><th>Con cambios</th><th>Diferencia</th></tr></thead>
            <tbody>${anios.map((x) => html`<tr class=${x.y === y ? 'sel' : ''}><td>${x.y}</td><td>${dineroCorto(x.plan)}</td><td>${dineroCorto(x.sim)}</td><td class=${Math.abs(x.sim - x.plan) < 1 ? 'suave' : x.sim < x.plan ? 'neg' : 'pos'}>${signo(x.sim - x.plan, dineroCorto)}</td></tr>`)}</tbody>
          </table></div>`}
        <//>
        ${activo && html`<${Seccion} orden=${3} titulo="Tus metas con estos cambios">
          <ul class="lista" style="margin-top:6px">
            ${config.metas.fondo > 0 && meta('Fondo de emergencia', plan.hitos.fondo, sim.hitos.fondo)}
            ${config.metas.enganche > 0 && meta('Enganche de casa', plan.hitos.enganche, sim.hitos.enganche)}
            <li class="fila"><span class="f-txt"><span class="f-tit">Tu mes más bajo</span><span class="f-sub">En tu plan: ${mesSolo(plan.hitos.minimo.t)} de ${plan.hitos.minimo.t.slice(0, 4)}, ${dinero(plan.hitos.minimo.saldo)}</span></span><span class=${'f-monto' + (sim.hitos.minimo.saldo < 0 ? ' neg' : '')}>${dinero(sim.hitos.minimo.saldo)}<span class="f-sub">${nombreMes(sim.hitos.minimo.t, true)}</span></span></li>
          </ul>
        <//>`}
      </div>
    </div>
  <//>`;
}
