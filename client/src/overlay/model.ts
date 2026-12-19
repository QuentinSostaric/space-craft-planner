import { catalog, type OverlayCatalogContract } from './catalog';
import { questPlaces, resourceZone } from './questPlaces';
import type { OverlayContext, OverlayFrame, OverlayNeed } from './types';

// A title (even with a giver) can refer to contracts with different rewards.
// Only compare explicit IDs from the same channel and game build.
function findContract(value: string): OverlayCatalogContract | null {
  const raw = value.trim().toLowerCase();
  const id = raw.startsWith('{') && raw.endsWith('}') ? raw.slice(1, -1) : raw;
  return Object.hasOwn(catalog.contracts, id) ? catalog.contracts[id] : null;
}

function resourceId(name: string) {
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return id === 'aluminum' ? 'aluminium' : id;
}

export function materialLabel(name: string, lang: OverlayContext['lang']) {
  return catalog.resources[resourceId(name)]?.[lang] || name;
}

// Only a small subset of the Star Map has a resource table. Index it once
// instead of walking every mission site for every incoming frame.
const sources = new Map<string, { key: string; name: string; methods: string[] }[]>();
for (const [key, place] of Object.entries(catalog.places)) {
  for (const [id, methods] of Object.entries(place.resources)) {
    const entries = sources.get(id) ?? [];
    entries.push({ key, name: place.name, methods });
    sources.set(id, entries);
  }
}
// Stable catalog order for the editor, which has no live player position.
function placeOrder(key: string) {
  return (key.startsWith('stanton') ? 0 : 2) + Number(/_l\d$/.test(key));
}
for (const entries of sources.values()) {
  entries.sort((a, b) => placeOrder(a.key) - placeOrder(b.key) || a.key.localeCompare(b.key, 'en'));
}

export function materialSources(name: string) {
  return sources.get(resourceId(name)) ?? [];
}

function remaining(need: OverlayNeed) {
  return Number.isFinite(need.quantity) && need.quantity > 0;
}

// Prefer the current body, then the actual quantum target. A sibling body is
// only a possible source. The catalog supplies no distance or live deposits.
function suggestions(frame: OverlayFrame, lang: OverlayContext['lang'], needs: OverlayNeed[]) {
  const here = frame.locations.map(p => resourceZone(p.id, lang)).findLast(Boolean);
  const target = frame.destination && resourceZone(frame.destination.id, lang);
  const parentKey = here && catalog.places[here.key].parent;
  const system = here?.key.match(/^(stanton|pyro|nyx)/)?.[0];
  const choices = needs.filter(item => item.unit !== 'mixed').flatMap(item =>
    materialSources(item.name).map(source => {
      const { parent } = catalog.places[source.key];
      const priority = source.key === here?.key ? 0 : source.key === target?.key ? 1
        : parent && (parent === here?.key || parent === parentKey) ? 2
        : system && source.key.startsWith(system) ? 3 : 4;
      return { priority, source, resource: materialLabel(item.name, lang) };
    }));
  if (!choices.length) return null;
  choices.sort((a, b) => a.priority - b.priority);
  const first = choices[0];
  const covered = new Set(choices.filter(c => c.source.key === first.source.key).map(c => c.resource));
  const next = choices.find(c => !covered.has(c.resource));
  return { first, next };
}

function pinnedPlan(frame: OverlayFrame, context: OverlayContext, matchesBuild: boolean) {
  const pin = context.planner;
  if (!pin) return null;
  const verified = matchesBuild && frame.build === context.build;
  const needs = pin.needs.filter(remaining);
  const items = needs.map(need => ({
    ...need, id: resourceId(need.name), name: materialLabel(need.name, context.lang),
  }));
  const places = verified && pin.sources && needs.length ? suggestions(frame, context.lang, needs) : null;
  const title = pin.kind === 'resource' ? materialLabel(pin.title, context.lang) : pin.title;
  return { ...pin, title, items, places, verified };
}

function reputationFor(contract: OverlayCatalogContract, context: OverlayContext) {
  return contract.reputation.flatMap(({ trackId, gain, min }) => {
    const track = catalog.tracks[trackId];
    if (!track || (gain === null && min === null)) return [];
    const value = context.build === catalog.build.buildNumber ? context.reputation?.[trackId] : undefined;
    const ceiling = track.ceiling ?? Infinity;
    const current = typeof value === 'number' && Number.isFinite(value) && value <= ceiling ? value : null;
    // A requirement is not evidence of a current score, e.g. for shared contracts.
    const projected = current !== null && gain !== null
      ? Math.min(current + gain, ceiling)
      : null;
    const delta = current !== null && projected !== null ? projected - current : gain;
    return [{ trackId, ...track, gain, min, current, projected, delta }];
  });
}

/** Read-only view. No account updates, route changes or telemetry-derived network requests. */
export function resolveOverlay(frame: OverlayFrame, context: OverlayContext) {
  // The actual game must match the bundled snapshot exactly. The public
  // planner can lag behind a new LIVE patch. It never supplies contract data.
  const matchesBuild = frame.build === catalog.build.buildNumber && frame.channel === catalog.build.channel
    && frame.channel === context.channel && /^[0-9]{1,12}$/.test(context.build);
  const contract = matchesBuild && frame.contract ? findContract(frame.contract.id) : null;
  const pools = contract?.pools.flatMap(({ id, chance }) => {
    const names = catalog.pools[id];
    return names?.length ? [{ chance, names }] : [];
  }) ?? [];
  const planner = pinnedPlan(frame, context, matchesBuild);
  const plan = questPlaces(matchesBuild ? frame.contract?.objective ?? '' : '', context.lang, contract?.objectivePlace);
  const pinned = new Set(planner?.items.map(item => item.name));
  return {
    matchesBuild,
    contract,
    guide: contract?.guide ? catalog.guides[contract.guide] : null,
    reputation: contract ? reputationFor(contract, context) : [],
    pools,
    planner,
    plan: {
      ...plan,
      resources: plan.resources.filter(name => !pinned.has(name)),
      hasResources: plan.resources.length > 0,
    },
  };
}

export type OverlayView = ReturnType<typeof resolveOverlay>;
