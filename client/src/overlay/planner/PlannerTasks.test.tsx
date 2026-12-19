import { describe, expect, it, vi } from 'vitest';
import { fireEvent, renderWithProviders, screen } from '../../test/render';
import { I18nScope, type Lang } from '../../i18n/I18nContext';
import { PlannerTasks } from './PlannerTasks';
import type { PlannerData } from './protocol';

const task = {
  id: 'one', title: 'Mine ore', description: 'Arial', source: 'manual' as const,
  relatedBlueprintId: null, relatedBlueprintName: null, completed: false, createdAt: 1, completedAt: null,
};
const note = {
  id: 'n1', title: 'Departure', body: 'Port Tressler\n- [X] Refuel\n- [ ] Check cargo\n- [ ] Check cargo\n',
  tag: 'mining', pinned: false, updatedAt: 42,
};
const data: PlannerData = {
  tasks: [task, { ...task, id: 'two', title: 'Collect reward', source: 'mission-blueprint', relatedBlueprintId: 'p4',
    relatedBlueprintName: 'P4-AR', completed: true, completedAt: 2, description: null }],
  notes: [note], pin: null, visible: true, showTask: true, sources: true,
  goals: [], doneIds: [], materials: [], focused: [], resources: [], details: {}, error: false, loading: false,
  blueprints: [{ id: 'p4', name: 'P4-AR', category: 'fps-weapon', manufacturer: 'Behring', craftTimeSecs: 150, owned: false }],
};

function mount(initial: Partial<PlannerData> = {}, lang: Lang = 'en') {
  const send = vi.fn();
  const component = (props: Partial<PlannerData>) => <I18nScope lang={lang}>
    <PlannerTasks data={{ ...data, ...initial, ...props }} send={send} />
  </I18nScope>;
  const view = renderWithProviders(component({}));
  return { send, update: (next: Partial<PlannerData>) => view.rerender(component(next)) };
}

const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => fireEvent.click(button(name));
const type = (name: RegExp, value: string) => fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
const select = async (label: string, value: string) => {
  fireEvent.keyDown(screen.getByRole('textbox', { name: label }), { key: 'ArrowDown', code: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: value, hidden: true }));
};

describe('HUD task board', () => {
  it('filters by completion and by linked blueprint or location, resetting when collapsed', async () => {
    const { send } = mount();
    click('Filter tasks');
    await select('Task status or type', 'Done');
    expect(screen.queryByText(task.title)).not.toBeInTheDocument();
    expect(screen.getByText('Collect reward')).toBeInTheDocument();
    const search = screen.getByRole('searchbox', { name: 'Search tasks' });
    fireEvent.change(search, { target: { value: 'p4-ar' } });
    expect(screen.getByText('Collect reward')).toBeInTheDocument();
    fireEvent.change(search, { target: { value: 'Arial' } });
    expect(screen.getByText('No matching tasks.')).toBeInTheDocument();
    click('Filter tasks');
    expect(screen.getByText(task.title)).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it('creates a manual task or a mission linked to a selected blueprint, never a partial draft', () => {
    const { send } = mount({ tasks: [] });
    click('+ Task');
    type(/Task title/, '  ');
    expect(button('Add task')).toBeDisabled();
    click('Cancel');
    expect(send).not.toHaveBeenCalled();
    click('+ Task');
    type(/Task title/, '  Survey  ');
    type(/Details/, '  Magda  ');
    click('Add task');
    expect(send).toHaveBeenLastCalledWith({ type: 'task', title: 'Survey', description: 'Magda' });
    click('+ Blueprint mission');
    expect(button('Add task')).toBeDisabled();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a blueprint' }), { target: { value: 'p4ar' } });
    click('P4-AR');
    click('Add task');
    expect(send).toHaveBeenLastCalledWith({ type: 'task', title: 'Craft P4-AR', blueprintId: 'p4' });
  });

  it('follows, unfollows, completes, reopens and only removes after confirmation', () => {
    const { send, update } = mount();
    const pin = { kind: 'task' as const, id: task.id };
    click('Follow Mine ore');
    expect(send).toHaveBeenLastCalledWith({ type: 'pin', pin });
    update({ pin });
    click('Unfollow Mine ore');
    expect(send).toHaveBeenLastCalledWith({ type: 'pin', pin: null });
    fireEvent.click(screen.getByRole('checkbox', { name: /Mine ore/ }));
    expect(send).toHaveBeenLastCalledWith({ type: 'toggleTask', id: 'one' });
    fireEvent.click(screen.getByRole('checkbox', { name: /Collect reward/ }));
    expect(send).toHaveBeenLastCalledWith({ type: 'toggleTask', id: 'two' });
    click('Remove task Mine ore');
    click('Cancel');
    expect(send).toHaveBeenCalledTimes(4);
    click('Remove task Mine ore');
    click('Confirm removal');
    expect(send).toHaveBeenLastCalledWith({ type: 'removeTask', id: 'one' });
  });
});

describe('HUD session notes', () => {
  it('counts UTF-8 bytes and JSON escapes, preserving the draft above the exact request limit', () => {
    const { send } = mount();
    click('+ Note');
    type(/Note title/, 'Plan');
    const empty = { type: 'note', title: 'Plan', body: '' };
    const budget = 262_144 - JSON.stringify(empty).length;
    const fits = 'é'.repeat(Math.floor(budget / 2)) + 'a'.repeat(budget % 2);
    type(/Note text/, fits + '"');
    expect(screen.getByRole('alert')).toHaveTextContent('too long');
    expect(button('Save note')).toBeDisabled();
    expect(screen.getByRole('textbox', { name: /Note text/ })).toHaveValue(fits + '"');
    expect(send).not.toHaveBeenCalled();
    type(/Note text/, fits);
    expect(screen.queryByRole('alert')).toBeNull();
    click('Save note');
    expect(send).toHaveBeenCalledExactlyOnceWith({ ...empty, body: fits });
  });

  it('protects an oversized desktop checklist including its id and version until shortened', () => {
    const prefix = '- [ ] Check cargo\n';
    const size = JSON.stringify({ type: 'note', title: note.title, body: prefix }).length;
    const body = prefix + 'a'.repeat(262_144 - size);
    const { send } = mount({ notes: [{ ...note, body }] });
    expect(screen.getByRole('checkbox', { name: 'Check cargo' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('too long');
    click('Edit');
    expect(button('Save note')).toBeDisabled();
    expect(send).not.toHaveBeenCalled();
    type(/Note text/, prefix);
    click('Save note');
    expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'note', id: note.id, title: note.title, body: prefix, updatedAt: 42 });
  });

  it('toggles only the chosen Markdown line and undoes against the newly acknowledged note version', () => {
    const { send, update } = mount();
    expect(screen.getByRole('checkbox', { name: 'Refuel' })).toBeChecked();
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Check cargo' })[1]);
    const body = 'Port Tressler\n- [X] Refuel\n- [ ] Check cargo\n- [x] Check cargo\n';
    expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'note', id: note.id, title: note.title, body, updatedAt: 42 });
    update({ notes: [{ ...note, body, updatedAt: 43 }] });
    click('Undo last check');
    expect(send).toHaveBeenLastCalledWith({ type: 'note', id: note.id, title: note.title, body: note.body, updatedAt: 43 });
    expect(screen.queryByText('Undo last check')).toBeNull();
  });

  it('hides undo after a later edit and lets users preserve an outdated draft as a copy', () => {
    const { send, update } = mount();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Refuel' }));
    update({ notes: [{ ...note, body: note.body.replace('[X]', '[ ]'), updatedAt: 43 }] });
    expect(button('Undo last check')).toBeInTheDocument();
    click('Edit');
    type(/Note text/, 'Local draft');
    update({ notes: [{ ...note, body: 'Desktop update', updatedAt: 44 }] });
    expect(screen.getByRole('alert')).toHaveTextContent('changed in ItemFab');
    click('Save a copy');
    expect(send).toHaveBeenLastCalledWith({ type: 'note', title: 'Departure', body: 'Local draft' });
    expect(screen.queryByText('Undo last check')).toBeNull();
    expect(screen.getByText('Desktop update')).toBeInTheDocument();
  });

  it('creates, selects and edits a note without touching the planner board', async () => {
    const { send, update } = mount();
    click('+ Note');
    expect(button('Save note')).toBeDisabled();
    type(/Note title/, 'Landing');
    type(/Note text/, 'Notify ATC');
    click('Save note');
    expect(send).toHaveBeenLastCalledWith({ type: 'note', title: 'Landing', body: 'Notify ATC' });
    const newNote = { ...note, id: 'n2', title: 'Landing', body: 'Notify ATC', updatedAt: 99 };
    update({ notes: [newNote, note] });
    expect(screen.getByText('Notify ATC')).toBeInTheDocument();
    click('Follow Landing');
    expect(send).toHaveBeenLastCalledWith({ type: 'pin', pin: { kind: 'note', id: 'n2' } });
    await select('Session notes', 'Departure');
    click('Edit');
    type(/Note text/, 'Discard');
    click('Cancel');
    expect(send).toHaveBeenCalledTimes(2);
    click('Edit');
    type(/Note text/, '- [ ] Check fuel');
    click('Save note');
    expect(send).toHaveBeenLastCalledWith({ type: 'note', title: 'Departure', id: 'n1', body: '- [ ] Check fuel', updatedAt: 42 });
  });

  it('opens the tracked note even if complete and supports unpinning it', () => {
    const { send } = mount({ pin: { kind: 'note', id: 'n2' }, notes: [note, { ...note, id: 'n2', title: 'Done', body: '- [x] Land' }] });
    expect(screen.getByRole('checkbox', { name: 'Land' })).toBeChecked();
    click('Unfollow Done');
    expect(send).toHaveBeenLastCalledWith({ type: 'pin', pin: null });
  });

  it.each([['fr', '+ Tâche', 'Notes de session'], ['de', '+ Aufgabe', 'Sitzungsnotizen']] as const)(
    'renders the %s controls', (lang, add, notes) => {
      mount({}, lang);
      expect(button(add)).toBeInTheDocument();
      expect(screen.getByText(notes)).toBeInTheDocument();
    });
});
