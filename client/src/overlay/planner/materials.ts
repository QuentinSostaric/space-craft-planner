import type { AggregatedResource, Blueprint, CraftGoal, PlannerResourceRequirements, ResourceProgress } from '../../types';
import { aggregatePlannedResources } from '../../utils/crafting';
import type { PlannerMaterial, PlannerPin } from './protocol';

export { materialLabel, materialSources } from '../model';

// Each material has equal weight, even when some are objects and others use SCU.
export function materialPercent(rows: PlannerMaterial[]): number {
  const known = rows.filter(row => row.unit !== 'mixed' && row.total > 0);
  const sum = known.reduce((n, row) => n + Math.max(0, Math.min(1, row.collected / row.total)), 0);
  return known.length ? Math.round(100 * sum / known.length) : 0;
}

/** Project the planner's one shared balance onto the ordered queue. Manual needs
 * come last. Offset is the amount already reserved by earlier queue entries. */
export function plannerMaterials(
  goals: CraftGoal[],
  blueprints: Blueprint[],
  requirements: PlannerResourceRequirements,
  progress: Record<string, ResourceProgress>,
  pin: PlannerPin | null,
): { all: PlannerMaterial[]; focused: PlannerMaterial[] } {
  const totals = aggregatePlannedResources(goals, blueprints, requirements);
  const units = new Map(totals.map(item => [item.resourceName, item.quantityUnit]));
  function row(item: AggregatedResource, offset = 0, manual?: number): PlannerMaterial {
    const { resourceName: name, totalScu: total, minRequiredQuality: minQuality } = item;
    const unit = units.get(name) ?? item.quantityUnit;
    // Progress is keyed by name, so it cannot apportion mixed units safely.
    // Keep the entire balance for edits even if a shorter queue now requires less.
    const balance = progress[name]?.collected;
    const stock = unit !== 'mixed' && Number.isFinite(balance) ? Math.max(0, balance) : 0;
    const amount = Math.min(total, Math.max(0, stock - offset));
    return {
      name, unit, total, stock, collected: Number(amount.toFixed(6)), offset,
      method: progress[name]?.method ?? null, minQuality,
      ...(manual && Number.isFinite(manual) && manual > 0 ? { manual } : {}),
    };
  }
  const all = totals.map(item => row(item, 0, requirements[item.resourceName]?.quantity));
  if (pin?.kind === 'resource') {
    const match = all.find(material => material.name === pin.id);
    if (!match) return { all, focused: [] };
    if (!match.manual) return { all, focused: [match] };
    const manual = aggregatePlannedResources([], [], { [pin.id]: requirements[pin.id] })[0];
    const offset = Math.max(0, Number((match.total - manual.totalScu).toFixed(6)));
    return { all, focused: [row(manual, offset, match.manual)] };
  }
  const index = pin?.kind === 'goal' ? goals.findIndex(goal => goal.id === pin.id) : -1;
  if (index < 0) return { all, focused: [] };
  const previous = aggregatePlannedResources(goals.slice(0, index), blueprints, {});
  const assigned = new Map(previous.map(item => [item.resourceName, item.totalScu]));
  const focused = aggregatePlannedResources([goals[index]], blueprints, {})
    .map(item => row(item, assigned.get(item.resourceName)));
  return { all, focused };
}
