// Prepara una publicación: pone el número de versión en todos los archivos que lo llevan
// y actualiza la lista de archivos de la app en index.html y sw.js.
// Uso: node herramientas/version.mjs        sube un número
//      node herramientas/version.mjs 40     pone ese número
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const leer = (f) => readFileSync(join(raiz, f), 'utf8');
const n = process.argv[2] || String(Number(/v(\d+)/.exec(leer('version.json'))[1]) + 1);
if (!/^\d+$/.test(n)) throw new Error(`"${n}" no es un número de versión`);

// Los módulos salen de seguir los import a partir de js/app.js.
const vistos = new Set();
const seguir = (f) => {
  if (vistos.has(f)) return;
  vistos.add(f);
  for (const [, ruta] of leer(f).matchAll(/from\s+'(\.[^']+)'/g)) seguir(posix.join(posix.dirname(f), ruta));
};
seguir('js/app.js');
const modulos = [...vistos].sort();

function cambiar(f, ...pares) {
  let s = leer(f);
  for (const [busca, pone] of pares) {
    if (!busca.test(s)) throw new Error(`No encontré ${busca} en ${f}`);
    s = s.replace(busca, pone);
  }
  writeFileSync(join(raiz, f), s);
}
cambiar('version.json', [/finanzas-v\d+/, `finanzas-v${n}`]);
cambiar('js/version.js', [/finanzas-v\d+/, `finanzas-v${n}`]);
cambiar('sw.js', [/finanzas-v\d+/, `finanzas-v${n}`], [/const MODULOS = \[[^\]]*\]/, `const MODULOS = [\n${modulos.map((m) => `  '${m}',\n`).join('')}]`]);
cambiar(
  'index.html',
  [/<script type="importmap">[\s\S]*?<\/script>/, `<script type="importmap">\n    { "imports": {\n${modulos.map((m) => `      "./${m}": "./${m}?v=${n}"`).join(',\n')}\n    } }\n  </script>`],
  [/\?v=\d+/g, `?v=${n}`],
);
console.log(`finanzas-v${n}: ${modulos.length} módulos`);
