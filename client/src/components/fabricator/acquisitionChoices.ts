import { matchesMissionReference } from '../../data/missionReference';
import type { AcquisitionContract, MissionContract } from '../../types';
import type { MissionIntelligenceData, MissionIntelligenceMission } from '../../types/missionIntelligence';
import { isReleased, minimumOn, offeredAt, successGain } from '../../utils/reputationModel';
import type { AcquisitionFacts } from './acquisitionFacts';
import type { Lane, LaneTier } from './acquisitionLanes';

export interface AcquisitionChoice {
  id: string;
  title: string;
  location: string;
  gain: number | null;
  minimum: number;
  tags: string[];
  uncertain: boolean;
}

function matches(contract: AcquisitionContract | MissionContract, mission: MissionIntelligenceMission) {
  const file = contract.contractFile?.trim();
  return contract.contractDebugName?.trim() === mission.debugName && (!file || file === mission.sourceFile);
}

function catalogueLocation(contract: MissionContract) {
  const { localities, explicitLocations } = contract.availability;
  return (localities?.length ? localities : explicitLocations ?? []).join(', ');
}

function catalogueChoices(contracts: MissionContract[]): AcquisitionChoice[] {
  const choices: AcquisitionChoice[] = [];
  for (const contract of contracts) {
    const text = contract.title;
    const title = text?.displayText?.trim() || text?.renderedText?.trim() || text?.template?.trim();
    if (!title) continue;
    choices.push({
      id: [contract.contractFile, contract.contractDebugName, contract.handlerDebugName].join('|') + '|' + title,
      title: title.replace(/<[^>]+>|~mission\([^)]*\)/g, '…'),
      location: catalogueLocation(contract),
      gain: null,
      minimum: Math.max(0, ...(contract.minimumRequiredStandings ?? []).map(r => r.minReputation ?? 0)),
      tags: [],
      uncertain: true,
    });
  }
  return choices;
}

/** Only one starting rank can feed the diagram's shared prerequisite column. */
export function acquisitionChoices(
  lane: Lane,
  target: LaneTier,
  score: number | null,
  intel: MissionIntelligenceData | null,
  facts: AcquisitionFacts | null,
): AcquisitionChoice[] {
  const goal = target.tier.minReputation ?? 0;
  if (goal <= 0 || (score !== null && score >= goal)) return [];
  const contracts = lane.tiers.flatMap(t => t.grindContracts);
  const fromCatalogue = new Set<string>();
  const choices: AcquisitionChoice[] = [];
  if (!facts?.track || intel?.schemaVersion !== 1 || !matchesMissionReference(intel.build)
    || (lane.scope?.guid && facts.track.scopeGuid !== lane.scope.guid)) {
    choices.push(...catalogueChoices(contracts));
  } else {
    // The blueprint catalogue omits offers without a blueprint reward. These can still
    // be the fastest way to earn reputation on the target's exact faction and scope.
    const trackId = facts.track.id;
    const allowedTags = new Set(facts.mission.requiredCompletionTags);
    for (const mission of intel.missions) {
      if (!mission.reputationRewards.some(r => r.trackId === trackId)
        || !isReleased(mission) || mission.onceOnly !== false || mission.cooldownSeconds !== 0
        || mission.plannerBlockers.length || mission.excludedCompletionTags.length
        || mission.requiredCompletionTags.some(tag => !allowedTags.has(tag))
        || mission.id === facts.mission.id || lane.faction.contracts.some(c => matches(c, mission))) continue;
      if (mission.requirements.some(r => r.trackId !== trackId || r.exclude || r.minReputation === null
        || r.minStandingResolved === false || r.maxStandingResolved === false
        || (r.maxStandingId && r.maxReputationExclusive === null && !r.maxStandingResolved))) continue;

      const minimum = Math.max(0, minimumOn(mission, trackId) ?? 0);
      if (!offeredAt(mission, trackId, score ?? minimum)) continue;
      const gain = successGain(mission, trackId);
      const title = mission.title.trim();
      if (gain === null || !Number.isFinite(gain) || gain <= 0 || !title || title === mission.debugName) continue;

      const contract = contracts.find(c => matches(c, mission));
      if (contract) fromCatalogue.add(mission.id);
      const tags = [...new Set(mission.requiredCompletionTags)];
      const uncertain = !!contract?.availability.hasHandlerAvailabilityRules
        || mission.requirements.some(r => r.maxReputationExclusive !== null)
        || mission.prerequisites.some(p => p.type !== 'Location' && p.type !== 'Locality'
          && !(p.type === 'CompletedContractTags' && tags.length));
      choices.push({
        id: mission.id, title, minimum, gain, tags, uncertain,
        location: mission.systems.join(', ') || (contract ? catalogueLocation(contract) : ''),
      });
    }
  }

  const eligible = choices.filter(c => c.minimum < goal && (score === null || c.minimum <= score));
  const nearest = Math.max(...eligible.map(c => c.minimum));
  const ordered = eligible.filter(c => c.minimum === nearest).sort((a, b) =>
    (b.gain ?? 0) - (a.gain ?? 0)
    || Number(fromCatalogue.has(b.id)) - Number(fromCatalogue.has(a.id))
    || Number(a.title.includes('…')) - Number(b.title.includes('…')));
  const seen = new Set<string>();
  return ordered.filter(choice => {
    const key = choice.title.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
