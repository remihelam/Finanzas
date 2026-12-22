// Gráficas: columnas de cierres por mes y líneas de largo plazo.
import { html, useState, useRef, useLayoutEffect } from './ui.js';
import { dinero, dineroCorto, dineroEje, nombreMes, parseYm } from './fechas.js';

// Ancho real del contenedor, para decidir qué cifras caben.
function useAncho(ref, inicial) {
  const [W, setW] = useState(inicial);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const medir = () => ref.current && ref.current.clientWidth && setW(ref.current.clientWidth);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return W;
}

// Qué columnas llevan cifra. Si caben todas, todas; si no, la elegida, las que piden atención y la más alta.
function conCifra(datos, W, sel) {
  const paso = W / datos.length;
  const ancho = (d) => dineroCorto(d.valor).length * 7.7 + 5;
  if (datos.every((d) => ancho(d) <= paso)) return new Set(datos.map((d) => d.t));
  const mayor = datos.reduce((a, d) => (d.valor > a.valor ? d : a), datos[0]);
  const orden = [...datos.filter((d) => d.t === sel), ...datos.filter((d) => d.clase === 'mal'), mayor, ...datos.filter((d) => d.clase === 'ojo'), datos[0], datos[datos.length - 1]];
  const puestas = new Map();
  for (const d of orden) {
    if (puestas.has(d.t)) continue;
    const c = (datos.indexOf(d) + 0.5) * paso;
    const [x1, x2] = [c - ancho(d) / 2, c + ancho(d) / 2];
    if ([...puestas.values()].every(([a, b]) => x2 < a || x1 > b)) puestas.set(d.t, [x1, x2]);
  }
  return new Set(puestas.keys());
}

// Una columna por mes. `clase`: '' | jade | ojo | mal | tinta
export function Columnas({ datos, alto = 132, sel, onSel, etiqueta }) {
  const ref = useRef();
  const W = useAncho(ref, 340);
  if (!datos.length) return html`<div ref=${ref}></div>`;
  const max = Math.max(1, ...datos.map((d) => d.valor));
  const min = Math.min(0, ...datos.map((d) => d.valor));
  const arriba = 24, H = alto - arriba;
  const y = (v) => arriba + ((max - v) / (max - min)) * H;
  const cifras = conCifra(datos, W, sel);
  return html`<div class="columnas" ref=${ref} role="group" aria-label=${etiqueta}>
    ${datos.map((d) => {
      const tope = y(Math.max(0, d.valor));
      const h = Math.max(2, Math.abs(y(d.valor) - y(0)));
      const cont = html`<span class="col-caja" aria-hidden="true" style=${`height:${alto}px`}>
          ${cifras.has(d.t) && html`<span class="col-val" style=${`top:${tope}px`}>${dineroCorto(d.valor)}</span>`}
          <i class="col-base" style=${`top:${y(0)}px`}></i>
          <i class=${'col-bar' + (d.valor < 0 ? ' abajo' : '')} style=${`top:${d.valor < 0 ? y(0) : y(0) - h}px;height:${h}px`}></i>
        </span><span class="col-nom" aria-hidden="true">${d.nombre}</span><span class="sr">${d.largo || d.nombre}: ${dinero(d.valor)}</span>`;
      const clase = 'col' + (d.clase ? ' c-' + d.clase : '');
      return onSel
        ? html`<button key=${d.t} class=${clase} aria-current=${d.t === sel ? 'true' : undefined} onClick=${() => onSel(d.t)}>${cont}</button>`
        : html`<div key=${d.t} class=${clase}>${cont}</div>`;
    })}
  </div>`;
}

function pasoBonito(rango, n) {
  const bruto = rango / n;
  const p = Math.pow(10, Math.floor(Math.log10(bruto)));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= bruto) || p * 10;
}

// Líneas mes a mes. series: [{ nombre, valores, clase: 'a' | 'b' | 'gris' }]; la primera lleva la cifra al final.
export function Lineas({ meses, series, metas = [], reales = [], etiqueta, extra }) {
  const [i, setI] = useState(null);
  const caja = useRef();
  const svg = useRef();
  const W = Math.max(280, useAncho(caja, 340));
  const n = meses.length;
  const H = W < 500 ? 240 : 320, pt = 18, pb = 26;
  const todos = series.flatMap((s) => s.valores);
  const ymax = Math.max(1, ...todos, ...metas.map((m) => m.valor)) * 1.06;
  const ymin = Math.min(0, ...todos) * 1.06;
  const y = (v) => pt + (1 - (v - ymin) / (ymax - ymin)) * (H - pt - pb);
  const paso = pasoBonito(ymax - ymin, 4);
  const marcas = [];
  for (let v = Math.ceil(ymin / paso) * paso; v <= ymax; v += paso) marcas.push(Math.abs(v) < 1 ? 0 : v);
  const fin = dineroCorto(series[0].valores[n - 1]);
  const pl = Math.max(...marcas.map((v) => dineroEje(v).length)) * 7.6 + 9;
  const pr = Math.max(fin.length * 8, ...metas.map((m) => m.nombre.length * 7.2)) + 14;
  const x = (k) => pl + (k / Math.max(1, n - 1)) * (W - pl - pr);
  const cada = n > 60 && W < 560 ? 2 : 1;
  const primero = parseYm(meses[0]).y + (parseYm(meses[0]).m === 1 ? 0 : 1);
  const anios = meses.map((t, k) => ({ k, ...parseYm(t) })).filter((m) => m.m === 1 && (m.y - primero) % cada === 0);
  const linea = (s) => s.map((v, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const poner = (e) => {
    const r = svg.current.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    setI(Math.max(0, Math.min(n - 1, Math.round(((px - pl) / (W - pl - pr)) * (n - 1)))));
  };
  const tecla = (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1, PageDown: 12, PageUp: -12 }[e.key];
    if (d) { e.preventDefault(); setI((k) => Math.max(0, Math.min(n - 1, (k == null ? (d > 0 ? -1 : n) : k) + d))); }
    else if (e.key === 'Escape') setI(null);
  };
  const ult = n - 1;
  // Nombres de las metas al final de su línea, separados entre sí y de la cifra final.
  const rotulos = [];
  const ocupados = i == null ? [y(series[0].valores[ult])] : [];
  for (const m of [...metas].sort((a, b) => b.valor - a.valor)) {
    let ry = y(m.valor);
    for (const o of ocupados) if (Math.abs(ry - o) < 15) ry = o + 15;
    ocupados.push(ry);
    rotulos.push({ y: ry, texto: m.nombre });
  }
  return html`<div class="viz">
    ${series.length + metas.length > 1 && html`<div class="leyenda">
      ${series.map((s) => html`<span><i class=${'lg lg-' + s.clase}></i>${s.nombre}</span>`)}
      ${metas.length > 0 && html`<span><i class="lg lg-meta"></i>Metas</span>`}
    </div>`}
    <div class="viz-caja" ref=${caja}>
      <svg ref=${svg} viewBox="0 0 ${W} ${H}" width=${W} height=${H} role="img" aria-label=${etiqueta} tabindex="0"
        onPointerMove=${poner} onPointerDown=${poner} onPointerLeave=${(e) => e.pointerType === 'mouse' && setI(null)} onKeyDown=${tecla} onBlur=${() => setI(null)}>
        ${marcas.map((v) => html`<g>
          <line x1=${pl} x2=${W - pr} y1=${y(v)} y2=${y(v)} class=${v === 0 ? 'eje' : 'rejilla-l'} />
          <text x=${pl - 7} y=${y(v) + 4} class="eje-txt" text-anchor="end">${dineroEje(v)}</text>
        </g>`)}
        ${anios.map((a) => html`<text x=${x(a.k)} y=${H - 6} class="eje-txt" text-anchor="middle">${a.y}</text>`)}
        ${metas.map((m) => html`<g>
          <line x1=${pl} x2=${W - pr} y1=${y(m.valor)} y2=${y(m.valor)} class="meta-l" />
        </g>`)}
        ${[...series].reverse().map((s) => html`<path d=${linea(s.valores)} class=${'serie serie-' + s.clase} />`)}
        ${rotulos.map((r) => html`<text x=${W - pr + 8} y=${r.y + 4} class="eje-txt">${r.texto}</text>`)}
        ${reales.map((p) => html`<circle cx=${x(p.i)} cy=${y(p.v)} r="4.5" class="punto-real" />`)}
        ${i == null && html`<g>
          <circle cx=${x(ult)} cy=${y(series[0].valores[ult])} r="5" class=${'punto punto-' + series[0].clase} />
          <text x=${x(ult) + 9} y=${y(series[0].valores[ult]) + 4} class="eje-txt" style="fill:var(--tinta);font-weight:660">${fin}</text>
        </g>`}
        ${i != null && html`<g>
          <line x1=${x(i)} x2=${x(i)} y1=${pt} y2=${H - pb} class="cruz" />
          ${[...series].reverse().map((s) => html`<circle cx=${x(i)} cy=${y(s.valores[i])} r="5" class=${'punto punto-' + s.clase} />`)}
        </g>`}
      </svg>
      ${i != null && html`<div class="globo" style=${`left:${Math.min(Math.max(x(i), 108), W - 108)}px`}>
        <p><b>${nombreMes(meses[i], true)}</b></p>
        ${series.map((s) => html`<p><span><i class=${'lg lg-' + s.clase}></i>${s.nombre}</span><b>${dinero(s.valores[i])}</b></p>`)}
        ${extra && extra(i).map(([a, b]) => html`<p><span>${a}</span><b>${b}</b></p>`)}
      </div>`}
      <span class="sr" aria-live="polite">${i != null ? `${nombreMes(meses[i], true)}: ${series.map((s) => `${s.nombre} ${dinero(s.valores[i])}`).join(', ')}` : ''}</span>
    </div>
  </div>`;
}
