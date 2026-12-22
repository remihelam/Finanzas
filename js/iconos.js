// Íconos de la interfaz: un solo trazo, 24 × 24. Los emojis quedan solo para tus categorías.
import { html } from '../vendor/preact-htm.js';

const T = {
  hoy: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M18.5 5.5l-1.7 1.7M7.2 16.8l-1.7 1.7"/>',
  gastos: '<path d="M5 3.5v17l2.33-1.6 2.34 1.6L12 18.9l2.33 1.6 2.34-1.6L19 20.5v-17z"/><path d="M8.8 8.5h6.4M8.8 12.5h6.4"/>',
  pagos: '<rect x="2.75" y="5" width="18.5" height="14" rx="2.5"/><path d="M2.75 9.75h18.5M6.5 15h3.5"/>',
  plan: '<path d="M3.5 20.5h17"/><path d="M4.5 15.5L9 11l3.5 3 7-8"/><path d="M15.3 6h4.2v4.2"/>',
  ajustes: '<path d="M3.5 7H12M18 7h2.5M3.5 17H6M12 17h8.5"/><circle cx="15" cy="7" r="2.7"/><circle cx="9" cy="17" r="2.7"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  izq: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  der: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
  abajo: '<path d="M5.5 9l6.5 6.5L18.5 9"/>',
  cerrar: '<path d="M6 6l12 12M18 6L6 18"/>',
  lapiz: '<path d="M4 20l1-4.2L16.2 4.6a1.9 1.9 0 0 1 2.7 0l.5.5a1.9 1.9 0 0 1 0 2.7L8.2 19z"/><path d="M14.3 6.7l3 3"/>',
  listo: '<path d="M4.5 12.8l4.8 4.7L19.5 7"/>',
  bien: '<circle cx="12" cy="12" r="9"/><path d="M8 12.4l2.7 2.6L16 9.6"/>',
  alerta: '<path d="M12 4.2L2.9 19.6h18.2z"/><path d="M12 10.2v4.2M12 16.9v.1"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.9V8"/>',
  reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.2l3.2 2"/>',
  calendario: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  buscar: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  nube: '<path d="M7 18.8a4.3 4.3 0 0 1-.6-8.5 5.9 5.9 0 0 1 11.2-.5 4.5 4.5 0 0 1-.5 9z"/>',
  nubeOk: '<path d="M7 18.8a4.3 4.3 0 0 1-.6-8.5 5.9 5.9 0 0 1 11.2-.5 4.5 4.5 0 0 1-.5 9z"/><path d="M9.3 13.4l2 1.9 3.5-3.7"/>',
  nubeMal: '<path d="M7 18.8a4.3 4.3 0 0 1-.6-8.5 5.9 5.9 0 0 1 11.2-.5 4.5 4.5 0 0 1-.5 9z"/><path d="M12 10.6v3M12 16v.1"/>',
  banco: '<path d="M3.5 9.5L12 4l8.5 5.5z"/><path d="M5.7 9.5V17M10 9.5V17M14 9.5V17M18.3 9.5V17M3.5 20.2h17"/>',
  billete: '<rect x="2.75" y="6" width="18.5" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.7v4.6M18 9.7v4.6"/>',
  entra: '<path d="M12 3.8v11.4M7 10.4l5 5 5-5M4.5 20.2h15"/>',
  sale: '<path d="M12 16V4.8M7 9.6l5-5 5 5M4.5 20.2h15"/>',
  escudo: '<path d="M12 3.3l7.5 2.8v5.4c0 4.6-3.1 7.7-7.5 9.2-4.4-1.5-7.5-4.6-7.5-9.2V6.1z"/><path d="M9 11.8l2.2 2.1 3.9-4"/>',
  casa: '<path d="M3.2 11.6L12 4.3l8.8 7.3"/><path d="M5.7 9.8v9.9h12.6V9.8"/><path d="M10 19.7v-5h4v5"/>',
  retiro: '<path d="M3.5 12.6a8.5 8.5 0 0 1 17 0z"/><path d="M12 12.6v5.8a2 2 0 0 0 4 0M12 4.1V2.8"/>',
  maletin: '<rect x="3" y="7.5" width="18" height="12" rx="2.5"/><path d="M8.5 7.5V6a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v1.5M3 12.6h18"/>',
  repetir: '<path d="M4.6 11a7.5 7.5 0 0 1 13-4.2l2.4 2.5M20 4.5v4.8h-4.8"/><path d="M19.4 13a7.5 7.5 0 0 1-13 4.2L4 14.7M4 19.5v-4.8h4.8"/>',
  campana: '<path d="M6 16.6V11a6 6 0 0 1 12 0v5.6l1.5 2h-15z"/><path d="M10 21.3h4"/>',
  respaldo: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5V8M3.8 8h16.4M4.8 8v10.5A1.5 1.5 0 0 0 6.3 20h11.4a1.5 1.5 0 0 0 1.5-1.5V8"/><path d="M10 12.2h4"/>',
  simular: '<path d="M3.5 12H8c3.4 0 3.2-6 6.6-6h5M8 12c3.4 0 3.2 6 6.6 6h5"/><path d="M17.2 3.4L19.8 6l-2.6 2.6M17.2 15.4l2.6 2.6-2.6 2.6"/>',
  borrar: '<path d="M9 5.5h10a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H9L3 12z"/><path d="M11.5 9.7l4.7 4.6M16.2 9.7l-4.7 4.6"/>',
  basura: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.7h9.4L17.5 7M10 10.7v5.4M14 10.7v5.4"/>',
  cuenta: '<circle cx="12" cy="8.3" r="4"/><path d="M4.5 20c.7-3.8 3.6-5.8 7.5-5.8s6.8 2 7.5 5.8"/>',
  meta: '<path d="M5.5 21V3.8M5.5 4.5h12l-2.4 3.8 2.4 3.9h-12"/>',
  sobres: '<path d="M4 9.5h16v10H4z"/><path d="M4 9.5l8 5.7 8-5.7M6.5 7h11M8.5 4.5h7"/>',
};

export function Icono({ n, t = 22, clase = '' }) {
  return html`<svg class=${'ico ' + clase} width=${t} height=${t} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" dangerouslySetInnerHTML=${{ __html: T[n] || '' }}></svg>`;
}
