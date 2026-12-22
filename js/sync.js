// Sincronización con Supabase. Si no está configurado, la app funciona solo en el dispositivo.
import { getState, aplicarRemoto, alCambiar } from './store.js';
import { migrar } from './modelo.js';
import { fusionarConfig } from './fusion.js';

let cliente = null;
let usuario = null;
let estado = 'no-configurado'; // no-configurado | sin-sesion | sincronizando | listo | error | sin-red
let ultimoError = '';
let enCurso = false;
let pendiente = false;
let timer = null;
const subs = new Set();

export const infoSync = () => ({ estado, usuario, ultimoError, configurado: !!cliente });
export function onSync(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}
function set(e, err = '') {
  estado = e;
  ultimoError = err;
  subs.forEach((f) => f(infoSync()));
}

function credenciales() {
  const c = window.APP_CONFIG || {};
  let url = c.supabaseUrl;
  let key = c.supabaseAnonKey;
  try {
    url = url || localStorage.getItem('finanzas:supabaseUrl');
    key = key || localStorage.getItem('finanzas:supabaseKey');
  } catch (e) {
    /* sin almacenamiento */
  }
  return { url, key };
}

export function guardarCredenciales(url, key) {
  try {
    localStorage.setItem('finanzas:supabaseUrl', url.trim());
    localStorage.setItem('finanzas:supabaseKey', key.trim());
  } catch (e) {
    /* sin almacenamiento */
  }
  iniciarSync();
}

export async function iniciarSync() {
  const { url, key } = credenciales();
  if (!url || !key || !window.supabase) {
    set('no-configurado');
    return;
  }
  try {
    cliente = window.supabase.createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } });
  } catch (e) {
    set('error', 'Datos de Supabase inválidos');
    return;
  }
  alCambiar(() => programar(1500));
  cliente.auth.onAuthStateChange((_ev, sesion) => {
    const antes = usuario && usuario.id;
    usuario = sesion ? sesion.user : null;
    if (!usuario) set('sin-sesion');
    else if (antes !== usuario.id) sincronizar();
  });
  const { data } = await cliente.auth.getSession();
  usuario = data.session ? data.session.user : null;
  if (usuario) sincronizar();
  else set('sin-sesion');
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') sincronizar();
  });
  window.addEventListener('online', () => sincronizar());
  setInterval(() => sincronizar(), 60000);
}

function programar(ms) {
  clearTimeout(timer);
  timer = setTimeout(sincronizar, ms);
}

export async function entrar(email, password) {
  if (!cliente) throw new Error('La sincronización no está configurada');
  const { error } = await cliente.auth.signInWithPassword({ email, password });
  if (error) throw new Error(traducir(error.message));
}

export async function registrarse(email, password) {
  if (!cliente) throw new Error('La sincronización no está configurada');
  const { data, error } = await cliente.auth.signUp({ email, password });
  if (error) throw new Error(traducir(error.message));
  return !data.session; // true = falta confirmar el correo
}

export async function salir() {
  if (cliente) await cliente.auth.signOut();
}

function traducir(msg) {
  if (/Invalid login/i.test(msg)) return 'Correo o contraseña incorrectos';
  if (/Email not confirmed/i.test(msg)) return 'Falta confirmar tu correo (revisa tu bandeja)';
  if (/already registered/i.test(msg)) return 'Ese correo ya tiene cuenta: usa "Entrar"';
  if (/Password should be/i.test(msg)) return 'La contraseña debe tener al menos 6 caracteres';
  if (/JWT|refresh token|not authenticated/i.test(msg)) return 'Tu sesión venció. Cierra sesión y vuelve a entrar.';
  if (/failed to fetch|load failed|networkerror|network request failed/i.test(msg)) return 'La nube no respondió. Revisa tu internet.';
  return msg;
}

export async function sincronizar() {
  if (!cliente || !usuario || !getState()) return;
  if (enCurso) {
    pendiente = true;
    return;
  }
  if (!navigator.onLine) {
    set('sin-red');
    return;
  }
  enCurso = true;
  set('sincronizando');
  try {
    const st = getState();
    // 1) Subir movimientos modificados en este dispositivo
    const ids = [...st.sync.dirty];
    const filas = ids
      .map((id) => st.movimientos[id])
      .filter(Boolean)
      .map((m) => ({ id: m.id, user_id: usuario.id, data: m, updated_at: m.updatedAt, deleted: !!m.deleted }));
    for (let i = 0; i < filas.length; i += 200) {
      const { error } = await cliente.from('movimientos').upsert(filas.slice(i, i + 200));
      if (error) throw error;
    }
    const subidos = new Map(filas.map((f) => [f.id, f.updated_at]));

    // 2) Bajar cambios hechos en otros dispositivos
    const nuevos = [];
    let desde = st.sync.lastPull;
    for (;;) {
      let q = cliente.from('movimientos').select('id,data,updated_at,deleted,server_updated').order('server_updated', { ascending: true }).limit(500);
      if (desde) q = q.gte('server_updated', desde);
      const { data, error } = await q;
      if (error) throw error;
      const frescos = data.filter((r) => !nuevos.some((n) => n.id === r.id && n.server_updated === r.server_updated));
      nuevos.push(...frescos);
      if (data.length < 500 || !frescos.length) break;
      desde = data[data.length - 1].server_updated;
    }

    // 3) Configuración. Se guarda la última versión acordada con la nube (`cfgBase`) para fusionar:
    //    si este dispositivo y otro cambiaron cosas distintas, se conservan las dos.
    const { data: filaCfg, error: errCfg } = await cliente.from('config').select('data,updated_at').maybeSingle();
    if (errCfg) throw errCfg;
    const cfgInicio = st.config;
    const cfgSubida = cfgInicio.updatedAt;
    const base = st.sync.cfgBase || null;
    const remota = filaCfg ? { ...migrar(filaCfg.data), updatedAt: filaCfg.updated_at } : null;
    let acordada = null; // lo que queda igual aquí y en la nube
    let reemplazar = false; // si lo local se cambia por `acordada`
    const subir = async (cfg) => {
      if (!filaCfg) {
        const { error } = await cliente.from('config').upsert({ user_id: usuario.id, data: cfg, updated_at: cfg.updatedAt });
        if (error) throw error;
        return true;
      }
      // Solo se sobrescribe si nadie la cambió desde que la leímos; si no, se reintenta.
      const { data, error } = await cliente.from('config').update({ data: cfg, updated_at: cfg.updatedAt }).eq('user_id', usuario.id).eq('updated_at', filaCfg.updated_at).select('updated_at');
      if (error) throw error;
      return data.length > 0;
    };
    if (!st.sync.configDirty || cfgInicio.vacia) {
      // Nada que subir: la nube manda.
      if (remota && remota.updatedAt !== cfgInicio.updatedAt) {
        acordada = remota;
        reemplazar = true;
      } else if (remota) acordada = cfgInicio;
      else if (!cfgInicio.vacia && (await subir(cfgInicio))) acordada = cfgInicio;
    } else if (!remota || (base ? remota.updatedAt === base.updatedAt : remota.updatedAt <= cfgSubida)) {
      // La nube no cambió desde la última vez: se sube lo de aquí.
      if (await subir(cfgInicio)) acordada = cfgInicio;
      else pendiente = true;
    } else if (base) {
      // Cambió aquí y en otro dispositivo: se fusionan los dos.
      const fusion = { ...migrar(fusionarConfig(base, cfgInicio, remota)), updatedAt: Math.max(Date.now(), remota.updatedAt + 1) };
      if (await subir(fusion)) {
        acordada = fusion;
        reemplazar = true;
      } else pendiente = true;
    } else {
      // Sin versión común (dispositivo recién actualizado): gana la más reciente, como antes.
      acordada = remota;
      reemplazar = true;
    }

    aplicarRemoto((s) => {
      s.sync.dirty = s.sync.dirty.filter((id) => !subidos.has(id) || (s.movimientos[id] && s.movimientos[id].updatedAt !== subidos.get(id)));
      for (const r of nuevos) {
        const local = s.movimientos[r.id];
        if (!local || r.updated_at > (local.updatedAt || 0)) s.movimientos[r.id] = { ...r.data, deleted: r.deleted, updatedAt: r.updated_at };
      }
      if (nuevos.length) s.sync.lastPull = nuevos[nuevos.length - 1].server_updated;
      if (acordada) {
        const cambioDurante = s.config.updatedAt !== cfgSubida; // editaste algo mientras se sincronizaba
        if (cambioDurante) {
          if (reemplazar) s.config = { ...migrar(fusionarConfig(cfgInicio, s.config, acordada)), updatedAt: Date.now() };
          s.sync.configDirty = true;
        } else {
          if (reemplazar) s.config = acordada;
          s.sync.configDirty = false;
        }
        s.sync.cfgBase = acordada;
      }
      s.sync.ultima = Date.now();
    });
    set('listo');
  } catch (e) {
    set('error', traducir(e.message || String(e)));
  } finally {
    enCurso = false;
    if (pendiente) {
      pendiente = false;
      programar(300);
    }
  }
}
