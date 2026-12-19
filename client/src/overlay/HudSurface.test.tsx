import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FoldedHud, HudSurface, type Motion } from './HudSurface';


describe('HUD dock', () => {
  it('uses the StarDeck symbol of each visible card in order and stays passive in play', () => {
    const { container } = render(<FoldedHud edge="bottom" lang="fr" opacity={55} cards={['planner', 'contract', 'map']} />);
    const tab = screen.getByRole('complementary', { name: 'HUD replié · Planificateur · Contrat suivi · Star Map' });
    expect(tab).toHaveAttribute('data-edge', 'bottom');
    expect(tab).toHaveStyle({ opacity: '0.55' });
    expect(tab.textContent).toBe('');
    expect(container.querySelector('button, a, input, img')).toBeNull();
    expect([...tab.querySelectorAll('[data-icon]')].map(e => e.getAttribute('data-icon'))).toEqual(['cargo', 'objective', 'map']);
  });

  it('opens the stack from any symbol when the pointer is active', () => {
    const onUnfold = vi.fn();
    render(<FoldedHud edge="right" lang="fr" opacity={85} cards={['map']} onUnfold={onUnfold} />);
    const button = screen.getByRole('button', { name: 'Déplier le HUD · Star Map' });
    fireEvent.click(button.querySelector('[data-icon="map"]')!);
    expect(onUnfold).toHaveBeenCalledOnce();
  });

  it('preserves scroll and updates the symbols when telemetry replaces a folded card', async () => {
    const transition: Motion = { cardsX: 24, cardsY: 0, tabX: 0, tabY: 32, tabWidth: 28, tabHeight: 68, edge: 'left' };
    const view = (closed: boolean, map: boolean, motion: Motion | null = null) =>
      <HudSurface edge={closed ? 'left' : null} lang="en" opacity={90} motion={motion}>
        <section data-hud-card="planner" data-testid="planner" />
        <section data-hud-card={map ? 'map' : 'contract'} />
      </HudSurface>;
    const { rerender, container } = render(view(false, false));
    const planner = screen.getByTestId('planner');
    planner.scrollTop = 42;
    rerender(view(true, false, transition));
    expect(container.firstElementChild).toHaveAttribute('data-phase', 'closing');
    expect(screen.getByLabelText('HUD folded · Planner · Tracked contract')).toBeInTheDocument();
    rerender(view(true, true));
    await waitFor(() => expect(screen.getByLabelText('HUD folded · Planner · Star Map')).toBeInTheDocument());
    rerender(view(false, true, transition));
    expect(container.firstElementChild).toHaveAttribute('data-phase', 'opening');
    rerender(view(false, true));
    expect(screen.getByTestId('planner')).toBe(planner);
    expect(planner.scrollTop).toBe(42);
    expect(container.querySelector('.hud-tab')).toBeNull();
  });
});
