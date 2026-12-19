import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HudEditor } from './HudEditor';
import { DEFAULT_MAP, DEFAULT_OPTIONS, sanitizeOptions } from './preferences';
import type { HudCustomization, OverlayContext } from './types';

vi.hoisted(() => vi.resetModules());

function setup(pinned: string | null = null) {
  const change = vi.fn<(next: HudCustomization) => void>();
  const close = vi.fn();
  function Editor({ lang = 'en', shortcut = 'F8' }: { lang?: OverlayContext['lang']; shortcut?: string }) {
    const [value, setValue] = useState<HudCustomization>({
      options: { ...DEFAULT_OPTIONS, opacity: 55 },
      map: { ...DEFAULT_MAP, pinned },
      mirror: true,
    });
    return <HudEditor lang={lang} value={value} shortcut={shortcut}
      onChange={next => { change(next); setValue(next); }} onClose={close} />;
  }
  const page = render(<Editor />);
  return {
    change, close,
    last: () => change.mock.calls.at(-1)?.[0],
    update: (lang: OverlayContext['lang'], shortcut: string) => page.rerender(<Editor lang={lang} shortcut={shortcut} />),
  };
}

function click(label: string | RegExp) {
  fireEvent.click(screen.getByText(label));
}

describe('in-game HUD editor', () => {
  it('pairs StarDeck symbols with visible labels and includes the CIG notice', () => {
    setup();
    for (const [label, glyph] of [['Quest', 'objective'], ['Star Map', 'map'], ['Planner', 'cargo'], ['Reset content', 'reset']]) {
      const button = screen.getByRole('button', { name: label });
      expect(button).toHaveTextContent(label);
      expect(button.querySelector(`[data-icon="${glyph}"]`)).toHaveAttribute('aria-hidden', 'true');
    }
    const credit = screen.getByText(/StarDeck icons/);
    fireEvent.click(credit);
    expect(screen.getByText(/Copyright .c. Cloud Imperium Games/)).toBeVisible();
  });

  it('uses the supplied language and shortcut, closes from either tab and never touches desktop storage', () => {
    const page = setup();
    expect(screen.getByText('F8')).toBeInTheDocument();
    expect(screen.queryByText(/opacity|Top right|Passphrase|HUD screen/i)).toBeNull();
    page.update('fr', 'Insert');
    expect(document.documentElement.lang).toBe('fr');
    expect(screen.getByText('Insert')).toBeInTheDocument();
    expect(screen.getByText('Quête')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    click('Star Map');
    click('Retour au jeu');
    expect(page.close).toHaveBeenCalledTimes(2);
    page.update('de', '');
    expect(screen.getByText('Auftrag')).toBeInTheDocument();
    expect(screen.getByText('Esc')).toBeInTheDocument();
    expect(page.change).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });

  it('only subscribes to planner data while the tab is visible', () => {
    const send = vi.fn();
    render(<HudEditor lang="fr" value={{ options: DEFAULT_OPTIONS, map: { ...DEFAULT_MAP, pinned: null }, mirror: true }}
      onChange={vi.fn()} onClose={vi.fn()} shortcut="F8" returnToApp send={send} />);
    expect(send).not.toHaveBeenCalled();
    click('Planificateur');
    expect(send).toHaveBeenLastCalledWith({ type: 'subscribe' });
    expect(screen.getByText(/modifications sont enregistrées/)).toBeVisible();
    expect(screen.getByRole('button', { name: /Ouvrir dans ItemFab/ })).toBeDisabled();
    click('Quête');
    expect(send).toHaveBeenLastCalledWith({ type: 'unsubscribe' });
  });

  it('keeps the Windows Interaction key configurable without a fold switch', () => {
    const platform = vi.spyOn(navigator, 'platform', 'get').mockReturnValue('Win32');
    try {
      expect(sanitizeOptions({ interactionKey: 0 }).interactionKey).toBe(70);
      expect(sanitizeOptions({ interactionKey: 71 }).interactionKey).toBe(71);
      const page = setup();
      expect(screen.getByRole('textbox', { name: 'Hold for interaction in game' })).toBeInTheDocument();
      expect(screen.queryByText(/Auto-fold|Page rotation|Resources here/i)).toBeNull();
      page.update('fr', 'Insert');
      expect(screen.getByText('Ressources sur le lieu de quête')).toBeInTheDocument();
      expect(screen.queryByText(/Repli automatique|Changement de page|Ressources ici/)).toBeNull();
      page.update('de', 'Insert');
      expect(screen.getByText('Ressourcen am Auftragsziel')).toBeInTheDocument();
      expect(screen.queryByText(/HUD automatisch einklappen|Seitenwechsel|Ressourcen hier/)).toBeNull();
    } finally { platform.mockRestore(); }
  });

  it('adjusts visible rows for blueprints and objective resources independently of opacity', async () => {
    const user = userEvent.setup();
    const page = setup();
    click('Resources at the objective');
    expect(page.last()?.options.questResources).toBe(false);
    click('Blueprints only');
    expect(page.last()?.options).toMatchObject({
      opacity: 55, mission: false, reputation: false, questResources: false, blueprints: true,
    });
    screen.getByRole('textbox', { name: 'Possible blueprints · Visible rows' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.queryByText('Full list')).toBeNull();
    await user.click(await screen.findByRole('option', { name: '6 rows', hidden: true }));
    click('Resources only');
    expect(screen.getByRole('checkbox', { name: 'Resources at the objective' })).toBeDisabled();
    screen.getByRole('textbox', { name: 'Resources at the objective · Visible rows' }).focus();
    await user.keyboard('{ArrowDown}');
    await user.click(await screen.findByRole('option', { name: '1 row', hidden: true }));
    click('Show the HUD while positioning it in ItemFab');
    expect(page.last()).toMatchObject({ options: {
      opacity: 55, blueprintLimit: 6, materialLimit: 1, mission: false, reputation: false, questResources: true, blueprints: false,
    }, mirror: false });
    expect(page.close).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });

  it('extends the location list while scrolling and resets it with a new search', () => {
    setup();
    click('Star Map');
    const input = screen.getByLabelText('Pin a location for this session');
    fireEvent.change(input, { target: { value: 'a' } });
    const results = screen.getByRole('region', { name: 'Matching locations' });
    expect(results.querySelectorAll('button')).toHaveLength(20);
    expect(screen.queryByText('More results')).toBeNull();
    fireEvent.scroll(results);
    expect(results.querySelectorAll('button')).toHaveLength(40);
    fireEvent.change(input, { target: { value: 'Daymar' } });
    expect(screen.getByText('Daymar · Crusader')).toBeVisible();
  });

  it('groups equivalent stations and disambiguates different gateways by system', () => {
    const page = setup();
    click('Star Map');
    const input = screen.getByLabelText('Pin a location for this session');
    fireEvent.change(input, { target: { value: 'QV Logistics Station' } });
    expect(screen.getAllByText(/^QV Logistics Station · Nyx/)).toHaveLength(1);
    expect(screen.getByText('QV Logistics Station · Nyx × 307')).toBeVisible();
    fireEvent.change(input, { target: { value: 'Pyro Gateway Clinic' } });
    expect(screen.getByText('Pyro Gateway Clinic · Pyro Gateway · Nyx')).toBeVisible();
    click('Pyro Gateway Clinic · Pyro Gateway · Stanton');
    expect(page.last()?.map.pinned).toBe('rr_stan-pyro_jp1_clinic');
    expect(screen.getByText('Pyro Gateway Clinic · Stanton')).toBeVisible();
  });

  it('keeps the original pin when editing a previously selected member of a group', () => {
    const page = setup('nyx_kaboos_300');
    click('Star Map');
    expect(screen.getByText('QV Logistics Station × 307')).toBeVisible();
    click('Include regional missions and their blueprints');
    expect(page.last()?.map.pinned).toBe('nyx_kaboos_300');
  });

  it('makes the mining region explicit for a location with its own local missions', () => {
    setup();
    click('Star Map');
    fireEvent.change(screen.getByLabelText('Pin a location for this session'), { target: { value: 'Klescher' } });
    click(/Klescher.*Aberdeen/);
    click('Browse rewards and resources');
    expect(screen.getByText(/Resources in Aberdeen/)).toBeInTheDocument();
  });

  it('distinguishes mission and resource regions and filters by a mineral', () => {
    setup();
    click('Star Map');
    fireEvent.change(screen.getByLabelText('Pin a location for this session'), { target: { value: 'Ghost Arena' } });
    click('Ghost Arena · Ruin Station');
    expect(screen.getByText('Region · Ruin Station')).toBeInTheDocument();
    click('Browse rewards and resources');
    fireEvent.change(screen.getByLabelText('Filter location details'), { target: { value: 'Feynmaline' } });
    expect(screen.getByText(/Resources in Terminus/).parentElement).toHaveTextContent('Feynmaline');
    expect(screen.getByText(/Resources in Terminus/).parentElement).not.toHaveTextContent('Aphorite');
  });

  it('pins a place, filters by blueprint and discards the pin when the location card is disabled', () => {
    const page = setup();
    click('Star Map');
    fireEvent.change(screen.getByLabelText('Pin a location for this session'), { target: { value: 'daymar' } });
    click('Daymar · Crusader');
    expect(page.last()?.map.pinned).toBe('stanton2b');
    click('Browse rewards and resources');
    fireEvent.change(screen.getByLabelText('Filter location details'), { target: { value: 'Arbor MHV' } });
    expect(screen.getAllByText('XS Purchase Order: Ship Mined Ore').length).toBeGreaterThan(0);
    click('Include regional missions and their blueprints');
    expect(screen.queryByText('XS Purchase Order: Ship Mined Ore')).toBeNull();
    click('Hide details');
    click('Missions');
    click('Blueprints');
    click(/read new routes/);
    expect(screen.getByRole('checkbox', { name: 'Resources' })).toBeDisabled();
    expect(page.last()?.map).toMatchObject({
      route: false, missions: false, blueprints: false, resources: true, pinned: 'stanton2b',
    });
    click('Off');
    expect(page.last()?.map).toMatchObject({ mode: 'off', pinned: null });
    expect(localStorage.length).toBe(0);
  });

  it('adjusts the Star Map viewport independently and resets only content', async () => {
    const page = setup();
    const user = userEvent.setup();
    click('Resources only');
    click('Show the HUD while positioning it in ItemFab');
    click('Star Map');
    expect(screen.queryByText('HUD rotation')).toBeNull();
    screen.getByRole('textbox', { name: 'Visible rows per list' }).focus();
    await user.keyboard('{ArrowDown}');
    await user.click(await screen.findByRole('option', { name: '5', hidden: true }));
    expect(page.last()?.map.lines).toBe(5);
    fireEvent.change(screen.getByLabelText('Pin a location for this session'), { target: { value: 'Daymar' } });
    click('Daymar · Crusader');
    click('Quest');
    expect(page.last()?.options.materialLimit).toBe(DEFAULT_OPTIONS.materialLimit);
    click('Reset content');
    expect(page.last()).toEqual({
      options: { ...DEFAULT_OPTIONS, opacity: 55 },
      map: { ...DEFAULT_MAP, pinned: null },
      mirror: true,
    });
    expect(page.close).not.toHaveBeenCalled();
  });
});
