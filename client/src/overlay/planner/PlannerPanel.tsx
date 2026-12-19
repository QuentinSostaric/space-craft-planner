import { useLayoutEffect, useRef, useState } from 'react';
import { AppButton, AppCheckbox, AppToggleGroup } from '../../components/ui/controls';
import { useI18n } from '../../i18n/I18nContext';
import { StarDeckLabel } from '../StarDeckIcon';
import { AddBlueprint, EditCraft, CraftQueue, CraftTitle } from './PlannerCrafts';
import { AddResource, MaterialList } from './PlannerMaterials';
import { PlannerTasks } from './PlannerTasks';
import { materialLabel } from './materials';
import type { PlannerProps } from './protocol';
import './PlannerPanel.css';

type Tab = 'queue' | 'materials' | 'tasks';
type Form = 'blueprint' | 'resource' | { edit: string } | null;

export function PlannerPanel({ data, send }: PlannerProps) {
  const { t, lang } = useI18n();
  const { pin } = data;
  const [tab, setTab] = useState<Tab>(() => pin?.kind === 'task' || pin?.kind === 'note' ? 'tasks'
    : data.materials.length || pin ? 'materials' : 'queue');
  const [form, setForm] = useState<Form>(null);
  const [wholeQueue, setWholeQueue] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const goal = pin?.kind === 'goal' ? data.goals.find(g => g.id === pin.id) : undefined;
  const edited = form && typeof form === 'object' ? data.goals.find(g => g.id === form.edit) : undefined;
  const closeForm = () => setForm(null);
  const edit = (id: string) => setForm({ edit: id });
  const added = (follow: boolean) => {
    closeForm();
    setWholeQueue(!follow && form === 'resource');
    setTab(follow || form === 'resource' ? 'materials' : 'queue');
  };
  useLayoutEffect(() => { setWholeQueue(false); }, [pin?.kind, pin?.id]);
  useLayoutEffect(() => {
    const body = panel.current?.closest('.hud-editor-body');
    if (body) body.scrollTop = 0;
  }, [tab, form]);

  const add = <AppButton variant="ghost" size="sm" className="planner-link" onClick={() => setForm('blueprint')}>
    {t('+ Add blueprint', '+ Ajouter un plan', '+ Bauplan hinzufügen')}
  </AppButton>;
  const addResource = <AppButton variant="ghost" size="sm" className="planner-link" onClick={() => setForm('resource')}>
    {t('+ Add resource', '+ Ajouter une ressource', '+ Ressource hinzufügen')}
  </AppButton>;

  return <div ref={panel} className="planner-panel">
    {data.error && <div role="alert" className="planner-warning">{t(
      'Some recipes could not be loaded. Material totals may be incomplete.',
      'Le chargement de certaines recettes a échoué. Les totaux de matériaux peuvent être incomplets.',
      'Einige Rezepte konnten nicht geladen werden. Die Materialmengen sind möglicherweise unvollständig.')}</div>}
    {form === 'blueprint' ? <AddBlueprint data={data} send={send} cancel={closeForm} added={added} />
      : form === 'resource' ? <AddResource data={data} send={send} cancel={closeForm} added={added} />
      : edited ? <EditCraft key={edited.id} data={data} send={send} goal={edited} cancel={closeForm} />
      : <>
        {tab === 'materials' && <>
          <div className="planner-between">
            <h2 className="planner-section"><StarDeckLabel icon="objective">
              {goal || pin?.kind === 'resource' ? t('Tracked objective', 'Objectif suivi', 'Verfolgtes Ziel')
                : t('Collection', 'Collecte', 'Sammlung')}
            </StarDeckLabel></h2>
            {add}
          </div>
          {goal && <div className="planner-line">
            <CraftTitle goal={goal} blueprint={data.details[goal.blueprintId]} />
            <AppButton size="sm" onClick={() => edit(goal.id)}>{t('Edit', 'Modifier', 'Bearbeiten')}</AppButton>
          </div>}
          {pin?.kind === 'resource' && <div className="planner-between">
            <strong>{materialLabel(pin.id, lang)}</strong>
            <AppButton size="sm" onClick={() => send({ type: 'pin', pin: null })}>
              {t('Unpin', 'Détacher', 'Lösen')}
            </AppButton>
          </div>}
        </>}
        <AppToggleGroup<Tab> ariaLabel={t('Planner views', 'Vues du planificateur', 'Planeransichten')}
          value={tab} onValueChange={setTab} options={[
            { value: 'queue', label: t('Queue', 'File', 'Liste') + '  ' + data.goals.length },
            { value: 'materials', label: t('Materials', 'Matériaux', 'Material') + '  ' + data.materials.length },
            { value: 'tasks', label: t('Tasks', 'Tâches', 'Aufgaben') + '  ' + data.tasks.length },
          ]} />
        {tab === 'tasks' ? <PlannerTasks data={data} send={send} /> : <>
          {tab === 'queue' ? <>
            <div className="planner-between">
              <h2 className="planner-section"><StarDeckLabel icon="cargo">
                {t('Crafting queue', 'File de fabrication', 'Fertigungsliste')}
              </StarDeckLabel></h2>
              {add}
            </div>
            <CraftQueue data={data} send={send} edit={edit} />
          </> : <MaterialList data={data} send={send} all={wholeQueue} setAll={setWholeQueue} />}
          {(tab === 'materials' || !data.goals.length) && <div>{addResource}</div>}
        </>}
        <div className="planner-options">
          {([
            ['visible', t('Show planner in HUD', 'Afficher le planificateur dans le HUD', 'Planer im HUD anzeigen')],
            ['showTask', t('Show next task', 'Afficher la prochaine tâche', 'Nächste Aufgabe anzeigen')],
            ['sources', t('Suggest gathering locations', 'Suggérer des lieux de collecte', 'Fundorte vorschlagen')],
          ] as const).map(([key, label]) => <AppCheckbox key={key} checked={data[key]} label={label}
            onCheckedChange={value => send({ type: 'option', key, value })} />)}
        </div>
      </>}
  </div>;
}
