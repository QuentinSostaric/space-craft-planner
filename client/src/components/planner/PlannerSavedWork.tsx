import { PlannerPinScope, usePlannerOpen } from './PlannerPinButton';
import type { PlannerPin } from '../../overlay/planner/protocol';
import { useMemo, useState, type MouseEvent } from 'react';
import { useBlueprintDetails } from '../../hooks/useBlueprintDetails';
import { useCraft } from '../../store/CraftContext';
import { useI18n } from '../../i18n/I18nContext';
import { aggregatePlannedResources, indexGoalBlueprints } from '../../utils/crafting';
import { navigateToPath } from '../../utils/slug';
import { shouldHandleInternalLinkClick } from '../../utils/spaLinks';
import { ArrowForwardIcon } from '../../ui/icons';
import { HeaderStats } from '../ui/page/HeaderStats';
import { AppAlert } from '../ui/feedback';
import { AppButton } from '../ui/controls';
import { GoalsList } from './GoalsList';
import { useTabIndicator } from '../ui/controls/useTabIndicator';
import { ResourcesList } from './ResourcesList';
import { PlannerTodoBoard } from './PlannerTodoBoard';

type WorkView = 'goals' | 'resources' | 'tasks';

function pinnedView(pin: PlannerPin | null): WorkView | null {
  if (pin?.kind === 'goal') return 'goals';
  if (pin?.kind === 'resource') return 'resources';
  if (pin?.kind === 'task') return 'tasks';
  return null;
}

/** The craft queue, its materials and the tasks, as tabs of one panel at the top of the planner. */
export function PlannerSavedWork() {
  const { t } = useI18n();
  const { goals, blueprints, plannerResourceRequirements, plannerTodoItems } = useCraft();
  const pin = usePlannerOpen((selection) => {
    const next = pinnedView(selection);
    if (next) setView(next);
  }, true);
  const [view, setView] = useState<WorkView>(() => pinnedView(pin) ?? (goals.length ? 'goals'
    : Object.keys(plannerResourceRequirements).length ? 'resources' : plannerTodoItems.length ? 'tasks' : 'goals'));
  const aggregated = useMemo(() => aggregatePlannedResources(goals, blueprints, plannerResourceRequirements), [goals, blueprints, plannerResourceRequirements]);
  const { error, retry } = useBlueprintDetails({ goals });

  const tabIndicator = useTabIndicator([view]);
  const tabs: Array<{ id: WorkView; label: string; count: number }> = [
    { id: 'goals', label: t('Queue', 'File', 'Warteschlange'), count: goals.length },
    { id: 'resources', label: t('Materials', 'Matériaux', 'Materialien'), count: aggregated.length },
    { id: 'tasks', label: t('Tasks', 'Tâches', 'Aufgaben'), count: plannerTodoItems.length },
  ];
  const openWorkbench = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!shouldHandleInternalLinkClick(event)) return;
    event.preventDefault();
    navigateToPath('/blueprints', { mainView: 'blueprints' });
  };

  return <section className="planner-saved-work" id="planner-production" aria-label={t('Crafts & collection', 'Fabrications et collecte', 'Fertigungen & Sammlung')}>
    <div className="planner-work-tabs">
      <div ref={tabIndicator.hostRef} role="tablist" className="planner-tablist" aria-label={t('Saved work to display', 'Travail enregistré à afficher', 'Gespeicherte Arbeit anzeigen')}>
        {tabs.map((tab) => (
          <button key={tab.id} type="button" role="tab" id={`planner-tab-${tab.id}`} aria-controls={`planner-panel-${tab.id}`} aria-selected={view === tab.id} tabIndex={view === tab.id ? 0 : -1}
            onClick={() => setView(tab.id)}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
              const index = tabs.findIndex((candidate) => candidate.id === view);
              const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
              setView(next.id);
              document.getElementById(`planner-tab-${next.id}`)?.focus();
            }}>
            {tab.label}{' '}<span className="planner-tab-count">{tab.count}</span>
          </button>
        ))}
        {tabIndicator.indicator}
      </div>
      <a className="planner-work-add" href="/blueprints" onClick={openWorkbench}>
        {t('Add from the workbench', 'Ajouter depuis l’atelier', 'Aus der Werkbank hinzufügen')}<ArrowForwardIcon className="sc-arrow" aria-hidden="true" sx={{ fontSize: 14 }} />
      </a>
    </div>
    {error && <AppAlert severity="warning" action={
      <AppButton variant="ghost" size="sm" onClick={retry}>{t('Retry', 'Réessayer', 'Erneut versuchen')}</AppButton>
    }>
      {t('Some recipes could not be loaded. Material totals may be incomplete.',
        'Certaines recettes n’ont pas pu être chargées. Le total des matériaux peut être incomplet.',
        'Einige Rezepte konnten nicht geladen werden. Die Materialmengen sind möglicherweise unvollständig.')}
    </AppAlert>}
    <div className="planner-work-panel" role="tabpanel" id={`planner-panel-${view}`} aria-labelledby={`planner-tab-${view}`}>
      <PlannerPinScope>{view === 'goals' ? <GoalsList />
        : view === 'resources' ? <>
          <p className="planner-saved-work-hint">{t('Materials from your craft queue and collection requests, combined in one checklist.', 'Les matériaux de votre file de fabrication et vos demandes de collecte, réunis dans une liste à cocher.', 'Materialien aus deiner Fertigungswarteschlange und deinen Sammelanfragen in einer Checkliste.')}</p>
          <ResourcesList aggregated={aggregated} />
        </>
          : <PlannerTodoBoard />}</PlannerPinScope>
    </div>
  </section>;
}

/** Header numbers of the planner: crafts queued, materials to gather, total craft time. */
export function PlannerStats() {
  const { t } = useI18n();
  const { goals, blueprints, plannerResourceRequirements } = useCraft();
  const materials = useMemo(() => aggregatePlannedResources(goals, blueprints, plannerResourceRequirements).length, [goals, blueprints, plannerResourceRequirements]);
  const minutes = useMemo(() => {
    const byId = indexGoalBlueprints(goals, blueprints);
    const seconds = goals.reduce((sum, goal) =>
      sum + (byId.get(goal.blueprintId)?.craftTimeSecs ?? 0) * goal.quantity, 0);
    return Math.round(seconds / 60);
  }, [goals, blueprints]);
  return <HeaderStats
    label={t('Planner summary', 'Résumé du planificateur', 'Planerübersicht')}
    items={[
      { value: goals.length, label: goals.length === 1 ? t('craft', 'fabrication', 'Fertigung') : t('crafts', 'fabrications', 'Fertigungen') },
      { value: materials, label: materials === 1 ? t('material', 'matériau', 'Material') : t('materials', 'matériaux', 'Materialien') },
      { value: minutes, label: t('min of crafting', 'min de fabrication', 'Min. Fertigung') },
    ]}
  />;
}
