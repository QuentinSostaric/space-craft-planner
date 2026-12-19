import { PlannerPinButton } from './PlannerPinButton';
import { memo, useMemo, type DragEventHandler, type SyntheticEvent } from 'react';
import { AddIcon, CheckIcon, DeleteOutlineIcon, DragIndicatorIcon, EditOutlinedIcon, RemoveIcon } from '../../ui/icons';
import { useCraft } from '../../store/CraftContext';
import { loc, useI18n } from '../../i18n/I18nContext';
import { CATEGORY_LABELS, type CraftGoal } from '../../types';
import { shouldHandleInternalLinkClick } from '../../utils/spaLinks';
import { qualityGrade } from '../../utils/qualityGrade';

interface GoalCardProps {
  goal: CraftGoal;
  isActive: boolean;
  done: boolean;
  onDoneChange: (done: boolean) => void;
  onRemove: () => void;
  onQtyChange: (quantity: number) => void;
  onEdit: () => void;
  onSelect: () => void;
  href: string;
  isDragging?: boolean;
  isDropTarget?: boolean;
  onDragOver?: DragEventHandler<HTMLElement>;
  onDrop?: DragEventHandler<HTMLElement>;
  dragHandleProps?: {
    draggable: boolean;
    onDragStart: DragEventHandler<HTMLElement>;
    onDragEnd: DragEventHandler<HTMLElement>;
  };
}

function stopPropagation(event: SyntheticEvent) {
  event.stopPropagation();
}

function formatCraftTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  if (!minutes) return `${rest} s`;
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
}

/**
 * One craft of the queue: handle, a labelled "Done" box, identity, quality,
 * quantity stepper, then edit and remove. The row itself reopens the craft.
 */
export const GoalCard = memo(function GoalCard({
  goal,
  isActive,
  done,
  onDoneChange,
  onRemove,
  onQtyChange,
  onEdit,
  onSelect,
  href,
  isDragging = false,
  isDropTarget = false,
  onDragOver,
  onDrop,
  dragHandleProps,
}: GoalCardProps) {
  const { blueprints } = useCraft();
  const { t, lang } = useI18n();
  const blueprint = useMemo(() => blueprints.find((b) => b.id === goal.blueprintId), [blueprints, goal.blueprintId]);
  const grade = qualityGrade(goal.qualityScore);
  const subline = [
    blueprint?.manufacturer,
    loc(CATEGORY_LABELS[goal.category], lang),
    blueprint?.craftTimeSecs ? formatCraftTime(blueprint.craftTimeSecs) : null,
  ].filter(Boolean).join(' · ');

  return (
    <div
      className="planner-goal"
      data-goal-card="true"
      data-active={isActive}
      data-done={done}
      data-dragging={isDragging}
      data-drop-target={isDropTarget}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <a
        className="planner-goal-link"
        href={href}
        aria-label={t(`Craft: ${goal.blueprintName}`, `Fabrication : ${goal.blueprintName}`, `Fertigung: ${goal.blueprintName}`)}
        onClick={(event) => {
          if (!shouldHandleInternalLinkClick(event)) return;
          event.preventDefault();
          onSelect();
        }}
      />
      {dragHandleProps && (
        <span
          className="planner-goal-handle"
          {...dragHandleProps}
          onClick={stopPropagation}
          onMouseDown={stopPropagation}
          title={t('Drag to reorder', 'Glisser pour réordonner', 'Zum Sortieren ziehen')}
        >
          <DragIndicatorIcon sx={{ fontSize: 16 }} />
        </span>
      )}
      <label className="planner-goal-done" onClick={stopPropagation}>
        <input type="checkbox" checked={done} onChange={(event) => onDoneChange(event.currentTarget.checked)} />
        <span className="planner-goal-box" aria-hidden="true"><CheckIcon sx={{ fontSize: 14 }} /></span>
        <span className="if-visually-hidden">{t(`Done: ${goal.blueprintName}`, `Fait : ${goal.blueprintName}`, `Erledigt: ${goal.blueprintName}`)}</span>
      </label>
      <span className="planner-goal-identity">
        <strong>{goal.blueprintName}</strong>
        <small>{subline}</small>
      </span>
      <span className="planner-goal-quality" data-tone={grade.tone}>
        {loc(grade.label, lang)} · Q {goal.qualityScore}
      </span>
      <span className="planner-goal-stepper" onClick={stopPropagation}>
        <button type="button" onClick={() => onQtyChange(Math.max(1, goal.quantity - 1))} disabled={goal.quantity <= 1} aria-label={t('Decrease', 'Réduire', 'Verringern')}>
          <RemoveIcon sx={{ fontSize: 14 }} />
        </button>
        <output aria-label={t('Craft quantity', 'Quantité à fabriquer', 'Fertigungsmenge')}>×{goal.quantity}</output>
        <button type="button" onClick={() => onQtyChange(Math.min(99, goal.quantity + 1))} disabled={goal.quantity >= 99} aria-label={t('Increase', 'Augmenter', 'Erhöhen')}>
          <AddIcon sx={{ fontSize: 14 }} />
        </button>
      </span>
      <span className="planner-goal-actions">
        <PlannerPinButton kind="goal" id={goal.id} name={goal.blueprintName} />
        <button type="button" onClick={(event) => { stopPropagation(event); onEdit(); }} aria-label={`${t('Edit', 'Modifier', 'Bearbeiten')} ${goal.blueprintName}`} title={t('Edit', 'Modifier', 'Bearbeiten')}>
          <EditOutlinedIcon sx={{ fontSize: 16 }} />
        </button>
        <button type="button" className="planner-goal-remove" onClick={(event) => { stopPropagation(event); onRemove(); }} aria-label={`${t('Remove', 'Retirer', 'Entfernen')} ${goal.blueprintName}`} title={t('Remove', 'Retirer', 'Entfernen')}>
          <DeleteOutlineIcon sx={{ fontSize: 16 }} />
        </button>
      </span>
    </div>
  );
});
