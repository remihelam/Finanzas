// Componentes compartidos de la interfaz.
import { html, useState, useEffect, useRef, useLayoutEffect } from '../vendor/preact-htm.js';
import { Icono } from './iconos.js';
import { infoSync, onSync } from './sync.js';

export { html, useState, useEffect, useRef, useLayoutEffect, Icono };

// ---- Avisos breves ----
let pushToast = null;
export function toast(texto, accion) {
  if (pushToast) pushToast({ texto, accion, id: Math.random() });
}
export function Toasts() {
  const [t, setT] = useState(null);
  useEffect(() => { pushToast = (x) => setT(x); }, []);
  useEffect(() => {
    if (!t) return;
    const h = setTimeout(() => setT(null), t.accion ? 7000 : 3500);
    return () => clearTimeout(h);
  }, [t]);
  return html`<div class="toasts" role="status" aria-live="polite">
    ${t && html`<div class="toast" key=${t.id}>
      <span>${t.texto}</span>
      ${t.accion && html`<button class="toast-btn" onClick=${() => { t.accion.fn(); setT(null); }}>${t.accion.texto}</button>`}
    </div>`}
  </div>`;
}

// ---- Estado de la sincronización ----
export function textoSync(s) {
  return {
    'no-configurado': 'Solo en este dispositivo',
    'sin-sesion': 'Inicia sesión para sincronizar',
    sincronizando: 'Sincronizando…',
    listo: 'Sincronizado',
    error: 'No se pudo sincronizar',
    'sin-red': 'Sin conexión: se sube al volver',
  }[s.estado];
}
export function useSync() {
  const [s, setS] = useState(infoSync());
  useEffect(() => {
    setS(infoSync()); // pudo cambiar entre el primer dibujo y este momento
    return onSync(setS);
  }, []);
  return s;
}
export function Sync({ clase }) {
  const s = useSync();
  const ico = { listo: 'nubeOk', sincronizando: 'nube', error: 'nubeMal', 'sin-red': 'nubeMal' }[s.estado] || 'nube';
  return html`<a href="#cuenta" class=${`${clase} sync-${s.estado}`} aria-label=${textoSync(s)} title=${textoSync(s)}><${Icono} n=${ico} /><span>${textoSync(s)}</span></a>`;
}

// ---- Pantalla: encabezado y contenido ----
// `tono` (bien | ojo | mal) pinta el encabezado y la banda según cómo va el tema de la pantalla.
export function Pantalla({ titulo, sub, tono, volver, clase, children }) {
  useLayoutEffect(() => {
    // La barra de estado del teléfono toma el color de la banda.
    const angosto = window.matchMedia('(max-width: 719px)').matches;
    const oscuro = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const cs = getComputedStyle(document.querySelector('.pantalla') || document.body);
    const color = (angosto && tono ? cs.getPropertyValue('--campo') : cs.getPropertyValue(angosto || oscuro ? '--hoja' : '--papel')).trim();
    if (color) document.querySelectorAll('meta[name=theme-color]').forEach((m) => m.setAttribute('content', color));
  }, [tono, titulo]);
  return html`<div class=${'pantalla' + (clase ? ' ' + clase : '')} data-tono=${tono || undefined}>
    <header class="cab">
      ${volver && html`<a class="ico-btn cab-volver" href=${'#' + volver.ruta} aria-label=${'Volver a ' + volver.nombre}><${Icono} n="izq" /></a>`}
      <h1 tabindex="-1">${titulo}${sub && html`<span class="cab-sub">${sub}</span>`}</h1>
      <div class="cab-acc">
        <${Sync} clase="ico-btn cab-sync" />
        ${!volver && titulo !== 'Ajustes' && html`<a class="ico-btn" href="#ajustes" aria-label="Ajustes"><${Icono} n="ajustes" /></a>`}
      </div>
    </header>
    ${children}
  </div>`;
}

// ---- Banda: la cifra principal de cada pantalla y la frase que dice qué significa ----
// `orden`: lugar en el teléfono, donde las dos columnas se vuelven una.
export function Banda({ antes, etiqueta, cifra, icono, frase, despues, orden, children }) {
  return html`<section class="banda" style=${orden != null ? `order:${orden}` : undefined}>
    ${antes}
    ${etiqueta && html`<p class="banda-etq">${etiqueta}</p>`}
    ${cifra != null && html`<p class="banda-num"><${Cifra} texto=${cifra} /></p>`}
    ${children}
    ${frase && html`<p class="banda-frase">${icono && html`<${Icono} n=${icono} t=${20} />`}<span>${frase}</span></p>`}
    ${despues}
  </section>`;
}

// "$12,345" con el signo de pesos más chico. Las cifras largas bajan de tamaño para no partirse.
export function Cifra({ texto }) {
  const s = String(texto);
  const largo = s.length > 9 ? ' larga' : s.length > 7 ? ' media' : '';
  const m = /^(−?)(\$)(.*)$/.exec(s);
  return html`<span class=${'cifra' + largo}>${m ? html`${m[1]}<span class="peso">$</span>${m[3]}` : s}</span>`;
}

// Tira de meses (o años): la navegación en el tiempo de todas las pantallas.
export function Tira({ meses, sel, onSel, etiqueta }) {
  const ref = useRef();
  useLayoutEffect(() => {
    const caja = ref.current;
    const el = caja && caja.querySelector('[aria-current]');
    if (el) caja.scrollLeft = el.offsetLeft - caja.offsetLeft - (caja.clientWidth - el.offsetWidth) / 2;
  }, [sel, meses.length]);
  return html`<div class="tira" ref=${ref} role="group" aria-label=${etiqueta}>
    ${meses.map((m) => html`<button key=${m.t} class=${'tira-mes' + (m.tono ? ' tm-' + m.tono : '')} aria-current=${m.t === sel ? 'true' : undefined} onClick=${() => onSel(m.t)}>
      <span class="tm-mes">${m.nombre}</span>
      <strong>${m.icono && html`<${Icono} n=${m.icono} t=${16} />`}${m.valor}</strong>
      ${m.nota && html`<small>${m.nota}</small>`}
    </button>`)}
  </div>`;
}

// Regla del mes: lo gastado contra el presupuesto, con los días del mes debajo para comparar el ritmo.
export function Regla({ gastado, monto, dia, dias, texto }) {
  const p = monto > 0 ? Math.min(100, Math.max(0, (gastado / monto) * 100)) : 0;
  const hoy = dia > 0 && dia <= dias ? (dia / dias) * 100 : null;
  return html`<div class="regla" role="img" aria-label=${texto}>
    <div class="regla-barra"><i style=${`width:${p}%`}></i></div>
    ${hoy != null && html`<div class="regla-dias" aria-hidden="true">
      <div class="regla-marcas">${Array.from({ length: dias + 1 }, (_, i) => html`<i class=${i % 5 === 0 ? 'larga' : ''} style=${`left:${(i / dias) * 100}%`}></i>`)}</div>
      ${dia < dias && html`<span class="regla-hoy" style=${`left:${hoy}%`}><b style=${hoy > 88 ? 'transform:translateX(-86%)' : hoy < 8 ? 'transform:translateX(-14%)' : ''}>hoy</b></span>`}
    </div>`}
  </div>`;
}

export function Medidor({ valor, max, tono = 'bien', texto }) {
  const p = max > 0 ? Math.min(100, Math.max(0, (valor / max) * 100)) : 0;
  return html`<div class=${'medidor m-' + tono} role="progressbar" aria-valuenow=${Math.round(p)} aria-valuemin="0" aria-valuemax="100" aria-label=${texto}><i style=${`width:${p}%`}></i></div>`;
}

// Vistas de una pantalla en el teléfono. En la computadora no se ven: ahí caben todas a la vez.
// Cada sección dice a qué vista pertenece con `v` y el contenedor lleva `data-vista`.
export function Vistas({ opciones, valor, onCambio, etiqueta }) {
  return html`<div class="vistas"><${Seg} etiqueta=${etiqueta} valor=${valor} onCambio=${(v) => { onCambio(v); subirAlContenido(false); }} opciones=${opciones.map((texto, i) => ({ valor: String(i + 1), texto }))} /></div>`;
}
// Deja a la vista lo que está debajo de la banda. `siempre`: aunque la banda todavía se vea.
export function subirAlContenido(siempre = true) {
  const b = document.querySelector('.banda');
  if (!b || window.matchMedia('(min-width: 960px)').matches) return;
  const y = b.getBoundingClientRect().bottom + window.scrollY;
  if (siempre || window.scrollY > y) requestAnimationFrame(() => window.scrollTo({ top: y, behavior: 'instant' }));
}

// ---- Secciones y renglones ----
export function Seccion({ titulo, sub, accion, clase, id, orden, v, children }) {
  return html`<section class=${'sec ' + (clase || '')} id=${id} data-v=${v} style=${orden != null ? `order:${orden}` : undefined}>
    ${(titulo || accion) && html`<div class="sec-cab"><h2>${titulo}</h2>${accion}</div>`}
    ${sub && html`<p class="sec-sub">${sub}</p>`}
    ${children}
  </section>`;
}

// Renglón que se abre para mostrar de qué se compone.
export function Plegable({ abierto, onToggle, ico, tit, sub, monto, clase, children }) {
  return html`<li class=${'pleg' + (abierto ? ' abierto' : '') + (clase ? ' ' + clase : '')}>
    <button class="fila fila-btn" aria-expanded=${abierto} onClick=${onToggle}>
      ${ico}
      <span class="f-txt"><span class="f-tit">${tit}</span>${sub && html`<span class="f-sub">${sub}</span>`}</span>
      <span class="f-monto">${monto}</span>
      <${Icono} n="abajo" t=${18} clase="f-chev" />
    </button>
    ${abierto && html`<div class="pleg-cuerpo">${children}</div>`}
  </li>`;
}

// Estado con ícono y texto (nunca solo color). tono: ok | ojo | mal | info | nada
const ICO_ESTADO = { ok: 'listo', ojo: 'reloj', mal: 'alerta', info: 'calendario' };
export function Estado({ tono = 'nada', children, icono }) {
  const n = icono || ICO_ESTADO[tono];
  return html`<span class=${'estado e-' + tono}>${n && html`<${Icono} n=${n} t=${15} />`}<span>${children}</span></span>`;
}

export function Aviso({ tono = 'info', icono, accion, children }) {
  return html`<div class=${'aviso a-' + tono} role=${tono === 'mal' ? 'alert' : undefined}>
    <${Icono} n=${icono || { info: 'info', ojo: 'reloj', mal: 'alerta', ok: 'bien' }[tono]} />
    <div class="aviso-txt">${children}</div>
    ${accion && html`<button class="btn btn-ch" onClick=${accion.fn}>${accion.texto}</button>`}
  </div>`;
}

// Bloque con el día, para renglones que se leen por fecha. Sin fecha deja el hueco para no romper la columna.
const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function Dia({ fecha }) {
  return html`<span class="f-fecha" aria-hidden="true">${fecha ? html`<b>${Number(fecha.slice(8, 10))}</b><small>${MES_CORTO[Number(fecha.slice(5, 7)) - 1]}</small>` : ''}</span>`;
}

export function Emoji({ children }) {
  return html`<span class="f-ico" aria-hidden="true">${children}</span>`;
}

// ---- Hoja deslizable ----
const pilaHojas = [];
const ENFOCABLES = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
export function Hoja({ titulo, sub, onCerrar, children, completa, atras }) {
  const ref = useRef();
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;
  useEffect(() => {
    const yo = {};
    const previo = document.activeElement;
    pilaHojas.push(yo);
    document.body.classList.add('con-hoja');
    // Con mouse, el cursor entra directo al primer campo. En pantallas táctiles no, para no abrir el teclado.
    const campo = ref.current.querySelector('.hoja-cuerpo input:not([type=checkbox]):not([type=hidden]),.hoja-cuerpo select');
    if (campo && window.matchMedia('(pointer: fine)').matches) {
      campo.focus({ preventScroll: true });
      if (campo.type === 'number' && campo.select) campo.select();
    } else ref.current.focus({ preventScroll: true });
    const k = (e) => {
      if (pilaHojas[pilaHojas.length - 1] !== yo) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        cerrar.current();
      } else if (e.key === 'Enter' && !e.isComposing && !e.defaultPrevented && e.target.tagName === 'INPUT' && !['checkbox', 'file'].includes(e.target.type)) {
        // Enter en un campo hace lo mismo que el botón principal.
        const b = ref.current.querySelector('.btn-1:not(:disabled)');
        if (b) { e.preventDefault(); b.click(); }
      } else if (e.key === 'Tab' && ref.current) {
        const els = [...ref.current.querySelectorAll(ENFOCABLES)].filter((x) => x.offsetParent !== null);
        if (!els.length) return;
        const [a, z] = [els[0], els[els.length - 1]];
        const dentro = ref.current.contains(document.activeElement) && document.activeElement !== ref.current;
        if (e.shiftKey && (!dentro || document.activeElement === a)) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && (!dentro || document.activeElement === z)) { e.preventDefault(); a.focus(); }
      }
    };
    window.addEventListener('keydown', k);
    return () => {
      window.removeEventListener('keydown', k);
      pilaHojas.splice(pilaHojas.indexOf(yo), 1);
      if (!pilaHojas.length) document.body.classList.remove('con-hoja');
      if (previo && previo.focus && document.contains(previo)) previo.focus({ preventScroll: true });
    };
  }, []);
  return html`<div class="velo" onMouseDown=${(e) => e.target === e.currentTarget && onCerrar()}>
    <div class=${'hoja' + (completa ? ' hoja-completa' : '')} role="dialog" aria-modal="true" aria-label=${titulo} tabindex="-1" ref=${ref}>
      <div class="hoja-cab">
        ${atras && html`<button class="ico-btn" aria-label="Atrás" onClick=${atras}><${Icono} n="izq" /></button>`}
        <h2>${titulo}${sub && html`<span>${sub}</span>`}</h2>
        <button class="ico-btn" aria-label="Cerrar" onClick=${onCerrar}><${Icono} n="cerrar" /></button>
      </div>
      <div class="hoja-cuerpo">${children}</div>
    </div>
  </div>`;
}
export const hayHoja = () => pilaHojas.length > 0;

// ---- Confirmación ----
// Para lo que no se puede deshacer con un toque. Devuelve true si la persona acepta.
let pedir = null;
export const confirmar = (d) => new Promise((ok) => (pedir ? pedir({ ...d, ok }) : ok(window.confirm(d.texto))));
export function Confirmacion() {
  const [d, setD] = useState(null);
  useEffect(() => { pedir = setD; return () => { pedir = null; }; }, []);
  if (!d) return null;
  const cerrar = (v) => { d.ok(v); setD(null); };
  return html`<${Hoja} titulo=${d.titulo} onCerrar=${() => cerrar(false)}>
    <div class="form">
      <p>${d.texto}</p>
      <div class="acciones">
        <button class="btn" onClick=${() => cerrar(false)}>Cancelar</button>
        <button class="btn btn-1" onClick=${() => cerrar(true)}>${d.boton}</button>
      </div>
    </div>
  <//>`;
}

// ---- Controles ----
export function Seg({ opciones, valor, onCambio, etiqueta, clase }) {
  const mover = (e) => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const i = opciones.findIndex((o) => o.valor === valor);
    const n = (i + d + opciones.length) % opciones.length;
    onCambio(opciones[n].valor);
    // Si el cambio abre otra vista, el grupo se vuelve a dibujar: el foco pasa a la opción elegida.
    setTimeout(() => {
      const g = [...document.querySelectorAll('.seg')].find((x) => x.getAttribute('aria-label') === etiqueta && x.getClientRects().length);
      const el = g && g.querySelector('[aria-checked=true]');
      if (el) el.focus();
    });
  };
  return html`<div class=${'seg ' + (clase || '')} role="radiogroup" aria-label=${etiqueta} onKeyDown=${mover}>
    ${opciones.map((o) => html`<button role="radio" aria-checked=${o.valor === valor} tabindex=${o.valor === valor ? 0 : -1} onClick=${() => onCambio(o.valor)}>${o.texto}</button>`)}
  </div>`;
}

export function Campo({ etiqueta, ayuda, children }) {
  return html`<label class="campo"><span class="campo-etq">${etiqueta}</span>${children}${ayuda && html`<span class="campo-ayuda">${ayuda}</span>`}</label>`;
}

// Entrada numérica que acepta texto vacío mientras se escribe.
export function Num({ valor, onCambio, paso, min, placeholder, etiqueta, clase }) {
  return html`<input type="number" inputmode="decimal" step=${paso || 'any'} min=${min} placeholder=${placeholder} aria-label=${etiqueta} class=${clase}
    value=${valor ?? ''} onInput=${(e) => onCambio(e.target.value === '' ? null : Number(e.target.value))} />`;
}

export function Interruptor({ valor, onCambio, children }) {
  return html`<label class="interruptor"><input type="checkbox" role="switch" checked=${!!valor} onChange=${(e) => onCambio(e.target.checked)} /><i aria-hidden="true"></i><span>${children}</span></label>`;
}

export function descargar(nombre, contenido, tipo) {
  const blob = new Blob([contenido], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
