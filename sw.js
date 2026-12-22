// Service worker: la app abre rápido, también sin conexión o con mala señal.
// - Al instalarse guarda la versión completa. Si falta un archivo no se instala y sigue la anterior.
// - Los archivos se piden con su versión (?v=34), así que salen de la copia sin esperar a la red
//   y nunca se mezclan los de dos versiones.
// - index.html sí se pide a la red, para recibir versiones nuevas. Si tarda, se abre la copia guardada.
// VERSION y MODULOS los escribe herramientas/version.mjs.
const VERSION = 'finanzas-v37';
const ESPERA = 1500;
const MODULOS = [
  'js/app.js',
  'js/calculos.js',
  'js/defaults.js',
  'js/fechas.js',
  'js/fusion.js',
  'js/graficas.js',
  'js/iconos.js',
  'js/modelo.js',
  'js/pantallas/ajustes.js',
  'js/pantallas/dinero.js',
  'js/pantallas/gastos.js',
  'js/pantallas/hojas.js',
  'js/pantallas/hoy.js',
  'js/pantallas/pagar.js',
  'js/pantallas/pagos.js',
  'js/pantallas/plan.js',
  'js/pantallas/registrar.js',
  'js/pantallas/simular.js',
  'js/prefs.js',
  'js/proyeccion.js',
  'js/recordatorios.js',
  'js/resumen.js',
  'js/simulador.js',
  'js/store.js',
  'js/sync.js',
  'js/ui.js',
  'js/version.js',
  'vendor/preact-htm.js',
];
const V = `?v=${VERSION.split('-v')[1]}`;
const ARCHIVOS = [
  'index.html', 'manifest.webmanifest', 'fonts/archivo.woff2', 'icons/icon-192.png', 'icons/apple-touch-icon.png',
  ...['styles.css', 'config.js', 'vendor/supabase.js', ...MODULOS].map((u) => u + V),
];

self.addEventListener('install', (e) => {
  // 'reload': se baja del servidor, no de la memoria del navegador.
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

// Conserva también la versión anterior, por si quedó una ventana abierta con ella.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).slice(0, -1).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const copia = async (pedido, opciones) => (await (await caches.open(VERSION)).match(pedido, opciones)) || caches.match(pedido, opciones);
const red = (url) => fetch(url, { cache: 'no-cache', credentials: 'same-origin' });

async function pagina(url) {
  const guardada = await copia('index.html');
  if (!guardada) return red(url.href);
  if (url.searchParams.has('copia')) return guardada;
  const r = await Promise.race([red(url.href).catch(() => null), new Promise((listo) => setTimeout(listo, ESPERA))]);
  return r && r.ok ? r : guardada;
}

async function archivo(pedido, url) {
  const conVersion = url.searchParams.has('v');
  const guardado = (conVersion || /\/(fonts|icons)\//.test(url.pathname)) && (await copia(pedido, { ignoreVary: true }));
  if (guardado) return guardado;
  try {
    return await red(url.href);
  } catch (sinRed) {
    // Un archivo de otra versión no sirve de reemplazo: mejor que falle y index.html abra la copia completa.
    const otro = !conVersion && (await copia(pedido, { ignoreSearch: true, ignoreVary: true }));
    if (otro) return otro;
    throw sinRed;
  }
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (/\/(version\.json|datos\/.*)$/.test(url.pathname)) return; // siempre del servidor
  if (e.request.mode !== 'navigate') e.respondWith(archivo(e.request, url));
  else if (/\/(index\.html)?$/.test(url.pathname)) e.respondWith(pagina(url));
});
