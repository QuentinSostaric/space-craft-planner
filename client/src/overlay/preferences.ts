import type { HudPosition, MapPreferences, OverlayOptions } from './types';

export const DEFAULT_OPTIONS: OverlayOptions = {
  opacity: 100,
  mission: true,
  reputation: true,
  blueprints: true,
  questResources: true,
  interactionKey: 70,
  blueprintLimit: 2,
  materialLimit: 3,
};

export function sanitizePosition(value: HudPosition | null): HudPosition | null {
  if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.y)) return null;
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  return { x: clamp(value.x), y: clamp(value.y) };
}

// Only used for a held in-game control under Windows, never registered as a shortcut.
export const interactionKeys = [
  ...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', label => ({ label, value: label.charCodeAt(0) })),
  ...[1, 2, 4, 5, 6].map((value, i) => ({ value, label: 'Mouse ' + (i + 1) })),
  ...Array.from({ length: 12 }, (_, i) => ({ value: i + 112, label: 'F' + (i + 1) })),
  ...Array.from({ length: 10 }, (_, i) => ({ value: i + 96, label: 'Num ' + i })),
  ...Object.entries({ 8: 'Backspace', 9: 'Tab', 13: 'Enter', 16: 'Shift', 17: 'Ctrl', 18: 'Alt', 19: 'Pause',
    20: 'Caps Lock', 32: 'Space', 33: 'PageUp', 34: 'PageDown', 35: 'End', 36: 'Home', 37: '←', 38: '↑', 39: '→',
    40: '↓', 45: 'Insert', 46: 'Delete', 106: 'Num *', 107: 'Num +', 109: 'Num −', 110: 'Num .', 111: 'Num /',
    186: 'OEM 1 (;)', 187: '+', 188: ',', 189: '−', 190: '.', 191: '/', 192: 'OEM 3', 219: '[', 220: 'OEM 5',
    221: ']', 222: 'OEM 7' }).map(([value, label]) => ({ value: Number(value), label })),
];

// Copy supported keys only. Earlier versions persisted an automatic fold
// switch, a page timer and a separate list for the player's current location.
export function sanitizeOptions(input: (Partial<OverlayOptions> & { materials?: boolean }) | null): OverlayOptions {
  const values = { ...DEFAULT_OPTIONS };
  if (!input) return values;
  for (const key of ['mission', 'reputation', 'blueprints', 'questResources'] as const) {
    if (typeof input[key] === 'boolean') values[key] = input[key];
  }
  if (!values.mission && !values.reputation && !values.blueprints && !values.questResources) {
    if (input.materials === true) values.questResources = true;
    else values.mission = true;
  }
  if (typeof input.interactionKey === 'number' && interactionKeys.some(k => k.value === input.interactionKey)) {
    values.interactionKey = input.interactionKey;
  }
  if (input.opacity && Number.isInteger(input.opacity) && input.opacity >= 20 && input.opacity <= 100) {
    values.opacity = input.opacity;
  }
  for (const key of ['blueprintLimit', 'materialLimit'] as const) {
    const n = input[key];
    // “Full list” used to be zero. Keep the largest available viewport.
    if (n === 0) values[key] = 12;
    else if (n && Number.isInteger(n) && n >= 1 && n <= 12) values[key] = n;
  }
  return values;
}

export const DEFAULT_MAP: MapPreferences = {
  mode: 'nearby', missions: true, blueprints: true, resources: true, solo: false, route: true, area: true, regional: true, lines: 3,
};

export function sanitizeMap(input: Partial<MapPreferences> | null): MapPreferences {
  const values = { ...DEFAULT_MAP };
  if (!input) return values;
  if (input.mode === 'off' || input.mode === 'target' || input.mode === 'nearby') values.mode = input.mode;
  for (const key of ['missions', 'blueprints', 'resources', 'solo', 'route', 'area', 'regional'] as const) {
    if (typeof input[key] === 'boolean') values[key] = input[key];
  }
  if (!values.missions && !values.blueprints && !values.resources) values.missions = true;
  if (input.lines && Number.isInteger(input.lines) && input.lines >= 1 && input.lines <= 6) values.lines = input.lines;
  return values;
}
