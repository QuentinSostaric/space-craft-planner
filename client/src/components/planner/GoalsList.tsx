import { useCallback, useEffect, useMemo, useState, type DragEvent } from 'react';
import { useLocalPersist } from '../../hooks/useLocalPersist';
import { useCraft } from '../../store/CraftContext';
import { useI18n } from '../../i18n/I18nContext';
import { LS_KEYS } from '../../types';
import { areStringArraysEqual, moveIdBefore, synchronizeOrderedIds } from '../../utils/reorder';
import { GoalCard } from './GoalCard';
import { GoalEditModal } from './GoalEditModal';
import { navigateToPath, toSlug } from '../../utils/slug';

export function GoalsList() {
  const { goals, activeBlueprint, removeGoal, updateGoalQuantity, selectGoalBlueprint } = useCraft();
  const { t } = useI18n();
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [goalOrder, setGoalOrder] = useLocalPersist<string[]>(LS_KEYS.PLANNER_GOAL_ORDER, []);
  const [draggedGoalId, setDraggedGoalId] = useState<string | null>(null);
  const [dropGoalId, setDropGoalId] = useState<string | null>(null);
  const editingGoal = goals.find((g) => g.id === editingGoalId) ?? null;
  const goalIds = useMemo(() => goals.map((goal) => goal.id), [goals]);

  useEffect(() => {
    setGoalOrder((previous) => {
      const next = synchronizeOrderedIds(previous, goalIds);
      return areStringArraysEqual(previous, next) ? previous : next;
    });
  }, [goalIds, setGoalOrder]);

  const orderedGoals = useMemo(() => {
    const goalById = new Map(goals.map((goal) => [goal.id, goal]));
    return synchronizeOrderedIds(goalOrder, goalIds)
      .map((goalId) => goalById.get(goalId))
      .filter((goal): goal is NonNullable<typeof goal> => Boolean(goal));
  }, [goalIds, goalOrder, goals]);

  // A removed craft folds away first (the next rows move up), then leaves the queue;
  // the undo message comes from removeGoal itself.
  const [leavingId, setLeavingId] = useState<string | null>(null);
  const removeWithFold = useCallback((goalId: string) => {
    setLeavingId(goalId);
    window.setTimeout(() => { removeGoal(goalId); setLeavingId(null); }, 220);
  }, [removeGoal]);

  // "Done" is a local mark on this device: it dims the craft without removing it from the queue.
  const [doneIds, setDoneIds] = useLocalPersist<string[]>('itemfab:planner-done', []);
  const doneSet = useMemo(() => new Set(doneIds), [doneIds]);
  const setDone = useCallback((goalId: string, done: boolean) => {
    setDoneIds((previous) => done ? [...new Set([...previous, goalId])] : previous.filter((id) => id !== goalId));
  }, [setDoneIds]);

  const handleDragStart = useCallback(
    (goalId: string) => (event: DragEvent<HTMLElement>) => {
      setDraggedGoalId(goalId);
      setDropGoalId(goalId);
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', goalId);

      const previewElement = event.currentTarget.closest('[data-goal-card="true"]');
      if (previewElement instanceof HTMLElement) {
        const rect = previewElement.getBoundingClientRect();
        event.dataTransfer.setDragImage(
          previewElement,
          event.clientX - rect.left,
          event.clientY - rect.top,
        );
      }
    },
    [],
  );

  const handleDragOver = useCallback(
    (goalId: string) => (event: DragEvent<HTMLElement>) => {
      event.preventDefault();
      const currentDraggedGoalId = draggedGoalId ?? event.dataTransfer.getData('text/plain');
      if (!currentDraggedGoalId || currentDraggedGoalId === goalId) {
        return;
      }
      event.dataTransfer.dropEffect = 'move';
      setDropGoalId(goalId);
      setGoalOrder((previous) => {
        const synced = synchronizeOrderedIds(previous, goalIds);
        const next = moveIdBefore(synced, currentDraggedGoalId, goalId);
        return areStringArraysEqual(synced, next) ? synced : next;
      });
    },
    [draggedGoalId, goalIds, setGoalOrder],
  );

  const handleDrop = useCallback(
    (goalId: string) => (event: DragEvent<HTMLElement>) => {
      event.preventDefault();
      const currentDraggedGoalId = draggedGoalId ?? event.dataTransfer.getData('text/plain');
      if (!currentDraggedGoalId || currentDraggedGoalId === goalId) {
        setDraggedGoalId(null);
        setDropGoalId(null);
        return;
      }

      setGoalOrder((previous) => {
        const synced = synchronizeOrderedIds(previous, goalIds);
        const next = moveIdBefore(synced, currentDraggedGoalId, goalId);
        return areStringArraysEqual(synced, next) ? synced : next;
      });
      setDraggedGoalId(null);
      setDropGoalId(null);
    },
    [draggedGoalId, goalIds, setGoalOrder],
  );

  const handleDragEnd = useCallback(() => {
    setDraggedGoalId(null);
    setDropGoalId(null);
  }, []);

  return (
    <div className="planner-goal-list">
      {orderedGoals.length === 0 && (
        <p className="planner-goal-empty">
          {t('No craft in the queue yet. Add one from the workbench.', 'Aucune fabrication dans la file. Ajoutez-en une depuis l’atelier.', 'Noch keine Fertigung in der Warteschlange. Füge eine aus der Werkbank hinzu.')}
        </p>
      )}
      {orderedGoals.map((goal) => (
        <div key={goal.id} className="sc-collapse" data-leaving={leavingId === goal.id}>
        <GoalCard
          goal={goal}
          isActive={activeBlueprint?.id === goal.blueprintId}
          done={doneSet.has(goal.id)}
          onDoneChange={(done) => setDone(goal.id, done)}
          onRemove={() => removeWithFold(goal.id)}
          onQtyChange={(qty) => updateGoalQuantity(goal.id, qty)}
          onEdit={() => setEditingGoalId(goal.id)}
          onSelect={() => { selectGoalBlueprint(goal.id); navigateToPath(`/item/${toSlug(goal.blueprintName)}?goal=${encodeURIComponent(goal.id)}`, { mainView: 'fabricator' }); }}
          href={`/item/${toSlug(goal.blueprintName)}?goal=${encodeURIComponent(goal.id)}`}
          isDragging={draggedGoalId === goal.id}
          isDropTarget={dropGoalId === goal.id && draggedGoalId !== goal.id}
          onDragOver={handleDragOver(goal.id)}
          onDrop={handleDrop(goal.id)}
          dragHandleProps={{
            draggable: true,
            onDragStart: handleDragStart(goal.id),
            onDragEnd: handleDragEnd,
          }}
        />
        </div>
      ))}
      {editingGoal && (
        <GoalEditModal goal={editingGoal} onClose={() => setEditingGoalId(null)} />
      )}
    </div>
  );
}
