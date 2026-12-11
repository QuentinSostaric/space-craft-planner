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
  /** Extra header badge (format, group size) from release notes. */
  badge?: Text3;
  /** Zone per step for free activities, shown as groups in the journey. */
  zones?: Record<string, Text3>;
  /** Facility plan: sectors in order, and the sector(s) each step happens in. */
  plan?: { sectors: { name: string; note: Text3 }[]; steps: Record<string, string[]> };
  /** Related contracts grouped by phase: a debug-name fragment and a label per group. */
  contractGroups?: { match: string; label: Text3 }[];
  /** Named target of a chapter, from the step descriptions. */
  targets?: Record<string, string>;
  /** The operation's own words for finishing and reopening an objective. */
  verbs?: { complete: Text3; reopen: Text3 };
}

const MARK_DONE = {
  complete: { en: 'Mark as done', fr: 'Marquer comme fait', de: 'Als erledigt markieren' },
  reopen: { en: 'Reopen', fr: 'Rouvrir', de: 'Wieder öffnen' },
};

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
    targets: { solanki: 'Remy Kettle', hartmoore: 'Art Kelvin', barge: 'Mendo Ren' },
    badge: { en: 'Instanced mission · up to 4 players', fr: 'Mission instanciée · jusqu’à 4 joueurs', de: 'Instanzierte Mission · bis zu 4 Spieler' },
    verbs: { complete: { en: 'Complete chapter', fr: 'Terminer le chapitre', de: 'Kapitel abschließen' }, reopen: { en: 'Reopen chapter', fr: 'Rouvrir le chapitre', de: 'Kapitel wieder öffnen' } },
  },
  'tactical-strike-groups': {
    since: { version: '4.8.0', date: { en: 'May 2026', fr: 'mai 2026', de: 'Mai 2026' } },
    accent: '#5eead4', accentOnLight: '#0f766e',
    font: { family: "'Oxanium'", query: 'Oxanium:wght@600;700' },
    layout: 'lanes',
    verbs: { complete: { en: 'Objective reached', fr: 'Objectif atteint', de: 'Ziel erreicht' }, reopen: { en: 'Reopen', fr: 'Rouvrir', de: 'Wieder öffnen' } },
    lanes: { defend: 'space', relays: 'station', cooling: 'station', bombers: 'space', core: 'station', rescue: 'ground', escort: 'space' },
  },
  'asd-onyx': {
    since: { version: '4.3.0', date: { en: 'August 2025', fr: 'août 2025', de: 'August 2025' } },
    accent: '#bef264', accentOnLight: '#4d7c0f',
    font: { family: "'Courier Prime'", query: 'Courier+Prime:wght@400;700' },
    layout: 'dossier',
    plan: {
      sectors: [
        { name: 'Lobby', note: { en: 'Entrance through a large hangar', fr: 'Entrée par un grand hangar', de: 'Zugang über einen großen Hangar' } },
        { name: 'Engineering', note: { en: 'Sector A · radioactive core', fr: 'Secteur A · cœur radioactif', de: 'Sektor A · radioaktiver Kern' } },
        { name: 'Research', note: { en: 'Sector B · nine sublevels', fr: 'Secteur B · neuf sous-niveaux', de: 'Sektor B · neun Unterebenen' } },
        { name: 'Site-B', note: { en: 'Caves · Project Hyperion', fr: 'Grottes · Project Hyperion', de: 'Höhlen · Project Hyperion' } },
      ],
      steps: { p1m1: ['Research'], p1m2: ['Engineering'], p1m3: ['Research'], p2m1: ['Engineering'], p2m2: ['Research'], p2m3: ['Research'], p2m4: ['Engineering'], codes: ['Engineering', 'Research'], experiment: ['Site-B'], repeat: ['Site-B'] },
    },
    contractGroups: [
      { match: '_P1', label: { en: 'Phase 1 · Files', fr: 'Phase 1 · Dossiers', de: 'Phase 1 · Akten' } },
      { match: '_P2', label: { en: 'Phase 2 · Data', fr: 'Phase 2 · Données', de: 'Phase 2 · Daten' } },
      { match: '_P3', label: { en: 'Phase 3 · Project Hyperion', fr: 'Phase 3 · Project Hyperion', de: 'Phase 3 · Project Hyperion' } },
    ],
    verbs: { complete: { en: 'File it', fr: 'Classer', de: 'Ablegen' }, reopen: { en: 'Reopen', fr: 'Rouvrir', de: 'Wieder öffnen' } },
    phases: { p1m1: 1, p1m2: 1, p1m3: 1, p2m1: 2, p2m2: 2, p2m3: 2, p2m4: 2, codes: 3, experiment: 3, repeat: 3 },
  },
  'storm-breaker': {
    since: { version: '4.2.0', date: { en: 'June 2025', fr: 'juin 2025', de: 'Juni 2025' } },
    accent: '#ff8a5b', accentOnLight: '#b3401a',
    font: { family: "'Big Shoulders'", query: 'Big+Shoulders:wght@700;800' },
    layout: 'radar',
    zones: {
      credentials: { en: 'Pyro IV · data centers', fr: 'Pyro IV · data centers', de: 'Pyro IV · Rechenzentren' },
      lazarus: { en: 'Pyro I · Lazarus', fr: 'Pyro I · Lazarus', de: 'Pyro I · Lazarus' },
      apex: { en: 'Pyro I · Lazarus', fr: 'Pyro I · Lazarus', de: 'Pyro I · Lazarus' },
      harvest: { en: 'Anywhere · optional', fr: 'Partout · facultatif', de: 'Überall · optional' },
    },
    verbs: MARK_DONE,
    radar: { credentials: { x: 28, y: 30 }, lazarus: { x: 62, y: 64 }, apex: { x: 40, y: 76 }, harvest: { x: 74, y: 36 } },
  },
  hathor: {
    since: { version: '4.1.0', date: { en: 'around March 2025', fr: 'vers mars 2025', de: 'um März 2025' } },
    accent: '#e3cf9f', accentOnLight: '#7a5c14',
    font: { family: "'Archivo'", query: 'Archivo:wdth,wght@125,700' },
    layout: 'cards',
    verbs: MARK_DONE,
  },
  jumptown: {
    since: { version: '3.16', date: { en: 'Jumptown 2.0', fr: 'Jumptown 2.0', de: 'Jumptown 2.0' } },
    accent: '#7cc4ff', accentOnLight: '#1d5f9a',
    font: { family: "'Bungee'", query: 'Bungee' },
    layout: 'paths',
    verbs: { complete: { en: 'Ready', fr: 'Prêt', de: 'Bereit' }, reopen: { en: 'Not ready yet', fr: 'Pas encore prêt', de: 'Noch nicht bereit' } },
  },
};

export function editorialFor(operation: MissionOperation): OperationEditorial | undefined {
  return operationEditorial[operation.id];
}

const loadedFonts = new Set<string>();

/** Loads one display family per operation page; the page falls back to Manrope offline. */
/**
 * Display fonts are requested as a subset (`&text=`): only the glyphs English, French and
 * German text can use (letters with their accents, digits, punctuation, typographic spaces).
 * Titles, step names and headings set in the display font stay complete in every language,
 * for a fraction of the full Latin download.
 */
export const DISPLAY_GLYPHS = [
  ' \u00a0\u202f',
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
  'ÀÂÄÆÇÉÈÊËÎÏÔÖŒÙÛÜŸàâäæçéèêëîïôöœùûüÿß',
  '.,;:!?\'’‘"“”„«»()[]/\\&+-–—_·…%#*@=×→←↑↓°§$€£<>|~^',
].join('');

export function loadOperationFont(editorial: OperationEditorial | undefined) {
  if (!editorial || typeof document === 'undefined' || loadedFonts.has(editorial.font.query)) return;
  loadedFonts.add(editorial.font.query);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${editorial.font.query}&display=swap&text=${encodeURIComponent(DISPLAY_GLYPHS)}`;
  link.dataset.operationFont = editorial.font.query;
  document.head.appendChild(link);
}
