import type { MissionOperation } from '../../types/missionOperations';

type Text3 = { en: string; fr: string; de: string };

/** How the walkthrough is drawn. The progress model is the same for every layout. */
export type JourneyLayout = 'shaft' | 'line' | 'lanes' | 'dossier' | 'radar' | 'cards' | 'paths';

export interface OperationEditorial {
  /** Release that introduced the current version, from CIG communications and starcitizen.tools. */
  since: { version: string; date: Text3 };
  /** Accent used on dark surfaces; `accentOnLight` keeps 4.5:1 text contrast on light surfaces. */
  accent: string;
  accentOnLight: string;
  /** Display font for the title and journey labels, loaded on demand from Google Fonts. */
  font: { family: string; query: string };
  layout: JourneyLayout;
  /** Lane per step for the tactical table (space, station, ground). */
  lanes?: Record<string, 'space' | 'station' | 'ground'>;
  /** Phase per step for the dossier tabs (1-based). */
  phases?: Record<string, number>;
  /** Schematic radar positions in percent, not a map. */
  radar?: Record<string, { x: number; y: number }>;
}

/**
 * Editorial layer kept apart from the game snapshot: facts that do not come from
 * the game files (release, look and feel) live here so the importer can rewrite
 * the snapshot freely.
 */
export const operationEditorial: Record<string, OperationEditorial> = {
  'qv-breaker': {
    since: { version: '4.7.0', date: { en: 'March 2026', fr: 'mars 2026', de: 'März 2026' } },
    accent: '#f5b544', accentOnLight: '#8a5a00',
    font: { family: "'Barlow Condensed'", query: 'Barlow+Condensed:wght@600;700' },
    layout: 'shaft',
  },
  'siege-of-orison': {
    since: { version: '4.10.0', date: { en: 'August 2026', fr: 'août 2026', de: 'August 2026' } },
    accent: '#f7a6b4', accentOnLight: '#a8264c',
    font: { family: "'Fraunces'", query: 'Fraunces:opsz,wght@9..144,600' },
    layout: 'line',
  },
  'tactical-strike-groups': {
    since: { version: '4.8.0', date: { en: 'May 2026', fr: 'mai 2026', de: 'Mai 2026' } },
    accent: '#5eead4', accentOnLight: '#0f766e',
    font: { family: "'Oxanium'", query: 'Oxanium:wght@600;700' },
    layout: 'lanes',
    lanes: { defend: 'space', relays: 'station', cooling: 'station', bombers: 'space', core: 'station', rescue: 'ground', escort: 'space' },
  },
  'asd-onyx': {
    since: { version: '4.3.0', date: { en: 'August 2025', fr: 'août 2025', de: 'August 2025' } },
    accent: '#bef264', accentOnLight: '#4d7c0f',
    font: { family: "'Courier Prime'", query: 'Courier+Prime:wght@400;700' },
    layout: 'dossier',
    phases: { p1m1: 1, p1m2: 1, p1m3: 1, p2m1: 2, p2m2: 2, p2m3: 2, p2m4: 2, codes: 3, experiment: 3, repeat: 3 },
  },
  'storm-breaker': {
    since: { version: '4.2.0', date: { en: 'June 2025', fr: 'juin 2025', de: 'Juni 2025' } },
    accent: '#ff8a5b', accentOnLight: '#b3401a',
    font: { family: "'Big Shoulders'", query: 'Big+Shoulders:wght@700;800' },
    layout: 'radar',
    radar: { credentials: { x: 28, y: 30 }, lazarus: { x: 62, y: 64 }, apex: { x: 40, y: 76 }, harvest: { x: 74, y: 36 } },
  },
  hathor: {
    since: { version: '4.1.0', date: { en: 'around March 2025', fr: 'vers mars 2025', de: 'um März 2025' } },
    accent: '#e3cf9f', accentOnLight: '#7a5c14',
    font: { family: "'Archivo'", query: 'Archivo:wdth,wght@125,700' },
    layout: 'cards',
  },
  jumptown: {
    since: { version: '3.16', date: { en: 'Jumptown 2.0', fr: 'Jumptown 2.0', de: 'Jumptown 2.0' } },
    accent: '#7cc4ff', accentOnLight: '#1d5f9a',
    font: { family: "'Bungee'", query: 'Bungee' },
    layout: 'paths',
  },
};

export function editorialFor(operation: MissionOperation): OperationEditorial | undefined {
  return operationEditorial[operation.id];
}

const loadedFonts = new Set<string>();

/** Loads one display family per operation page; the page falls back to Manrope offline. */
export function loadOperationFont(editorial: OperationEditorial | undefined) {
  if (!editorial || typeof document === 'undefined' || loadedFonts.has(editorial.font.query)) return;
  loadedFonts.add(editorial.font.query);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${editorial.font.query}&display=swap`;
  link.dataset.operationFont = editorial.font.query;
  document.head.appendChild(link);
}
