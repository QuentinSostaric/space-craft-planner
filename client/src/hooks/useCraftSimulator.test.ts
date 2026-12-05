import { describe, expect, it } from 'vitest';
import { calcQualityScore, countAssignedSlots } from './useCraftSimulator';
import type { Blueprint } from '../types';

function blueprint(slotCount: number, minQuality: number | null = null): Blueprint {
  return {
    id: 'test', name: 'Test', category: 'fps-weapon', manufacturer: 'Test', craftTimeSecs: 60, baseStats: {},
    slots: Array.from({ length: slotCount }, (_, index) => ({
      id: `s${index}`, label: { en: `Slot ${index}`, fr: `Slot ${index}` }, requirementType: 'resource',
      requirementName: 'Iron', requiredResource: 'iron', requiredItem: null, requiredItemClass: null,
      minQuality, quantityScu: 0.1, quantityValue: 0.1, quantityUnit: 'scu', quantityMultiplier: null, modifiers: [],
    })),
  } as unknown as Blueprint;
}

describe('calcQualityScore', () => {
  it('returns the average quality when every slot is set', () => {
    expect(calcQualityScore(blueprint(2), { s0: 400, s1: 600 })).toBe(500);
  });

  it('applies the unfilled-slot penalty once', () => {
    expect(calcQualityScore(blueprint(2), { s0: 1000 })).toBe(500);
  });

  it('is zero when nothing is set', () => {
    expect(calcQualityScore(blueprint(3), {})).toBe(0);
  });

  it('ignores values below the slot minimum', () => {
    expect(calcQualityScore(blueprint(1, 300), { s0: 200 })).toBe(0);
  });
});

describe('countAssignedSlots', () => {
  it('counts only slots that meet their minimum', () => {
    const bp = blueprint(3, 300);
    expect(countAssignedSlots(bp, { s0: 500, s1: 100 })).toBe(1);
  });
});
