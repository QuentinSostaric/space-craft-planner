import { catalog } from './catalog';
import { placeKey, resourceArea } from './starMap';
import type { OverlayContext } from './types';

type Lang = OverlayContext['lang'];
export type ResourceZone = { key: string; name: string; resources: string[] };

const compare = {
  en: new Intl.Collator('en').compare,
  fr: new Intl.Collator('fr').compare,
  de: new Intl.Collator('de').compare,
};

export function resourceZone(id: string, lang: Lang): ResourceZone | null {
  const start = placeKey(id);
  if (!start) return null;
  const key = resourceArea(start);
  const place = catalog.places[key];
  const labels = Object.keys(place.resources)
    .map(id => catalog.resources[id]?.[lang] || catalog.resources[id]?.en || id);
  const resources = [...new Set(labels)].sort(compare[lang]);
  return { key, name: place.name, resources };
}

function tokens(text: string): string[] {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/\s[\p{Pd}−]\s/gu, ' / ').replace(/[\p{Pd}−]/gu, ' ')
    .replace(/[’‘]/g, "'").match(/[\p{L}\p{N}_]+|[^\s]/gu) ?? [];
}

// The same label can occur on hundreds of markers. Keep collisions explicit
// and index once instead of scanning the entire StarMap on every frame.
const names = new Map<string, string | null>();
const maxWords = new Map<string, number>();
for (const [key, place] of Object.entries(catalog.places)) {
  // Generated mission markers can share a generic label with a record that
  // happens to have one fixed parent (e.g. "Distress Beacon" at MIC L1).
  if (key.startsWith('mission_qt_')) continue;
  if (!place.parent && !key.endsWith('star') && !key.endsWith('solarsystem') && !key.startsWith('jumppoint_')) continue;
  const words = tokens(place.name);
  const name = words.join(' ');
  // A number of abandoned sites have ordinary verb or noun labels, e.g.
  // "Fetch". Never infer a destination from those words alone.
  if (!name || /^(green|fetch|hospice|consumption|elsewhere|buckets|rappel|admin center|asteroid base)$/.test(name)) continue;
  names.set(name, names.has(name) ? null : key);
  maxWords.set(words[0], Math.max(words.length, maxWords.get(words[0]) ?? 0));
}

// Require a spatial cue or a self-contained label. "Hurston Dynamics" and
// "microTech data" are not references to a planet. Longest labels win, so
// "ArcCorp Mining Area 141" is resolved as a Daymar POI in its own right.
const before = new Set((
  'to at in on near around from over outside inside above by toward towards pickup collect retrieve deliver reach visit defend patrol secure investigate ' +
  'a au aux vers sur dans de du depuis pres rejoignez rejoindre atteindre visitez allez ' +
  'nach zu zum zur bei auf aus von im am uber besuche erreiche ' +
  'and or then et ou puis und oder dann : ( [ , / & @'
).split(' '));
const after = new Set((
  'to at in on near from for and or then against with ' +
  'a au vers sur dans de du pour et ou puis ' +
  'nach zu bei auf von fur und oder dann landen ' +
  '. , : ; ! ? … ( ) [ ] / &'
).split(' '));

function explicitPlace(key: string | null, previous?: string, next?: string) {
  if ((previous && !before.has(previous)) || (next && !after.has(next))) return false;
  // These names also denote companies. Goods "from ArcCorp" alone don't
  // establish a location. A paired from/to route still has two endpoints.
  if (key && /^stanton[1-4]$/.test(key) && previous && /^(from|by|de|du|von)$/.test(previous)) {
    return !!next && /^(to|a|vers|nach|zu)$/.test(next);
  }
  return true;
}

function objectiveZone(text: string, lang: Lang) {
  const words = tokens(text);
  let zone: string | null = null;
  let lastEnd = 0;
  const stops: Array<{ key: string; name: string; role: 'pickup' | 'delivery' | 'objective' }> = [];
  for (let start = 0; start < words.length; start++) {
    const limit = Math.min(words.length, start + (maxWords.get(words[start]) ?? 0));
    for (let end = limit; end > start; end--) {
      const key = names.get(words.slice(start, end).join(' '));
      if (key === undefined) continue;
      const explicit = explicitPlace(key, words[start - 1], words[end]);
      const cue = words.slice(Math.max(start - 8, lastEnd), start).join(' ');
      start = end - 1;
      if (!explicit) break;
      if (!key) return { objective: null, ambiguous: true };
      // Keep the actual stop distinct from its parent mining region.
      if (catalog.places[key].level || /(?:^| )(?:pickup|deliver|delivery|livrez|livrer|collect|retrieve|recuperer|recuperez|abholen|liefern)(?: |$)/.test(cue)) {
        const pickup = /(?:^| )(?:from|depuis|von|abholen|recuperez|recuperer|collect|retrieve|pick up|pickup)(?: |$)/;
        const delivery = /(?:^| )(?:deliver|delivery|drop off|livrer|livrez|livraison|liefern|abliefern)(?: |$)/;
        lastEnd = end;
        const previous = stops[stops.length - 1];
        if (previous && /(?:^| )(?:or|ou|oder)(?: |$)/.test(cue)) return { objective: null, ambiguous: true };
        const role = previous?.role === 'pickup' && /(?:^| )(to|vers|a|nach|zu)$/.test(cue)
          ? 'delivery' : pickup.test(cue) ? 'pickup' : delivery.test(cue) ? 'delivery' : 'objective';
        if (!stops.some(stop => stop.key === key)) stops.push({ key, name: catalog.places[key].name, role });
      }
      const candidate = resourceArea(key);
      if (zone && zone !== candidate) return { objective: null, ambiguous: true };
      zone = candidate;
      break;
    }
  }
  return { stops, objective: zone ? resourceZone(zone, lang) : null, ambiguous: false };
}

// Neither the active route nor the player's position establishes a quest
// location. A verified contract area can only fill in a missing objective.
export function questPlaces(text: string, lang: Lang, contractArea?: string) {
  const { objective, ambiguous, stops = [] } = objectiveZone(text, lang);
  const fallback = !objective && !ambiguous && contractArea ? resourceZone(contractArea, lang) : null;
  const place = objective ?? fallback;
  return {
    stops,
    key: place?.key ?? null, name: place?.name ?? '', resources: place?.resources ?? [],
    ambiguous, fromContract: Boolean(fallback),
  };
}
