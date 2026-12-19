import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderWithProviders, screen } from '../test/render';
import { HudGrid } from './HudGrid';
import { HudMonitorSelect } from './HudMonitorSelect';
import { useHudViewport } from './useHudViewport';
import type { HudMonitor, HudViewport } from './types';

vi.hoisted(() => vi.resetModules());
const desktop = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn(), stop: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: desktop.invoke }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({ getCurrentWebviewWindow: () => ({ listen: desktop.listen }) }));

const pref = 'itemfab:quest:monitor';
const first = { id: 'output-a', name: 'HDMI-1', width: 1920, height: 1080, scale: 1, primary: true };
const second = { id: 'output-b', name: 'DP-1', width: 1440, height: 2560, scale: 1.5, primary: false };
const game: HudViewport = { width: 1600, height: 900, scale: 1, hudWidth: 360, hudHeight: 200, game: true, monitor: null };
let screens: HudMonitor[];
let emit: (area: HudViewport) => void;

function Controls({ open = true }: { open?: boolean }) {
  const { viewport, monitor, monitors, setMonitor } = useHudViewport(open);
  if (!open) return null;
  return <>
    <HudMonitorSelect monitor={monitor} monitors={monitors} onChange={setMonitor} />
    <HudGrid viewport={viewport} corner="right" position={null} opacity={100} onChange={vi.fn()} />
  </>;
}

beforeEach(() => {
  vi.clearAllMocks();
  screens = [first, second];
  desktop.invoke.mockImplementation(async (command, args) => {
    if (command === 'quest_monitors') return screens;
    const target = screens.find(m => m.id === args.monitor);
    return target ? {
      width: target.width, height: target.height, scale: target.scale, monitor: target.id,
      game: false, hudWidth: 360 * target.scale, hudHeight: 200 * target.scale,
    } : game;
  });
  desktop.listen.mockImplementation(async (_name, listener) => {
    emit = payload => act(() => listener({ payload }));
    return desktop.stop;
  });
});
afterEach(() => vi.useRealTimers());

describe('HUD output monitor', () => {
  it('switches the grid, applies the new DPI, persists the ID and allows returning to auto', async () => {
    const user = userEvent.setup();
    const page = renderWithProviders(<Controls />);
    const grid = screen.getByRole('button', { name: /Move HUD/ });
    await screen.findByText('Game area');
    expect(grid.style.aspectRatio).toBe('1600 / 900');
    const select = await screen.findByRole('textbox', { name: 'HUD screen (2)' });
    select.focus();
    await user.keyboard('{ArrowDown}');
    expect(await screen.findByRole('option', { name: 'Screen 1 · HDMI-1 · 1920 × 1080 · Primary', hidden: true })).toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: 'Screen 2 · DP-1 · 1440 × 2560', hidden: true }));
    await screen.findByText('Selected screen');
    expect(grid.style.aspectRatio).toBe('1440 / 2560');
    expect(grid).toHaveAccessibleName('Move HUD · X 864 · Y 132 px');
    expect(localStorage.getItem(pref)).toBe(JSON.stringify(second.id));
    expect(desktop.invoke).toHaveBeenCalledWith('quest_viewport', { monitor: second.id });
    emit(game);
    expect(grid.style.aspectRatio).toBe('1440 / 2560');
    page.unmount();

    renderWithProviders(<Controls />);
    await screen.findByText('Selected screen');
    screen.getByRole('textbox', { name: 'HUD screen (2)' }).focus();
    await user.keyboard('{ArrowDown}');
    await user.click(await screen.findByRole('option', { name: 'Auto · Game window', hidden: true }));
    await screen.findByText('Game area');
    expect(localStorage.getItem(pref)).toBe('null');
  });

  it('keeps the chosen screen through unplug, reconnect, order and resolution changes without a running overlay', async () => {
    vi.useFakeTimers();
    localStorage.setItem(pref, JSON.stringify(second.id));
    const page = renderWithProviders(<Controls />);
    const tick = async (ms = 1000) => { await act(() => vi.advanceTimersByTimeAsync(ms)); };
    await tick(0);
    const grid = screen.getByRole('button', { name: /Move HUD/ });
    expect(grid.style.aspectRatio).toBe('1440 / 2560');
    screens = [first];
    await tick();
    expect(grid.style.aspectRatio).toBe('1600 / 900');
    expect(screen.getByRole('textbox', { name: 'HUD screen (1)' })).toBeInTheDocument();
    expect(screen.getAllByText('Screen disconnected · Auto').length).toBeGreaterThan(0);
    expect(localStorage.getItem(pref)).toBe(JSON.stringify(second.id));
    screens = [{ ...second, width: 3440, height: 1440, scale: 1 }, first];
    await tick();
    expect(grid.style.aspectRatio).toBe('3440 / 1440');
    expect(grid).toHaveAccessibleName('Move HUD · X 3056 · Y 88 px');
    expect(screen.queryByText('Screen disconnected · Auto')).not.toBeInTheDocument();
    page.rerender(<Controls open={false} />);
    expect(desktop.stop).toHaveBeenCalledOnce();
    desktop.invoke.mockClear();
    await tick(3000);
    expect(desktop.invoke).not.toHaveBeenCalled();
  });

  it('ignores a stale poll when a newer native viewport event arrived', async () => {
    localStorage.setItem(pref, JSON.stringify({ invalid: true }));
    renderWithProviders(<Controls />);
    emit({ ...game, width: 2560, height: 1080 });
    await screen.findByRole('textbox', { name: 'HUD screen (2)' });
    expect(screen.getByRole('button', { name: /Move HUD/ }).style.aspectRatio).toBe('2560 / 1080');
    expect(desktop.invoke).toHaveBeenCalledWith('quest_viewport', { monitor: null });
  });
});
