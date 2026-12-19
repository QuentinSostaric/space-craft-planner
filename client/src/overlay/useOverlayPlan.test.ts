import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MISSION_REFERENCE_BUILD } from '../data/missionReference';
import { useOverlayPlan } from './useOverlayPlan';

const craft = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const ranks = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('../store/CraftContext', () => ({ useCraft: () => craft.value }));
vi.mock('../hooks/useReputation', () => ({ useReputation: () => ranks.value }));

const goal = { blueprintId: 'core' };
const blueprint = { id: 'core', detailsLoaded: true };

beforeEach(() => {
  craft.value = {
    activeDataset: { channel: 'live', buildNumber: MISSION_REFERENCE_BUILD },
    goals: [goal],
    blueprints: [blueprint],
    ensureBlueprintDetailLoaded: vi.fn().mockResolvedValue(undefined),
  };
  ranks.value = { organizations: [], estimates: new Map() };
});

describe('useOverlayPlan', () => {
  it('does not read global material balances or expose them to the HUD', () => {
    const readBalance = vi.fn();
    Object.defineProperties(craft.value, {
      plannerResourceRequirements: { get: readBalance },
      resourceProgress: { get: readBalance },
    });
    const { result, rerender } = renderHook(useOverlayPlan);
    const plan = result.current;
    expect(plan).toEqual({ reputation: {} });
    rerender();
    expect(result.current).toBe(plan);
    expect(readBalance).not.toHaveBeenCalled();
    expect(craft.value.ensureBlueprintDetailLoaded).not.toHaveBeenCalled();
  });

  it('initializes each saved recipe once when the planner has not been opened', () => {
    craft.value.goals = [goal, goal, { blueprintId: 'missing' }];
    craft.value.blueprints = [{ id: 'core', detailsLoaded: false }];
    const { result, rerender } = renderHook(useOverlayPlan);
    const plan = result.current;
    expect(craft.value.ensureBlueprintDetailLoaded).toHaveBeenCalledWith('core');
    craft.value.blueprints = [blueprint];
    rerender();
    expect(craft.value.ensureBlueprintDetailLoaded).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(plan);
  });

  it('maps only known estimates to intelligence IDs and drops them outside the reference build', () => {
    ranks.value.organizations = [{ tracks: [
      { key: 'a', intelTrackId: 'rayari:standing' },
      { key: 'b', intelTrackId: 'other:affinity' },
      { key: 'c', intelTrackId: null },
      { key: 'd', intelTrackId: 'unknown' },
      { key: 'e', intelTrackId: 'missing' },
      { key: 'f', intelTrackId: 'invalid' },
    ] }];
    ranks.value.estimates = new Map([
      ['a', { value: 350 }], ['b', { value: 0 }], ['c', { value: 123 }],
      ['d', { value: null }], ['f', { value: NaN }],
    ]);
    const { result, rerender } = renderHook(useOverlayPlan);
    const plan = result.current;
    expect(plan.reputation).toEqual({ 'rayari:standing': 350, 'other:affinity': 0 });
    ranks.value.estimates = new Map([['b', { value: -50 }]]);
    rerender();
    expect(result.current.reputation).toEqual({ 'other:affinity': -50 });
    for (const activeDataset of [
      { channel: 'ptu', buildNumber: MISSION_REFERENCE_BUILD },
      { channel: 'live', buildNumber: '1' },
    ]) {
      craft.value.activeDataset = activeDataset;
      rerender();
      expect(result.current.reputation).toEqual({});
    }
  });
});
