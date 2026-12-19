import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { QuestOverlay } from '../QuestOverlay';
import { catalog } from '../catalog';
import { DEFAULT_MAP, DEFAULT_OPTIONS } from '../preferences';
import type { OverlayContext, OverlayFrame } from '../types';
import type { PlannerSummary } from './protocol';

const version = { build: catalog.build.buildNumber, channel: catalog.build.channel };
const frame: OverlayFrame = {
  ...version, locations: [{ id: 'Stanton1a', name: 'Arial' }], destination: null, contract: null,
};
const planner: PlannerSummary = {
  kind: 'goal', title: 'P4-AR Rifle', quantity: 1, percent: 50, done: false, task: null, sources: true,
  needs: [
    { name: 'Hephaestanite', quantity: 0.01, unit: 'scu' },
    { name: 'Iron', quantity: 0.02, unit: 'scu' },
  ],
};
const context: OverlayContext = { ...version, lang: 'fr', planner };
const contract = {
  id: '5e4608e6-cf31-4f36-a82a-9e8540934e0b', title: 'Research supplies', giver: 'Rayari',
  objective: 'Deliver to Magda', completed: 2, total: 5, remainingSeconds: 527,
};

describe('passive planner card', () => {
  it('only shows the pinned craft and remaining materials when no contract is tracked', () => {
    const { container } = render(<QuestOverlay frame={frame} context={context} />);
    const card = screen.getByRole('region', { name: 'Fabrication suivie' });
    expect(within(card).getByRole('heading', { name: 'P4-AR Rifle' })).toBeInTheDocument();
    expect(within(card).getByText('× 1')).toBeInTheDocument();
    expect(within(card).getByText('50 %')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Fabrication suivie' })).toHaveValue(50);
    expect(screen.getAllByRole('listitem').map(row => row.textContent))
      .toEqual(['Hephaestanite0,01 SCU', 'Fer0,02 SCU']);
    expect(card).toHaveTextContent('Ici · Arial');
    expect(card).toHaveTextContent('Magda · Fer');
    expect(screen.queryByText('Aucun contrat suivi')).toBeNull();
    expect(container.querySelector('img, a, button, iframe, input, video')).toBeNull();
  });

  it('prioritizes the actual target after materials here, and removes suggestions on mismatched versions or opt-out', () => {
    const travel = { ...frame, destination: { id: 'pyro3', name: 'Bloom' } };
    const { rerender } = render(<QuestOverlay frame={travel} context={context} />);
    expect(screen.getByText('Ici · Arial')).toBeInTheDocument();
    expect(screen.getByText('Bloom')).toBeInTheDocument();
    expect(screen.queryByText('Magda')).toBeNull();
    rerender(<QuestOverlay frame={{ ...travel, locations: [] }} context={context} />);
    expect(screen.getByText('Destination · Bloom')).toBeInTheDocument();
    for (const change of [{ build: '12345' }, { channel: 'ptu' }, { planner: { ...planner, sources: false } }]) {
      rerender(<QuestOverlay frame={travel} context={{ ...context, ...change }} />);
      expect(screen.queryByText(/Arial|Bloom|Magda/)).toBeNull();
      expect(screen.getByText('P4-AR Rifle')).toBeInTheDocument();
    }
  });

  it('deduplicates needs from the quest panel, preserves unrelated materials and restores them on unpin', () => {
    const game = { ...frame, contract };
    const { rerender } = render(<QuestOverlay frame={game} context={context} />);
    expect(screen.getByText(contract.title)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Minage' })).not.toHaveTextContent('SCU');
    expect(screen.getByRole('region', { name: 'Minage' })).toHaveTextContent('Aluminium');
    expect(screen.getAllByText('0,01 SCU')).toHaveLength(1);
    expect(screen.getByRole('region', { name: 'Minage' })).not.toHaveTextContent(/Hephaestanite|Fer/);
    rerender(<QuestOverlay frame={game} context={{ ...context, planner: null }} />);
    expect(screen.queryByText('P4-AR Rifle')).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Minage' })).getByText('Fer')).toBeInTheDocument();
    expect(screen.queryByText('0,01 SCU')).toBeNull();
  });

  it('keeps unmet needs after marking a craft done and never infers a location from its display name', () => {
    const game = { ...frame, locations: [{ id: 'unknown', name: 'Arial' }] };
    const { rerender } = render(<QuestOverlay frame={game} context={{ ...context, planner: { ...planner, done: true } }} />);
    expect(screen.getByText('Fait')).toBeInTheDocument();
    expect(screen.getByText('0,01 SCU')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveValue(50);
    expect(screen.queryByText('Ici · Arial')).toBeNull();
    expect(screen.getByText('Source possible · Arial')).toBeInTheDocument();
    const mixed: PlannerSummary = {
      ...planner, percent: null, needs: [{ name: 'Iron', quantity: 3.02, unit: 'mixed' }],
    };
    rerender(<QuestOverlay frame={game} context={{ ...context, planner: mixed }} />);
    expect(screen.getByText('Unités mixtes')).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText(/3,02|Arial|Magda/)).toBeNull();
  });

  it('keeps all three cards mounted with the pin first on a short screen', () => {
    render(<QuestOverlay frame={{ ...frame, contract }} context={context}
      map={{ ...DEFAULT_MAP, pinned: 'stanton1c' }} maxWidth={360} maxHeight={480} />);
    expect(screen.getAllByRole('region')[0]).toHaveAccessibleName('Fabrication suivie');
    expect(screen.getByText(contract.title)).toBeInTheDocument();
    expect(screen.getByText('08:47')).toBeInTheDocument();
    expect(screen.getByText(contract.objective)).toBeInTheDocument();
    const hud = screen.getByRole('complementary');
    expect(hud).toHaveStyle({ maxHeight: '480px' });
    expect([...hud.querySelectorAll('[data-hud-card]')].map(node => node.getAttribute('data-hud-card')))
      .toEqual(['planner', 'contract', 'map']);
    const card = within(screen.getByRole('region', { name: 'Star Map' }));
    expect(card.getByText('Magda')).toBeInTheDocument();
    expect(card.getAllByRole('list').length).toBeGreaterThan(0);
  });

  it('keeps the selected material filter and progress in the passive card', () => {
    const options = { ...DEFAULT_OPTIONS, materialLimit: 1 };
    const { rerender } = render(<QuestOverlay interactive frame={frame} context={context} options={options} />);
    const list = screen.getByRole('list', { name: 'Reste à collecter' });
    expect(list.children).toHaveLength(2);
    expect(list).toHaveStyle({ maxHeight: '26px' });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'iron' } });
    rerender(<QuestOverlay frame={frame} context={{ ...context, planner: { ...planner, percent: 75 } }} options={options} />);
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByRole('progressbar')).toHaveValue(75);
    expect(list.children).toHaveLength(1);
    expect(list).toHaveTextContent('Fer');
  });

  it('localizes a single collection goal, including item counts, and keeps tasks separate from a checklist', () => {
    const resource: PlannerSummary = {
      ...planner, kind: 'resource', title: 'Hadanite', task: 'Visit the refinery',
      needs: [{ name: 'Hadanite', unit: 'count', quantity: 3 }],
    };
    const { rerender } = render(<QuestOverlay frame={frame} options={{ ...DEFAULT_OPTIONS, questResources: false }}
      context={{ ...context, lang: 'en', planner: resource }} />);
    expect(screen.getByText('Collection target')).toBeInTheDocument();
    expect(screen.getByText('× 3')).toBeInTheDocument();
    expect(screen.getByText('Visit the refinery')).toBeInTheDocument();
    const note: PlannerSummary = { ...resource, kind: 'note', title: 'Einkauf', needs: [], percent: null, task: 'Öl kaufen' };
    rerender(<QuestOverlay frame={frame} context={{ ...context, lang: 'de', planner: note }} />);
    expect(screen.getByText('Sitzungsnotiz')).toBeInTheDocument();
    expect(screen.getByText('Öl kaufen')).toBeInTheDocument();
    expect(screen.queryByText('Visit the refinery')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });
});
