import { describe, expect, it } from 'vitest';
import snapshotText from '../../../public/data/mission-intelligence-13468618.json?raw';
import type { AcquisitionContract, MissionContract } from '../../types';
import type { MissionIntelligenceData, MissionIntelligenceMission } from '../../types/missionIntelligence';
import { acquisitionChoices } from './acquisitionChoices';
import { createAcquisitionFacts } from './acquisitionFacts';
import { buildLanes } from './acquisitionLanes';

const intel: MissionIntelligenceData = JSON.parse(snapshotText);
const find = (name: string) => intel.missions.find(m => m.debugName === name)!;
const strike = find('InterSec_Nyx_TSG_FullStrikeOnStation');
const retake = find('InterSec_BoardShip');
const protect = find('InterSec_DefendShip_Nyx_Hard');
const track = intel.tracks.find(t => t.id === strike.requirements[0].trackId)!;

function offer(mission: MissionIntelligenceMission): AcquisitionContract {
  return {
    contractFile: mission.sourceFile, contractDebugName: mission.debugName, title: { displayText: mission.title },
    contractType: null, maxChance: null, expectedRewardShare: null,
    minimumRequiredStandings: [{
      factionName: track.factionName, scopeGuid: track.scopeGuid, scopeName: track.scopeName,
      standingName: null, minReputation: mission.requirements[0].minReputation,
    }],
    availability: { derivedScale: 'system', localities: mission.systems, explicitLocations: [], hasHandlerAvailabilityRules: false },
  };
}

function contract(mission: MissionIntelligenceMission): MissionContract {
  return {
    ...offer(mission), contractFile: mission.sourceFile, handlerDebugName: null,
    contractorDisplayName: track.factionName, faction: null, reputationScope: null,
    rewardedBlueprints: [], itemAwards: [], resourceObjectives: [],
  };
}

const goal = offer(strike);
const [lane] = buildLanes({
  contractorDisplayName: track.factionName, faction: null, contracts: [goal], contractCount: 1,
  localityCount: 1, maxReputation: 1650, derivedScales: [], localities: ['Nyx'], standings: [],
}, [{
  guid: track.scopeGuid, scopeName: track.scopeName, displayName: track.scopeName,
  standings: track.standings.map(s => ({ displayName: s.name, minReputation: s.minReputation })),
}], 'intersec', [
  contract(strike), contract(find('InterSec_DefendShip_Nyx_Medium')), contract(find('InterSec_Bounty_Nyx_Hard')),
  contract(protect), contract(find('InterSec_Patrol_Nyx_Super')),
]);
const target = lane.tiers.at(-1)!;
const facts = createAcquisitionFacts(intel)(goal, track.scopeGuid)!;

function pick(score: number | null, missions = intel.missions) {
  return acquisitionChoices(lane, target, score, { ...intel, missions }, facts);
}

describe('acquisition choices', () => {
  it('combines the Omnisky IX reward catalogue and non-blueprint offers from the same LIVE reputation track', () => {
    expect(pick(1450).slice(0, 2)).toEqual([
      { id: retake.id, title: 'Retake Boarded Vessel', minimum: 750, location: 'Nyx', gain: 300, tags: [], uncertain: false },
      { id: protect.id, title: 'Protect Vital Asset', minimum: 750, location: 'Nyx', gain: 200, tags: strike.requiredCompletionTags, uncertain: true },
    ]);
  });

  it('shows one reachable rank at a time and stops once the desired tier has been reached', () => {
    for (const [score, minimum] of [[null, 750], [750, 750], [749, 350], [0, 0]] as const) {
      expect(new Set(pick(score).map(c => c.minimum))).toEqual(new Set([minimum]));
    }
    expect(pick(1650)).toEqual([]);
    expect(pick(2000)).toEqual([]);
  });

  it('keeps verified positive repeatable gains only, respecting other tracks, history and availability bounds', () => {
    const rule = retake.requirements[0];
    const reward = retake.reputationRewards[0];
    const invalid: Partial<MissionIntelligenceMission>[] = [
      { notForRelease: true }, { workInProgress: true }, { title: '' }, { title: retake.debugName },
      { onceOnly: true }, { onceOnly: null }, { cooldownSeconds: 30 }, { cooldownSeconds: null },
      { plannerBlockers: ['condition'] }, { excludedCompletionTags: ['forbidden'] }, { requiredCompletionTags: ['additional'] },
      { requirements: [{ ...rule, maxReputationExclusive: 1450 }] }, { requirements: [{ ...rule, maxStandingResolved: false }] },
      { requirements: [rule, { ...rule, trackId: 'other' }] }, { reputationRewards: [{ ...reward, trackId: 'other' }] },
      ...[null, 0, -1, Infinity].map(success => ({ reputationRewards: [{ ...reward, success }] })),
    ];
    for (const change of invalid) expect(pick(1450, [{ ...retake, ...change }])).toEqual([]);
    expect(pick(1450, [{ ...strike, requirements: [rule] }])).toEqual([]);
    expect(pick(1450, [{ ...retake, requirements: [{ ...rule, maxReputationExclusive: 1451 }] }])).toHaveLength(1);
  });

  it('breaks gain ties in favour of catalogue missions and collapses duplicate labels', () => {
    const alternative = { ...retake, reputationRewards: protect.reputationRewards };
    const duplicate = { ...alternative, title: protect.title, id: 'duplicate' };
    expect(pick(1450, [duplicate, alternative, protect]).map(c => c.id)).toEqual([protect.id, retake.id]);
  });

  it('falls back to the catalogue alone when the intelligence is missing or incompatible', () => {
    for (const data of [null, { ...intel, build: { ...intel.build, channel: 'ptu' } }]) {
      const options = acquisitionChoices(lane, target, 500, data, facts);
      expect(options).toMatchObject([{ title: 'Operative Extraction', location: 'Nyx', minimum: 350, gain: null, uncertain: true }]);
    }
    expect(acquisitionChoices(lane, target, 1450, intel, null).every(c => c.gain === null && c.uncertain)).toBe(true);
  });
});
