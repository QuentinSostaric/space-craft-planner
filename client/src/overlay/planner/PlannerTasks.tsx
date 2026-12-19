import { useState } from 'react';
import { AppButton, AppCheckbox, AppSelect, AppTextArea, AppTextField } from '../../components/ui/controls';
import { useI18n } from '../../i18n/I18nContext';
import { DeleteOutlineIcon, TuneIcon } from '../../ui/icons';
import { StarDeckIcon } from '../StarDeckIcon';
import { CatalogSearch, FormActions } from './PlannerFields';
import { fitsPlannerRequest, type PlannerAction, type PlannerProps } from './protocol';
import './PlannerTasks.css';

type Task = PlannerProps['data']['tasks'][number];
type Note = PlannerProps['data']['notes'][number];
type Filter = 'all' | 'open' | 'done' | Task['source'];

function Follow({ data, send, kind, id, title }: PlannerProps & { kind: 'task' | 'note'; id: string; title: string }) {
  const { t } = useI18n();
  const active = data.pin?.kind === kind && data.pin.id === id;
  const label = active ? t('Unfollow', 'Ne plus suivre', 'Nicht mehr verfolgen') : t('Follow', 'Suivre', 'Verfolgen');
  return <AppButton size="sm" variant="ghost" className="planner-link hud-task-follow" ariaPressed={active}
    ariaLabel={label + ' ' + title} title={label} onClick={() => send({ type: 'pin', pin: active ? null : { kind, id } })}>
    {active ? <StarDeckIcon name="objective" size={18} /> : label}
  </AppButton>;
}

function TaskForm({ data, send, mission, close }: PlannerProps & { mission: boolean; close: (saved: boolean) => void }) {
  const { t } = useI18n();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [blueprintId, setBlueprintId] = useState<string | null>(null);
  const blueprint = data.blueprints.find((entry) => entry.id === blueprintId);
  const fallback = blueprint ? t('Craft ', 'Fabriquer ', 'Herstellen · ') + blueprint.name : '';
  const resolvedTitle = title.trim() || fallback;
  const action: PlannerAction = { type: 'task', title: resolvedTitle, description: description.trim() || undefined, blueprintId: blueprint?.id };
  const tooLarge = !fitsPlannerRequest(action);
  return <div className="hud-task-card">
    {mission && <CatalogSearch label={t('Find a blueprint', 'Chercher un plan', 'Bauplan suchen')}
      options={data.blueprints} selected={blueprintId} choose={setBlueprintId} />}
    <AppTextField label={t('Task title', 'Intitulé de la tâche', 'Aufgabentitel')} value={title}
      placeholder={fallback} required={!mission} onValueChange={setTitle} />
    <AppTextField label={t('Details (optional)', 'Détails (facultatif)', 'Details (optional)')}
      value={description} onValueChange={setDescription} />
    {tooLarge && <span role="alert">{t('Shorten the task title or details to save it in the HUD.',
      'Raccourcissez le titre ou les détails pour enregistrer la tâche dans le HUD.',
      'Kürze den Titel oder die Details, um die Aufgabe im HUD zu speichern.')}</span>}
    <FormActions cancel={() => close(false)} label={t('Add task', 'Ajouter la tâche', 'Aufgabe hinzufügen')}
      disabled={tooLarge || !resolvedTitle || (mission && !blueprint)} confirm={() => {
        send(action);
        close(true);
      }} />
  </div>;
}

function TaskBoard({ data, send }: PlannerProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<Task['source'] | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [filters, setFilters] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const visible = data.tasks.filter((task) => {
    if (filter === 'done' && !task.completed || filter === 'open' && task.completed) return false;
    if ((filter === 'manual' || filter === 'mission-blueprint') && task.source !== filter) return false;
    return !query || [task.title, task.description, task.relatedBlueprintName].some((item) => item?.toLowerCase().includes(query));
  });
  const reset = () => {
    setFilters(false);
    setFilter('all');
    setSearch('');
  };
  const filterLabel = t('Filter tasks', 'Filtrer les tâches', 'Aufgaben filtern');
  const manual = t('Manual task', 'Tâche manuelle', 'Manuelle Aufgabe');
  const mission = t('Blueprint mission', 'Mission blueprint', 'Bauplanmission');
  return <section className="hud-task-section">
    <div className="planner-line planner-between">
      <h2 className="planner-section"><StarDeckIcon name="objective" />{t('Operations board', 'Tableau des opérations', 'Einsatzübersicht')}</h2>
      <AppButton className="planner-link hud-task-filter" size="sm" variant="ghost" ariaLabel={filterLabel} title={filterLabel}
        ariaPressed={filters} onClick={() => filters ? reset() : setFilters(true)}><TuneIcon sx={{ fontSize: 15 }} /></AppButton>
      {!draft && <AppButton className="planner-link" size="sm" variant="ghost" onClick={() => setDraft('manual')}>
        + {t('Task', 'Tâche', 'Aufgabe')}
      </AppButton>}
    </div>
    {draft && <TaskForm data={data} send={send} mission={draft === 'mission-blueprint'}
      close={(saved) => { setDraft(null); if (saved) reset(); }} />}
    {filters && <div className="hud-task-filters">
      <AppSelect<Filter> ariaLabel={t('Task status or type', 'État ou type de tâche', 'Status oder Aufgabentyp')}
        value={filter} onValueChange={(next) => setFilter(next ?? 'all')} options={[
        { value: 'all', label: t('All', 'Toutes', 'Alle') },
        { value: 'open', label: t('Open', 'À faire', 'Offen') },
        { value: 'done', label: t('Done', 'Terminées', 'Erledigt') },
        { value: 'manual', label: manual },
        { value: 'mission-blueprint', label: mission },
      ]} />
      <AppTextField type="search" ariaLabel={t('Search tasks', 'Chercher une tâche', 'Aufgaben suchen')}
        placeholder={t('Search', 'Rechercher', 'Suchen')} value={search} onValueChange={setSearch} />
    </div>}
    {!visible.length && <span className="planner-meta">{data.tasks.length
      ? t('No matching tasks.', 'Aucune tâche correspondante.', 'Keine passenden Aufgaben.')
      : t('No tasks yet.', 'Aucune tâche pour le moment.', 'Noch keine Aufgaben.')}</span>}
    <div className="hud-task-list">
      {visible.map((task) => {
        const removeLabel = t('Remove task', 'Retirer la tâche', 'Aufgabe entfernen');
        const details = [task.description, task.relatedBlueprintName, task.source === 'manual' ? manual : mission].filter(Boolean).join(' · ');
        return <div className="hud-task-row" key={task.id}>
          <div className="planner-line">
            <AppCheckbox checked={task.completed} onCheckedChange={() => send({ type: 'toggleTask', id: task.id })}
              label={<span className={task.completed ? 'hud-task-completed' : ''}>{task.title}</span>}
              description={details} sx={{ flex: 1, minWidth: 0 }} />
            <Follow data={data} send={send} id={task.id} title={task.title} kind="task" />
            <AppButton className="planner-link hud-task-trash" variant="ghost" size="sm" title={removeLabel}
              ariaLabel={removeLabel + ' ' + task.title} onClick={() => setRemoving(task.id)}>
              <DeleteOutlineIcon sx={{ fontSize: 14 }} />
            </AppButton>
          </div>
          {removing === task.id && <div className="planner-line hud-task-actions">
            <AppButton size="sm" variant="ghost" onClick={() => setRemoving(null)}>{t('Cancel', 'Annuler', 'Abbrechen')}</AppButton>
            <AppButton size="sm" variant="danger" onClick={() => {
              send({ type: 'removeTask', id: task.id });
              setRemoving(null);
            }}>{t('Confirm removal', 'Confirmer le retrait', 'Entfernen bestätigen')}</AppButton>
          </div>}
        </div>;
      })}
    </div>
    {!draft && <AppButton className="planner-link" variant="ghost" size="sm" onClick={() => setDraft('mission-blueprint')}>
      + {mission}
    </AppButton>}
  </section>;
}

type NoteDraft = Pick<Note, 'body' | 'title'> & Partial<Pick<Note, 'id' | 'updatedAt'>>;

function SessionNotes({ data, send }: PlannerProps) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<string | null>(data.pin?.kind === 'note' ? data.pin.id : null);
  const [draft, setDraft] = useState<NoteDraft | null>(null);
  const [undo, setUndo] = useState<{ id: string; before: string; after: string } | null>(null);
  const note = data.notes.find((item) => item.id === selected) ?? data.notes[0];
  const untitled = t('Untitled note', 'Note sans titre', 'Unbenannte Notiz');
  const stale = draft?.id && data.notes.find((item) => item.id === draft.id)?.updatedAt !== draft.updatedAt;
  const source = draft ?? note;
  const action = source && {
    type: 'note' as const, title: draft ? draft.title.trim() || untitled : note.title, body: source.body,
    ...(!stale && source.id ? { id: source.id, updatedAt: source.updatedAt } : {}),
  };
  // Checking or undoing replaces one ASCII character, without changing the byte count.
  const tooLarge = !!action && !fitsPlannerRequest(action);
  const lines = !draft && note ? note.body.split('\n') : [];
  const toggle = (index: number, done: boolean) => {
    const next = [...lines];
    next[index] = next[index].replace(/^- \[[ xX]\]/, done ? '- [x]' : '- [ ]');
    const body = next.join('\n');
    setUndo({ id: note.id, before: note.body, after: body });
    send({ type: 'note', id: note.id, title: note.title, body, updatedAt: note.updatedAt });
  };
  const hasChecklist = lines.some((line) => /^- \[[ xX]\] /.test(line));
  const selectLabel = t('Session notes', 'Notes de session', 'Sitzungsnotizen');
  return <section className="hud-task-section hud-session-notes">
    <div className="planner-line planner-between">
      <h2 className="planner-section"><StarDeckIcon name="navigate" />{selectLabel}</h2>
      {!draft && <AppButton className="planner-link" variant="ghost" size="sm" onClick={() => setDraft({ title: '', body: '' })}>
        + {t('Note', 'Note', 'Notiz')}
      </AppButton>}
    </div>
    {tooLarge && <span role="alert" className="planner-warning">{t(
      'This note is too long for the HUD. Shorten it or edit it in ItemFab.',
      'Cette note est trop longue pour le HUD. Raccourcissez-la ou modifiez-la dans ItemFab.',
      'Diese Notiz ist zu lang für das HUD. Kürze sie oder bearbeite sie in ItemFab.')}</span>}
    {draft ? <div className="hud-task-card">
      <AppTextField label={t('Note title', 'Titre de la note', 'Titel der Notiz')} value={draft.title}
        onValueChange={(title) => setDraft({ ...draft, title })} />
      <AppTextArea label={t('Note text', 'Texte de la note', 'Notiztext')} value={draft.body} rows={5}
        onValueChange={(body) => setDraft({ ...draft, body })}
        helperText={t('Start a line with “- [ ] ” for a checkbox.', 'Commencez une ligne par « - [ ] » puis une espace pour ajouter une case.', 'Beginne eine Zeile mit „- [ ] “ für ein Kontrollkästchen.')} />
      {stale && <span role="alert">{t('The note changed in ItemFab. Save a copy to keep your changes.',
        'La note a changé dans ItemFab. Enregistrez une copie pour conserver vos modifications.',
        'Die Notiz wurde in ItemFab geändert. Speichere eine Kopie, um deine Änderungen zu behalten.')}</span>}
      <FormActions cancel={() => setDraft(null)} disabled={tooLarge || (!draft.title.trim() && !draft.body.trim())}
        label={stale ? t('Save a copy', 'Enregistrer une copie', 'Kopie speichern') : t('Save note', 'Enregistrer', 'Notiz speichern')}
        confirm={() => {
          send(action);
          if (!action.id) setSelected(null);
          setUndo(null);
          setDraft(null);
        }} />
    </div> : note ? <>
      <div className="planner-line planner-between">
        {data.notes.length > 1 ? <AppSelect ariaLabel={selectLabel} value={note.id} onValueChange={setSelected}
          options={data.notes.map((item) => ({ value: item.id, label: item.title || untitled }))}
          fieldSx={{ minWidth: 0, flex: 1 }} filterable={data.notes.length > 6} />
          : <strong>{note.title || untitled}</strong>}
        <AppButton variant="ghost" size="sm" className="planner-link" onClick={() => setDraft(note)}>
          {t('Edit', 'Modifier', 'Bearbeiten')}
        </AppButton>
      </div>
      {note.body && <div className="hud-task-card hud-note-body">
        {lines.map((line, index) => {
          const check = /^- \[([ xX])\] (.*)/.exec(line);
          if (!check) return <span key={index}>{line || '\u00a0'}</span>;
          const done = check[1] !== ' ';
          return <AppCheckbox key={index} checked={done} disabled={tooLarge} onCheckedChange={(checked) => toggle(index, checked)}
            label={<span className={done ? 'hud-task-completed' : ''}>{check[2]}</span>} />;
        })}
      </div>}
      <div className="planner-line planner-between hud-note-actions">
        <Follow data={data} send={send} id={note.id} title={note.title || untitled} kind="note" />
        {undo?.id === note.id && undo.after === note.body && <AppButton disabled={tooLarge} className="planner-link" variant="ghost" size="sm"
          onClick={() => {
            send({ type: 'note', id: note.id, title: note.title, body: undo.before, updatedAt: note.updatedAt });
            setUndo(null);
          }}>{t('Undo last check', 'Annuler la dernière coche', 'Letzten Haken rückgängig machen')}</AppButton>}
      </div>
      <span className="planner-meta">{hasChecklist
        ? t('Only the next unchecked line appears in the HUD. The checklist is separate from board tasks.',
          'Seule la prochaine ligne à cocher apparaît dans le HUD. La checklist est indépendante des tâches du tableau.',
          'Nur die nächste offene Zeile erscheint im HUD. Die Checkliste ist unabhängig von den Aufgaben.')
        : t('Only the title appears in the HUD.', 'Seul le titre apparaît dans le HUD.', 'Nur der Titel erscheint im HUD.')}</span>
    </> : <span className="planner-meta">{t('No session notes yet.', 'Aucune note de session.', 'Noch keine Sitzungsnotizen.')}</span>}
  </section>;
}

export function PlannerTasks(props: PlannerProps) {
  return <>
    <TaskBoard {...props} />
    <SessionNotes {...props} />
  </>;
}
