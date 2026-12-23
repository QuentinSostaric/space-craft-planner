import { useCallback, useEffect, useMemo, useState } from 'react';
import { useCraft } from '../store/CraftContext';
import type { Blueprint, CraftGoal } from '../types';
import { indexGoalBlueprints } from '../utils/crafting';

interface RecipeSelection {
  goals?: CraftGoal[];
  detailId?: string | null;
}

/** Collect the requested recipes and fetch only details missing from the current catalog. */
export function useBlueprintDetails({ goals, detailId }: RecipeSelection) {
  const { blueprints, ensureBlueprintDetailLoaded } = useCraft();
  const { details, missing } = useMemo(() => {
    const details: Record<string, Blueprint> = {};
    const missing: string[] = [];
    if (!goals?.length && !detailId) return { details, missing };
    for (const bp of indexGoalBlueprints(goals ?? [], blueprints, detailId).values()) {
      if (bp.detailsLoaded) details[bp.id] = bp;
      else missing.push(bp.id);
    }
    return { details, missing };
  }, [goals, blueprints, detailId]);

  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState<string[] | null>(null);
  useEffect(() => {
    if (!missing.length) return;
    let active = true;
    const fail = () => { if (active) setFailed(missing); };
    void Promise.all(missing.map(id => ensureBlueprintDetailLoaded(id))).then(results => {
      if (results.includes(false)) fail();
    }, fail);
    return () => { active = false; };
  }, [missing, ensureBlueprintDetailLoaded, attempt]);

  // The store publishes loaded recipes in a transition, after the request resolves.
  const error = failed === missing;
  const retry = useCallback(() => {
    setFailed(null);
    setAttempt(n => n + 1);
  }, []);
  return { details, error, loading: missing.length > 0 && !error, retry };
}
