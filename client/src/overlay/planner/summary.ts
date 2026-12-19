import { materialPercent } from './materials';
import type { PlannerData, PlannerSummary } from './protocol';

type Selection = Pick<PlannerData, 'pin' | 'visible' | 'sources' | 'showTask' | 'goals' | 'doneIds' | 'tasks' | 'notes' | 'focused'>;
const short = (text: string) => text.trim().slice(0, 400);

export function plannerSummary(data: Selection): PlannerSummary | null {
  const { pin, visible, showTask, sources, goals, tasks, doneIds, notes, focused } = data;
  if (!visible || !pin) return null;
  const { kind, id } = pin;
  const base: PlannerSummary = { kind, title: '', quantity: 1, percent: null, done: false, needs: [], task: null, sources };
  if (kind === 'task') {
    const item = tasks.find(t => t.id === id);
    return item ? { ...base, title: short(item.title), done: item.completed } : null;
  }
  if (kind === 'note') {
    const note = notes.find(n => n.id === id);
    if (!note) return null;
    const checks = note.body.split(/\r?\n/).filter(line => /^- \[[ xX]\] /.test(line));
    const remaining = checks.filter(line => line.startsWith('- [ ] '));
    return {
      ...base, title: short(note.title), done: checks.length > 0 && !remaining.length,
      percent: checks.length ? Math.round((checks.length - remaining.length) * 100 / checks.length) : null,
      task: showTask && remaining.length ? short(remaining[0].slice(6)) : null,
    };
  }
  const goal = kind === 'goal' ? goals.find(g => g.id === id) : null;
  if (!goal && !(kind === 'resource' && focused.some(row => row.name === id))) return null;
  const next = (goal && tasks.find(t => !t.completed && t.relatedBlueprintId === goal.blueprintId))
    ?? tasks.find(t => !t.completed && !t.relatedBlueprintId);
  const known = focused.some(row => row.unit !== 'mixed' && row.total > 0);
  const needs = focused.flatMap(({ name, unit, total, collected }) => {
    const quantity = Number((total - collected).toFixed(6));
    return quantity > 0 ? [{ name, quantity, unit }] : [];
  });
  return {
    ...base, title: short(goal?.blueprintName ?? id), quantity: goal?.quantity ?? 1, needs,
    task: showTask && next ? short(next.title) : null, percent: known ? materialPercent(focused) : null,
    done: goal ? doneIds.includes(id) : known && !needs.length,
  };
}
