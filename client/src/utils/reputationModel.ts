import type {
  MissionIntelligenceData,
  MissionIntelligenceMission,
  MissionIntelligenceRequirement,
  MissionIntelligenceTrack,
  MissionRouteInput,
} from '../types/missionIntelligence';
import type {
  AcquisitionGraphEntry,
  MissionContract,
  MissionRewardFactionGroup,
  MissionRewardsData,
  MissionReputationScope,
} from '../types';

/**
 * Reputation, organised by organisation. Two sources are merged:
 * - the published dataset (contracts, blueprint lists, live rank ladders), and
 * - the mission research snapshot (reputation gains, upper rank bounds, completion tags).
 * Every rule here is the one shown on the page; nothing is estimated silently.
 */

export type Legality = 'lawful' | 'unlawful' | 'other';

export interface ReputationRank {
  id: string;
  name: string;
  min: number;
}

export interface ReputationTrack {
  /** `${orgId}:${scopeGuid}`: stable across builds, used for the player's saved rank. */
  key: string;
  orgId: string;
  scopeGuid: string;
  name: string;
  /** Mission research track (`factionGuid:scopeGuid`), the only source of reputation gains. */
  intelTrackId: string | null;
  /** Ranks from zero upwards; a negative rank (Not Eligible) is kept apart. */
  ranks: ReputationRank[];
  belowZero: ReputationRank | null;
  initial: number;
  ceiling: number | null;
}

export interface ReputationOrganization {
  id: string;
  name: string;
  legality: Legality;
  logoUrl: string | null;
  groupId: string | null;
  groupName: string | null;
  factionGuid: string | null;
  tracks: ReputationTrack[];
  contractCount: number;
  missionCount: number;
}

export function normalizeName(value: string): string {
  return value.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function sameOrganization(left: string, right: string): boolean {
  const a = normalizeName(left);
  const b = normalizeName(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const [shorter, longer] = a.length < b.length ? [a, b] : [b, a];
  return shorter.length >= 5 && longer.startsWith(shorter);
}

export function slugify(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

// Used only when the game files give no faction type and contract legality is mixed or absent.
const LEGALITY_FALLBACK: Array<[string, Legality]> = [
  ['bountyhuntersguild', 'lawful'], ['ftlcourier', 'lawful'], ['highpointwilderness', 'lawful'], ['hockrowagency', 'lawful'],
  ['intersecdefense', 'lawful'], ['northrockservice', 'lawful'], ['redwind', 'lawful'], ['wildstarracing', 'lawful'],
  ['klescher', 'lawful'], ['cornerstone', 'lawful'], ['deadsaints', 'unlawful'], ['ruto', 'unlawful'],
  ['tecia', 'unlawful'], ['wallaceklim', 'unlawful'], ['clovusdarneely', 'unlawful'], ['tarpits', 'unlawful'],
];

function legalityFor(name: string, group: MissionRewardFactionGroup | null, rewards: MissionRewardsData | null): Legality {
  const type = group?.faction?.factionType?.toLowerCase();
  if (type === 'lawful') return 'lawful';
  if (type === 'unlawful') return 'unlawful';
  const flags = new Set((rewards?.missionPayouts?.missions ?? [])
    .filter((mission) => mission.giver && sameOrganization(mission.giver, name))
    .map((mission) => mission.lawful));
  if (flags.size === 1) return flags.has(true) ? 'lawful' : 'unlawful';
  const key = normalizeName(name);
  return LEGALITY_FALLBACK.find(([prefix]) => key.startsWith(prefix))?.[1] ?? 'other';
}

function isPlaceholderName(name: string | null | undefined): boolean {
  return !name || /placeholder|uninitiali[sz]ed/i.test(name);
}

function humanizeScope(name: string): string {
  const base = name.includes('_') ? name.split('_')[0] : name;
  return base.replace(/([a-z])([A-Z])/g, '$1 $2');
}

function ranksFrom(standings: Array<{ id: string; name: string | null; min: number | null }>): { ranks: ReputationRank[]; belowZero: ReputationRank | null } | null {
  if (!standings.length || standings.some((standing) => isPlaceholderName(standing.name))) return null;
  const usable = standings
    .filter((standing): standing is { id: string; name: string; min: number } => typeof standing.min === 'number' && Number.isFinite(standing.min))
    .sort((a, b) => a.min - b.min);
  const ranks = usable.filter((standing) => standing.min >= 0).map(({ id, name, min }) => ({ id, name, min }));
  const negative = usable.filter((standing) => standing.min < 0);
  const belowZero = negative.length ? { id: negative[negative.length - 1].id, name: negative[negative.length - 1].name, min: negative[negative.length - 1].min } : null;
  return ranks.length ? { ranks, belowZero } : null;
}

function datasetRanks(scope: MissionReputationScope) {
  return ranksFrom((scope.standings ?? []).map((standing, index) => ({
    id: standing.guid ?? standing.key ?? `${scope.guid}-${index}`,
    name: standing.displayName,
    min: standing.minReputation,
  })));
}

function intelRanks(track: MissionIntelligenceTrack) {
  return ranksFrom(track.standings.map((standing) => ({ id: standing.id, name: standing.name, min: standing.minReputation })));
}

export function isReleased(mission: MissionIntelligenceMission): boolean {
  return !mission.notForRelease && !mission.workInProgress;
}

/** Builds the organisation list; organisations without a ranked track or any mission are left out. */
export function buildOrganizations(intel: MissionIntelligenceData | null, rewards: MissionRewardsData | null): ReputationOrganization[] {
  const groups = rewards?.factionGroups ?? [];
  const intelByFaction = new Map<string, MissionIntelligenceTrack[]>();
  for (const track of intel?.tracks ?? []) {
    const list = intelByFaction.get(track.factionGuid) ?? [];
    list.push(track);
    intelByFaction.set(track.factionGuid, list);
  }
  const missionsByTrack = new Map<string, number>();
  for (const mission of intel?.missions ?? []) {
    if (!isReleased(mission)) continue;
    const ids = new Set([...mission.reputationRewards.map((reward) => reward.trackId), ...mission.requirements.map((requirement) => requirement.trackId)]);
    for (const id of ids) missionsByTrack.set(id, (missionsByTrack.get(id) ?? 0) + 1);
  }

  const drafts: Array<{ name: string; group: MissionRewardFactionGroup | null; intelTracks: MissionIntelligenceTrack[]; factionGuid: string | null }> = [];
  for (const [factionGuid, tracks] of intelByFaction) {
    const name = tracks[0].factionName;
    drafts.push({ name, group: groups.find((group) => sameOrganization(group.contractorDisplayName, name)) ?? null, intelTracks: tracks, factionGuid });
  }
  for (const group of groups) {
    if (drafts.some((draft) => draft.group === group)) continue;
    drafts.push({ name: group.contractorDisplayName, group, intelTracks: [], factionGuid: null });
  }

  const organizations: ReputationOrganization[] = [];
  for (const draft of drafts) {
    const id = draft.group?.id ?? slugify(draft.name);
    const name = draft.group?.employer?.displayName ?? draft.group?.contractorDisplayName ?? draft.name;
    const tracks: ReputationTrack[] = [];
    const scopes = draft.group?.reputationScopes ?? [];
    for (const intelTrack of draft.intelTracks) {
      const scope = scopes.find((candidate) => candidate.guid === intelTrack.scopeGuid);
      const ladder = (scope && datasetRanks(scope)) ?? intelRanks(intelTrack);
      if (!ladder) continue;
      tracks.push({
        key: `${id}:${intelTrack.scopeGuid}`, orgId: id, scopeGuid: intelTrack.scopeGuid,
        name: scope?.displayName ?? humanizeScope(intelTrack.scopeName), intelTrackId: intelTrack.id,
        ranks: ladder.ranks, belowZero: ladder.belowZero,
        initial: intelTrack.initialReputation ?? scope?.initialReputation ?? 0,
        ceiling: intelTrack.reputationCeiling ?? scope?.reputationCeiling ?? null,
      });
    }
    for (const scope of scopes) {
      if (!scope.guid || tracks.some((track) => track.scopeGuid === scope.guid)) continue;
      const ladder = datasetRanks(scope);
      if (!ladder) continue;
      tracks.push({
        key: `${id}:${scope.guid}`, orgId: id, scopeGuid: scope.guid,
        name: scope.displayName ?? humanizeScope(scope.scopeName ?? ''), intelTrackId: null,
        ranks: ladder.ranks, belowZero: ladder.belowZero,
        initial: scope.initialReputation ?? 0, ceiling: scope.reputationCeiling ?? null,
      });
    }
    const missionCount = tracks.reduce((sum, track) => sum + (track.intelTrackId ? missionsByTrack.get(track.intelTrackId) ?? 0 : 0), 0);
    const contractCount = draft.group?.contractCount ?? 0;
    if (!tracks.length || (missionCount === 0 && contractCount === 0)) continue;
    // Standing first, then by size of ladder: the general track is the one players mean by "rank".
    tracks.sort((a, b) => Number(b.name === 'Standing') - Number(a.name === 'Standing'));
    organizations.push({
      id, name, legality: legalityFor(name, draft.group, rewards),
      logoUrl: draft.group?.employer?.logo?.imageUrl ?? draft.group?.employer?.icon?.imageUrl ?? null,
      groupId: draft.group?.id ?? null, groupName: draft.group?.contractorDisplayName ?? null,
      factionGuid: draft.factionGuid, tracks, contractCount, missionCount,
    });
  }
  return organizations.sort((a, b) => a.name.localeCompare(b.name));
}

export function rankIndexFor(track: ReputationTrack, value: number): number {
  let index = -1;
  for (let i = 0; i < track.ranks.length; i += 1) if (value >= track.ranks[i].min) index = i;
  return index;
}

export function rankNameFor(track: ReputationTrack, value: number): string {
  const index = rankIndexFor(track, value);
  return index >= 0 ? track.ranks[index].name : track.belowZero?.name ?? track.ranks[0].name;
}

/** Share of the way from the current rank to the next one, 1 at the top rank. */
export function progressToNext(track: ReputationTrack, value: number): number {
  const index = rankIndexFor(track, value);
  if (index < 0) return 0;
  const next = track.ranks[index + 1];
  if (!next) return 1;
  const span = next.min - track.ranks[index].min;
  return span > 0 ? Math.min(1, Math.max(0, (value - track.ranks[index].min) / span)) : 1;
}

function insideRequirement(requirement: MissionIntelligenceRequirement, value: number): boolean {
  const inside = (requirement.minReputation === null || value >= requirement.minReputation)
    && (requirement.maxReputationExclusive === null || value < requirement.maxReputationExclusive);
  return requirement.exclude ? !inside : inside;
}

/** A mission is offered at a value when every requirement on that track holds (other tracks are reported apart). */
export function offeredAt(mission: MissionIntelligenceMission, trackId: string, value: number): boolean {
  return mission.requirements.filter((requirement) => requirement.trackId === trackId).every((requirement) => insideRequirement(requirement, value));
}

export function minimumOn(mission: MissionIntelligenceMission, trackId: string): number | null {
  const mins = mission.requirements
    .filter((requirement) => requirement.trackId === trackId && !requirement.exclude && requirement.minReputation !== null)
    .map((requirement) => requirement.minReputation as number);
  return mins.length ? Math.max(...mins) : null;
}

export function successGain(mission: MissionIntelligenceMission, trackId: string): number | null {
  const rewards = mission.reputationRewards.filter((reward) => reward.trackId === trackId);
  if (!rewards.length || rewards.some((reward) => typeof reward.success !== 'number')) return null;
  return rewards.reduce((sum, reward) => sum + (reward.success ?? 0), 0);
}

export interface RankBlueprint {
  id: string;
  name: string;
  chance: number | null;
}

export interface RankMission {
  key: string;
  title: string;
  /** Identical offers (same title and gain) are grouped. */
  count: number;
  gain: number | null;
  blueprints: RankBlueprint[];
  contractSlug: { debugName: string; employer: string } | null;
  afterTitles: string[];
  unknownPrerequisites: number;
  onceOnly: boolean;
  specificLocation: boolean;
  otherTracks: string[];
  min: number | null;
}

export interface RankContents {
  rankIndex: number;
  offered: RankMission[];
  added: RankMission[];
  removed: RankMission[];
  blueprints: RankBlueprint[];
  newBlueprints: RankBlueprint[];
}

interface TrackEntry {
  key: string;
  title: string;
  gain: number | null;
  offered: (value: number) => boolean;
  min: number | null;
  blueprints: RankBlueprint[];
  contract: MissionContract | null;
  mission: MissionIntelligenceMission | null;
}

function contractTitle(contract: MissionContract): string {
  const title = contract.title?.displayText ?? contract.title?.renderedText ?? contract.title?.template ?? contract.contractDebugName ?? '';
  return title.replace(/<([^>]+)>/g, '…').replace(/~mission\([^)]*\)/g, '…');
}

function contractBlueprints(contract: MissionContract | null): RankBlueprint[] {
  return (contract?.rewardedBlueprints ?? []).map((blueprint) => ({
    id: blueprint.id, name: blueprint.name, chance: blueprint.chance ?? contract?.blueprintDropChance ?? null,
  }));
}

export interface TrackSources {
  intel: MissionIntelligenceData | null;
  contracts: MissionContract[];
  organization: ReputationOrganization;
}

/** Every offer that belongs to one track: research missions, enriched with the contract of the same debug name. */
export function trackEntries(track: ReputationTrack, sources: TrackSources): TrackEntry[] {
  const byDebugName = new Map(sources.contracts.filter((contract) => contract.contractDebugName).map((contract) => [contract.contractDebugName as string, contract]));
  const used = new Set<MissionContract>();
  const entries: TrackEntry[] = [];
  const trackId = track.intelTrackId;
  if (trackId) {
    for (const mission of sources.intel?.missions ?? []) {
      if (!isReleased(mission)) continue;
      const touches = mission.requirements.some((requirement) => requirement.trackId === trackId)
        || mission.reputationRewards.some((reward) => reward.trackId === trackId);
      if (!touches) continue;
      const contract = byDebugName.get(mission.debugName) ?? null;
      if (contract) used.add(contract);
      entries.push({
        key: mission.id, title: mission.title, gain: successGain(mission, trackId),
        offered: (value) => offeredAt(mission, trackId, value), min: minimumOn(mission, trackId),
        blueprints: contractBlueprints(contract), contract, mission,
      });
    }
  }
  const primary = sources.organization.tracks[0]?.key === track.key;
  // A contract already described by a research mission belongs to that mission's tracks only.
  const researched = new Set((sources.intel?.missions ?? []).filter(isReleased).map((mission) => mission.debugName));
  for (const contract of sources.contracts) {
    if (used.has(contract)) continue;
    if (contract.contractDebugName && researched.has(contract.contractDebugName)) continue;
    const requirement = contract.minimumRequiredStandings.find((standing) => standing.scopeGuid === track.scopeGuid);
    const ownsIt = requirement || (primary && !contract.minimumRequiredStandings.some((standing) => sources.organization.tracks.some((other) => other.scopeGuid === standing.scopeGuid)));
    if (!ownsIt) continue;
    const min = requirement?.minReputation ?? null;
    entries.push({
      key: `contract:${contract.contractDebugName ?? contract.contractFile}`, title: contractTitle(contract), gain: null,
      offered: (value) => min === null || value >= min, min, blueprints: contractBlueprints(contract), contract, mission: null,
    });
  }
  return entries;
}

function rankMissionIndex(intel: MissionIntelligenceData | null) {
  const trackNames = new Map<string, string>();
  for (const track of intel?.tracks ?? []) {
    trackNames.set(track.id, `${track.factionName} · ${humanizeScope(track.scopeName)}`);
  }
  const producers = new Map<string, Set<string>>();
  for (const mission of intel?.missions ?? []) {
    if (!isReleased(mission)) continue;
    for (const tag of mission.completionTags) {
      const titles = producers.get(tag) ?? new Set<string>();
      titles.add(mission.title);
      producers.set(tag, titles);
    }
  }
  return { producers, trackNames };
}

function toRankMissions(
  entries: TrackEntry[],
  track: ReputationTrack,
  organization: ReputationOrganization,
  { producers, trackNames }: ReturnType<typeof rankMissionIndex>,
): RankMission[] {
  const grouped = new Map<string, RankMission>();
  for (const entry of entries) {
    const groupKey = `${entry.title}::${entry.gain ?? 'unknown'}::${entry.blueprints.map((blueprint) => blueprint.id).sort().join(',')}`;
    const existing = grouped.get(groupKey);
    if (existing) { existing.count += 1; continue; }
    const mission = entry.mission;
    const afterTitles = new Set<string>();
    let unknownPrerequisites = 0;
    for (const tag of mission?.requiredCompletionTags ?? []) {
      const titles = producers.get(tag);
      if (!titles) {
        unknownPrerequisites += 1;
        continue;
      }
      for (const title of titles) afterTitles.add(title);
    }
    const specificLocation = Boolean(mission?.prerequisites.some((prerequisite) => /locationAvailable/.test(prerequisite.summary)))
      || entry.contract?.availability.derivedScale === 'specific-location';
    const otherTracks = [...new Set((mission?.requirements ?? [])
      .filter((requirement) => requirement.trackId !== track.intelTrackId)
      .map((requirement) => trackNames.get(requirement.trackId) ?? requirement.trackId))];
    grouped.set(groupKey, {
      key: entry.key, title: entry.title, count: 1, gain: entry.gain, blueprints: entry.blueprints,
      contractSlug: entry.contract?.contractDebugName ? { debugName: entry.contract.contractDebugName, employer: organization.groupName ?? organization.name } : null,
      afterTitles: [...afterTitles], unknownPrerequisites, onceOnly: Boolean(mission?.onceOnly), specificLocation, otherTracks, min: entry.min,
    });
  }
  return [...grouped.values()].sort((a, b) => (b.gain ?? -1) - (a.gain ?? -1) || a.title.localeCompare(b.title));
}

function blueprintsOf(entries: TrackEntry[]): RankBlueprint[] {
  const byId = new Map<string, RankBlueprint>();
  for (const entry of entries) for (const blueprint of entry.blueprints) {
    const existing = byId.get(blueprint.id);
    if (!existing || (blueprint.chance ?? 0) > (existing.chance ?? 0)) byId.set(blueprint.id, blueprint);
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Offers at one rank, judged at the rank threshold. "Added" were not offered at the rank below;
 * "removed" were offered below and are no longer offered here (upper bounds).
 */
export function rankContents(track: ReputationTrack, rankIndex: number, sources: TrackSources, entries = trackEntries(track, sources)): RankContents {
  const index = rankMissionIndex(sources.intel);
  const at = track.ranks[rankIndex].min;
  const before = rankIndex > 0 ? track.ranks[rankIndex - 1].min : null;
  const offered = entries.filter((entry) => entry.offered(at));
  const previous = before === null ? [] : entries.filter((entry) => entry.offered(before));
  const previousKeys = new Set(previous.map((entry) => entry.key));
  const offeredKeys = new Set(offered.map((entry) => entry.key));
  const added = offered.filter((entry) => !previousKeys.has(entry.key));
  const removed = previous.filter((entry) => !offeredKeys.has(entry.key));
  const blueprints = blueprintsOf(offered);
  const previousBlueprintIds = new Set(blueprintsOf(previous).map((blueprint) => blueprint.id));
  return {
    rankIndex,
    offered: toRankMissions(offered, track, sources.organization, index),
    added: toRankMissions(added, track, sources.organization, index),
    removed: toRankMissions(removed, track, sources.organization, index),
    blueprints,
    newBlueprints: blueprints.filter((blueprint) => !previousBlueprintIds.has(blueprint.id)),
  };
}

function matchesOrganization(name: string | null | undefined, organization: ReputationOrganization): boolean {
  return Boolean(name) && (sameOrganization(name as string, organization.name) || Boolean(organization.groupName && sameOrganization(name as string, organization.groupName)));
}

/**
 * Standings at which an organisation's contracts give a blueprint: null when it gives none,
 * an empty list when a contract gives it without any rank requirement.
 */
export function blueprintStandings(entry: AcquisitionGraphEntry, organization: ReputationOrganization): Array<{ scopeGuid: string | null; min: number | null }> | null {
  const factions = (entry.factions ?? []).filter((faction) => matchesOrganization(faction.contractorDisplayName, organization) || matchesOrganization(faction.faction?.displayName, organization));
  if (factions.length) return factions.flatMap((faction) => faction.standings.map((standing) => ({ scopeGuid: standing.scopeGuid ?? null, min: standing.minReputation })));
  const standings = entry.standings.filter((standing) => matchesOrganization(standing.factionName, organization));
  return standings.length ? standings.map((standing) => ({ scopeGuid: standing.scopeGuid ?? null, min: standing.minReputation })) : null;
}

/**
 * Light figures for the overview, from the acquisition graph (no contract download):
 * every blueprint an organisation's contracts can give, and those within reach of the known ranks.
 */
export function organizationBlueprintTotals(organization: ReputationOrganization, graph: AcquisitionGraphEntry[], valueOf: (track: ReputationTrack) => number | null): { total: number; accessible: number | null } {
  const known = organization.tracks.filter((track) => valueOf(track) !== null);
  let total = 0;
  let accessible = 0;
  for (const entry of graph) {
    const standings = blueprintStandings(entry, organization);
    if (!standings) continue;
    total += 1;
    const reachable = known.length > 0 && (standings.length === 0 || standings.some((standing) => {
      const track = known.find((candidate) => candidate.scopeGuid === standing.scopeGuid);
      const value = track ? valueOf(track) : null;
      return value !== null && (standing.min === null || standing.min <= value);
    }));
    if (reachable) accessible += 1;
  }
  return { total, accessible: known.length ? accessible : null };
}

export interface ReputationSearchHit {
  key: string;
  name: string;
  organization: ReputationOrganization;
  track: ReputationTrack;
  min: number;
}

/** One search for the overview: organisations by name, and where a mission or blueprint is first offered. */
export function searchReputation(query: string, organizations: ReputationOrganization[], intel: MissionIntelligenceData | null, graph: AcquisitionGraphEntry[], limit = 6) {
  const needle = normalizeName(query);
  const organizationIds = new Set<string>();
  const blueprints: ReputationSearchHit[] = [];
  const missions: ReputationSearchHit[] = [];
  if (needle.length < 2) return { organizationIds, blueprints, missions };
  const tracksById = new Map<string, { organization: ReputationOrganization; track: ReputationTrack }>();
  for (const organization of organizations) {
    if (normalizeName(organization.name).includes(needle)) organizationIds.add(organization.id);
    for (const track of organization.tracks) {
      if (track.intelTrackId && !tracksById.has(track.intelTrackId)) {
        tracksById.set(track.intelTrackId, { organization, track });
      }
    }
  }
  for (const entry of graph) {
    if (!normalizeName(entry.blueprint.name).includes(needle)) continue;
    let best: ReputationSearchHit | null = null;
    for (const organization of organizations) {
      const standings = blueprintStandings(entry, organization);
      if (!standings) continue;
      const options = standings.length ? standings : [{ scopeGuid: organization.tracks[0].scopeGuid, min: null }];
      for (const standing of options) {
        const track = organization.tracks.find((candidate) => candidate.scopeGuid === standing.scopeGuid);
        if (!track) continue;
        const min = standing.min ?? track.ranks[0].min;
        if (!best || min < best.min) best = { key: `${entry.blueprint.id}:${organization.id}`, name: entry.blueprint.name, organization, track, min };
      }
    }
    if (best) {
      organizationIds.add(best.organization.id);
      if (blueprints.length < limit) blueprints.push(best);
    }
  }
  const seen = new Set<string>();
  for (const mission of intel?.missions ?? []) {
    if (!isReleased(mission) || seen.has(mission.title) || !normalizeName(mission.title).includes(needle)) continue;
    const trackId = mission.requirements[0]?.trackId ?? mission.reputationRewards[0]?.trackId;
    if (!trackId) continue;
    const match = tracksById.get(trackId);
    if (!match) continue;
    const { organization, track } = match;
    seen.add(mission.title);
    organizationIds.add(organization.id);
    if (missions.length < limit) missions.push({ key: mission.id, name: mission.title, organization, track, min: minimumOn(mission, trackId) ?? track.ranks[0].min });
  }
  return { organizationIds, blueprints, missions };
}

export function offeredMissionCount(track: ReputationTrack, intel: MissionIntelligenceData | null, value: number): number {
  const trackId = track.intelTrackId;
  if (!trackId) return 0;
  const titles = new Set<string>();
  for (const mission of intel?.missions ?? []) {
    if (!isReleased(mission)) continue;
    const touches = mission.requirements.some((requirement) => requirement.trackId === trackId) || mission.reputationRewards.some((reward) => reward.trackId === trackId);
    if (touches && offeredAt(mission, trackId, value)) titles.add(mission.title);
  }
  return titles.size;
}

/**
 * Route input for the next rank. Completion tags produced inside the same track (an employer's
 * introduction chain) are treated as done and reported; anything else stays a planner blocker.
 */
export function routeInputFor(track: ReputationTrack, intel: MissionIntelligenceData, current: number, target: number): { input: MissionRouteInput; assumedTitles: string[] } | null {
  const trackId = track.intelTrackId;
  if (!trackId) return null;
  const missions = intel.missions.filter((mission) => isReleased(mission)
    && (mission.requirements.some((requirement) => requirement.trackId === trackId) || mission.reputationRewards.some((reward) => reward.trackId === trackId)));
  const internalTags = new Map<string, string>();
  for (const mission of missions) for (const tag of mission.completionTags) internalTags.set(tag, mission.title);
  const assumed = new Set<string>();
  const prepared = missions.map((mission) => {
    const kept = mission.requiredCompletionTags.filter((tag) => !internalTags.has(tag));
    for (const tag of mission.requiredCompletionTags) if (internalTags.has(tag)) assumed.add(internalTags.get(tag) as string);
    return kept.length === mission.requiredCompletionTags.length ? mission : { ...mission, requiredCompletionTags: kept };
  });
  return {
    input: { missions: prepared, trackId, currentReputation: current, targetReputation: target, reputationCeiling: track.ceiling, mode: 'count' },
    assumedTitles: [...assumed],
  };
}
