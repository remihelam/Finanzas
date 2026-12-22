# Mis finanzas

App web instalable (PWA) para llevar gastos, pagos de tarjetas e ingresos, y ver cuánto vas a ahorrar mes por mes. Funciona en iPhone, iPad y computadora, y sincroniza con Supabase.

- **Sin paso de compilación**: HTML, CSS y módulos de JavaScript (Preact y htm incluidos en `vendor/`).
- **Funciona sin conexión**: los datos viven en el dispositivo (localStorage) y se sincronizan con Supabase cuando hay sesión.
- **Datos personales fuera del código**: el archivo `datos/mis-datos.json` está en `.gitignore` y se carga desde la pantalla de bienvenida.

## Pantallas

| Sección | Qué responde |
|---|---|
| Hoy | ¿Cuánto puedo gastar, cuánto tengo y qué sigue por pagar o por cobrar? |
| Gastos | ¿En qué se fue el mes y con qué lo pagué? Incluye la lista de movimientos y la búsqueda |
| Pagos | ¿Qué debo en cada tarjeta y qué ya está pagado? |
| Plan | ¿Con cuánto cierro cada mes, cuánto junto a largo plazo y qué pasa si cambio algo? |
| Ajustes | Sueldo, gastos fijos, presupuestos, cierre de mes, metas, escenarios y cuenta |

## Archivos

| Archivo | Qué hace |
|---|---|
| `js/proyeccion.js` | Motor de proyección mes a mes: sueldo con aumentos, bonos, fijos con sus reglas de ajuste, deudas, retiro y rendimientos |
| `js/modelo.js`, `js/calculos.js` | Reglas de corte y pago de tarjetas, lo real contra el plan y saldos |
| `js/resumen.js` | Ordena lo que calcula el motor para las pantallas: lo que sigue, lo que debes, qué cambia en un mes |
| `js/simulador.js` | Arma una copia de la configuración con los cambios de "Simular" (no toca tus datos) |
| `js/store.js` | Estado local y cola de cambios pendientes de sincronizar |
| `js/sync.js`, `js/fusion.js` | Sincronización con Supabase. Si dos dispositivos cambian cosas distintas, se conservan las dos |
| `js/prefs.js` | Preferencias de cada dispositivo (simulador, vistas); no se sincronizan |
| `js/ui.js`, `js/iconos.js`, `js/graficas.js` | Componentes, íconos y gráficas |
| `js/pantallas/*` | Una por sección, más el registro rápido y las hojas de edición |
| `sw.js` | Copia de la app en el dispositivo, para abrir sin conexión o con mala señal |
| `herramientas/version.mjs` | Pone el número de versión antes de publicar |
| `supabase/esquema.sql` | Tablas y reglas RLS |
| `config.js` | URL y clave pública de Supabase |

## Diseño

Los colores, tamaños y espacios están al inicio de `styles.css`. El color solo aparece cuando dice algo: jade para lo que va bien, lo pagado y lo que entra; cempasúchil para lo que pide atención; grana para un problema; añil para lo programado o informativo. Todo estado lleva también ícono y texto. La tipografía es [Archivo](https://github.com/Omnibus-Type/Archivo), con licencia OFL (`fonts/OFL.txt`).

## Desarrollo local

Sirve la carpeta con cualquier servidor estático, por ejemplo con `npx serve .`, y abre la dirección.

## Publicar una versión

Antes de subir cualquier cambio, aunque sea solo en `config.js`, corre este comando con el número que sigue:

```bash
node herramientas/version.mjs 35
```

Escribe la versión en `js/version.js`, `version.json`, `sw.js` e `index.html`, y actualiza la lista de archivos de la app. Sin ese paso los dispositivos siguen usando la copia que ya tienen.

Cada archivo se pide con su versión (`js/ui.js?v=34`) y `sw.js` guarda la versión completa en el dispositivo. Por eso la app abre rápido aunque la señal sea mala y nunca mezcla archivos de dos versiones. Si la versión nueva no llega completa, `index.html` abre la última copia guardada.

La instalación paso a paso está en [GUIA-INSTALACION.md](GUIA-INSTALACION.md).
