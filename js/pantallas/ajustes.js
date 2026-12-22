// Ajustes: la portada muestra el valor actual de cada cosa y cada renglón abre su pantalla.
import { html, useState, Pantalla, Seccion, Hoja, Campo, Num, Seg, Interruptor, Icono, Aviso, Estado, toast, confirmar, descargar, textoSync, useSync } from '../ui.js';
import { proyectar, escenarioActivo, sueldoPlan, saldosActuales, efectivoHoy } from '../proyeccion.js';
import { mesDeCierreSugerido, catalogo, nombreCuenta, pendientesSugeridos, resumenMes } from '../calculos.js';
import { fijosPendientes } from '../resumen.js';
import { editarConfig, exportar, iniciarCon, movimientos, getState } from '../store.js';
import { entrar, registrarse, salir, sincronizar, guardarCredenciales } from '../sync.js';
import { generarIcs } from '../recordatorios.js';
import { VERSION_APP } from '../version.js';
import { VOLVER, n0, quitarDe, Botones } from './dinero.js';
import { dinero, dineroCorto, nombreMes, mesSolo, mayus, uid, fechaDia, fechaMini, hoyIso, addMonths, ymActual, rangoMeses } from '../fechas.js';

const suma = (xs, k = 'monto') => xs.reduce((a, x) => a + n0(x[k]), 0);

export function Ajustes({ config, movs }) {
  const s = useSync();
  const t = ymActual();
  const r = resumenMes(config, movs, t);
  const bonos = config.bonos.length;
  const grupo = (titulo, items) => html`<${Seccion} titulo=${titulo}><ul class="lista">${items.map(([ruta, ico, tit, sub, valor]) => html`<li key=${ruta}><a class="fila fila-btn sin-raya" href=${'#' + ruta}>
    <span class="f-ico"><${Icono} n=${ico} /></span>
    <span class="f-txt"><span class="f-tit">${tit}</span><span class="f-sub">${sub}</span></span>
    ${valor && html`<span class="f-monto">${valor}</span>`}<${Icono} n="der" t=${18} clase="f-chev" /></a></li>`)}</ul><//>`;
  return html`<${Pantalla} titulo="Ajustes">
    ${grupo('Tu dinero', [
      ['sueldo', 'maletin', 'Sueldo y bonos', bonos ? `Al mes, más ${bonos} ${bonos === 1 ? 'bono' : 'bonos'} al año` : 'Al mes', dinero(sueldoPlan(config, escenarioActivo(config), t))],
      ['fijos', 'repetir', 'Gastos fijos', `Lo de ${mesSolo(t)}`, dinero(suma(r.fijos))],
      ['ocio', 'sobres', 'Presupuestos', config.presupuestos.map((p) => p.nombre).join(', '), dinero(suma(r.presupuestos))],
      ['tarjetas', 'pagos', 'Tarjetas', 'Fechas de corte y de pago', config.tarjetas.length],
    ])}
    ${grupo('Tu plan', [
      ['ahorro', 'calendario', 'Cierre de mes', `El último fue el de ${nombreMes(config.ahorro.fechaCorte, true)}`],
      ['metas', 'meta', 'Metas y cuentas', 'Fondo, enganche, retiro y dónde ahorras', dineroCorto(n0(config.metas.fondo) + n0(config.metas.enganche))],
      ['escenarios', 'simular', 'Escenarios', `Tu plan llega hasta ${nombreMes(config.horizonte, true)}`, escenarioActivo(config).nombre],
    ])}
    ${grupo('La app', [
      ['cuenta', 'nube', 'Cuenta y sincronización', textoSync(s)],
      ['recordatorios', 'campana', 'Recordatorios', 'Avisos en tu calendario', (config.recordatorio || {}).hora || '21:30'],
      ['respaldo', 'respaldo', 'Respaldo', 'Guardar o recuperar tus datos'],
    ])}
    <p class="nota-pie" style="padding:0 var(--margen) 24px">Versión ${VERSION_APP.replace(/\D/g, '')}</p>
  <//>`;
}

// ---------- Cierre de mes ----------
// Lo que el plan dice que falta pagar hasta ese mes: fijos sin registrar y tarjetas con saldo.
function faltaDelMes(config, movs, proy, t) {
  const meses = proy.meses.filter((m) => m.t <= t);
  if (!meses.length) return pendientesSugeridos(config, movs, t);
  const de = (m) => (m.t === t ? '' : ` de ${mesSolo(m.t)}`);
  return meses.flatMap((m) => [
    ...fijosPendientes(config, movs, m.t).map((f) => ({ nombre: f.nombre + de(m), monto: Math.round(f.monto) })),
    ...m.tarjetas.porTarjeta.filter((g) => g.falta > 0.5).map((g) => ({ nombre: `Pago de ${g.nombre}${de(m)}`, monto: Math.round(g.falta) })),
  ]);
}

export function Cierre({ config, movs, ir }) {
  const a = config.ahorro;
  const hoy = ymActual();
  const sugerido = mesDeCierreSugerido(config);
  const [mes, setMes] = useState(sugerido > a.fechaCorte ? sugerido : a.fechaCorte);
  const [saldos, setSaldos] = useState({}); // solo lo que escribes
  const [lista, setLista] = useState(null);
  const [cargos, setCargos] = useState(null);
  const proy = proyectar(config);
  const repite = mes === a.fechaCorte;
  // Los últimos saldos que anotaste: en el cierre anterior o después, en "¿Cuánto tienes hoy?".
  const real = !repite && config.efectivoReal && config.efectivoReal.al > (a.cierreEn || 0) ? config.efectivoReal.cuentas || {} : {};
  const saldo = (c) => (saldos[c.id] !== undefined ? saldos[c.id] : real[c.id] ?? c.saldo);
  const pend = lista || (repite ? a.pendientes || [] : faltaDelMes(config, movs, proy, mes));
  const sinRegistrar = cargos != null ? cargos : repite ? a.tarjetasPorPagar || 0 : 0;
  const total = suma(a.cuentas.filter((c) => c.destino !== 'retiro').map((c) => ({ monto: saldo(c) })));
  const retiro = suma(a.cuentas.filter((c) => c.destino === 'retiro').map((c) => ({ monto: saldo(c) })));
  const falta = suma(pend);
  const queda = total - falta;
  const sig = addMonths(mes, 1);
  const plan = proy.meses.find((m) => m.t === mes);
  const dif = plan ? Math.round(queda) - Math.round(plan.general) : 0;
  const opciones = [...new Set([a.fechaCorte, ...(a.fechaCorte < hoy ? rangoMeses(a.fechaCorte, hoy) : [])])];
  const hist = Object.entries(a.historial || {}).sort(([x], [y]) => (x < y ? 1 : -1));
  const ponPend = (i, x) => setLista(pend.map((p, j) => (j === i ? { ...p, ...x } : p)));

  const guardar = () => {
    editarConfig((c) => {
      for (const cu of c.ahorro.cuentas) cu.saldo = n0(saldo(cu));
      c.ahorro.pendientes = pend.filter((p) => n0(p.monto) > 0).map((p) => ({ nombre: (p.nombre || '').trim() || 'Pendiente', monto: n0(p.monto) }));
      c.ahorro.tarjetasPorPagar = n0(sinRegistrar);
      c.ahorro.fechaCorte = mes;
      c.ahorro.cierreEn = Date.now();
      const s = saldosActuales(c);
      c.ahorro.historial = { ...(c.ahorro.historial || {}), [mes]: { general: s.general - falta, retiro: s.retiro } };
    });
    toast(`Cerraste ${mesSolo(mes)}. Arrancas ${mesSolo(sig)} con ${dinero(queda)}.`, { texto: 'Deshacer', fn: () => editarConfig((c) => { c.ahorro = a; }) });
    ir('hoy');
  };

  return html`<${Pantalla} titulo="Cierre de mes" volver=${VOLVER}>
    <${Seccion}>
      <p class="sec-sub" style="margin:0 0 18px">Una vez al mes, anota cuánto tienes de verdad. Tu plan se corrige y vuelve a arrancar desde ahí.</p>
      <${Campo} etiqueta="Mes que cierras"><select value=${mes} onChange=${(e) => { setMes(e.target.value); setLista(null); setCargos(null); }}>
        ${opciones.map((m) => html`<option value=${m}>${mayus(nombreMes(m, true))}${m === a.fechaCorte ? ' (corregir el último cierre)' : ''}</option>`)}</select><//>
      ${mes === hoy && html`<p class="campo-ayuda">${mayus(mesSolo(mes))} todavía no termina. Puedes cerrarlo hoy si abajo anotas lo que falta por pagar, y seguir registrando como siempre.</p>`}
    <//>
    <${Seccion} titulo="Lo que tienes en cada cuenta" sub=${repite ? null : mes < hoy ? `Escribe lo que tenías al terminar ${mesSolo(mes)}.` : 'Escribe el saldo que ves en tu banco.'}>
      <ul class="lista">${a.cuentas.map((c) => html`<li key=${c.id}><label class="fila">
        <span class="f-txt"><span class="f-tit">${c.nombre}</span>${!repite && html`<span class="f-sub">${mayus(mesSolo(a.fechaCorte))} cerró con ${dinero(c.saldo)}</span>`}</span>
        <${Num} clase="monto-fila" etiqueta=${`Saldo de ${c.nombre}`} valor=${saldo(c)} onCambio=${(v) => setSaldos({ ...saldos, [c.id]: v })} /></label></li>`)}</ul>
      <p class="nota-pie">Las cuentas se agregan o se quitan en <a href="#metas">Metas y cuentas</a>.</p>
    <//>
    <${Seccion} titulo=${`Lo que falta pagar de ${mesSolo(mes)}`} sub="Se resta de lo que tienes, porque ese dinero ya está comprometido.">
      <div style="margin-top:14px">
        ${pend.map((p, i) => html`<div class="tres" style="margin-bottom:8px">
          <input value=${p.nombre} placeholder="Qué es" aria-label="Qué falta pagar" onInput=${(e) => ponPend(i, { nombre: e.target.value })} />
          <${Num} clase="monto-in" etiqueta=${`Monto de ${p.nombre || 'este pendiente'}`} valor=${p.monto} onCambio=${(v) => ponPend(i, { monto: v })} />
          <button class="ico-btn" aria-label=${`Quitar ${p.nombre || 'este pendiente'}`} onClick=${() => setLista(pend.filter((_, j) => j !== i))}><${Icono} n="cerrar" t=${18} /></button>
        </div>`)}
        ${!pend.length && html`<p style="margin-bottom:10px"><${Estado} tono="ok">No falta nada por pagar<//></p>`}
        <button class="enlace" onClick=${() => setLista([...pend, { nombre: '', monto: null }])}>Agregar un pendiente</button>
      </div>
      <details class="mas-info" open=${n0(sinRegistrar) > 0}><summary>¿Compraste con tarjeta y no lo registraste?<${Icono} n="abajo" t=${16} /></summary>
        <div class="form" style="margin-top:10px"><${Campo} etiqueta=${`Total de esas compras de ${mesSolo(mes)}`} ayuda=${`Se suma a lo que pagas en ${mesSolo(sig)}. Si registraste todo, déjalo en 0.`}><${Num} valor=${sinRegistrar} min="0" onCambio=${(v) => setCargos(v || 0)} /><//></div></details>
    <//>
    <${Seccion} titulo=${`Así arrancas ${mesSolo(sig)}`}>
      <div class="cuenta">
        ${falta > 0 && html`<ul class="lista">
          <li class="fila"><span class="f-txt f-tit">En tus cuentas</span><span class="f-monto">${dinero(total)}</span></li>
          <li class="fila"><span class="f-txt f-tit">Falta pagar</span><span class="f-monto">−${dinero(falta)}</span></li>
        </ul>`}
        <div class="cuenta-total"><span>Arrancas con</span><strong class=${queda < 0 ? 'neg' : ''}>${dinero(queda)}</strong></div>
      </div>
      ${(retiro > 0 || plan) && html`<p class="nota-pie">${plan ? `Tu plan calculaba ${dinero(plan.general)}${Math.abs(dif) < 1 ? ', justo lo mismo.' : `: tienes ${dinero(Math.abs(dif))} ${dif > 0 ? 'más' : 'menos'}.`}` : ''}${retiro > 0 ? ` Aparte llevas ${dinero(retiro)} en tu retiro.` : ''}</p>`}
      <button class="btn btn-1 btn-ancho" style="margin-top:18px" onClick=${guardar}>${repite ? 'Guardar cambios' : `Cerrar ${mesSolo(mes)}`}</button>
    <//>
    ${hist.length > 0 && html`<${Seccion} titulo="Tus cierres">
      <div class="tabla-caja"><table class="tabla">
        <thead><tr><th>Mes</th><th>Ahorro</th><th>Retiro</th><th>Cambio</th></tr></thead>
        <tbody>${hist.map(([k, v], i) => { const p = hist[i + 1] && hist[i + 1][1], d = p && v.general + v.retiro - p.general - p.retiro; return html`<tr><td>${mayus(nombreMes(k, true))}</td><td>${dinero(v.general)}</td><td>${dinero(v.retiro)}</td><td class=${p ? (d < 0 ? 'neg' : 'pos') : ''}>${p ? `${d > 0 ? '+' : ''}${dinero(d)}` : ''}</td></tr>`; })}</tbody>
      </table></div>
    <//>`}
  <//>`;
}

// ---------- Metas y cuentas ----------
export function Metas({ config, movs }) {
  const [hoja, setHoja] = useState(null); // 'fondo' | 'enganche' | 'retiro' | 'nueva' | id de una cuenta
  const a = config.ahorro;
  const proy = proyectar(config);
  const proximos = proy.meses.slice(0, 12);
  const alMes = proximos.length ? proximos.reduce((x, m) => x + m.salidasDebito + m.tarjetas.salida, 0) / proximos.length : 0;
  const cubre = alMes > 0 ? n0(config.metas.fondo) / alMes : 0;
  const cuando = (t) => (!t ? `No lo juntas antes de ${config.horizonte.slice(0, 4)}` : t <= a.fechaCorte ? 'Ya lo tienes' : `Lo juntas en ${nombreMes(t, true)}`);
  const primerRetiro = proy.meses.find((m) => m.retiro.monto > 0);
  const real = config.efectivoReal && config.efectivoReal.al > (a.cierreEn || 0) ? config.efectivoReal : null;
  const fila = (id, ico, tit, sub, valor) => html`<li key=${id}><button class="fila fila-btn" onClick=${() => setHoja(id)}><span class="f-ico"><${Icono} n=${ico} /></span><span class="f-txt"><span class="f-tit">${tit}</span><span class="f-sub">${sub}</span></span><span class="f-monto">${valor}</span><${Icono} n="der" t=${18} clase="f-chev" /></button></li>`;
  const cerrar = () => setHoja(null);
  const cuenta = a.cuentas.find((c) => c.id === hoja);
  return html`<${Pantalla} titulo="Metas y cuentas" volver=${VOLVER}>
    <${Seccion} titulo="Para qué ahorras" sub="Tu ahorro llena primero el fondo de emergencia. Lo que sobra va al enganche.">
      <ul class="lista">
        ${fila('fondo', 'escudo', 'Fondo de emergencia', cuando(proy.hitos.fondo), dinero(config.metas.fondo))}
        ${fila('enganche', 'casa', 'Enganche de casa', cuando(proy.hitos.enganche), dinero(config.metas.enganche))}
        ${fila('retiro', 'retiro', 'Retiro', !n0(a.retiroPct) ? 'No estás apartando' : !primerRetiro ? 'En pausa en tu plan' : primerRetiro.t > addMonths(ymActual(), 1) ? `En pausa hasta ${nombreMes(primerRetiro.t, true)}` : 'De tu sueldo, cada mes', `${n0(a.retiroPct)}%`)}
      </ul>
      ${cubre >= 0.5 && html`<p class="nota-pie">En los próximos 12 meses gastas unos ${dinero(Math.round(alMes / 100) * 100)} al mes. Tu fondo completo alcanzaría para ${cubre < 1.5 ? 'un mes' : `${Math.round(cubre)} meses`}.</p>`}
    <//>
    <${Seccion} titulo="Dónde tienes tu dinero" sub=${real ? `Lo que anotaste el ${fechaMini(real.fecha)}.` : `Lo que había al cerrar ${mesSolo(a.fechaCorte)}.`}>
      <ul class="lista">${a.cuentas.map((c) => fila(c.id, c.destino === 'retiro' ? 'retiro' : 'banco', c.nombre, [c.destino === 'retiro' ? 'Para tu retiro' : null, n0(c.tasa) > 0 ? `Rinde ${c.tasa}% al año` : 'No da rendimientos'].filter(Boolean).join('. '), dinero(real && real.cuentas && real.cuentas[c.id] != null ? real.cuentas[c.id] : c.saldo)))}</ul>
      <button class="btn btn-ancho" style="margin-top:14px" onClick=${() => setHoja('nueva')}><${Icono} n="mas" t=${20} />Agregar cuenta</button>
      <p class="nota-pie">Los saldos se cambian en <a href="#hoy">Hoy</a>, en «¿No cuadra?», o en el <a href="#ahorro">cierre de mes</a>.</p>
    <//>
    ${['fondo', 'enganche'].includes(hoja) && html`<${EditarMeta} config=${config} que=${hoja} onCerrar=${cerrar} />`}
    ${hoja === 'retiro' && html`<${EditarRetiro} config=${config} onCerrar=${cerrar} />`}
    ${(cuenta || hoja === 'nueva') && html`<${EditarCuenta} key=${hoja} config=${config} movs=${movs} cuenta=${cuenta} onCerrar=${cerrar} />`}
  <//>`;
}

function EditarMeta({ config, que, onCerrar }) {
  const [v, setV] = useState(config.metas[que]);
  const nombre = que === 'fondo' ? 'Fondo de emergencia' : 'Enganche de casa';
  const cuando = proyectar({ ...config, metas: { ...config.metas, [que]: n0(v) } }).hitos[que];
  const guardar = () => { editarConfig((c) => { c.metas[que] = n0(v); }); toast(`${nombre}: ${dinero(v)}`); onCerrar(); };
  return html`<${Hoja} titulo=${nombre} onCerrar=${onCerrar}><div class="form">
    <${Campo} etiqueta="Cuánto quieres juntar"><${Num} valor=${v} min="0" onCambio=${setV} /><//>
    ${n0(v) > 0 && html`<p class="explica">${!cuando ? `Con tu plan de hoy no lo juntas antes de ${config.horizonte.slice(0, 4)}.` : cuando <= config.ahorro.fechaCorte ? 'Ya tienes esa cantidad.' : html`Con tu plan de hoy lo juntas en <b>${nombreMes(cuando, true)}</b>.`}</p>`}
    <${Botones} listo=${v != null} onGuardar=${guardar} />
  </div><//>`;
}

function EditarRetiro({ config, onCerrar }) {
  const [v, setV] = useState(config.ahorro.retiroPct);
  const sueldo = sueldoPlan(config, escenarioActivo(config), ymActual());
  const aMano = Object.entries(config.ajustes || {}).filter(([k, x]) => k >= ymActual() && x.retiro != null).map(([k]) => k).sort();
  const guardar = () => { editarConfig((c) => { c.ahorro.retiroPct = n0(v); }); toast(n0(v) ? `Apartas ${n0(v)}% de tu sueldo para el retiro` : 'Ya no apartas para el retiro'); onCerrar(); };
  return html`<${Hoja} titulo="Retiro" onCerrar=${onCerrar}><div class="form">
    <${Campo} etiqueta="Qué porcentaje de tu sueldo apartas" ayuda=${n0(v) > 0 ? `Son ${dinero((sueldo * n0(v)) / 100)} al mes con tu sueldo de hoy.` : null}><${Num} valor=${v} min="0" onCambio=${setV} /><//>
    ${aMano.length > 0 && html`<p class="explica">En Plan cambiaste este monto a mano en ${aMano.length === 1 ? nombreMes(aMano[0], true) : `${aMano.length} meses, de ${nombreMes(aMano[0], true)} a ${nombreMes(aMano[aMano.length - 1], true)}`}. Esos meses conservan lo que pusiste.</p>`}
    <${Botones} listo=${v != null} onGuardar=${guardar} />
  </div><//>`;
}

function EditarCuenta({ config, movs, cuenta, onCerrar }) {
  const [x, setX] = useState(cuenta ? { nombre: cuenta.nombre, tasa: cuenta.tasa, destino: cuenta.destino } : { nombre: '', tasa: null, destino: 'general' });
  const guardar = () => {
    const datos = { nombre: x.nombre.trim(), tasa: n0(x.tasa), destino: x.destino };
    editarConfig((c) => {
      const y = cuenta && c.ahorro.cuentas.find((k) => k.id === cuenta.id);
      if (y) Object.assign(y, datos);
      else c.ahorro.cuentas.push({ id: 'a-' + uid().slice(0, 8), saldo: 0, ...datos });
    });
    toast(cuenta ? 'Cambios guardados' : `${datos.nombre} agregada`);
    onCerrar();
  };
  const quitar = () => {
    quitarDe({ lista: (c) => c.ahorro.cuentas, id: cuenta.id }, `Quitaste ${cuenta.nombre}`);
    onCerrar();
  };
  return html`<${Hoja} titulo=${cuenta ? cuenta.nombre : 'Nueva cuenta'} onCerrar=${onCerrar}><div class="form">
    <${Campo} etiqueta="Nombre"><input value=${x.nombre} placeholder="Ej. Nu" onInput=${(e) => setX({ ...x, nombre: e.target.value })} /><//>
    <div><p class="campo-etq">Para qué es</p><${Seg} etiqueta="Para qué es" valor=${x.destino} onCambio=${(v) => setX({ ...x, destino: v })} opciones=${[{ valor: 'general', texto: 'Gastar y ahorrar' }, { valor: 'retiro', texto: 'Retiro' }]} /></div>
    <${Campo} etiqueta="Rendimiento al año, en %" ayuda=${`Es para que lo tengas a la mano. El plan calcula con el de tu escenario (${escenarioActivo(config).rendimiento}%).`}><${Num} valor=${x.tasa} min="0" placeholder="0" onCambio=${(v) => setX({ ...x, tasa: v })} /><//>
    ${cuenta && cuenta.saldo > 0 && html`<p class="explica">Al cerrar ${mesSolo(config.ahorro.fechaCorte)} tenía ${dinero(cuenta.saldo)}. Si la quitas, ese dinero deja de contar en tu plan${efectivoHoy(config, movs).ancla ? ' hasta que vuelvas a anotar cuánto tienes hoy' : ''}.</p>`}
    <${Botones} onQuitar=${cuenta && config.ahorro.cuentas.length > 1 && quitar} listo=${!!x.nombre.trim()} onGuardar=${guardar} />
  </div><//>`;
}

// ---------- Escenarios ----------
const TASAS = [['aumento', 'Cuánto sube tu sueldo'], ['inflacion', 'Cuánto suben los precios'], ['rendimiento', 'Cuánto rinden tus ahorros'], ['doctorado', 'Cuánto sube la colegiatura']];
export function Escenarios({ config }) {
  const [d, setD] = useState({}); // solo lo que cambias: { base: { aumento: 5 } }
  const claves = Object.keys(config.escenarios);
  const valor = (k, campo) => ((d[k] || {})[campo] !== undefined ? d[k][campo] : config.escenarios[k][campo]);
  const cambios = claves.some((k) => TASAS.some(([c]) => n0(valor(k, c)) !== n0(config.escenarios[k][c])));
  const inseguros = config.bonos.filter((b) => !b.seguro);
  const meses = proyectar(config).meses;
  const u = meses[meses.length - 1];
  const guardar = () => {
    const antes = config.escenarios;
    editarConfig((c) => { for (const k of claves) for (const [campo] of TASAS) c.escenarios[k][campo] = n0(valor(k, campo)); });
    setD({});
    toast('Cambios guardados', { texto: 'Deshacer', fn: () => editarConfig((c) => { c.escenarios = antes; }) });
  };
  return html`<${Pantalla} titulo="Escenarios" volver=${VOLVER}>
    <${Seccion} titulo="El que usa tu plan" sub="Cambia lo que supones de los próximos años. Tus gastos y deudas no se mueven.">
      <div class="form" style="margin-top:16px">
        <${Seg} etiqueta="Escenario que usa tu plan" valor=${config.escenario} onCambio=${(v) => editarConfig((c) => { c.escenario = v; })} opciones=${claves.map((k) => ({ valor: k, texto: config.escenarios[k].nombre }))} />
        ${u && html`<p>Así llegas a ${nombreMes(u.t, true)} con <b>${dinero(u.general + u.retiroSaldo)}</b>.</p>`}
        ${inseguros.length > 0 && html`<${Interruptor} valor=${config.incluirInciertos} onCambio=${(v) => editarConfig((c) => { c.incluirInciertos = v; })}>Contar los ingresos que no son seguros<small>${inseguros.map((b) => b.nombre.replace(/\s*\(no seguro\)/i, '')).join(', ')}</small><//>`}
        <${Campo} etiqueta="Hasta cuándo llega tu plan"><input type="month" min=${addMonths(ymActual(), 1)} value=${config.horizonte} onChange=${(e) => e.target.value > ymActual() && e.target.value < '2100-01' && editarConfig((c) => { c.horizonte = e.target.value; })} /><//>
      </div>
    <//>
    <${Seccion} titulo="Lo que supone cada uno" sub="En porcentaje al año.">
      <div class="matriz" style="margin-top:14px">
        ${claves.map((k) => html`<span class=${'mat-cab' + (k === config.escenario ? ' activo' : '')}>${config.escenarios[k].nombre}</span>`)}
        ${TASAS.map(([campo, etq]) => html`<p class="mat-fila">${etq}</p>${claves.map((k) => html`<${Num} etiqueta=${`${etq}, ${config.escenarios[k].nombre}`} valor=${valor(k, campo)} onCambio=${(v) => setD({ ...d, [k]: { ...(d[k] || {}), [campo]: v } })} />`)}`)}
      </div>
      <button class="btn btn-1 btn-ancho" style="margin-top:20px" disabled=${!cambios} onClick=${guardar}>Guardar</button>
      <p class="nota-pie">En <a href="#futuro">Plan, Largo plazo</a> puedes comparar los tres.</p>
    <//>
  <//>`;
}

// ---------- Recordatorios ----------
export function Recordatorios({ config }) {
  const hora = (config.recordatorio || {}).hora || '21:30';
  const conFecha = config.tarjetas.filter((t) => t.pago).length;
  const sinFecha = config.tarjetas.filter((t) => !t.pago).map((t) => t.nombre);
  const aviso = (tit, sub) => html`<li class="fila"><span class="f-txt"><span class="f-tit">${tit}</span><span class="f-sub">${sub}</span></span></li>`;
  return html`<${Pantalla} titulo="Recordatorios" volver=${VOLVER}>
    <${Seccion} titulo="En tu calendario" sub="Descargas un archivo y tu calendario te avisa aunque no abras la app.">
      <div class="form" style="margin-top:16px">
        <${Campo} etiqueta="A qué hora te recuerda registrar tus gastos"><input type="time" value=${hora} onChange=${(e) => e.target.value && editarConfig((c) => { c.recordatorio = { ...(c.recordatorio || {}), hora: e.target.value }; })} /><//>
        <ul class="lista">
          ${aviso('Registrar tus gastos', `Todos los días a las ${hora}`)}
          ${aviso('Cerrar el mes', 'El día 1 de cada mes')}
          ${conFecha > 0 && aviso('Pagar tus tarjetas', `Dos días antes de la fecha límite, ${conFecha} de ${config.tarjetas.length} tarjetas`)}
          ${config.fijos.some((f) => f.dia) && aviso('Pagar tus gastos fijos', 'Un día antes, los que tienen día de pago')}
        </ul>
        ${sinFecha.length > 0 && html`<p class="suave chico">Sin aviso, porque no tienen fecha de pago: ${sinFecha.join(', ')}. Se la pones en <a href="#tarjetas">Pagos, por tarjeta</a>.</p>`}
        <button class="btn btn-1 btn-ancho" onClick=${() => { descargar('recordatorios-finanzas.ics', generarIcs(config), 'text/calendar'); toast('Abre el archivo y elige “Agregar todo”'); }}>Agregar a mi calendario</button>
      </div>
      <p class="nota-pie">En el iPhone hazlo desde Safari. Si cambias fechas de pago, borra ese calendario y descárgalo de nuevo.</p>
    <//>
    <${Seccion} titulo="En la app" sub="Desde las 7 de la noche, Hoy te avisa si no has registrado nada. En los últimos y los primeros días del mes te pide cerrarlo." />
  <//>`;
}

// ---------- Cuenta ----------
export function Cuenta() {
  const s = useSync();
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState(null); // { tono, texto }
  const { ultima, dirty } = getState().sync || {};
  const porSubir = (dirty || []).length;

  const accion = async (fn) => {
    setOcupado(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ tono: 'mal', texto: e.message });
    }
    setOcupado(false);
  };
  const listo = !ocupado && email && pass;
  const crear = async () => {
    if (await registrarse(email.trim(), pass)) setMsg({ tono: 'info', texto: 'Te enviamos un correo para confirmar la cuenta. Confírmalo y luego toca Entrar.' });
  };
  const cerrarSesion = async () => {
    if (await confirmar({ titulo: 'Cerrar sesión', texto: 'Tus datos se quedan en este dispositivo, pero dejan de sincronizarse hasta que vuelvas a entrar.', boton: 'Cerrar sesión' })) salir();
  };
  const fila = (ico, tit, sub) => html`<li class="fila"><span class="f-ico"><${Icono} n=${ico} /></span><span class="f-txt"><span class="f-tit">${tit}</span><span class="f-sub">${sub}</span></span></li>`;

  return html`<${Pantalla} titulo="Cuenta y sincronización" volver=${VOLVER}>
    ${s.estado === 'no-configurado' && html`<${Seccion} titulo="Conectar con Supabase" sub="Tus datos solo están en este dispositivo. Para verlos también en tu iPhone, tu iPad y tu computadora, conecta tu proyecto (la guía de instalación explica cómo).">
      <form class="form" style="margin-top:16px" onSubmit=${(e) => { e.preventDefault(); guardarCredenciales(url, key); }}>
        <${Campo} etiqueta="Dirección del proyecto (Project URL)"><input value=${url} type="url" placeholder="https://xxxx.supabase.co" onInput=${(e) => setUrl(e.target.value)} /><//>
        <${Campo} etiqueta="Clave pública (anon o publishable)" ayuda="Nunca pegues aquí la clave secreta (service_role)."><input value=${key} autocomplete="off" onInput=${(e) => setKey(e.target.value)} /><//>
        <button class="btn btn-1 btn-ancho" disabled=${!url || !key}>Conectar</button>
      </form>
    <//>`}
    ${s.estado !== 'no-configurado' && !s.usuario && html`<${Seccion} titulo="Entra con tu cuenta" sub="Usa el mismo correo y contraseña en todos tus dispositivos.">
      <form class="form" style="margin-top:16px" onSubmit=${(e) => { e.preventDefault(); if (listo) accion(() => entrar(email.trim(), pass)); }}>
        <${Campo} etiqueta="Correo"><input type="email" autocomplete="email" value=${email} onInput=${(e) => setEmail(e.target.value)} /><//>
        <${Campo} etiqueta="Contraseña"><input type="password" autocomplete="current-password" value=${pass} onInput=${(e) => setPass(e.target.value)} /><//>
        ${msg && html`<${Aviso} tono=${msg.tono}>${msg.texto}<//>`}
        <button class="btn btn-1 btn-ancho" disabled=${!listo}>Entrar</button>
        <p class="suave chico">¿Primera vez? Escribe tu correo y una contraseña y <button type="button" class="enlace" disabled=${!listo} onClick=${() => accion(crear)}>crea tu cuenta</button>. Se hace una sola vez.</p>
      </form>
    <//>`}
    ${s.usuario && html`<${Seccion}>
      <ul class="lista">
        ${fila({ listo: 'nubeOk', error: 'nubeMal', 'sin-red': 'nubeMal' }[s.estado] || 'nube', textoSync(s), s.ultimoError || (ultima ? `Última vez: ${new Date(ultima).toLocaleString('es-MX', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}` : 'Aún no se sincroniza'))}
        ${fila('cuenta', s.usuario.email, 'Tu cuenta')}
        ${porSubir > 0 && fila('sale', porSubir === 1 ? 'Falta subir un movimiento' : `Faltan por subir ${porSubir} movimientos`, 'Se suben solos en cuanto haya conexión')}
      </ul>
      <div class="acciones" style="margin-top:16px">
        <button class="btn" onClick=${cerrarSesion}>Cerrar sesión</button>
        <button class="btn btn-1" disabled=${s.estado === 'sincronizando'} onClick=${() => sincronizar()}>Sincronizar</button>
      </div>
      <p class="nota-pie">La app se sincroniza sola cada vez que cambias algo y al volver a abrirla.</p>
    <//>`}
  <//>`;
}

// ---------- Respaldo ----------
export function Respaldo({ config, movs }) {
  const importar = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    let d;
    try {
      d = JSON.parse(await f.text());
      if (!d.config) throw new Error('sin configuración');
    } catch (err) {
      toast('Ese archivo no es un respaldo de la app');
      return;
    }
    const n = Array.isArray(d.movimientos) ? d.movimientos.length : 0;
    const fecha = d.exportado ? ` del ${fechaDia(d.exportado.slice(0, 10))}` : '';
    const si = await confirmar({ titulo: 'Recuperar un respaldo', texto: `El archivo${fecha} trae ${n} movimientos. Tu sueldo, gastos fijos, deudas y presupuestos de ahora se cambian por los del archivo, aquí y en tus otros dispositivos.`, boton: 'Recuperar' });
    if (!si) return;
    iniciarCon({ ...d, config: { ...d.config, updatedAt: Date.now() } });
    toast('Respaldo recuperado');
  };
  const csv = () => {
    const cat = catalogo(config);
    const filas = [['fecha', 'tipo', 'monto', 'categoria', 'forma_de_pago', 'nota']];
    for (const m of movimientos()) filas.push([m.fecha, m.tipo, m.monto, m.tipo === 'pago' ? 'Pago de tarjeta' : (cat.get(m.categoria) || {}).nombre || '', nombreCuenta(config, m.cuenta), m.nota || '']);
    descargar(`movimientos-${hoyIso()}.csv`, '\ufeff' + filas.map((r) => r.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n'), 'text/csv');
    toast('Descargaste tus movimientos');
  };
  const json = () => {
    descargar(`finanzas-respaldo-${hoyIso()}.json`, JSON.stringify(exportar(), null, 2), 'application/json');
    toast('Descargaste tu respaldo');
  };
  return html`<${Pantalla} titulo="Respaldo" volver=${VOLVER}>
    <${Seccion} titulo="Guardar una copia" sub=${`Trae todo: tu configuración y ${movs.length} movimientos.`}>
      <div class="form" style="margin-top:16px;gap:10px">
        <button class="btn btn-1 btn-ancho" onClick=${json}><${Icono} n="entra" t=${20} />Descargar respaldo</button>
        <button class="btn btn-ancho" onClick=${csv}>Descargar movimientos para Excel</button>
      </div>
      <p class="nota-pie">El archivo lleva tus montos y tus deudas. Guárdalo en un lugar privado.</p>
    <//>
    <${Seccion} titulo="Recuperar una copia" sub="Cambia lo que tienes ahora por lo que hay en el archivo. Te pide confirmarlo.">
      <label class="btn btn-ancho" style="margin-top:16px">Elegir archivo<input type="file" accept="application/json,.json" class="sr" onChange=${importar} /></label>
    <//>
  <//>`;
}
