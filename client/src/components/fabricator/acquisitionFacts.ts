import { matchesMissionReference } from '../../data/missionReference';
import type { AcquisitionContract, MissionContract } from '../../types';
import type {
  MissionIntelligenceData,
  MissionIntelligenceMission,
  MissionIntelligenceTrack,
} from '../../types/missionIntelligence';
import { isReleased, successGain } from '../../utils/reputationModel';

export interface AcquisitionFacts {
  mission: MissionIntelligenceMission;
  track: MissionIntelligenceTrack | null;
  gain: number | null;
  prerequisites: { tag: string; missions: MissionIntelligenceMission[] }[];
  /** The simple rank + completion history diagram cannot explain every restriction. */
  uncertain: boolean;
}

export type AcquisitionLookup = (contract: AcquisitionContract | MissionContract, scopeGuid: string | null) => AcquisitionFacts | null;

/** Call only for a catalogue on the same channel and build as the snapshot. */
export function createAcquisitionFacts(data: MissionIntelligenceData): AcquisitionLookup {
  if (data.schemaVersion !== 1 || !matchesMissionReference(data.build)) return () => null;
  const tracks = new Map(data.tracks.map(track => [track.id, track]));
  const byName = new Map<string, MissionIntelligenceMission[]>();
  const producers = new Map<string, MissionIntelligenceMission[]>();
  for (const mission of data.missions) {
    if (!isReleased(mission)) continue;
    const matches = byName.get(mission.debugName) ?? [];
    matches.push(mission);
    byName.set(mission.debugName, matches);
    for (const tag of new Set(mission.completionTags)) {
      const sources = producers.get(tag) ?? [];
      sources.push(mission);
      producers.set(tag, sources);
    }
  }

  return (contract, scopeGuid) => {
    const name = contract.contractDebugName?.trim();
    const candidates = name && byName.get(name);
    if (!candidates) return null;
    // Older catalogues omit the file. Never fall back to a name when the file disagrees.
    const file = contract.contractFile?.trim();
    const matches = file ? candidates.filter(m => m.sourceFile === file) : candidates;
    if (matches.length !== 1) return null;
    const [mission] = matches;

    // A single contract can affect several factions sharing the same scope GUID.
    const ids = new Set([...mission.requirements, ...mission.reputationRewards].map(r => r.trackId));
    const scoped = [...ids].filter(id => !scopeGuid || tracks.get(id)?.scopeGuid === scopeGuid);
    const track = scoped.length === 1 ? tracks.get(scoped[0]) ?? null : null;
    const gain = track ? successGain(mission, track.id) : null;
    const prerequisites = [...new Set(mission.requiredCompletionTags)].map(tag => ({
      tag, missions: producers.get(tag) ?? [],
    }));
    const uncertain = mission.plannerBlockers.length > 0
      || mission.onceOnly !== false || mission.cooldownSeconds !== 0
      || mission.excludedCompletionTags.length > 0
      || prerequisites.length > 1 || prerequisites.some(p => !p.missions.length)
      || mission.prerequisites.some(p => p.type !== 'Location' && p.type !== 'Locality'
        && !(p.type === 'CompletedContractTags' && prerequisites.length))
      || mission.requirements.length > 1
      || mission.requirements.some(r => r.trackId !== track?.id || r.exclude
        || r.maxReputationExclusive !== null || r.minReputation === null
        || r.minStandingResolved === false || r.maxStandingResolved === false
        || Boolean(r.maxStandingId && !r.maxStandingResolved))
      || contract.availability.hasHandlerAvailabilityRules
      || contract.minimumRequiredStandings.length > 1;
    return { mission, track, gain: Number.isFinite(gain) ? gain : null, prerequisites, uncertain };
  };
}
