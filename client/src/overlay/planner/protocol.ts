import type { Blueprint, CraftGoal, PlannerTodoItem, ResourceMethod } from '../../types';
import type { PlannerNote } from '../../components/PlannerPage';
import type { OverlayNeed } from '../types';

export type PlannerPin = { kind: 'goal' | 'resource' | 'task' | 'note'; id: string };
export type PlannerPrefs = { pin: PlannerPin | null; visible: boolean; showTask: boolean; sources: boolean };
export type PlannerMaterial = {
  name: string; unit: 'scu' | 'count' | 'mixed'; total: number; collected: number; stock: number;
  offset: number; method: ResourceMethod | null; minQuality?: number | null;
  manual?: number;
};

export type PlannerSummary = {
  kind: PlannerPin['kind']; title: string; quantity: number; percent: number | null;
  needs: OverlayNeed[]; task: string | null; sources: boolean; done: boolean;
};

export type PlannerBlueprint = Pick<Blueprint, 'id' | 'name' | 'manufacturer' | 'category' | 'craftTimeSecs'> & { owned: boolean };
type CraftBase = Pick<CraftGoal, 'blueprintId' | 'quantity' | 'slotAssignments'>;

// Compare the values that the form replaces. JSON transport drops undefined
// slots, and object key order may change between webviews.
export function matchesCraft(goal: CraftGoal, base: CraftBase): boolean {
  if (!base?.slotAssignments || base.blueprintId !== goal.blueprintId || base.quantity !== goal.quantity) return false;
  const keys = new Set([...Object.keys(goal.slotAssignments), ...Object.keys(base.slotAssignments)]);
  for (const key of keys) if (goal.slotAssignments[key] !== base.slotAssignments[key]) return false;
  return true;
}

export type PlannerData = PlannerPrefs & {
  goals: CraftGoal[]; doneIds: string[]; materials: PlannerMaterial[]; focused: PlannerMaterial[];
  tasks: PlannerTodoItem[]; notes: PlannerNote[]; resources: string[];
  blueprints: PlannerBlueprint[]; details: Record<string, Blueprint>; loading: boolean; error: boolean;
};

export type PlannerAction =
  | { type: 'detail'; id: string }
  | { type: 'add'; blueprintId: string; quantity: number; follow: boolean }
  | { type: 'edit'; id: string; base: CraftBase; quantity: number; assignments: CraftGoal['slotAssignments'] }
  | { type: 'done'; id: string; done: boolean }
  | { type: 'move'; id: string; direction: 1 | -1 }
  | { type: 'remove' | 'removeTask' | 'toggleTask' | 'removeResource'; id: string }
  | { type: 'collect'; name: string; amount: number; focused: boolean; stock: number }
  | { type: 'method'; name: string; method: ResourceMethod | null }
  | { type: 'resource'; name: string; quantity: number; unit: 'scu' | 'count'; follow: boolean }
  | { type: 'task'; title: string; description?: string; blueprintId?: string }
  | { type: 'note'; id?: string; title: string; body: string; updatedAt?: number }
  | { type: 'pin'; pin: PlannerPin | null }
  | { type: 'option'; key: 'visible' | 'sources' | 'showTask'; value: boolean }
  | { type: 'open' | 'subscribe' | 'unsubscribe' };

export type PlannerProps = { data: PlannerData; send: (action: PlannerAction) => void };

// quest_planner_request checks the UTF-8 bytes of the serialized action,
// including escaped characters, title, id and version for existing notes.
export function fitsPlannerRequest(action: PlannerAction): boolean {
  return new TextEncoder().encode(JSON.stringify(action)).byteLength <= 262_144;
}
