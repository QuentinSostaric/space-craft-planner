import { useMemo, useState } from 'react';
import type { MissionOperation, OperationStep } from '../../types/missionOperations';

export interface StepState {
  step: OperationStep;
  index: number;
  done: boolean;
  /** Every step it depends on is done. Locked steps can still be ticked: the game is the source of truth. */
  available: boolean;
  /** Titles of the unfinished steps it waits for. */
  waitingFor: OperationStep[];
}

/**
 * Progress for one operation, stored under the historical key so players keep
 * what they ticked before the redesign. Optional steps never count toward the total.
 */
export function useOperationProgress(operation: MissionOperation, buildNumber: string) {
  const storageKey = `itemfab:operation:${buildNumber}:${operation.id}`;
  const [checked, setChecked] = useState<string[]>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      return Array.isArray(stored) ? [...new Set(stored.filter((id): id is string => typeof id === 'string' && operation.steps.some((step) => step.id === id)))] : [];
    } catch { return []; }
  });
  const firstOpen = (ids: string[]) => operation.steps.findIndex((step) => !step.optional && !ids.includes(step.id));
  const [activeStep, setActiveStep] = useState(() => Math.max(0, firstOpen(checked)));
  const [undo, setUndo] = useState<{ checked: string[]; activeStep: number } | null>(null);

  const [saveFailed, setSaveFailed] = useState(false);
  const save = (next: string[]) => {
    setChecked(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  };

  const states: StepState[] = useMemo(() => operation.steps.map((step, index) => {
    const waitingFor = step.dependsOn
      .filter((id) => !checked.includes(id))
      .map((id) => operation.steps.find((candidate) => candidate.id === id))
      .filter((candidate): candidate is OperationStep => Boolean(candidate));
    return { step, index, done: checked.includes(step.id), available: waitingFor.length === 0, waitingFor };
  }), [checked, operation.steps]);

  const required = operation.steps.filter((step) => !step.optional);
  const requiredDone = required.filter((step) => checked.includes(step.id)).length;
  const complete = required.length > 0 && requiredDone === required.length;

  function complete_(stepId: string) {
    if (checked.includes(stepId)) return;
    setUndo({ checked, activeStep });
    const next = [...checked, stepId];
    save(next);
    const index = firstOpen(next);
    if (index >= 0) setActiveStep(index);
  }
  function reopen(stepId: string) {
    setUndo({ checked, activeStep });
    save(checked.filter((id) => id !== stepId));
  }
  function restore() {
    if (!undo) return false;
    save(undo.checked);
    setActiveStep(undo.activeStep);
    setUndo(null);
    return true;
  }
  function reset() {
    setUndo({ checked, activeStep });
    save([]);
    setActiveStep(Math.max(0, operation.steps.findIndex((step) => !step.optional)));
  }

  return {
    checked, states, activeStep, setActiveStep, saveFailed,
    requiredTotal: required.length, requiredDone, complete,
    canUndo: Boolean(undo),
    completeStep: complete_, reopen, restore, reset,
  };
}
