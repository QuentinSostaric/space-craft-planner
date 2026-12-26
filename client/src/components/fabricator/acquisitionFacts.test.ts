import { describe, expect, it } from 'vitest';
import snapshotText from '../../../public/data/mission-intelligence-13468618.json?raw';
import type { AcquisitionContract } from '../../types';
import type { MissionIntelligenceData, MissionIntelligenceMission } from '../../types/missionIntelligence';
import { createAcquisitionFacts } from './acquisitionFacts';

const data: MissionIntelligenceData = JSON.parse(snapshotText);
const target = data.missions.find(m => m.debugName === 'InterSec_Nyx_TSG_FullStrikeOnStation')!;
const intro = data.missions.find(m => m.debugName === 'InterSec_Bounty_Nyx_Intro')!;
const standing = data.tracks.find(t => t.id === target.requirements[0].trackId)!;
const contract: AcquisitionContract = {
  contractDebugName: target.debugName, contractFile: target.sourceFile,
  contractType: null, maxChance: null, expectedRewardShare: null, minimumRequiredStandings: [],
  availability: { derivedScale: 'specific-location', localities: [], explicitLocations: ['Nyx System'], hasHandlerAvailabilityRules: false },
};

function facts(partial: Partial<MissionIntelligenceMission>, producers = [intro]) {
  const lookup = createAcquisitionFacts({ ...data, missions: [{ ...target, ...partial }, ...producers] });
  return lookup(contract, standing.scopeGuid);
}

describe('acquisition route facts', () => {
  it('resolves the actual InterSec offer, its gain and the introduction producing its history tag', () => {
    const lookup = createAcquisitionFacts(data);
    expect(lookup(contract, standing.scopeGuid)).toMatchObject({
      mission: { id: target.id }, track: { id: standing.id }, gain: 300, uncertain: false,
      prerequisites: [{ tag: intro.completionTags[0], missions: [{ id: intro.id }] }],
    });
    expect(lookup({ ...contract, contractFile: null }, null)?.mission).toBe(target);
    expect(lookup({ ...contract, contractFile: 'different.xml' }, null)).toBeNull();
  });

  it('declines snapshots from another build or channel', () => {
    for (const change of [{ buildNumber: '12519617' }, { channel: 'ptu' }]) {
      const lookup = createAcquisitionFacts({ ...data, build: { ...data.build, ...change } });
      expect(lookup(contract, standing.scopeGuid)).toBeNull();
    }
  });

  it('requires a unique match and leaves unpublished missions out', () => {
    const variant = { ...target, id: 'variant', sourceFile: 'other.xml' };
    const lookup = createAcquisitionFacts({ ...data, missions: [target, variant] });
    expect(lookup(contract, null)?.mission).toBe(target);
    expect(lookup({ ...contract, contractFile: undefined }, null)).toBeNull();
    expect(facts({}, [{ ...variant, sourceFile: target.sourceFile }])).toBeNull();
    expect(facts({ notForRelease: true })).toBeNull();
    expect(facts({ workInProgress: true })).toBeNull();
  });

  it('groups alternatives by tag, leaving an unresolved tag explicit', () => {
    const other = { ...intro, id: 'alternative' };
    const hidden = { ...intro, notForRelease: true, id: 'unreleased' };
    expect(facts({}, [intro, other, hidden])?.prerequisites[0].missions).toEqual([intro, other]);
    expect(facts({}, [hidden])).toMatchObject({ uncertain: true, prerequisites: [{ missions: [] }] });
  });

  it('never applies a gain for another track or an unknown amount', () => {
    expect(createAcquisitionFacts(data)(contract, 'another-scope')).toMatchObject({ track: null, gain: null, uncertain: true });
    const reward = target.reputationRewards[0];
    expect(facts({ reputationRewards: [{ ...reward, success: null }] })?.gain).toBeNull();
    const other = { ...standing, factionGuid: 'other', id: 'other-standing' };
    const multi = { ...target, requirements: [...target.requirements, { ...target.requirements[0], trackId: other.id }] };
    const lookup = createAcquisitionFacts({ ...data, tracks: [standing, other], missions: [multi, intro] });
    expect(lookup(contract, standing.scopeGuid)).toMatchObject({ track: null, gain: null, uncertain: true });
  });

  it('flags conditions the simple diagram cannot verify independently of the score', () => {
    const rule = target.requirements[0];
    expect(facts({ requirements: [{ ...rule, maxReputationExclusive: 4800 }] })?.uncertain).toBe(true);
    expect(facts({ requirements: [{ ...rule, exclude: true }] })?.uncertain).toBe(true);
    expect(facts({ prerequisites: intro.prerequisites })?.uncertain).toBe(true);
    expect(facts({ plannerBlockers: ['hidden-contract'] })?.uncertain).toBe(true);
    expect(facts({ excludedCompletionTags: ['blocked'] })?.uncertain).toBe(true);
  });
});
