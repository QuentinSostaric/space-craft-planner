import { describe, expect, it } from 'vitest';
import type { Blueprint, CraftGoal, MaterialSlot, PlannerResourceRequirements } from '../../types';
import { materialLabel, materialPercent, materialSources, plannerMaterials } from './materials';

const iron: MaterialSlot = {
  id: 'frame', label: { en: 'Frame', fr: 'Armature' }, requirementType: 'resource',
  requirementName: 'Iron', requiredResource: 'Iron', requiredItem: null, requiredItemClass: null,
  minQuality: 60, quantityScu: 0.02, quantityValue: 0.02, quantityUnit: 'scu', quantityMultiplier: null, modifiers: [],
};
const rifle: Blueprint = {
  id: 'rifle', name: 'Rifle', manufacturer: 'Behring', category: 'fps-weapon', craftTimeSecs: 150, baseStats: {},
  slots: [
    iron,
    { ...iron, id: 'other', quantityScu: 0.01, quantityValue: 0.01, minQuality: 90 },
    { ...iron, id: 'gem', requiredResource: 'Hadanite', quantityUnit: 'count', quantityValue: 3, quantityScu: 0 },
    { ...iron, id: 'placeholder', requiredResource: 'Shell', isPlaceholderResource: true },
  ],
};
const first: CraftGoal = {
  id: 'first', blueprintId: rifle.id, blueprintName: rifle.name, category: rifle.category,
  quantity: 2, slotAssignments: {}, qualityScore: 0, projectedStats: {}, createdAt: 0,
};
const second = { ...first, id: 'second', quantity: 1 };
const manual: PlannerResourceRequirements = { Iron: { quantity: 0.1, quantityUnit: 'scu' } };
const progress = {
  Iron: { collected: 0.07, method: 'mining' as const },
  Hadanite: { collected: 8, method: null },
};

describe('shared material balances in queue order', () => {
  it('reserves earlier recipes once, with separate offsets and quality requirements for each material', () => {
    const pin = { kind: 'goal' as const, id: second.id };
    const { all, focused } = plannerMaterials([first, second], [rifle], manual, progress, pin);
    expect(all).toMatchObject([
      { name: 'Hadanite', unit: 'count', total: 9, collected: 8, offset: 0 },
      { name: 'Iron', unit: 'scu', total: 0.19, collected: 0.07, offset: 0, manual: 0.1 },
    ]);
    expect(focused).toMatchObject([
      { name: 'Hadanite', unit: 'count', total: 3, collected: 2, offset: 6 },
      { name: 'Iron', unit: 'scu', total: 0.03, collected: 0.01, offset: 0.06, minQuality: 90, method: 'mining' },
    ]);
    expect(materialPercent(focused)).toBe(50);
    const reordered = plannerMaterials([second, first], [rifle], manual, progress, pin);
    expect(reordered.all).toEqual(all);
    expect(materialPercent(reordered.focused)).toBe(100);
    expect(progress.Iron.collected).toBe(0.07);
  });

  it('uses the balance left after crafts for manual targets, and all requirements when no manual target exists', () => {
    const pin = { kind: 'resource' as const, id: 'Iron' };
    const queue = [first, second];
    expect(plannerMaterials(queue, [rifle], manual, progress, pin).focused)
      .toMatchObject([{ total: 0.1, offset: 0.09, collected: 0, minQuality: null }]);
    expect(plannerMaterials([first], [rifle], manual, progress, pin).focused)
      .toMatchObject([{ total: 0.1, offset: 0.06, collected: 0.01 }]);
    expect(plannerMaterials([], [], manual, progress, pin).focused)
      .toMatchObject([{ total: 0.1, offset: 0, collected: 0.07 }]);
    expect(plannerMaterials(queue, [rifle], {}, progress, pin).focused)
      .toMatchObject([{ total: 0.09, offset: 0, collected: 0.07 }]);
  });

  it('keeps mixed units ambiguous for both views and never credits invalid or negative quantities', () => {
    const mixed = { Iron: { quantity: 1, quantityUnit: 'count' as const } };
    const data = plannerMaterials([first], [rifle], mixed, {
      ...progress, Hadanite: { collected: -9, method: null },
    }, { kind: 'goal', id: first.id });
    for (const rows of [data.all, data.focused]) {
      expect(rows.find(row => row.name === 'Iron')).toMatchObject({ unit: 'mixed', collected: 0 });
      expect(rows.find(row => row.name === 'Hadanite')?.collected).toBe(0);
      expect(materialPercent(rows)).toBe(0);
    }
    expect(plannerMaterials([], [], manual, { Iron: { collected: NaN, method: null } }, null).all[0].collected).toBe(0);
    expect(plannerMaterials([], [], manual, progress, { kind: 'task', id: 'Iron' }).focused).toEqual([]);
    expect(plannerMaterials([first], [], manual, progress, { kind: 'goal', id: first.id }).focused).toEqual([]);
  });

  it('looks up offline sources using canonical resource keys', () => {
    expect(materialLabel('Iron', 'fr')).toBe('Fer');
    expect(materialLabel('Iron', 'de')).toBe('Eisen');
    expect(materialSources('Aluminum')).toEqual(materialSources('Aluminium'));
    expect(materialSources('Hephaestanite')[0]).toMatchObject({ name: 'Arial', methods: ['ship-mining'] });
    expect(materialSources('Iron')[0]).toMatchObject({ name: 'Magda', methods: ['ship-mining'] });
    expect(materialSources('unknown')).toEqual([]);
  });
});
