import snapshotText from '../../public/data/mission-intelligence-13468618.json?raw';
import { describe, expect, it } from 'vitest';
import type { MissionIntelligenceData, MissionIntelligenceMission } from '../types/missionIntelligence';
import type { MissionContract, MissionRewardsData } from '../types';
import { buildOrganizations, offeredAt, rankContents, rankIndexFor, routeInputFor, searchReputation, trackEntries } from './reputationModel';
import { buildTitleIndex, estimateTrack, resolveEvents, titlePattern } from './reputationEstimate';
import { planMissionRoute } from './missionRoutePlanner';

const FACTION = 'faction-a';
const SCOPE = 'scope-standing';
const TRACK = `${FACTION}:${SCOPE}`;

function mission(id: string, title: string, gain: number | null, min: number | null, max: number | null = null, extra: Partial<MissionIntelligenceMission> = {}): MissionIntelligenceMission {
  return {
    id, title, description: null, debugName: id, employer: 'Alpha Security', sourceFile: 'x.xml', templateFile: null, systems: ['Stanton'],
    reputationRewards: gain === null ? [] : [{ trackId: TRACK, success: gain, failure: -gain, abandon: 0, outcomeAmounts: [], evidence: [] }],
    requirements: min === null && max === null ? [] : [{ trackId: TRACK, minReputation: min, maxReputationExclusive: max, minStandingId: null, maxStandingId: null, exclude: false }],
    prerequisites: [], completionTags: [], requiredCompletionTags: [], excludedCompletionTags: [], onceOnly: false, cooldownSeconds: 0,
    generationRefresh: { respawnTime: 0, respawnTimeVariation: 0 }, notForRelease: false, workInProgress: false, plannerBlockers: [], evidence: [],
    ...extra,
  };
}

function intel(missions: MissionIntelligenceMission[]): MissionIntelligenceData {
  return {
    schemaVersion: 1, build: { label: 't', version: '4.10', buildNumber: '12519617', channel: 'live' }, summary: {},
    tracks: [{
      id: TRACK, factionGuid: FACTION, factionName: 'Alpha Security', scopeGuid: SCOPE, scopeName: 'Standing', initialReputation: 0, reputationCeiling: 5000,
      standings: [
        { id: 'not', name: 'Not Eligible', minReputation: -1000, gated: false },
        { id: 'r0', name: 'Neutral', minReputation: 0, gated: false },
        { id: 'r1', name: 'Jr. Contractor', minReputation: 800, gated: false },
        { id: 'r2', name: 'Contractor', minReputation: 2200, gated: false },
      ],
    }, {
      id: `${FACTION}:affinity`, factionGuid: FACTION, factionName: 'Alpha Security', scopeGuid: 'affinity', scopeName: 'Affinity', initialReputation: 0, reputationCeiling: 10000,
      standings: [{ id: 'p', name: '<= PLACEHOLDER =>', minReputation: 9500, gated: false }],
    }],
    missions,
  };
}

function rewards(contracts: Partial<MissionContract>[] = []): { data: MissionRewardsData; contracts: MissionContract[] } {
  const full = contracts.map((contract) => ({
    contractFile: 'c.xml', handlerDebugName: null, contractDebugName: null, contractType: null, contractorDisplayName: 'Alpha Security',
    faction: null, reputationScope: null, minimumRequiredStandings: [], availability: { derivedScale: 'system', localities: [], explicitLocations: [], hasHandlerAvailabilityRules: false },
    rewardedBlueprints: [], itemAwards: [], resourceObjectives: [], ...contract,
  }) as MissionContract);
  return {
    contracts: full,
    data: {
      summary: null, conclusions: null, blueprintAcquisitionGraph: [],
      factionGroups: [{ id: 'alpha-security', contractorDisplayName: 'Alpha Security', faction: { slug: 'Faction_Lawful_Alpha', displayName: 'Alpha', factionType: 'Lawful' }, reputationScopes: [], contractCount: full.length }],
    },
  };
}

describe('reputation organisations', () => {
  it('merges dataset groups with research tracks, keeps Not Eligible apart and drops placeholder scales', () => {
    const { data } = rewards();
    const [organization] = buildOrganizations(intel([mission('a', 'Patrol', 100, 0)]), data);
    expect(organization).toMatchObject({ id: 'alpha-security', legality: 'lawful', missionCount: 1 });
    expect(organization.tracks).toHaveLength(1);
    expect(organization.tracks[0].ranks.map((rank) => rank.name)).toEqual(['Neutral', 'Jr. Contractor', 'Contractor']);
    expect(organization.tracks[0].belowZero?.name).toBe('Not Eligible');
    expect(rankIndexFor(organization.tracks[0], 900)).toBe(1);
  });

  it('applies upper bounds: a mission can stop being offered at a higher rank', () => {
    const trainee = mission('trainee', 'Trainee haul', 50, 0, 800);
    expect(offeredAt(trainee, TRACK, 0)).toBe(true);
    expect(offeredAt(trainee, TRACK, 800)).toBe(false);
    const data = intel([trainee, mission('patrol', 'Patrol', 100, 800), mission('elite', 'Elite strike', 300, 2200)]);
    const [organization] = buildOrganizations(data, rewards().data);
    const track = organization.tracks[0];
    const sources = { intel: data, contracts: [], organization };
    const atJunior = rankContents(track, 1, sources);
    expect(atJunior.added.map((entry) => entry.title)).toEqual(['Patrol']);
    expect(atJunior.removed.map((entry) => entry.title)).toEqual(['Trainee haul']);
    expect(rankContents(track, 2, sources).offered.map((entry) => entry.title)).toEqual(['Elite strike', 'Patrol']);
  });

  it('marks blueprints new at a rank and links prerequisites to the missions that produce them', () => {
    const intro = mission('intro', 'Introduction', 100, 0, null, { completionTags: ['tag-intro', 'tag-first'] });
    const patrol = mission('patrol', 'Patrol', 150, 800, null, { requiredCompletionTags: ['tag-intro', 'tag-first', 'unknown'] });
    const data = intel([intro, patrol]);
    const { data: groups, contracts } = rewards([
      { contractDebugName: 'intro', rewardedBlueprints: [{ id: 'bp-a', name: 'Rifle A', category: null, manufacturer: null }] },
      { contractDebugName: 'patrol', rewardedBlueprints: [{ id: 'bp-a', name: 'Rifle A', category: null, manufacturer: null }, { id: 'bp-b', name: 'Helmet B', category: null, manufacturer: null, chance: 0.25 }] },
    ]);
    const [organization] = buildOrganizations(data, groups);
    const contents = rankContents(organization.tracks[0], 1, { intel: data, contracts, organization });
    expect(contents.newBlueprints).toEqual([{ id: 'bp-b', name: 'Helmet B', chance: 0.25 }]);
    expect(contents.added[0]).toMatchObject({ title: 'Patrol', afterTitles: ['Introduction'], unknownPrerequisites: 1, gain: 150 });
  });

  it('finds missions by requirement or reward and keeps the first visible result per title', () => {
    const data = intel([
      mission('hidden', 'Patrol', 20, 0, null, { notForRelease: true }),
      mission('required', 'Patrol', null, 800),
      mission('repeat', 'Patrol', 20, 0),
      mission('reward', 'Patrol again', 20, null),
    ]);
    const organizations = buildOrganizations(data, null);
    const result = searchReputation('Patrol', organizations, data, []);
    expect(result.missions.map(({ key, min }) => [key, min])).toEqual([['required', 800], ['reward', 0]]);
    expect(result.organizationIds).toEqual(new Set([organizations[0].id]));
  });

  it('plans the next rank by treating an employer introduction chain as done, and says so', () => {
    const intro = mission('intro', 'Introduction', 100, 0, null, { completionTags: ['tag-intro'], onceOnly: true });
    const patrol = mission('patrol', 'Patrol', 300, 0, null, { requiredCompletionTags: ['tag-intro'] });
    const data = intel([intro, patrol]);
    const [organization] = buildOrganizations(data, rewards().data);
    const prepared = routeInputFor(organization.tracks[0], data, 200, 800);
    expect(prepared?.assumedTitles).toEqual(['Introduction']);
    const route = planMissionRoute(prepared!.input);
    expect(route.status).toBe('optimal');
    expect(route.steps).toEqual([expect.objectContaining({ title: 'Patrol', count: 2 })]);
  });

  it('keeps dataset contracts that the research does not describe, by their minimum standing', () => {
    const data = intel([]);
    const { data: groups, contracts } = rewards([{ contractDebugName: 'extra', title: { displayText: 'Recover <Item> Crates' }, minimumRequiredStandings: [{ factionName: 'Alpha', scopeName: 'Standing', scopeGuid: SCOPE, standingName: 'Jr. Contractor', minReputation: 800 }] }]);
    groups.factionGroups[0].reputationScopes = [{ guid: SCOPE, scopeName: 'FactionReputation', displayName: 'Standing', standings: [
      { guid: 's0', displayName: 'Neutral', minReputation: 0 }, { guid: 's1', displayName: 'Jr. Contractor', minReputation: 800 },
    ] }];
    const [organization] = buildOrganizations(data, groups);
    const entries = trackEntries(organization.tracks[0], { intel: data, contracts, organization });
    expect(entries.map((entry) => [entry.title, entry.min])).toEqual([['Recover … Crates', 800]]);
  });
});

describe('reputation estimate from Game.log', () => {
  it('compiles title templates with placeholders and prefers the most literal one', () => {
    expect(titlePattern('Terrorist <TargetName> to be Neutralized')?.pattern.test('terrorist kel varo to be neutralized')).toBe(true);
    expect(titlePattern('… Hauler Needed for … Shipment')?.pattern.test('rookie hauler needed for direct iodine shipment')).toBe(true);
    const data = intel([mission('a', '… Hauler Needed for … Shipment', 10, 0), mission('b', '… Hauler Needed for Direct … Shipment', 40, 0)]);
    const organizations = buildOrganizations(data, null);
    const [resolved] = resolveEvents([{ at: '2026-12-05T10:00:00Z', kind: 'complete', title: 'Rookie Hauler Needed for Direct Iodine Shipment' }], buildTitleIndex(data, organizations));
    expect(resolved.status).toBe('matched');
    expect([...resolved.effects.values()][0].gain).toBe(40);
  });

  it('raises the value to the minimum of accepted contracts, adds gains, caps at the ceiling and skips ambiguous titles', () => {
    const other = { ...mission('x', 'Eliminate …', 999, 0), reputationRewards: [{ trackId: 'other:scope', success: 50, failure: 0, abandon: 0, outcomeAmounts: [], evidence: [] }] };
    const data = intel([mission('strike', 'Preemptive Strike On …', 200, 2200), mission('elim', 'Eliminate …', 300, 0), other]);
    data.tracks.push({ ...data.tracks[0], id: 'other:scope', factionGuid: 'other', factionName: 'Beta Corp', scopeGuid: 'scope' });
    const organizations = buildOrganizations(data, null);
    const track = organizations.find((organization) => organization.name === 'Alpha Security')!.tracks[0];
    const events = resolveEvents([
      { at: '2026-12-05T10:00:00Z', kind: 'accepted', title: 'Preemptive Strike On Kel Varo' },
      { at: '2026-12-05T10:30:00Z', kind: 'complete', title: 'Preemptive Strike On Kel Varo' },
      { at: '2026-12-05T11:00:00Z', kind: 'complete', title: 'Eliminate Vanduul Ship' },
    ], buildTitleIndex(data, organizations));
    const detected = estimateTrack(track, events, null);
    expect(detected).toMatchObject({ provenance: 'detected', value: 2400, ambiguous: 1 });
    const capped = estimateTrack({ ...track, ceiling: 2300 }, events, null);
    expect(capped.value).toBe(2300);
    const saved = estimateTrack(track, events, { value: 3000, at: '2026-12-05T10:15:00Z' });
    expect(saved).toMatchObject({ provenance: 'estimated', value: 3200 });
    expect(estimateTrack(track, events, { value: 3000, at: '2026-12-06T00:00:00Z' })).toMatchObject({ provenance: 'entered', value: 3000 });
    expect(estimateTrack(track, [], null)).toMatchObject({ provenance: 'none', value: null });
  });
});

describe('published research snapshot', () => {
  const snapshot = JSON.parse(snapshotText) as MissionIntelligenceData;

  it('builds organisations with ranked tracks and resolves real contract titles', () => {
    const organizations = buildOrganizations(snapshot, null);
    const intersec = organizations.find((organization) => organization.name === 'InterSec Defense Solutions');
    expect(intersec?.tracks[0].ranks.map((rank) => rank.name)).toEqual(['Applicant', 'Jr. Contractor', 'Contractor', 'Sr. Contractor', 'Veteran Contractor', 'Head Contractor', 'Elite Contractor']);
    expect(intersec?.tracks[0].ranks.map((rank) => rank.min)).toEqual([0, 350, 750, 1650, 4800, 10250, 21150]);
    expect(organizations.every((organization) => organization.tracks.every((track) => !/placeholder/i.test(track.ranks.map((rank) => rank.name).join())))).toBe(true);
    const shubin = organizations.find((organization) => organization.name === 'Shubin Interstellar')!;
    const contents = rankContents(shubin.tracks[0], 2, { intel: snapshot, contracts: [], organization: shubin });
    expect(contents.removed.length).toBeGreaterThan(0);
    const [event] = resolveEvents([{ at: '2026-12-05T10:00:00Z', kind: 'complete', title: 'Patrol Dangerous Sector' }], buildTitleIndex(snapshot, organizations));
    expect(event.status).toBe('matched');
    expect(event.effects.get(intersec!.tracks[0].key)?.gain).toBe(200);
  });
});
