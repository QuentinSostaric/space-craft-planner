import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_MAP, DEFAULT_OPTIONS } from './preferences';
import { catalog } from './catalog';
import { resolveOverlay } from './model';
import { MenuNotice, QuestOverlay } from './QuestOverlay';
import type { OverlayContext, OverlayContract, OverlayFrame } from './types';

const rayari = 'afc25254-554d-4409-8893-383a58eb7e8a:d31bd373-35ab-4ea4-b0a7-0ccc867ef082';
const contract: OverlayContract = {
  id: '5e4608e6-cf31-4f36-a82a-9e8540934e0b',
  title: 'Need Resource for Research', giver: 'Rayari Incorporated',
  objective: 'Deliver the Carinite to Daymar', completed: 2, total: 5, remainingSeconds: 527,
};
const version = { build: catalog.build.buildNumber, channel: catalog.build.channel };
const frame: OverlayFrame = {
  ...version, contract, destination: { id: 'Stanton2b', name: 'Daymar' },
  locations: [{ id: 'Stanton1', name: 'Hurston' }, { id: 'Lorville', name: 'Lorville' }],
};
const context: OverlayContext = {
  ...version, lang: 'fr', reputation: { [rayari]: 900 },
};

describe('local tracker joins', () => {
  it('distinguishes identically named contracts by definition ID and projects the estimated score', () => {
    const view = resolveOverlay(frame, context);
    expect(view.reputation).toMatchObject([{ gain: 150, current: 900, projected: 1050 }]);
    expect(view.pools).toMatchObject([{ chance: 0.25 }]);
    expect(view.pools[0].names).toHaveLength(9);
    const other = { ...contract, id: '{CB582593-5230-4146-9E15-6E04E8CDCDAC}' };
    expect(resolveOverlay({ ...frame, contract: other }, context).reputation)
      .toMatchObject([{ gain: 100, current: 900, projected: 1000 }]);
    expect(context.reputation?.[rayari]).toBe(900);
  });

  it('caps the effective gain and never converts prerequisites into current reputation', () => {
    const ceiling = catalog.tracks[rayari].ceiling!;
    const known = resolveOverlay(frame, { ...context, reputation: { [rayari]: ceiling - 6 } });
    expect(known.reputation).toMatchObject([{ gain: 150, delta: 6, projected: ceiling }]);
    const unknown = resolveOverlay(frame, { ...context, reputation: {} });
    expect(unknown.reputation).toMatchObject([{ current: null, projected: null, min: 750 }]);
  });

  it.each(['', 'unknown', '__proto__', 'constructor'])('never falls back to a title lookup for id "%s"', id => {
    const view = resolveOverlay({ ...frame, contract: { ...contract, id } }, context);
    expect(view).toMatchObject({ contract: null, guide: null, reputation: [], pools: [] });
  });

  it('uses the quest objective independently of the player and navigation target', () => {
    const plan = resolveOverlay(frame, context).plan;
    expect(plan.name).toBe('Daymar');
    expect(plan.resources).toContain('Silicium');
    expect(resolveOverlay({ ...frame, locations: [], destination: null }, context).plan).toEqual(plan);
    expect(resolveOverlay({ ...frame, contract: { ...contract, objective: '' } }, context).plan)
      .toMatchObject({ name: '', resources: [] });
  });

  it('suppresses enrichment across builds and channels or if game identity is missing', () => {
    for (const [game, selection] of [
      [{ ...frame, build: null }, context],
      [{ ...frame, build: 'older' }, context],
      [frame, { ...context, channel: 'ptu' }],
      [frame, { ...context, build: 'other' }],
      [{ ...frame, channel: 'ptu' }, { ...context, channel: 'ptu' }],
    ] as const) {
      expect(resolveOverlay(game, selection)).toMatchObject({
        matchesBuild: false, contract: null, pools: [], reputation: [], plan: { resources: [] },
      });
    }
  });
});

describe('QuestOverlay', () => {
  it('reports shortcut conflicts without hiding the game data', () => {
    const { rerender } = render(<QuestOverlay frame={frame} context={context} shortcutUnavailable />);
    expect(screen.getByRole('alert')).toHaveTextContent('Raccourci indisponible');
    expect(screen.getByText(contract.title)).toBeInTheDocument();
    rerender(<QuestOverlay frame={frame} context={context} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('replaces the full HUD with a small localized pause notice in game menus and restores it on return', () => {
    const { rerender } = render(<QuestOverlay frame={frame} context={context} />);
    for (const [lang, text] of [['fr', 'HUD en pause dans les menus'], ['en', 'HUD paused in menus'],
      ['de', 'HUD in Menüs pausiert']] as const) {
      rerender(<MenuNotice lang={lang} opacity={75} maxWidth={1280} />);
      expect(screen.getByRole('status')).toHaveTextContent(text);
      expect(screen.getByRole('status')).toHaveStyle({ opacity: '0.75' });
      expect(screen.queryByText(contract.title)).toBeNull();
      expect(screen.queryByRole('progressbar')).toBeNull();
    }
    rerender(<QuestOverlay frame={frame} context={context} />);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText(contract.title)).toBeInTheDocument();
  });

  it('switches desktop locale without mutating game-provided text or requesting assets', () => {
    const { rerender, container } = render(<QuestOverlay frame={frame} context={context} />);
    expect(screen.getByText('Contrat suivi')).toBeInTheDocument();
    expect(screen.getByText('08:47')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Objectifs visibles' })).toHaveValue(2);
    expect(screen.getByText('Silicium')).toBeInTheDocument();
    expect(screen.getByText('Lieu de quête')).toBeInTheDocument();
    expect(screen.getByText('Plans possibles')).toBeInTheDocument();
    expect(screen.getByText(/Tirage du lot 25 %/)).toBeInTheDocument();
    expect(screen.getByText('+150')).toBeInTheDocument();
    expect(screen.getByText('Guide · Sites Hathor')).toBeInTheDocument();
    rerender(<QuestOverlay frame={frame} context={{ ...context, lang: 'de' }} />);
    expect(screen.getByRole('complementary')).toHaveAttribute('lang', 'de');
    expect(screen.getByText('Verfolgter Auftrag')).toBeInTheDocument();
    expect(screen.getByText('Auftragsziel')).toBeInTheDocument();
    expect(screen.getByText('Ruf bei Erfolg')).toBeInTheDocument();
    rerender(<QuestOverlay frame={frame} context={{ ...context, lang: 'en' }} />);
    expect(screen.getByText('Tracked contract')).toBeInTheDocument();
    expect(screen.getByText(contract.objective)).toBeInTheDocument();
    expect(screen.getByText('Silicon')).toBeInTheDocument();
    expect(container.querySelector('img, a, button, iframe, input, video')).toBeNull();
  });

  it('ignores the previous planner and uses only the verified game snapshot for contract gains', () => {
    render(<QuestOverlay frame={frame} context={{ ...context, build: '13165946' }} />);
    expect(screen.queryByText(/Planificateur/)).toBeNull();
    expect(screen.getByText('Silicium')).toBeInTheDocument();
    expect(screen.getByText('+150')).toBeInTheDocument();
    expect(screen.queryByText(/900 →/)).toBeNull();
    expect(screen.getByText('Plans possibles')).toBeInTheDocument();
  });

  it('keeps HUD information for unknown builds, then clears it when no mission is tracked', () => {
    const { rerender } = render(<QuestOverlay frame={{ ...frame, build: null }} context={context} />);
    expect(screen.getByText(contract.objective)).toBeInTheDocument();
    expect(screen.getByText('Version du jeu non vérifiée')).toBeInTheDocument();
    expect(screen.queryByText('Agricium')).toBeNull();
    expect(screen.queryByText('+150')).toBeNull();
    rerender(<QuestOverlay frame={{ ...frame, contract: null, destination: null }} context={context} />);
    expect(screen.getByText('Aucun contrat suivi')).toBeInTheDocument();
    expect(screen.getByText('Prêt')).toBeInTheDocument();
    expect(screen.queryByText('Hurston')).toBeNull();
    expect(screen.queryByText(contract.objective)).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('does not rotate, shrink or drop any items while telemetry updates', () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(<QuestOverlay frame={frame} context={context} />);
      const plans = screen.getByRole('list', { name: 'Plans possibles' });
      expect(plans.children).toHaveLength(9);
      expect(plans).toHaveStyle({ maxHeight: '40px' });
      plans.scrollTop = 73;
      act(() => vi.advanceTimersByTime(120000));
      expect(vi.getTimerCount()).toBe(0);
      rerender(<QuestOverlay interactive frame={{ ...frame, contract: { ...contract, remainingSeconds: 100 } }} context={context} />);
      expect(screen.getByRole('list', { name: 'Plans possibles' })).toBe(plans);
      expect(plans.scrollTop).toBe(73);
    } finally { vi.useRealTimers(); }
  });
});

describe('Independently scrollable HUD lists', () => {
  const plansOnly = { ...DEFAULT_OPTIONS, mission: false, reputation: false, questResources: false };
  const materialsOnly = { ...plansOnly, blueprints: false, questResources: true };

  it('exposes all rows even when the visible height is a single line', () => {
    const { rerender } = render(<QuestOverlay frame={frame} context={context}
      options={{ ...plansOnly, blueprintLimit: 1, opacity: 65 }} />);
    expect(screen.getByRole('complementary')).toHaveStyle({ opacity: '0.65' });
    expect(screen.getByRole('list')).toHaveStyle({ maxHeight: '20px' });
    expect(screen.getAllByRole('listitem').map(item => item.textContent))
      .toEqual(resolveOverlay(frame, context).pools[0].names);
    expect(screen.queryByText('Contrat suivi')).toBeNull();
    expect(screen.queryByText('Daymar')).toBeNull();
    expect(screen.queryByText('+150')).toBeNull();
    rerender(<QuestOverlay frame={{ ...frame, contract: null }} context={context} options={plansOnly} />);
    expect(screen.getByText('Aucun contrat suivi')).toBeInTheDocument();
    rerender(<QuestOverlay frame={{ ...frame, contract: { ...contract, id: 'unknown' } }} context={context} options={plansOnly} />);
    expect(screen.getByText('Contrat non identifié')).toBeInTheDocument();
  });

  it('shows only the mining area of the objective without quantities from the global planner', () => {
    render(<QuestOverlay frame={frame} context={context} options={{ ...materialsOnly, materialLimit: 4 }} />);
    expect(screen.getByRole('list')).toHaveStyle({ maxHeight: '80px' });
    expect(screen.getByText('Daymar')).toBeInTheDocument();
    expect(screen.getByText('Hadanite')).toBeInTheDocument();
    expect(screen.queryByText('Hurston')).toBeNull();
    expect(screen.queryByText('Ici')).toBeNull();
    expect(screen.queryByText(/SCU/)).toBeNull();
    expect(screen.queryByText(contract.objective)).toBeNull();
    expect(screen.queryByText('Plans possibles')).toBeNull();
  });

  it.each([[1280, 720, 307], [1920, 1080, 360], [2560, 1440, 360]])(
    'keeps one column with all 34 plans and 12 resources at %i × %i', (width, height, expected) => {
      const many = { ...frame, contract: { ...contract, id: 'f948a910-a37f-40ff-ba4e-6d70fe5c959b',
        objective: 'Deliver to Arial' } };
      const options = { ...DEFAULT_OPTIONS, blueprintLimit: 12, materialLimit: 12 };
      render(<QuestOverlay frame={many} context={context} options={options} maxWidth={width} maxHeight={height} />);
      expect(screen.getByRole('complementary')).toHaveStyle({ width: expected + 'px', maxHeight: height + 'px' });
      expect(screen.getByRole('list', { name: 'Plans possibles' }).children).toHaveLength(34);
      expect(screen.getByRole('list', { name: 'Lieu de quête' }).children).toHaveLength(12);
    });

  it('keeps global scroll and each filter when returning to the game, and only resets the changed list', () => {
    const map = { ...DEFAULT_MAP, pinned: 'stanton2b', lines: 2 };
    const hud = (interactive: boolean, game = frame) => <QuestOverlay interactive={interactive} frame={game}
      context={context} map={map} maxHeight={480} />;
    const { rerender } = render(hud(true));
    const root = screen.getByRole('complementary');
    const plans = screen.getByRole('list', { name: 'Plans possibles' });
    const minerals = screen.getByRole('list', { name: 'Lieu de quête' });
    const filter = screen.getByRole('searchbox', { name: 'Filtrer · Plans possibles' });
    const stack = root.querySelector<HTMLElement>('.quest-stack')!;
    stack.scrollTop = 25;
    plans.scrollTop = 50;
    minerals.scrollTop = 32;
    fireEvent.change(filter, { target: { value: 'QUARTZ' } });
    expect(plans.children).toHaveLength(5);
    expect(plans.scrollTop).toBe(0);
    expect(minerals.scrollTop).toBe(32);
    plans.scrollTop = 31;
    rerender(hud(false, { ...frame, locations: [], contract: { ...contract, completed: 3 } }));
    expect(root).toHaveAttribute('data-interactive', 'false');
    expect(screen.queryAllByRole('searchbox')).toHaveLength(0);
    expect(plans.children).toHaveLength(5);
    expect(stack.scrollTop).toBe(25);
    expect(plans.scrollTop).toBe(31);
    expect(minerals.scrollTop).toBe(32);
    rerender(hud(true));
    expect(screen.getByRole('searchbox', { name: 'Filtrer · Plans possibles' })).toHaveValue('QUARTZ');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Filtrer · Lieu de quête' }), { target: { value: 'silicium' } });
    expect(minerals.children).toHaveLength(1);
    expect(within(minerals).getByText('Silicium')).toBeInTheDocument();
    expect(plans.scrollTop).toBe(31);
    rerender(hud(true, { ...frame, contract: { ...contract, id: 'f948a910-a37f-40ff-ba4e-6d70fe5c959b' } }));
    expect(screen.getByRole('searchbox', { name: 'Filtrer · Plans possibles' })).toHaveValue('');
    expect(screen.getByRole('searchbox', { name: 'Filtrer · Lieu de quête' })).toHaveValue('silicium');
  });

  it('keeps the handle visible on overflowing lists and synchronises the wheel with the list only', () => {
    const { rerender } = render(<QuestOverlay interactive frame={frame} context={context} />);
    const plans = screen.getByRole('list', { name: 'Plans possibles' });
    const rail = plans.nextElementSibling!;
    const thumb = rail.firstElementChild!;
    Object.defineProperties(plans, { clientHeight: { value: 60 }, scrollHeight: { value: 180, configurable: true } });
    fireEvent.scroll(plans);
    expect(rail).toBeVisible();
    expect(thumb).toHaveStyle({ height: '20px', top: '0px' });
    fireEvent.wheel(rail, { deltaY: 3, deltaMode: 1 });
    expect(plans.scrollTop).toBe(60);
    expect(plans.closest('.quest-stack')!.scrollTop).toBe(0);
    fireEvent.scroll(plans);
    expect(thumb).toHaveStyle({ top: '20px' });
    rerender(<QuestOverlay frame={frame} context={context} />);
    expect(rail).toBeVisible();
    Object.defineProperty(plans, 'scrollHeight', { value: 60 });
    fireEvent.scroll(plans);
    expect(rail).not.toBeVisible();
  });

  it('leaves the full text of the selected checklist item available with no clock', () => {
    const planner = { kind: 'note' as const, title: 'Ravitaillement', quantity: 1, percent: null, needs: [],
      sources: false, task: 'A'.repeat(100) + ' · Charger la soute', done: false };
    render(<QuestOverlay frame={{ ...frame, contract: null }} context={{ ...context, planner }} />);
    expect(screen.getByText(planner.task)).toBeInTheDocument();
  });
});
