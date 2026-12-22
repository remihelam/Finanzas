// Preferencias de esta pantalla (mes abierto, vista elegida, simulador). Se guardan solo en este
// dispositivo: no forman parte de tus datos ni se sincronizan.
const KEY = 'finanzas:ui';
let datos = null;

function leer() {
  if (datos) return datos;
  try {
    datos = JSON.parse(localStorage.getItem(KEY)) || {};
  } catch (e) {
    datos = {};
  }
  return datos;
}

export const pref = (k, def) => (leer()[k] === undefined ? def : leer()[k]);

export function guardarPref(k, v) {
  leer();
  if (v === undefined) delete datos[k];
  else datos[k] = v;
  try {
    localStorage.setItem(KEY, JSON.stringify(datos));
  } catch (e) {
    /* sin almacenamiento: dura lo que dure abierta la app */
  }
}
