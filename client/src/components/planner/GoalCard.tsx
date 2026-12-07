import { Box, IconButton, Typography, useTheme, motion } from '../../ui/system';
import { Card, CardContent } from '../ui/primitives';
import { AddIcon, DeleteOutlineIcon, DragIndicatorIcon, EditOutlinedIcon, RemoveIcon } from '../../ui/icons';
import { memo, useCallback, useMemo, type DragEventHandler, type SyntheticEvent } from 'react';
import { useCraft } from '../../store/CraftContext';
import { useI18n } from '../../i18n/I18nContext';
import { CategoryBadge } from '../ui/Badge';
import type { CraftGoal } from '../../types';
import { FONT_HEADING, FONT_MONO, TEXT_LABEL} from '../../theme';
import { shouldHandleInternalLinkClick } from '../../utils/spaLinks';
import { PlannerNumberInput } from './PlannerControls';

interface GoalCardProps {
  goal: CraftGoal;
  isActive: boolean;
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

export const GoalCard = memo(function GoalCard({
  goal,
  isActive,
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
  const { t } = useI18n();
  const theme = useTheme();
  const blueprint = useMemo(() => blueprints.find((b) => b.id === goal.blueprintId), [blueprints, goal.blueprintId]);

  // useCallback kept here so the identity is stable across re-renders (no deps needed — fn is module-level)
  const handleStopPropagation = useCallback(stopPropagation, []);

  return (
    <Card
      data-goal-card="true"
      sx={{
        position: 'relative',
        cursor: isDragging ? 'grabbing' : 'pointer',
        borderColor: isActive ? theme.palette.primary.main : theme.palette.ui.border,
        backgroundColor: isActive ? theme.palette.ui.surface2 : theme.palette.ui.surface1,
        transition: motion(['border-color', 'background-color', 'transform', 'opacity', 'box-shadow']),
        transform: isDragging ? 'scale(0.985)' : 'none',
        opacity: isDragging ? 0.7 : 1,
        boxShadow: isDropTarget ? `0 0 0 1px ${theme.palette.primary.main}` : undefined,
        '&:hover': { borderColor: theme.palette.ui.borderStrong },
      }}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <Box
        component="a"
        href={href}
        aria-label={t(`Craft: ${goal.blueprintName}`, `Fabrication : ${goal.blueprintName}`, `Fertigung: ${goal.blueprintName}`)}
        onClick={(event) => {
          if (!shouldHandleInternalLinkClick(event)) return;
          event.preventDefault();
          onSelect();
        }}
        sx={{
          position: 'absolute',
          inset: 0,
          zIndex: 1,
          borderRadius: 'inherit',
          '&:focus-visible': {
            outline: `2px solid ${theme.palette.primary.main}`,
            outlineOffset: -2,
          },
        }}
      />
      <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
          {dragHandleProps && (
            <Box
              component="span"
              {...dragHandleProps}
              onClick={handleStopPropagation}
              onMouseDown={handleStopPropagation}
              title={t('Drag to reorder', 'Glisser pour réordonner', 'Zum Sortieren ziehen')}
              sx={{
                position: 'relative',
                zIndex: 2,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'text.disabled',
                cursor: isDragging ? 'grabbing' : 'grab',
                flexShrink: 0,
              }}
            >
              <DragIndicatorIcon sx={{ fontSize: '1rem' }} />
            </Box>
          )}
          {blueprint && <CategoryBadge category={blueprint.category} iconOnly />}
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontFamily: FONT_HEADING, fontWeight: 700, fontSize: '.85rem', lineHeight: 1.2 }}>
              {goal.blueprintName}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary', fontFamily: FONT_MONO, fontSize: TEXT_LABEL }}>
              {t('Quality index:', 'Indice de qualité :', 'Qualitätsindex:')} <strong>{goal.qualityScore}</strong>/1000
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', gap: 0.25, position: 'relative', zIndex: 2 }}>
            <IconButton
              size="small"
              onClick={(event) => { handleStopPropagation(event); onEdit(); }}
              aria-label={`${t('Edit', 'Modifier', 'Bearbeiten')} ${goal.blueprintName}`}
              sx={{ minWidth: 44, minHeight: 44 }}
            >
              <EditOutlinedIcon sx={{ fontSize: 15 }} />
            </IconButton>
            <IconButton
              size="small"
              onClick={(event) => { handleStopPropagation(event); onRemove(); }}
              aria-label={`${t('Remove', 'Retirer', 'Entfernen')} ${goal.blueprintName}`}
              sx={{ minWidth: 44, minHeight: 44, color: 'text.secondary', '&:hover': { color: 'error.main' } }}
            >
              <DeleteOutlineIcon sx={{ fontSize: 15 }} />
            </IconButton>
          </Box>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.5 }}>
          <Typography variant="caption" sx={{ fontWeight: 600, color: 'text.secondary', fontSize: TEXT_LABEL }}>
            {t('Qty', 'Qté', 'Menge')}
          </Typography>
          <IconButton
            size="small"
            onClick={(event) => { handleStopPropagation(event); onQtyChange(Math.max(1, goal.quantity - 1)); }}
            aria-label={t('Decrease', 'Réduire', 'Verringern')}
            sx={{ width: 44, height: 44, position: 'relative', zIndex: 2 }}
          >
            <RemoveIcon sx={{ fontSize: 12 }} />
          </IconButton>
          <Box onClick={handleStopPropagation} onFocus={handleStopPropagation} sx={{ position: 'relative', zIndex: 2 }}>
            <PlannerNumberInput
              value={goal.quantity}
              onValueChange={(value) => {
                if (value !== '') onQtyChange(Math.max(1, Math.min(99, Math.round(value))));
              }}
              onBlur={(value) => onQtyChange(value === '' ? 1 : Math.max(1, Math.min(99, Math.round(value))))}
              min={1}
              max={99}
              step={1}
              ariaLabel={t('Craft quantity', 'Quantité à fabriquer', 'Fertigungsmenge')}
              sx={{ width: 64, textAlign: 'center', fontSize: '.75rem' }}
            />
          </Box>
          <IconButton
            size="small"
            onClick={(event) => { handleStopPropagation(event); onQtyChange(Math.min(99, goal.quantity + 1)); }}
            aria-label={t('Increase', 'Augmenter', 'Erhöhen')}
            sx={{ width: 44, height: 44, position: 'relative', zIndex: 2 }}
          >
            <AddIcon sx={{ fontSize: 12 }} />
          </IconButton>
        </Box>
      </CardContent>
    </Card>
  );
});
