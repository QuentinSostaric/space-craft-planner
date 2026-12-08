import { useEffect, useMemo } from 'react';
import { useCraft } from '../store/CraftContext';
import { MISSION_REFERENCE_BUILD, useMissionSnapshot } from './useMissionSnapshot';
import type { MissionIntelligenceData } from '../types/missionIntelligence';
import type { MissionContract } from '../types';
import { buildOrganizations, type ReputationOrganization, type ReputationTrack } from '../utils/reputationModel';
import { buildTitleIndex, estimateTrack, resolveEvents, type ResolvedEvent, type TrackEstimate } from '../utils/reputationEstimate';
import { importPlannerRanks, useReputationStore, type ReputationStoreState } from '../services/reputationStore';

export interface ReputationData {
  loading: boolean;
  error: boolean;
  retry: () => void;
  intel: MissionIntelligenceData | null;
  organizations: ReputationOrganization[];
  estimates: Map<string, TrackEstimate>;
  events: ResolvedEvent[];
  store: ReputationStoreState;
  contractsByOrganization: Record<string, MissionContract[]>;
}

/** Everything the reputation pages share: organisations, the player's ranks and the log reading. */
export function useReputation(): ReputationData {
  const intel = useMissionSnapshot<MissionIntelligenceData>('intelligence');
  const craft = useCraft();
  const rewards = craft.missionRewards ?? null;
  const ensureRewards = craft.ensureMissionRewardsLoaded;
  useEffect(() => { void ensureRewards?.(); }, [ensureRewards]);

  const organizations = useMemo(() => buildOrganizations(intel.data, rewards), [intel.data, rewards]);
  const store = useReputationStore();

  useEffect(() => {
    if (!organizations.length) return;
    importPlannerRanks(MISSION_REFERENCE_BUILD, organizations.flatMap((organization) => organization.tracks));
  }, [organizations]);

  const loaded = craft.factionContractsByFactionId;
  const contractsByOrganization = useMemo(() => {
    const result: Record<string, MissionContract[]> = {};
    for (const organization of organizations) {
      if (organization.groupId && loaded?.[organization.groupId]) result[organization.id] = loaded[organization.groupId];
    }
    return result;
  }, [organizations, loaded]);

  const index = useMemo(() => buildTitleIndex(intel.data, organizations, contractsByOrganization), [intel.data, organizations, contractsByOrganization]);
  const events = useMemo(() => resolveEvents(store.events, index), [store.events, index]);
  const estimates = useMemo(() => {
    const map = new Map<string, TrackEstimate>();
    for (const organization of organizations) for (const track of organization.tracks) {
      map.set(track.key, estimateTrack(track, events, store.saved[track.key] ?? null));
    }
    return map;
  }, [organizations, events, store.saved]);

  return {
    loading: intel.loading || (Boolean(craft.missionRewardsLoading) && !rewards),
    error: Boolean(intel.error) && !intel.data,
    retry: intel.retry,
    intel: intel.data,
    organizations,
    estimates,
    events,
    store,
    contractsByOrganization,
  };
}

/** The track a card summarises: the known track furthest along, else the general one. */
export function headlineTrack(organization: ReputationOrganization, estimates: Map<string, TrackEstimate>): ReputationTrack {
  let best: { track: ReputationTrack; score: number } | null = null;
  for (const track of organization.tracks) {
    const value = estimates.get(track.key)?.value;
    if (value === null || value === undefined) continue;
    const reached = track.ranks.filter((rank) => value >= rank.min).length / track.ranks.length;
    if (!best || reached > best.score) best = { track, score: reached };
  }
  return best?.track ?? organization.tracks[0];
}
