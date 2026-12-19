import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PrimeReactProvider, primeConfig } from '../../ui/prime/config';
import { I18nScope, type Lang } from '../../i18n/I18nContext';
import type { Blueprint, CraftGoal } from '../../types';
import { PlannerPanel } from './PlannerPanel';
import type { PlannerData, PlannerMaterial, PlannerProps } from './protocol';

const blueprint: Blueprint = {
  id: 'p4', name: 'P4-AR Rifle', manufacturer: 'Behring', category: 'fps-weapon', craftTimeSecs: 150,
  baseStats: { damage: 10 }, slots: [{
    id: 'iron', label: { en: 'Frame', fr: 'Cadre' }, requirementName: 'Iron', requiredResource: 'Iron',
    requirementType: 'resource', requiredItem: null, requiredItemClass: null, minQuality: 200,
    quantityScu: 0.02, quantityValue: 0.02, quantityUnit: 'scu', quantityMultiplier: 1,
    modifiers: [{ gppId: 'GPP_Weapon_Damage', qualityStart: 0, qualityEnd: 1000, modAtMin: 1, modAtMax: 2, occurrenceCount: 1 }],
  }],
};
const goal: CraftGoal = { id: 'g1', blueprintId: 'p4', blueprintName: blueprint.name, category: blueprint.category,
  slotAssignments: { iron: 650 }, qualityScore: 650, projectedStats: {}, quantity: 1, createdAt: 1 };
const base = { blueprintId: goal.blueprintId, quantity: goal.quantity, slotAssignments: goal.slotAssignments };
const iron: PlannerMaterial = { name: 'Iron', unit: 'scu', total: 0.02, collected: 0.01, stock: 0.01, method: null, offset: 0, minQuality: 200 };
const empty: PlannerData = {
  goals: [], doneIds: [], tasks: [], notes: [], materials: [], focused: [], resources: ['Iron', 'Aluminum'],
  details: { p4: blueprint }, loading: false, error: false, visible: true, showTask: true, sources: true, pin: null,
  blueprints: [{ ...blueprint, owned: true }, { ...blueprint, id: 'p8', name: 'P8', owned: false }],
};

function setup(initial: Partial<PlannerData> = {}, lang: Lang = 'en') {
  const send = vi.fn<PlannerProps['send']>();
  const ui = (patch: Partial<PlannerData>) => <PrimeReactProvider value={primeConfig}><I18nScope lang={lang}>
    <PlannerPanel data={{ ...empty, ...initial, ...patch }} send={send} />
  </I18nScope></PrimeReactProvider>;
  const page = render(ui({}));
  return { send, update: (patch: Partial<PlannerData>) => page.rerender(ui(patch)) };
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const check = (name: string | RegExp) => fireEvent.click(screen.getByRole('checkbox', { name }));
function enter(name: string | RegExp, value: string) {
  const input = screen.getByRole('textbox', { name });
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

describe('Interactive HUD planner', () => {
  it('scrolls through the catalogue without a separate paging button', () => {
    setup({ blueprints: Array.from({ length: 42 }, (_, id) => ({ ...blueprint, id: String(id), name: 'Rifle ' + id, owned: true })) });
    click('+ Add blueprint');
    expect(screen.queryByText('More results')).toBeNull();
    const results = screen.getByRole('region', { name: 'Search blueprints' });
    expect(results.querySelectorAll('button')).toHaveLength(12);
    fireEvent.scroll(results);
    expect(results.querySelectorAll('button')).toHaveLength(24);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'rifle41' } });
    expect(screen.getByText('Rifle 41')).toBeInTheDocument();
  });

  it('filters blueprints, requests detail, previews multiplied costs, and adds without tracking when unchecked', () => {
    const { send, update } = setup({ details: {} }, 'fr');
    click('+ Ajouter un plan');
    expect(screen.getByText('P8')).toBeInTheDocument();
    check('Mes plans');
    expect(screen.queryByText('P8')).toBeNull();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'p4ar' } });
    click(/P4-AR Rifle/);
    expect(send).toHaveBeenCalledWith({ type: 'detail', id: 'p4' });
    expect(screen.getByRole('button', { name: '+ Ajouter à la file' })).toBeDisabled();
    update({ details: empty.details });
    expect(screen.getByText('Behring · 2 min 30 s')).toBeInTheDocument();
    click(/Augmenter/);
    expect(screen.getAllByText('0,04 SCU')).toHaveLength(2);
    enter('Quantité à fabriquer', '125');
    check('Suivre cette fabrication dans le HUD');
    click('+ Ajouter à la file');
    expect(send).toHaveBeenLastCalledWith({ type: 'add', blueprintId: 'p4', quantity: 99, follow: false });
  });

  it('previews projected stats, discards drafts on cancel and commits quantity and quality together', () => {
    const { send } = setup({ goals: [goal] });
    click('Edit');
    click('Max');
    expect(screen.getByText('1000 / 1 000')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Projected stats'));
    expect(screen.getByText(/^20\.0/)).toBeInTheDocument();
    click('Cancel');
    expect(send).not.toHaveBeenCalled();
    click('Edit');
    expect(screen.getByRole('spinbutton')).toHaveValue(650);
    click('Min');
    click(/Increase/);
    click('Save');
    expect(send).toHaveBeenCalledWith({ type: 'edit', id: 'g1', base, quantity: 2, assignments: { iron: 200 } });
  });

  it('preserves the draft but blocks stale saves until the changed quantity or quality is reloaded', () => {
    const { send, update } = setup({ goals: [goal] });
    click('Edit');
    click('Max');
    update({ goals: [{ ...goal, quantity: 5 }] });
    expect(screen.getByRole('alert')).toHaveTextContent('changed in ItemFab');
    expect(screen.getByRole('spinbutton')).toHaveValue(1000);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    click('Reload');
    expect(screen.getByRole('textbox', { name: 'Craft quantity' })).toHaveValue('5');
    click(/Increase/);
    update({ goals: [{ ...goal, quantity: 5, slotAssignments: { iron: 470 } }] });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(send).not.toHaveBeenCalled();
    click('Reload');
    expect(screen.getByRole('spinbutton')).toHaveValue(470);
    click(/Increase/);
    click('Save');
    expect(send).toHaveBeenCalledWith({ type: 'edit', id: 'g1', quantity: 6, assignments: { iron: 470 },
      base: { ...base, quantity: 5, slotAssignments: { iron: 470 } } });
  });

  it('keeps done, tracking and reordering independent, and requires removal confirmation', () => {
    const { send } = setup({ goals: [goal, { ...goal, id: 'g2', blueprintName: 'P8' }] });
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Done' })[0]);
    expect(send).toHaveBeenLastCalledWith({ type: 'done', id: 'g1', done: true });
    fireEvent.click(screen.getAllByRole('button', { name: 'Track' })[0]);
    expect(send).toHaveBeenLastCalledWith({ type: 'pin', pin: { kind: 'goal', id: 'g1' } });
    click('Move up P8');
    expect(send).toHaveBeenLastCalledWith({ type: 'move', id: 'g2', direction: -1 });
    click('Remove P8');
    click('Cancel');
    expect(send).toHaveBeenCalledTimes(3);
    click('Remove P8');
    click('Confirm');
    expect(send).toHaveBeenLastCalledWith({ type: 'remove', id: 'g2' });
  });

  it('supports localized SCU input and a whole line, method, resource pin and full queue switch', () => {
    const { send } = setup({ goals: [goal], pin: { kind: 'goal', id: goal.id },
      materials: [{ ...iron, total: 1 }], focused: [iron] }, 'fr');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
    click(/Augmenter/);
    expect(send).toHaveBeenLastCalledWith({ type: 'collect', name: 'Iron', amount: 0.02, focused: true, stock: 0.01 });
    check(/Entièrement collecté/);
    expect(send).toHaveBeenLastCalledWith({ type: 'collect', name: 'Iron', amount: 0.02, focused: true, stock: 0.01 });
    click('File entière');
    enter(/Quantité collectée/, '0,51');
    expect(send).toHaveBeenLastCalledWith({ type: 'collect', name: 'Iron', amount: 0.51, focused: false, stock: 0.01 });
    click(/^Fer /);
    click('Minage');
    expect(send).toHaveBeenLastCalledWith({ type: 'method', name: 'Iron', method: 'mining' });
    click('Suivre la ressource');
    expect(send).toHaveBeenLastCalledWith({ type: 'pin', pin: { kind: 'resource', id: 'Iron' } });
  });

  it('prevents crediting earlier goals and never adds incompatible units together', () => {
    const { send } = setup({ materials: [iron, { ...iron, name: 'Gold', unit: 'mixed' }],
      focused: [{ ...iron, offset: 0.1 }] });
    expect(screen.getByRole('textbox', { name: /Collected/ })).toBeDisabled();
    click(/Earlier crafts/);
    expect(screen.getByText('Mixed units')).toBeVisible();
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(send).not.toHaveBeenCalled();
  });

  it('keeps later allocations intact until the player explicitly switches to the global total', () => {
    const { send } = setup({ materials: [{ ...iron, total: 0.05, collected: 0.04, stock: 0.04 }],
      focused: [{ ...iron, offset: 0.01, collected: 0.02, stock: 0.04 }] });
    expect(screen.getByRole('checkbox', { name: /Fully collected/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Decrease/ })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: /Collected/ })).toBeDisabled();
    click(/Stock also covers later needs/);
    click(/Decrease/);
    expect(send).toHaveBeenLastCalledWith({ type: 'collect', amount: 0.03, name: 'Iron', focused: false, stock: 0.04 });
  });

  it('protects surplus after a smaller queue and decrements from actual stock in the full queue', () => {
    const row = { ...iron, stock: 10, total: 1, collected: 1 };
    const { send } = setup({ materials: [row], focused: [row] });
    expect(screen.getByRole('button', { name: /Decrease/ })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: /Fully collected/ })).toBeDisabled();
    click(/Stock exceeds current needs/);
    expect(screen.getByRole('textbox', { name: /Collected/ })).toHaveValue('10.00');
    expect(screen.getByRole('checkbox', { name: /Fully collected/ })).toBeDisabled();
    click(/Decrease/);
    expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'collect', amount: 9.99, name: 'Iron', focused: false, stock: 10 });
  });

  it('adds a standalone tracked resource in whole items with no queue', () => {
    const { send } = setup({}, 'de');
    click('+ Ressource hinzufügen');
    click(/Eisen/);
    click('Stück');
    click(/Erhöhen/);
    click('+ Hinzufügen');
    expect(send).toHaveBeenCalledWith({ type: 'resource', name: 'Iron', unit: 'count', quantity: 2, follow: true });
  });

  it('switches to the whole queue after adding a resource without replacing the active goal', () => {
    const { send, update } = setup({ goals: [goal], pin: { kind: 'goal', id: goal.id },
      materials: [iron], focused: [iron] });
    click('+ Add resource');
    click(/Aluminium/);
    check('Track only this resource');
    click('+ Add');
    expect(send).toHaveBeenLastCalledWith({ type: 'resource', name: 'Aluminum', quantity: 1, unit: 'scu', follow: false });
    update({ materials: [iron, { ...iron, name: 'Aluminum', manual: 1, total: 1, collected: 0 }] });
    click(/^Aluminium /);
    click('Remove manual request');
    click('Confirm');
    expect(send).toHaveBeenLastCalledWith({ type: 'removeResource', id: 'Aluminum' });
  });

  it('shows incomplete data and can request the selected recipe again', () => {
    const { send } = setup({ goals: [goal], details: {}, error: true });
    expect(screen.getByRole('alert')).toHaveTextContent('incomplete');
    click('Edit');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    click('Load recipe');
    expect(send).toHaveBeenCalledWith({ type: 'detail', id: blueprint.id });
  });

  it('clears quality by removing its key and warns below the slot minimum', () => {
    const { send } = setup({ goals: [goal] });
    click('Edit');
    const input = screen.getByRole('spinbutton');
    fireEvent.change(input, { target: { value: '100' } });
    expect(screen.getByRole('status')).toHaveTextContent('below the minimum');
    fireEvent.change(input, { target: { value: '' } });
    click('Save');
    expect(send).toHaveBeenCalledWith({ type: 'edit', id: 'g1', base, quantity: 1, assignments: {} });
  });

  it('updates visibility, hints and task options separately and opens the task board', () => {
    const { send } = setup();
    check('Show planner in HUD');
    check('Show next task');
    check('Suggest gathering locations');
    expect(send.mock.calls.map(([a]) => a)).toEqual(['visible', 'showTask', 'sources'].map(key => ({
      type: 'option', key, value: false,
    })));
    click(/Tasks 0/);
    expect(screen.getByText('Operations board')).toBeInTheDocument();
  });
});
