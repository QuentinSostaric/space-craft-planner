import { describe, expect, it } from 'vitest';

import type { Blueprint, CraftGoal, MaterialSlot } from '../types';
import {
  aggregateBlueprintResources, aggregateGoalResources, formatResourceQuantity,
  getMissionContractName, getObtainableBlueprintIds,
} from './crafting';

describe('planner material totals', () => {
  const slot: MaterialSlot = {
    id: 'frame', label: { en: 'Frame', fr: 'Cadre' }, requirementType: 'resource',
    requiredResource: 'Iron', requirementName: 'Iron', requiredItem: null, requiredItemClass: null,
    minQuality: 60, quantityScu: 0.02, quantityValue: 0.02, quantityUnit: 'scu', quantityMultiplier: 1, modifiers: [],
  };

  it('retains the smallest SCU amounts supported by the material readout', () => {
    const tiny = { ...slot, quantityScu: 0.000001, quantityValue: 0.000001 };
    expect(aggregateBlueprintResources([tiny], {})[0].totalScu).toBe(0.000001);
  });

  it('keeps repeated crafts, unique sorted qualities and unassigned slots when recipes are missing', () => {
    const blueprint: Blueprint = {
      id: 'rifle', name: 'Rifle', manufacturer: 'Behring', category: 'fps-weapon',
      craftTimeSecs: 150, baseStats: {}, slots: [slot],
    };
    const goal: CraftGoal = {
      id: 'a', blueprintId: blueprint.id, blueprintName: blueprint.name, category: blueprint.category,
      quantity: 1, slotAssignments: { frame: 800 }, qualityScore: 0, projectedStats: {}, createdAt: 0,
    };
    const totals = aggregateGoalResources([
      goal,
      { ...goal, id: 'b', blueprintId: 'missing' },
      { ...goal, id: 'c', quantity: 2 },
      { ...goal, id: 'd', slotAssignments: { frame: 90 } },
      { ...goal, id: 'e', slotAssignments: {} },
    ], [blueprint]);
    expect(totals).toEqual([{
      resourceName: 'Iron', quantityUnit: 'scu', totalScu: 0.1, minRequiredQuality: 60,
      slotCount: 4, unassignedSlotCount: 1, assignedQualityValues: [90, 800],
    }]);
  });
});

describe('formatResourceQuantity', () => {
  it('keeps sub-milli-SCU dismantle returns visible', () => {
    expect(formatResourceQuantity(0.0005, 'scu', 'en')).toBe('0.0005 SCU');
    expect(formatResourceQuantity(0.000001, 'scu', 'en')).toBe('0.000001 SCU');
  });

  it('keeps the compact precision used by ordinary recipe amounts', () => {
    expect(formatResourceQuantity(0.005, 'scu', 'en')).toBe('0.005 SCU');
    expect(formatResourceQuantity(0.03, 'scu', 'en')).toBe('0.03 SCU');
  });
});

describe('getObtainableBlueprintIds', () => {
  it('only exposes blueprints backed by the acquisition graph', () => {
    const ids = getObtainableBlueprintIds({
      blueprintAcquisitionGraph: [
        { blueprint: { id: 'obtainable-rifle' } },
        { blueprint: { id: 'obtainable-armor' } },
      ],
    });

    expect([...ids]).toEqual(['obtainable-rifle', 'obtainable-armor']);
    expect(ids.has('internal-unobtainable-item')).toBe(false);
  });

  it('returns an empty catalog while acquisition data is unavailable', () => {
    expect(getObtainableBlueprintIds(null).size).toBe(0);
  });
});

describe('getMissionContractName', () => {
  it('falls back to the debug name when localized mission text contains unresolved tokens', () => {
    expect(getMissionContractName({
      contractDebugName: 'Mission_Deliver_Supplies',
      title: { displayText: '<Location:Address>', template: '{Contractor} delivery' },
    })).toBe('Deliver Supplies');
  });

  it('keeps a resolved localized mission title', () => {
    expect(getMissionContractName({
      contractDebugName: 'Mission_Deliver_Supplies',
      title: { displayText: 'Supply run to Area18' },
    })).toBe('Supply run to Area18');
  });
});
