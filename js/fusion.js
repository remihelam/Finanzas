// Fusión de tres vías para la configuración.
// `base` es la última versión que este dispositivo y la nube tenían en común; `local` trae lo que
// cambiaste aquí y `remota` lo que cambió en otro dispositivo. Se conservan los cambios de ambos lados:
// así un dispositivo con datos viejos ya no borra lo que se agregó en otro.

const esObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export function igual(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => igual(x, b[i]));
  const ka = Object.keys(a).filter((k) => a[k] !== undefined);
  const kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => b[k] !== undefined && igual(a[k], b[k]));
}

// Lista de objetos con id único (fijos, deudas, tarjetas, presupuestos, categorías…).
function listaConId(x) {
  if (!Array.isArray(x)) return false;
  const ids = new Set();
  for (const it of x) {
    if (!esObj(it) || it.id == null || ids.has(String(it.id))) return false;
    ids.add(String(it.id));
  }
  return true;
}

function fusionarLista(base, local, remota) {
  const porId = (arr) => new Map((arr || []).map((x) => [String(x.id), x]));
  const B = porId(base);
  const L = porId(local);
  const R = porId(remota);
  const ids = [...L.keys(), ...[...R.keys()].filter((id) => !L.has(id))];
  const out = [];
  for (const id of ids) {
    const b = B.get(id);
    const l = L.get(id);
    const r = R.get(id);
    if (l && r) out.push(fusionar(b, l, r));
    else if (l) {
      // No está en la nube: es nuevo aquí, o allá lo quitaron (se respeta salvo que aquí lo hayas editado).
      if (!b || !igual(b, l)) out.push(l);
    } else if (!b || !igual(b, r)) {
      // Solo está en la nube: es nuevo allá, o aquí lo quitaste (se respeta salvo que allá lo hayan editado).
      out.push(r);
    }
  }
  return out;
}

export function fusionar(base, local, remota) {
  if (igual(local, remota)) return local;
  if (igual(base, local)) return remota;
  if (igual(base, remota)) return local;
  if (esObj(local) && esObj(remota)) {
    const b = esObj(base) ? base : {};
    const out = {};
    for (const k of new Set([...Object.keys(local), ...Object.keys(remota)])) {
      const v = fusionar(b[k], local[k], remota[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (listaConId(local) && listaConId(remota) && (base === undefined || listaConId(base))) return fusionarLista(base, local, remota);
  return local; // los dos cambiaron lo mismo: gana lo que hiciste en este dispositivo
}

// Fusiona dos configuraciones completas (sin contar su sello de tiempo).
export function fusionarConfig(base, local, remota) {
  const sin = (c) => {
    const { updatedAt, vacia, ...resto } = c || {};
    return resto;
  };
  return fusionar(sin(base), sin(local), sin(remota));
}
