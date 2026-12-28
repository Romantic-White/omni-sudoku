/**
 * Unified rounded linear SVG icon set (stroke-width: 1.85).
 * Strictly zero HTML title attributes; all icons inherit currentColor.
 */

export type OmniIconName =
  | 'undo'
  | 'redo'
  | 'erase'
  | 'highlight'
  | 'toolbox'
  | 'pause'
  | 'play'
  | 'help'
  | 'assist'
  | 'trophy'
  | 'settings'
  | 'float'
  | 'dock'
  | 'menu'
  | 'keypad'
  | 'candidates'
  | 'palette'
  | 'marks'
  | 'drawing'
  | 'calc'
  | 'check'
  | 'center'
  | 'hand'
  | 'pencil'
  | 'close'
  | 'fullscreen'
  | 'exitFullscreen'
  | 'home'
  | 'keyboard';

const ICON_PATHS: Record<OmniIconName, string> = {
  undo: '<path d="M9 7H4v5"/><path d="M4 12a8 8 0 1 1 2.3 5.6"/>',
  redo: '<path d="M15 7h5v5"/><path d="M20 12a8 8 0 1 0-2.3 5.6"/>',
  erase:
    '<path d="M20 6H9.2a2 2 0 0 0-1.5.7L3.5 12l4.2 5.3a2 2 0 0 0 1.5.7H20a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 20 6Z"/><path d="m12 9.5 5 5"/><path d="m17 9.5-5 5"/>',
  highlight:
    '<path d="M12 3.5 14.3 9.2 20 11.5l-5.7 2.3L12 19.5l-2.3-5.7L4 11.5l5.7-2.3L12 3.5Z"/>',
  toolbox:
    '<rect x="3.5" y="7.5" width="17" height="12" rx="2.5"/><path d="M8.5 7.5V5.8A1.8 1.8 0 0 1 10.3 4h3.4a1.8 1.8 0 0 1 1.8 1.8v1.7"/><path d="M3.5 12.5h17"/><path d="M10 12.5v2"/><path d="M14 12.5v2"/>',
  pause: '<rect x="6.5" y="5" width="3.8" height="14" rx="1.2"/><rect x="13.7" y="5" width="3.8" height="14" rx="1.2"/>',
  play: '<path d="M7 5.5v13l11-6.5-11-6.5Z"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.4a2.6 2.6 0 0 1 5 .8c0 1.7-2.5 2.1-2.5 3.6"/><circle cx="12" cy="17" r="0.6" fill="currentColor" stroke="none"/>',
  assist:
    '<path d="M9 18h6"/><path d="M10 21h4"/><path d="M8.5 14.5c-1.5-1.1-2.5-2.8-2.5-4.8a6 6 0 1 1 12 0c0 2-1 3.7-2.5 4.8-.6.5-1 1.1-1 1.8v.2h-5v-.2c0-.7-.4-1.3-1-1.8Z"/>',
  trophy:
    '<path d="M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4.5a1.5 1.5 0 0 0-1.5 1.5v1A3.5 3.5 0 0 0 6.5 12H7"/><path d="M17 6h2.5A1.5 1.5 0 0 1 21 7.5v1a3.5 3.5 0 0 1-3.5 3.5H17"/><path d="M12 14v5"/><path d="M8 20h8"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  float: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><rect x="11.5" y="9.5" width="6.5" height="7" rx="1.2"/>',
  dock: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M14.5 4.5v15"/>',
  menu: '<path d="M4.5 7h15"/><path d="M4.5 12h15"/><path d="M4.5 17h15"/>',
  keypad:
    '<rect x="4" y="4" width="6.5" height="6.5" rx="1.4"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.4"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.4"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.4"/>',
  candidates:
    '<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M9.3 4v16"/><path d="M14.7 4v16"/><path d="M4 9.3h16"/><path d="M4 14.7h16"/>',
  palette:
    '<path d="M12 3.5a8.5 8.5 0 1 0 0 17h1.4a2.2 2.2 0 0 0 1.5-3.8 2 2 0 0 1 1.4-3.4H18a2.5 2.5 0 0 0 2.5-2.5A7.8 7.8 0 0 0 12 3.5Z"/><circle cx="8" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="11.5" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="9.5" r="1" fill="currentColor" stroke="none"/><circle cx="8.5" cy="14.5" r="1" fill="currentColor" stroke="none"/>',
  marks: '<path d="M12 4.5 19.5 12 12 19.5 4.5 12 12 4.5Z"/>',
  drawing: '<path d="M5 19 19 5"/><path d="M12.5 5H19v6.5"/>',
  calc: '<rect x="5" y="3.5" width="14" height="17" rx="2.2"/><path d="M8.5 7.5h7"/><path d="M8.5 12h1.5"/><path d="M14 12h1.5"/><path d="M8.5 16h1.5"/><path d="M14 16h1.5"/>',
  check: '<path d="M5 12.5 9.5 17 19 7.5"/>',
  center: '<circle cx="12" cy="12" r="4"/><path d="M12 3.5v3"/><path d="M12 17.5v3"/><path d="M3.5 12h3"/><path d="M17.5 12h3"/>',
  hand: '<path d="M18 11.5V7.8a1.3 1.3 0 0 0-2.6 0v3.2"/><path d="M15.4 10.5V6.3a1.3 1.3 0 0 0-2.6 0v4.2"/><path d="M12.8 10.5V5.5a1.3 1.3 0 0 0-2.6 0v6"/><path d="M10.2 11.5V7.8a1.3 1.3 0 0 0-2.6 0v6.2l-1.5-1.5a1.4 1.4 0 0 0-2 2l3.8 4.4A4.5 4.5 0 0 0 11.3 20.5h2.2A4.5 4.5 0 0 0 18 16v-4.5Z"/>',
  pencil: '<path d="m14.5 5.5 4 4L9 19H5v-4l9.5-9.5Z"/>',
  close: '<path d="M6 6l12 12"/><path d="M18 6 6 18"/>',
  fullscreen:
    '<path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9"/><path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9"/><path d="M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15"/><path d="M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15"/>',
  exitFullscreen:
    '<path d="M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4"/><path d="M20 9h-3.5A1.5 1.5 0 0 1 15 7.5V4"/><path d="M15 20v-3.5a1.5 1.5 0 0 1 1.5-1.5H20"/><path d="M4 15h3.5A1.5 1.5 0 0 1 9 16.5V20"/>',
  home: '<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M5.5 9.5V19a1.5 1.5 0 0 0 1.5 1.5h10A1.5 1.5 0 0 0 18.5 19V9.5"/><path d="M9.5 20.5v-6h5v6"/>',
  keyboard: '<rect x="2.5" y="5.5" width="19" height="13" rx="2.5"/><path d="M6 9.5h.01M9.5 9.5h.01M13 9.5h.01M16.5 9.5h.01M6 12.5h.01M9.5 12.5h.01M13 12.5h.01M16.5 12.5h.01M7.5 15.5h9"/>',
};

export function iconSvg(name: OmniIconName, extraClass: string = ''): string {
  const cls = extraClass ? `omni-svg-icon ${extraClass}` : 'omni-svg-icon';
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name]}</svg>`;
}
