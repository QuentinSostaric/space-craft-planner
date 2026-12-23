import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Blueprint, CraftGoal } from '../../types';
import { usePlannerLink } from './usePlannerLink';
import type { PlannerAction, PlannerData } from './protocol';
import { usePlannerPrefs } from './local';

vi.hoisted(() => vi.resetModules());
const calls = vi.hoisted(() => ({ send: vi.fn(async (_command: string, _args: { id: number; data: PlannerData }) => undefined) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: calls.send }));
vi.mock('../../store/CraftContext', () => ({ useCraft: () => store }));
const rifle: Blueprint = {
  id: 'p4', name: 'P4-AR Rifle', manufacturer: 'Behring', category: 'fps-weapon', craftTimeSecs: 150,
  baseStats: {}, detailsLoaded: true, slots: [{
    id: 'frame', label: { en: 'Frame', fr: 'Cadre' }, requirementName: 'Iron', requiredResource: 'Iron',
    requirementType: 'resource', requiredItem: null, requiredItemClass: null, minQuality: 200,
    quantityScu: 0.02, quantityValue: 0.02, quantityUnit: 'scu', quantityMultiplier: 1, modifiers: [],
  }],
};
const first: CraftGoal = { id: 'a', blueprintId: rifle.id, blueprintName: rifle.name, category: rifle.category,
  slotAssignments: {}, qualityScore: 0, quantity: 1, projectedStats: {}, createdAt: 1 };
const store = {
  datasetLoading: false,
  goals: [first, { ...first, id: 'b' }], inventoryIds: ['p4'], blueprints: [rifle],
  activeDataset: { resources: [{ name: 'Iron' }, { name: 'Filler', isPlaceholder: true }] },
  plannerTodoItems: [{ id: 'job', title: 'Mission', relatedBlueprintId: 'p4', completed: false }],
  plannerResourceRequirements: {}, resourceProgress: { Iron: { collected: 0.03 } },
  addGoal: vi.fn(() => 'c'), updateGoal: vi.fn(), setResourceCollected: vi.fn(), addPlannerResourceRequirement: vi.fn(),
  addPlannerTodoItem: vi.fn(), ensureBlueprintDetailLoaded: vi.fn(),
};
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});
function setup() {
  const close = vi.fn();
  const view = renderHook(() => ({ ...usePlannerLink(true, close), desktop: usePlannerPrefs() }));
  const send = (action: PlannerAction, id = 14) => act(() => view.result.current.request({ id, action }));
  const data = () => calls.send.mock.calls.at(-1)![1].data;
  return { view, send, data };
}

describe('planner main webview', () => {
  it('requests each missing recipe once and ignores goals absent from the current catalog', () => {
    const { blueprints, goals } = store;
    store.blueprints = [{ ...rifle, detailsLoaded: false }, { ...rifle, id: 'other', detailsLoaded: false }];
    store.goals = [...goals, { ...first, id: 'c', blueprintId: 'removed' }];
    try {
      const { view, send, data } = setup();
      expect(store.ensureBlueprintDetailLoaded).not.toHaveBeenCalled();
      send({ type: 'subscribe' });
      expect(store.ensureBlueprintDetailLoaded).toHaveBeenCalledExactlyOnceWith(rifle.id);
      expect(data().loading).toBe(true);
      send({ type: 'move', id: 'b', direction: -1 });
      expect(store.ensureBlueprintDetailLoaded).toHaveBeenCalledTimes(1);
      store.blueprints = blueprints;
      view.rerender();
      expect(data().loading).toBe(false);
      expect(data().details).toEqual({ [rifle.id]: rifle });
      expect(store.ensureBlueprintDetailLoaded).toHaveBeenCalledTimes(1);
    } finally {
      store.blueprints = blueprints;
      store.goals = goals;
    }
  });

  it('reports an error when loading a requested recipe outside the queue fails', async () => {
    const { blueprints } = store;
    store.blueprints = [rifle, { ...rifle, id: 'other', detailsLoaded: false }];
    store.ensureBlueprintDetailLoaded.mockRejectedValueOnce(new Error('offline'));
    try {
      const { send, data } = setup();
      send({ type: 'subscribe' });
      send({ type: 'detail', id: 'other' });
      expect(store.ensureBlueprintDetailLoaded).toHaveBeenCalledExactlyOnceWith('other');
      await waitFor(() => expect(data()).toMatchObject({ loading: false, error: true }));
      expect(data().details).toEqual({ [rifle.id]: rifle });
    } finally {
      store.blueprints = blueprints;
    }
  });

  it('only publishes data within a subscription and rejects writes from previous sessions', () => {
    const { send, data, view } = setup();
    expect(calls.send).not.toHaveBeenCalled();
    send({ type: 'subscribe' });
    expect(data().blueprints[0]).toMatchObject({ owned: true, name: rifle.name });
    expect(data().resources).toEqual(['Iron']);
    send({ type: 'subscribe' }, 15);
    send({ type: 'unsubscribe' });
    send({ type: 'add', blueprintId: 'p4', quantity: 1, follow: true });
    send({ type: 'add', blueprintId: 'other', quantity: 1, follow: true }, 15);
    send({ type: 'add', blueprintId: 'p4', quantity: 100, follow: true }, 15);
    expect(store.addGoal).not.toHaveBeenCalled();
    send({ type: 'add', blueprintId: 'p4', quantity: 2, follow: true }, 15);
    expect(store.addGoal).toHaveBeenCalledWith(0, {}, 2, rifle, {});
    expect(view.result.current.desktop[0].pin).toEqual({ kind: 'goal', id: 'c' });
    send({ type: 'unsubscribe' }, 15);
    send({ type: 'add', blueprintId: 'p4', quantity: 2, follow: true }, 15);
    expect(store.addGoal).toHaveBeenCalledTimes(1);
  });

  it('allocates shared stock according to the same desktop order and protects later balances', () => {
    const { view, data, send } = setup();
    send({ type: 'subscribe' });
    act(() => view.result.current.desktop[1](p => ({ ...p, pin: { kind: 'goal', id: 'b' } })));
    expect(view.result.current.summary).toMatchObject({ percent: 50, task: 'Mission',
      needs: [{ name: 'Iron', quantity: 0.01, unit: 'scu' }] });
    send({ type: 'collect', name: 'Iron', amount: 0.02, focused: true, stock: 0.03 });
    expect(store.setResourceCollected).toHaveBeenCalledWith('Iron', 0.04);
    send({ type: 'move', id: 'b', direction: -1 });
    expect(data().goals[0].id).toBe('b');
    expect(view.result.current.summary?.percent).toBe(100);
    send({ type: 'collect', name: 'Iron', amount: 0, focused: true, stock: 0.03 });
    expect(store.setResourceCollected).toHaveBeenCalledTimes(1);
    send({ type: 'done', id: 'b', done: true });
    send({ type: 'option', key: 'showTask', value: false });
    send({ type: 'unsubscribe' });
    expect(view.result.current.summary).toMatchObject({ done: true, task: null, percent: 100 });
  });

  it('checks surplus against the actual balance and rejects stale full-queue values', () => {
    const previous = store.resourceProgress;
    store.resourceProgress = { Iron: { collected: 10 } };
    try {
      const { send, data } = setup();
      send({ type: 'subscribe' });
      send({ type: 'pin', pin: { kind: 'goal', id: 'b' } });
      expect(data().materials[0]).toMatchObject({ stock: 10, total: 0.04, collected: 0.04 });
      expect(data().focused[0]).toMatchObject({ stock: 10, total: 0.02, collected: 0.02 });
      send({ type: 'collect', name: 'Iron', amount: 0.01, focused: true, stock: 10 });
      send({ type: 'collect', name: 'Iron', amount: 0.03, focused: false, stock: 0.04 });
      expect(store.setResourceCollected).not.toHaveBeenCalled();
      send({ type: 'collect', name: 'Iron', amount: 9.99, focused: false, stock: 10 });
      expect(store.setResourceCollected).toHaveBeenCalledExactlyOnceWith('Iron', 9.99);
    } finally { store.resourceProgress = previous; }
  });

  it('recomputes edits and refuses stale drafts, wrong units and unknown ingredients', () => {
    const { send } = setup();
    send({ type: 'subscribe' });
    const base = { blueprintId: first.blueprintId, quantity: first.quantity, slotAssignments: first.slotAssignments };
    send({ type: 'edit', id: 'a', base, assignments: { bad: 500 }, quantity: 2 });
    send({ type: 'edit', id: 'a', base, assignments: { frame: 1001 }, quantity: 2 });
    send({ type: 'edit', id: 'a', base: { ...base, quantity: 3 }, assignments: { frame: 500 }, quantity: 2 });
    send({ type: 'edit', id: 'a', base: { ...base, slotAssignments: { frame: 200 } }, assignments: {}, quantity: 2 });
    expect(store.updateGoal).not.toHaveBeenCalled();
    send({ type: 'edit', id: 'a', base, assignments: { frame: 500 }, quantity: 2 });
    expect(store.updateGoal).toHaveBeenCalledWith('a', { frame: 500 }, expect.any(Number), {}, 2);
    send({ type: 'resource', name: 'Iron', quantity: 2, unit: 'count', follow: true });
    expect(store.addPlannerResourceRequirement).not.toHaveBeenCalled();
    send({ type: 'resource', name: 'Iron', quantity: 0.01, unit: 'scu', follow: true });
    expect(store.addPlannerResourceRequirement).toHaveBeenCalledWith('Iron', 0.01, 'scu');
    send({ type: 'task', title: 'Find blueprint', blueprintId: rifle.id });
    expect(store.addPlannerTodoItem).toHaveBeenCalledWith(expect.objectContaining({ source: 'mission-blueprint', relatedBlueprintName: rifle.name }));
  });

  it('sends one checklist line to the readout, rejecting stale edits and hiding it on request', async () => {
    const { view, send, data } = setup();
    send({ type: 'subscribe' });
    send({ type: 'note', title: 'Run', body: 'Private draft\n- [x] Go\n- [ ] Mine\n- [ ] Land' });
    await waitFor(() => expect(data().notes).toHaveLength(1));
    const { id, updatedAt } = data().notes[0];
    send({ type: 'pin', pin: { id, kind: 'note' } });
    send({ type: 'note', id, updatedAt: updatedAt - 1, title: 'Old', body: 'Wrong' });
    expect(view.result.current.summary).toMatchObject({ title: 'Run', task: 'Mine', percent: 33 });
    expect(JSON.stringify(view.result.current.summary)).not.toMatch(/Private|Land|Wrong/);
    send({ type: 'option', key: 'visible', value: false });
    expect(view.result.current.summary).toBeNull();
    expect(data().notes[0].title).toBe('Run');
  });
});
