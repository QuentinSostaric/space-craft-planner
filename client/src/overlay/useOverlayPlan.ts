import { useMemo } from 'react';
import { MISSION_REFERENCE_BUILD } from '../data/missionReference';
import { useBlueprintDetails } from '../hooks/useBlueprintDetails';
import { useReputation } from '../hooks/useReputation';
import { useCraft } from '../store/CraftContext';
import type { OverlayContext } from './types';

export function useOverlayPlan(): Pick<OverlayContext, 'reputation'> {
  const { goals, activeDataset } = useCraft();
  const { organizations, estimates } = useReputation();

  // The pinned craft may need the queue's recipes before the planner has
  // ever been opened. Only usePlannerLink calculates the selected balance.
  useBlueprintDetails({ goals });

  const matchesReference = activeDataset.channel === 'live' && activeDataset.buildNumber === MISSION_REFERENCE_BUILD;
  const reputation = useMemo(() => {
    const known: Record<string, number> = {};
    if (!matchesReference) return known;
    for (const { tracks } of organizations) {
      for (const { key, intelTrackId } of tracks) {
        const value = estimates.get(key)?.value;
        if (intelTrackId && typeof value === 'number' && Number.isFinite(value)) {
          known[intelTrackId] = value;
        }
      }
    }
    return known;
  }, [organizations, estimates, matchesReference]);

  return useMemo(() => ({ reputation }), [reputation]);
}
