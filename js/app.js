import { html, render, useState, useEffect } from '../vendor/preact-htm.js';
import { Toasts, toast, Icono, Sync, Confirmacion, hayHoja } from './ui.js';
import { cargar, hayDatos, getState, subscribe, movimientos, iniciarCon, iniciarVacio } from './store.js';
import { iniciarSync, sincronizar } from './sync.js';
import { configVacia } from './defaults.js';
import { usarMovimientos } from './proyeccion.js';
import { VERSION_APP } from './version.js';
import { Hoy } from './pantallas/hoy.js';
import { Gastos } from './pantallas/gastos.js';
import { Pagos } from './pantallas/pagos.js';
import { Plan } from './pantallas/plan.js';
import { Registrar, EditarMov } from './pantallas/registrar.js';
import { Ajustes, Cierre, Metas, Escenarios, Recordatorios, Cuenta, Respaldo } from './pantallas/ajustes.js';
import { Sueldo, Fijos, Presupuestos } from './pantallas/dinero.js';

const PANTALLAS = {
  hoy: [Hoy, 'hoy'], gastos: [Gastos, 'gastos'], pagos: [Pagos, 'pagos'], tarjetas: [Pagos, 'pagos'],
  plan: [Plan, 'plan'], futuro: [Plan, 'plan'], simular: [Plan, 'plan'],
  ajustes: [Ajustes, 'ajustes'], ahorro: [Cierre, 'ajustes'], metas: [Metas, 'ajustes'], sueldo: [Sueldo, 'ajustes'], fijos: [Fijos, 'ajustes'], ocio: [Presupuestos, 'ajustes'],
  escenarios: [Escenarios, 'ajustes'], recordatorios: [Recordatorios, 'ajustes'], cuenta: [Cuenta, 'ajustes'], respaldo: [Respaldo, 'ajustes'],
};
// Atajos y direcciones de versiones anteriores que pueden seguir guardadas en un ícono o un marcador.
const ANTES = { registrar: 'hoy', inicio: 'hoy', movs: 'gastos', disponible: 'gastos', deudas: 'pagos', meses: 'plan', mas: 'ajustes' };

// "#gastos/2027-01" → { ruta: 'gastos', param: '2027-01' }
function leerRuta() {
  const [r, param] = (location.hash || '#hoy').slice(1).split('/');
  const ruta = ANTES[r] || r;
  return { ruta: PANTALLAS[ruta] ? ruta : 'hoy', param: param || null };
}

// Avisa cuando hay una versión nueva publicada (en iPhone la app instalada no se recarga sola).
function AvisoVersion() {
  const [nueva, setNueva] = useState(false);
  useEffect(() => {
    const revisar = () =>
      fetch('version.json', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && d.version && d.version !== VERSION_APP && setNueva(true))
        .catch(() => {});
    revisar();
    const alVolver = () => document.visibilityState === 'visible' && revisar();
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, []);
  if (!nueva) return null;
  return html`<div class="toasts arriba"><div class="toast"><span>Hay una versión nueva de la app.</span><button class="toast-btn" onClick=${() => location.reload()}>Actualizar</button></div></div>`;
}

function Bienvenida() {
  const importar = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    f.text().then((t) => {
      try {
        const d = JSON.parse(t);
        if (!d.config) throw new Error();
        iniciarCon(d);
      } catch (err) {
        toast('Ese archivo no es un respaldo de la app');
      }
    });
  };
  return html`<div class="bienvenida">
    <img src="icons/icon-192.png" alt="" width="76" height="76" />
    <h1>Mis finanzas</h1>
    <p>Lo que gastas, lo que debes y cuánto vas a ahorrar, mes por mes.</p>
    <button class="btn btn-1 btn-ancho" onClick=${() => { iniciarVacio(configVacia()); location.hash = '#cuenta'; sincronizar(); }}>Ya la uso en otro dispositivo</button>
    <label class="btn btn-ancho">Cargar un archivo con mis datos<input type="file" accept=".json,application/json" class="sr" onChange=${importar} /></label>
    <button class="btn btn-ancho" onClick=${() => iniciarCon({ config: configVacia() })}>Empezar desde cero</button>
  </div>`;
}

function App() {
  const [, setV] = useState(0);
  const [loc, setLoc] = useState(leerRuta());
  const [registro, setRegistro] = useState(() => (location.hash === '#registrar' ? {} : null));
  const [editando, setEditando] = useState(null);

  useEffect(() => subscribe(() => setV((v) => v + 1)), []);
  useEffect(() => {
    const f = () => {
      // "#registrar" abre el registro directo: lo usa el atajo del ícono instalado.
      if (location.hash === '#registrar') setRegistro({});
      setLoc(leerRuta());
      window.scrollTo(0, 0);
      // Si lo que tocaste ya no está en pantalla, el foco pasa al título (para teclado y lector de pantalla).
      setTimeout(() => {
        const h = document.querySelector('.cab h1');
        if (h && document.activeElement === document.body && !hayHoja()) h.focus({ preventScroll: true });
      });
    };
    window.addEventListener('hashchange', f);
    const k = (e) => {
      if ((e.key === 'n' || e.key === 'N') && !e.metaKey && !e.ctrlKey && !e.altKey && !hayHoja() && !/input|select|textarea/i.test(document.activeElement.tagName) && hayDatos()) {
        e.preventDefault();
        setRegistro({});
      }
    };
    window.addEventListener('keydown', k);
    return () => {
      window.removeEventListener('hashchange', f);
      window.removeEventListener('keydown', k);
    };
  }, []);

  useEffect(() => {
    const h = document.querySelector('.cab h1');
    document.title = h && loc.ruta !== 'hoy' ? `${h.textContent} · Mis finanzas` : 'Mis finanzas';
  }, [loc.ruta]);

  if (!hayDatos()) return html`<${Bienvenida} /><${Toasts} />`;

  const config = getState().config;
  const movs = movimientos();
  // `quieto`: cambia de mes sin sumar pasos al botón de regresar ni mover la pantalla.
  const ir = (r, { quieto } = {}) => {
    if (!quieto) return void (location.hash = '#' + r);
    history.replaceState(null, '', '#' + r);
    setLoc(leerRuta());
  };
  const [P, seccion] = PANTALLAS[loc.ruta];
  const props = { config, movs, ir, ruta: loc.ruta, param: loc.param, abrirRegistro: (x) => setRegistro(x || {}), editar: setEditando };
  const item = (id, texto, clase = '') => html`<a href=${'#' + id} class=${'menu-item ' + clase} aria-current=${seccion === id ? 'page' : undefined}><${Icono} n=${id} t=${23} /><span>${texto}</span></a>`;

  // En el teléfono va en medio de la barra; en pantallas grandes, arriba del menú. Así el orden del teclado es el que se ve.
  const nuevo = (lugar) => html`<button class=${'menu-nuevo ' + lugar} aria-label="Registrar" title="Registrar (tecla N)" onClick=${() => setRegistro({})}><${Icono} n="mas" t=${24} /><span>Registrar</span></button>`;

  return html`<div class="app">
    <nav class="menu" aria-label="Secciones">
      <a class="menu-marca" href="#hoy"><img src="icons/icon-192.png" alt="" width="32" height="32" />Mis finanzas</a>
      ${nuevo('arriba')}
      ${item('hoy', 'Hoy')}
      ${item('gastos', 'Gastos')}
      ${nuevo('en-medio')}
      ${item('pagos', 'Pagos')}
      ${item('plan', 'Plan')}
      ${item('ajustes', 'Ajustes', 'menu-ajustes')}
      <${Sync} clase="menu-sync" />
    </nav>
    <main><${P} key=${seccion === 'ajustes' ? loc.ruta : seccion} ...${props} /></main>
    ${registro && html`<${Registrar} config=${config} prellenado=${registro.categoria ? registro : null} onCerrar=${() => { setRegistro(null); if (location.hash === '#registrar') ir('hoy', { quieto: true }); }} />`}
    ${editando && html`<${EditarMov} config=${config} mov=${editando} onCerrar=${() => setEditando(null)} />`}
    <${Confirmacion} />
    <${AvisoVersion} />
    <${Toasts} />
  </div>`;
}

async function main() {
  // "?copia" lo pone index.html cuando la versión nueva no llegó completa. Se quita para que al recargar la vuelva a buscar.
  if (location.search) history.replaceState(history.state, '', location.pathname + location.hash);
  cargar();
  usarMovimientos(() => (hayDatos() ? movimientos() : []));
  if (!hayDatos()) {
    try {
      const r = await fetch('datos/mis-datos.json', { cache: 'no-store' });
      if (r.ok) iniciarCon(await r.json());
    } catch (e) {
      /* sin archivo de datos: se muestra la bienvenida */
    }
  }
  render(html`<${App} />`, document.getElementById('app'));
  iniciarSync();
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

main();
