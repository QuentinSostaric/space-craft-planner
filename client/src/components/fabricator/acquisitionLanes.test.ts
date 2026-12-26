import { describe, expect, it } from 'vitest';
import type {
  AcquisitionContract,
  AcquisitionFaction,
  AcquisitionStanding,
  MissionContract,
  MissionReputationScope,
} from '../../types';
import { buildLanes } from './acquisitionLanes';

const scope: MissionReputationScope = {
  guid: 'rep', scopeName: 'FactionReputation', displayName: 'Standing',
  standings: [
    { displayName: 'Neutral', minReputation: -10 },
    { displayName: 'Applicant', minReputation: 0 },
    { displayName: 'PLACEHOLDER', minReputation: 1 },
    { displayName: 'Sr. Contractor', minReputation: 1650 },
    { displayName: 'Contractor', minReputation: 750 },
    { displayName: 'Veteran Contractor', minReputation: 4800 },
  ],
};

function gate(minReputation: number, scopeGuid = 'rep'): AcquisitionStanding {
  return { factionName: 'InterSec', scopeGuid, scopeName: 'Standing', standingName: 'Required rank', minReputation };
}

function offer(name: string, ...minimumRequiredStandings: AcquisitionStanding[]): AcquisitionContract {
  return {
    contractFile: 'offers.xml', contractDebugName: name, contractType: null, minimumRequiredStandings,
    maxChance: 0.1, expectedRewardShare: null,
    availability: { derivedScale: 'system', localities: ['Nyx'], explicitLocations: [], hasHandlerAvailabilityRules: false },
  };
}

function mission(target: AcquisitionContract): MissionContract {
  return {
    ...target, contractFile: target.contractFile ?? null, handlerDebugName: null,
    contractorDisplayName: 'InterSec', faction: null, reputationScope: null,
    rewardedBlueprints: [], itemAwards: [], resourceObjectives: [],
  };
}

function faction(...contracts: AcquisitionContract[]): AcquisitionFaction {
  return {
    contractorDisplayName: 'InterSec', faction: null, contracts,
    contractCount: contracts.length, localityCount: 1, maxReputation: 1650,
    derivedScales: [], localities: ['Nyx'], standings: [],
  };
}

describe('acquisition lanes', () => {
  it('keeps the existing progress key and ordered ranks through the highest target gate', () => {
    const target = offer('Strike', gate(1650), gate(750));
    const intro = mission(offer('Intro'));
    const grind = mission(offer('Protect', gate(750)));
    const sameRank = mission(offer('Other raid', gate(1650)));
    const pool = [intro, grind, sameRank, mission(offer('Other', gate(750, 'guild'))), mission(offer('Too late', gate(4800)))];
    const [lane] = buildLanes(faction(target), [scope], 'intersec', pool);
    expect(lane.scopeKey).toBe('intersec|rep');
    expect(lane.maxNeededReputation).toBe(1650);
    expect(lane.tiers.map(t => t.tier.displayName)).toEqual(['Applicant', 'Contractor', 'Sr. Contractor']);
    expect(lane.tiers.map(t => t.grindContracts)).toEqual([[intro], [grind], [sameRank]]);
    expect(lane.tiers[2].targetContracts).toEqual([target]);
  });

  it('separates scopes with identical labels, including an offer with no standing', () => {
    const ranked = offer('Raid', gate(750));
    const guild = { ...offer('Guild', gate(750, 'guild')), maxChance: 0.5 };
    const open = offer('Open');
    const scopes = [scope, { ...scope, guid: 'guild', scopeName: 'Guild' }];
    const lanes = buildLanes(faction(ranked, guild, open), scopes, 'intersec', [mission(open)]);
    expect(lanes.map(l => l.scopeKey)).toEqual(['intersec|rep', 'intersec|guild', 'intersec|scope']);
    expect(lanes.map(l => l.bestChance)).toEqual([0.1, 0.5, 0.1]);
    expect(lanes.flatMap(l => l.tiers.flatMap(t => t.targetContracts))).toEqual([ranked, guild, open]);
    expect(lanes.flatMap(l => l.tiers.flatMap(t => t.grindContracts))).toEqual([]);
    expect(lanes[2].tiers[0].tier).toEqual({ displayName: null, minReputation: 0 });
  });

  it('reconstructs named thresholds when a ladder is missing or incomplete', () => {
    const target = offer('Missing rank', gate(950));
    for (const scopes of [[], [scope]]) {
      const [lane] = buildLanes(faction(target), scopes, 'intersec', []);
      expect(lane.tiers.at(-1)).toMatchObject({
        tier: { displayName: 'Required rank', minReputation: 950 },
        targetContracts: [target],
      });
    }
  });

  it('joins reward pools by file and name and excludes targets across all ranks', () => {
    const a = offer('Raid', gate(750));
    const b = { ...offer('Raid', gate(1650)), contractFile: 'second.xml' };
    const c = { ...a, contractFile: 'third.xml' };
    const records = [mission(a), mission(b), mission(c)];
    const [lane] = buildLanes(faction(a, b), [scope], 'intersec', records);
    expect(lane.tiers[1].targetMissionContracts.get(a)).toBe(records[0]);
    expect(lane.tiers[2].targetMissionContracts.get(b)).toBe(records[1]);
    expect(lane.tiers.flatMap(t => t.grindContracts)).toEqual([records[2]]);
  });

  it('uses a legacy offer name only when it identifies a single reward pool', () => {
    const old = { ...offer('Raid', gate(750)), contractFile: undefined };
    const a = mission(offer('Raid', gate(750)));
    const b = { ...a, contractFile: 'other.xml' };
    const group = faction(old, offer('Strike', gate(1650)));
    expect(buildLanes(group, [scope], null, [a])[0].tiers[1].targetMissionContracts.get(old)).toBe(a);
    const [lane] = buildLanes(group, [scope], null, [a, b]);
    expect(lane.tiers[1].targetMissionContracts.size).toBe(0);
    expect(lane.tiers[1].grindContracts).toEqual([]);
  });

  it('distinguishes handlers sharing a file and contract name without counting either as grind', () => {
    const target = { ...offer('Mining', gate(750)), handlerDebugName: 'Secondary' };
    const primary = { ...mission(target), handlerDebugName: 'Primary' };
    const secondary = { ...mission(target), handlerDebugName: 'Secondary' };
    const [lane] = buildLanes(faction(target), [scope], null, [primary, secondary]);
    expect(lane.tiers[1].targetMissionContracts.get(target)).toBe(secondary);
    expect(lane.tiers[1].grindContracts).toEqual([]);
    expect(buildLanes(faction(target), [scope], null, [primary])[0].tiers[1].targetMissionContracts.size).toBe(0);
  });

  it('waits only for an expected faction pool and skips empty factions', () => {
    const group = faction(offer('Open'));
    expect(buildLanes(group, [], 'intersec', undefined)[0].loading).toBe(true);
    expect(buildLanes(group, [], 'intersec', [])[0].loading).toBe(false);
    expect(buildLanes(group, [], null, undefined)[0].loading).toBe(false);
    expect(buildLanes(faction(), [], 'intersec', undefined)).toEqual([]);
  });
});
