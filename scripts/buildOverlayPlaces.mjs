// Build-time only. Resolve offer eligibility and objective locations independently.
// Neither proves that an offer is live for a particular player.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

async function* recordsOfType(records, directory, type, xml) {
  const files = await readdir(resolve(records, directory), { recursive: true });
  for (const file of files.map(file => file.replaceAll('\\', '/')).sort()) {
    if (!file.endsWith('.xml')) continue;
    const record = await xml(directory + '/' + file);
    if (record.getAttribute('__type') === type) yield record;
  }
}

// Only exact, positive, static geographic conditions are understood. A location
// supplied by a generated property, a negation or an unknown form fails closed.
function conditions(container, localities) {
  const rules = [];
  const roots = [container, ...Array.from(container.children).filter(node =>
    ['defaultAvailability', 'availability', 'availabilityOverrides'].includes(node.tagName))];
  for (const root of roots) {
    for (const list of root.children) {
      if (!['prerequisites', 'additionalPrerequisites'].includes(list.tagName)) continue;
      for (const node of list.children) {
        if (!/Location|Locality/.test(node.tagName)) continue;
        if (node.attributes.length !== 1 || node.childElementCount) return null;
        const id = node.getAttribute('locationAvailable');
        const members = localities.get(node.getAttribute('localityAvailable'));
        if (node.tagName === 'ContractPrerequisite_Location' && id) {
          rules.push({ direct: true, ids: new Set([id]) });
        } else if (node.tagName === 'ContractPrerequisite_Locality' && members?.size) {
          rules.push({ direct: false, ids: members });
        } else return null;
      }
    }
  }
  return rules;
}

function ancestry(map, id) {
  const chain = new Set();
  while (map.has(id) && !chain.has(id)) {
    chain.add(id);
    id = map.get(id).parent;
  }
  return [...chain];
}

function addOffers(handler, contract, map, localities) {
  const common = conditions(handler, localities);
  if (!common) return;
  const id = contract.getAttribute('id');
  // A sub-contract has its own additional prerequisites, e.g. the same order
  // repeated in Stanton 1, 2, 3 and 4. Never combine these alternatives.
  for (const variant of [contract, ...contract.querySelectorAll('subContracts > SubContract')]) {
    if (variant !== contract && variant.querySelector('stringParamOverrides > [param="Title"]')) continue;
    const specific = conditions(variant, localities);
    if (!specific || (variant !== contract && !specific.length)) continue;
    const rules = [...common, ...specific];
    // Only candidates named by a rule or explicitly in availableLocations.
    // The parent chain can narrow intersections, never populate child POIs.
    const candidates = new Set(rules.flatMap(rule => [...rule.ids]));
    for (const candidate of candidates) {
      const place = map.get(candidate);
      if (!place?.name) continue;
      const chain = ancestry(map, candidate);
      if (!rules.every(rule => chain.some(key => rule.ids.has(key)))) continue;
      place.offers.add(id);
      if (rules.some(rule => rule.direct && rule.ids.has(candidate))) place.directOffers.add(id);
    }
  }
}

async function addProviders(places, placeIds, materials, resources, xml) {
  for (const source of materials.providers) {
    let keys;
    if (source.starmapPath && source.labelConfidence === 'localized-starmap-record') {
      const node = await xml(source.starmapPath);
      const key = placeIds[node.getAttribute('__ref')];
      assert.ok(key && source.id === 'hpp_' + key, `Ambiguous StarMap reference ${node.tagName}`);
      keys = [key];
    } else if (/^hpp_lagrange_[a-f]$/.test(source.id)) {
      // The exporter links each of these providers to explicit points via Object
      // Containers. Its "CRU-L1" is the "CRU L1" point, never a station in that area.
      keys = source.displayName.split(', ').map(label => {
        const matches = Object.keys(places).filter(key =>
          /^stanton[1-4]_l[1-5]$/.test(key) && places[key].name === label.replace('-', ' '));
        assert.equal(matches.length, 1, `Ambiguous Lagrange point ${label}`);
        return matches[0];
      });
    } else continue;
    const methods = Object.create(null);
    for (const { resourceId, sourceMethod } of source.craftResources) {
      const id = resourceId === 'aluminum' ? 'aluminium' : resourceId;
      if (!resources[id]) {
        const en = materials.resources[resourceId].displayName;
        resources[id] = { en, fr: en, de: en };
      }
      methods[id] ??= [];
      if (!methods[id].includes(sourceMethod)) methods[id].push(sourceMethod);
    }
    for (const key of keys) {
      assert.equal(Object.keys(places[key].resources).length, 0, `Duplicate material provider for ${key}`);
      places[key].resources = methods;
    }
  }
}

function references(node, selector) {
  return [...node.querySelectorAll(selector)].map(ref => ref.getAttribute('value'));
}

// A planetary hierarchy tag can also occur on a moon. Cross-check the full set
// of required / excluded tags against active mission location templates, and
// reject the result if any matching site has a different resource area.
async function objectiveAreas(records, xml, map, places) {
  const regions = new Map();
  for (const { key, tag } of map.values()) {
    if (!tag || !places[key] || !Object.keys(places[key].resources).length) continue;
    assert.ok(!regions.has(tag), 'Ambiguous resource area');
    regions.set(tag, { key, templates: [] });
  }
  for await (const node of recordsOfType(records, 'missiondata/pu_locations/templates', 'MissionLocationTemplate', xml)) {
    const data = node.querySelector('locationData[disabled="0"]');
    if (!data) continue;
    const tags = new Set(references(data, ':scope > generalTags > tags > Reference'));
    const areas = [...tags].filter(tag => regions.has(tag));
    for (const area of areas) regions.get(area).templates.push({ tags, unique: areas.length === 1 });
  }
  return regions;
}

function objectivePlace(handler, contract, regions) {
  if (contract.querySelector('subContracts')?.childElementCount) return;
  const properties = [
    ...handler.querySelectorAll(':scope > contractParams MissionProperty'),
    ...contract.querySelectorAll(':scope > paramOverrides MissionProperty'),
  ];
  let hasObjective = false;
  let key;
  for (const property of properties) {
    const value = property.querySelector('value')?.firstElementChild;
    if (!value?.tagName.includes('Location')) continue;
    if (value.tagName !== 'MissionPropertyValue_Location') return;
    const terms = value.querySelectorAll('matchConditions > DataSetMatchCondition_TagSearch > tagSearch > TagSearchTerm');
    if (terms.length !== 1 || terms[0].parentElement.parentElement.getAttribute('tagType') !== 'General') return;
    const required = references(terms[0], 'positiveTags > Reference');
    const excluded = references(terms[0], 'negativeTags > Reference');
    const areas = required.filter(tag => regions.has(tag));
    if (areas.length !== 1) return;
    const area = regions.get(areas[0]);
    if (key && key !== area.key) return;
    const sites = area.templates.filter(({ tags }) =>
      required.every(tag => tags.has(tag)) && excluded.every(tag => !tags.has(tag)));
    if (!sites.length || sites.some(site => !site.unique)) return;
    key = area.key;
    // Pickups and other locations may invalidate a result but cannot establish it.
    const variable = property.getAttribute('missionVariableName');
    if (/^(?:BP_)?(?:Mission|Dropoff)Location(?:_BP)?[0-9]*$/i.test(variable)) hasObjective = true;
  }
  return hasObjective ? key : undefined;
}

export async function buildPlaces({ records, xml, missions, contracts, materials, resources }) {
  const map = new Map();
  const tokens = new Map();
  for await (const node of recordsOfType(records, 'starmap', 'StarMapObject', xml)) {
    const id = node.getAttribute('__ref');
    const key = node.tagName.replace(/^StarMapObject\./, '').toLowerCase();
    const token = node.getAttribute('name')?.replace(/^@/, '');
    assert.ok(id && !map.has(id), 'Missing or duplicate StarMap GUID');
    const tag = node.getAttribute('locationHierarchyTag');
    map.set(id, { key, token, tag, parent: node.getAttribute('parent'), offers: new Set(), directOffers: new Set() });
    if (token) tokens.set(token, null);
  }
  const ini = await readFile(resolve(records, '../../../Localization/english/global.ini'), 'utf8');
  for (const line of ini.split(/\r?\n/)) {
    const [, token, text] = line.match(/^([^,=]+)(?:,[^=]*)?=(.+)$/) ?? [];
    if (tokens.has(token) && !text.startsWith('<=')) tokens.set(token, text.trim());
  }
  for (const place of map.values()) place.name = tokens.get(place.token);

  const places = Object.create(null);
  const placeIds = Object.create(null);
  for (const [id, { key, name, parent }] of map) {
    if (!name) continue;
    assert.ok(!places[key], 'Duplicate StarMap record name');
    placeIds[id.toLowerCase()] = key;
    places[key] = {
      name, parent: ancestry(map, parent).map(p => map.get(p)).find(p => p.name)?.key ?? null,
      resources: Object.create(null),
    };
  }
  await addProviders(places, placeIds, materials, resources, xml);
  const regions = await objectiveAreas(records, xml, map, places);

  const localities = new Map();
  for await (const node of recordsOfType(records, 'missiondata/pu_missionlocality', 'MissionLocality', xml)) {
    const members = references(node, 'availableLocations > Reference');
    localities.set(node.getAttribute('__ref'), new Set(members));
  }

  // Read only source files of released, visible contracts in this exact snapshot.
  const files = new Map();
  for (const { id, sourceFile } of missions) {
    if (!contracts[id]) continue;
    if (!files.has(sourceFile)) files.set(sourceFile, new Set());
    files.get(sourceFile).add(id);
  }
  for (const [file, ids] of files) {
    const root = await xml(file);
    for (const contract of root.querySelectorAll('generators > * > contracts > *')) {
      const id = contract.getAttribute('id');
      if (!ids.delete(id)) continue;
      const handler = contract.parentElement.parentElement;
      addOffers(handler, contract, map, localities);
      const objective = objectivePlace(handler, contract, regions);
      if (objective) contracts[id].objectivePlace = objective;
    }
    assert.equal(ids.size, 0, 'Unmatched mission in StarMap source');
  }

  for (const { key, name, offers, directOffers } of map.values()) {
    if (!name) continue;
    places[key].offers = [...offers].sort();
    places[key].directOffers = [...directOffers].sort();
  }
  return { places, placeIds };
}
