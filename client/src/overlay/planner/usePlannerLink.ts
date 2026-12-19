import { useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useCraft } from '../../store/CraftContext';
import { LS_KEYS, type Blueprint } from '../../types';
import type { PlannerNote } from '../../components/PlannerPage';
import { calcProjectedStats, calcQualityScore } from '../../hooks/useCraftSimulator';
import { areStringArraysEqual, synchronizeOrderedIds } from '../../utils/reorder';
import { navigateToPath } from '../../utils/slug';
import { usePlannerLocal, usePlannerPrefs } from './local';
import { plannerMaterials } from './materials';
import { plannerSummary } from './summary';
import { matchesCraft, type PlannerAction, type PlannerData, type PlannerPin } from './protocol';

export type PlannerRequest = { id: number; action: PlannerAction };
const validQuantity = (n: number) => Number.isInteger(n) && n >= 1 && n <= 99;
const validAmount = (n: number, unit: string) => Number.isFinite(n) && n >= 0 && n <= 999999999
  && (unit === 'scu' || (unit === 'count' && Number.isInteger(n)));

function ordered<T>(items: T[], key: (item: T) => string, order: string[]) {
  const byId = new Map(items.map(item => [key(item), item]));
  return synchronizeOrderedIds(order, [...byId.keys()]).map(id => byId.get(id)!);
}

// All edits pass through the same CraftContext as desktop edits. The editor
// has no account permissions and can request data only while its tab is open.
export function usePlannerLink(armed: boolean, closeSettings: () => void) {
  const craft = useCraft();
  const { activeDataset, blueprints, inventoryIds, plannerTodoItems: tasks,
    plannerResourceRequirements, resourceProgress, ensureBlueprintDetailLoaded } = craft;
  const [prefs, setPrefs] = usePlannerPrefs();
  const [goalOrder, setGoalOrder] = usePlannerLocal<string[]>(LS_KEYS.PLANNER_GOAL_ORDER, []);
  const [resourceOrder] = usePlannerLocal<string[]>(LS_KEYS.PLANNER_RESOURCE_ORDER, []);
  const [doneIds, setDone] = usePlannerLocal<string[]>('itemfab:planner-done', []);
  const [notes, setNotes] = usePlannerLocal<PlannerNote[]>(LS_KEYS.PLANNER_NOTES, []);
  const [session, setSession] = useState<number | null>(null);
  const current = useRef<number | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const enabled = !!session || !!(armed && prefs.visible && prefs.pin);
  const goals = useMemo(() => enabled ? ordered(craft.goals, g => g.id, goalOrder) : [],
    [enabled, craft.goals, goalOrder]);
  // Mirror the queue's ordering rule even if its desktop tab has never
  // mounted. New recipes then go after the crafts already using the stock.
  useEffect(() => {
    if (!session || !goals.length) return;
    const ids = goals.map(goal => goal.id);
    if (!areStringArraysEqual(goalOrder, ids)) setGoalOrder(ids);
  }, [session, goals, goalOrder, setGoalOrder]);
  const { all, focused } = useMemo(() => enabled
    ? plannerMaterials(goals, blueprints, plannerResourceRequirements, resourceProgress, prefs.pin)
    : { all: [], focused: [] }, [enabled, goals, blueprints, plannerResourceRequirements, resourceProgress, prefs.pin]);
  const materials = useMemo(() => ordered(all, r => r.name, resourceOrder), [all, resourceOrder]);
  const summary = useMemo(() => enabled ? plannerSummary({ ...prefs, goals, doneIds, tasks, notes, focused }) : null,
    [enabled, prefs, goals, doneIds, tasks, notes, focused]);

  const catalog = useMemo(() => {
    if (!session) return [];
    const owned = new Set(inventoryIds);
    return blueprints.map(({ id, name, manufacturer, category, craftTimeSecs }) =>
      ({ id, name, manufacturer, category, craftTimeSecs, owned: owned.has(id) }));
  }, [session, inventoryIds, blueprints]);
  const resources = useMemo(() => session ? [...new Set(activeDataset.resources
    .filter(r => !r.isPlaceholder).map(r => r.name))].sort() : [], [session, activeDataset.resources]);
  const ids = useMemo(() => new Set([...goals.map(goal => goal.blueprintId), ...(detail ? [detail] : [])]), [goals, detail]);
  const details = useMemo(() => {
    const result: Record<string, Blueprint> = {};
    if (session) for (const bp of blueprints) {
      if (ids.has(bp.id) && bp.detailsLoaded) result[bp.id] = bp;
    }
    return result;
  }, [session, ids, blueprints]);

  // When tracking is off useOverlayPlan is not mounted. Load queue details
  // on demand there too. Ignore completions from a previous editor or dataset.
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!session) return;
    let disposed = false;
    let completion: number | undefined;
    const missing = [...ids].filter(id => !details[id] && blueprints.some(bp => bp.id === id));
    setLoading(missing.length > 0);
    setError(false);
    if (missing.length) {
      const failed = () => {
        if (!disposed) { setLoading(false); setError(true); }
      };
      // The store publishes loaded recipes in a React transition. A deduplicated
      // request can resolve before that transition commits. Allow it to settle.
      void Promise.all(missing.map(id => ensureBlueprintDetailLoaded(id))).then(() => {
        if (!disposed) completion = window.setTimeout(failed, 1500);
      }, failed);
    }
    return () => { disposed = true; window.clearTimeout(completion); };
  }, [session, ids, details, blueprints, ensureBlueprintDetailLoaded, retry]);

  useEffect(() => {
    if (!session) return;
    const pinned = summary || (prefs.pin && !prefs.visible && plannerSummary({ ...prefs, visible: true, goals, doneIds, tasks, notes, focused }));
    const data: PlannerData = { ...prefs, pin: pinned ? prefs.pin : null, goals, doneIds, materials, focused, tasks, notes, resources,
      blueprints: catalog, details, loading: loading || craft.datasetLoading, error: error || !!craft.datasetError };
    void invoke('quest_planner_snapshot', { id: session, data }).catch(() => {
      // The editor can close between a local update and delivery.
    });
  }, [session, prefs, summary, goals, doneIds, materials, focused, tasks, notes, resources, catalog, details, loading,
    error, craft.datasetLoading, craft.datasetError]);

  function follow(pin: PlannerPin | null) {
    setPrefs(prev => ({ ...prev, visible: true, pin }));
  }
  function removed(kind: PlannerPin['kind'], id: string) {
    if (prefs.pin?.kind === kind && prefs.pin.id === id) follow(null);
  }
  function request({ id, action: a }: PlannerRequest) {
    if (!a || !Number.isSafeInteger(id) || id < 1) return;
    if (a.type === 'subscribe' || a.type === 'unsubscribe') {
      if (a.type === 'unsubscribe' && current.current !== id) return;
      current.current = a.type === 'subscribe' ? id : null;
      setSession(current.current);
      setDetail(null);
      setError(false);
      return;
    }
    if (current.current !== id || session !== id) return;
    const goal = 'id' in a && goals.find(g => g.id === a.id);
    switch (a.type) {
      case 'open':
        closeSettings();
        navigateToPath('/planner#planner-production');
        window.dispatchEvent(new Event('itemfab:planner-open'));
        break;
      case 'pin': {
        const p = a.pin;
        if (p === null || (p?.kind === 'goal' && goals.some(g => g.id === p.id))
          || (p?.kind === 'resource' && all.some(m => m.name === p.id))
          || (p?.kind === 'note' && notes.some(n => n.id === p.id))
          || (p?.kind === 'task' && tasks.some(t => t.id === p.id))) follow(p && { kind: p.kind, id: p.id });
        break;
      }
      case 'option':
        if (['visible', 'sources', 'showTask'].includes(a.key) && typeof a.value === 'boolean') {
          setPrefs(prev => ({ ...prev, [a.key]: a.value }));
        }
        break;
      case 'detail':
        if (blueprints.some(bp => bp.id === a.id)) { setDetail(a.id); setRetry(n => n + 1); }
        break;
      case 'add': {
        const bp = blueprints.find(b => b.id === a.blueprintId && b.detailsLoaded);
        if (!bp || !validQuantity(a.quantity)) return;
        const goalId = craft.addGoal(calcQualityScore(bp, {}), calcProjectedStats(bp, {}), a.quantity, bp, {});
        if (goalId && a.follow) follow({ kind: 'goal', id: goalId });
        break;
      }
      case 'edit': {
        if (!goal || !matchesCraft(goal, a.base) || !validQuantity(a.quantity)
          || !a.assignments || typeof a.assignments !== 'object') return;
        const bp = details[goal.blueprintId];
        if (!bp) return;
        const assignments: Record<string, number> = {};
        for (const [key, value] of Object.entries(a.assignments)) {
          if (!bp.slots.some(s => s.id === key) || typeof value !== 'number'
            || !Number.isFinite(value) || value < 0 || value > 1000) return;
          assignments[key] = value;
        }
        craft.updateGoal(goal.id, assignments, calcQualityScore(bp, assignments), calcProjectedStats(bp, assignments), a.quantity);
        break;
      }
      case 'done':
        if (goal && typeof a.done === 'boolean') setDone(prev => a.done
          ? [...new Set([...prev, goal.id])] : prev.filter(key => key !== goal.id));
        break;
      case 'move':
        if (goal && (a.direction === 1 || a.direction === -1)) setGoalOrder(prev => {
          const order = synchronizeOrderedIds(prev, goals.map(g => g.id));
          const from = order.indexOf(goal.id);
          const to = from + a.direction;
          if (to >= 0 && to < order.length) [order[from], order[to]] = [order[to], order[from]];
          return order;
        });
        break;
      case 'remove':
        if (goal) { craft.removeGoal(goal.id); removed('goal', goal.id); }
        break;
      case 'collect': {
        const row = (a.focused ? focused : all).find(r => r.name === a.name);
        if (!row || !validAmount(a.amount, row.unit) || row.stock !== a.stock) return;
        if (a.focused && (row.stock < row.offset || row.stock > Number((row.offset + row.total).toFixed(6)))) return;
        if (a.amount > (a.focused ? row.total : Math.max(row.stock, row.total))
          || a.amount === (a.focused ? row.collected : row.stock)) return;
        craft.setResourceCollected(row.name, Number((row.offset + a.amount).toFixed(6)));
        break;
      }
      case 'method':
        if (all.some(r => r.name === a.name) && (a.method === null || ['mission', 'mining', 'dismantle', 'buy'].includes(a.method))) {
          craft.setResourceMethod(a.name, a.method);
        }
        break;
      case 'resource': {
        const old = all.find(r => r.name === a.name);
        if (!resources.includes(a.name) || !validAmount(a.quantity, a.unit) || a.quantity < 0.001
          || (old && old.unit !== a.unit)) return;
        craft.addPlannerResourceRequirement(a.name, a.quantity, a.unit);
        if (a.follow) follow({ kind: 'resource', id: a.name });
        break;
      }
      case 'removeResource':
        if (all.some(r => r.name === a.id && r.manual)) {
          craft.clearPlannerResourceRequirement(a.id);
          removed('resource', a.id);
        }
        break;
      case 'task': {
        const bp = blueprints.find(b => b.id === a.blueprintId);
        if (typeof a.title !== 'string' || !a.title.trim() || (a.blueprintId && !bp)
          || (a.description != null && typeof a.description !== 'string')) return;
        craft.addPlannerTodoItem({ title: a.title.trim(), description: a.description,
          source: bp ? 'mission-blueprint' : 'manual', relatedBlueprintId: bp?.id, relatedBlueprintName: bp?.name });
        break;
      }
      case 'toggleTask':
        if (tasks.some(t => t.id === a.id)) craft.togglePlannerTodoItem(a.id);
        break;
      case 'removeTask':
        if (tasks.some(t => t.id === a.id)) { craft.removePlannerTodoItem(a.id); removed('task', a.id); }
        break;
      case 'note': {
        if (typeof a.title !== 'string' || typeof a.body !== 'string') return;
        const { title, body } = a;
        setNotes(prev => a.id ? prev.map(n => n.id === a.id && a.updatedAt === n.updatedAt
          ? { ...n, title, body, updatedAt: Math.max(n.updatedAt + 1, Date.now()) } : n)
          : [{ id: crypto.randomUUID(), title, body, updatedAt: Date.now(), pinned: false, tag: 'note' }, ...prev]);
        break;
      }
    }
  }
  return { request, summary, subscribed: !!session };
}
