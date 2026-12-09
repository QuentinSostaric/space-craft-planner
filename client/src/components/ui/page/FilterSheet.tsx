import type { ReactNode } from 'react';
import { AppButton } from '../controls';
import { AppDialog } from '../overlays';

export interface FilterSheetGroup {
  key: string;
  title: string;
  children: ReactNode;
}

/**
 * Filters that do not fit the toolbar, in a side sheet sliding from the right:
 * named groups, then "Clear all" and "Show results".
 */
export function FilterSheet({
  open,
  onOpenChange,
  title,
  groups,
  clearLabel,
  showLabel,
  closeLabel,
  onClear,
  canClear,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  groups: FilterSheetGroup[];
  clearLabel: string;
  showLabel: string;
  closeLabel: string;
  onClear: () => void;
  canClear: boolean;
}) {
  return (
    <AppDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      closeLabel={closeLabel}
      position="right"
      width="min(400px, 100vw)"
      footer={(
        <div className="filter-sheet-footer">
          <AppButton variant="ghost" onClick={onClear} disabled={!canClear}>{clearLabel}</AppButton>
          <AppButton variant="primary" onClick={() => onOpenChange(false)}>{showLabel}</AppButton>
        </div>
      )}
    >
      <div className="filter-sheet">
        {groups.map((group) => (
          <section key={group.key} className="filter-sheet-group" aria-label={group.title}>
            <h3>{group.title}</h3>
            <div className="filter-sheet-fields">{group.children}</div>
          </section>
        ))}
      </div>
    </AppDialog>
  );
}
