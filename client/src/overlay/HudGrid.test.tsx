import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, renderWithProviders, screen } from '../test/render';
import { HudGrid } from './HudGrid';
import type { HudPosition, HudViewport } from './types';

const viewport: HudViewport = {
  width: 2400, height: 1000, scale: 1.5, hudWidth: 540, hudHeight: 450, game: true, monitor: null,
};

function setup(position: HudPosition | null = null) {
  const change = vi.fn();
  function Controlled({ area }: { area: HudViewport }) {
    const [value, setValue] = useState(position);
    return <HudGrid viewport={area} position={value} corner="right" opacity={40}
      onChange={next => { change(next); setValue(next); }} />;
  }
  const { rerender } = renderWithProviders(<Controlled area={viewport} />);
  const grid = screen.getByRole('button', { name: /Move HUD/ });
  vi.spyOn(grid, 'getBoundingClientRect').mockReturnValue(new DOMRect(30, 60, 480, 200));
  return { grid, change, resize: (area: HudViewport) => rerender(<Controlled area={area} />) };
}

describe('HUD position grid', () => {
  it('shows physical coordinates, DPI-scaled inset and the detected aspect ratio', () => {
    const { grid, resize } = setup();
    expect(grid.style.aspectRatio).toBe('2400 / 1000');
    expect(grid).toHaveAccessibleName('Move HUD · X 1824 · Y 132 px');
    expect(grid.firstElementChild).toHaveStyle({ left: '76%', top: '13.2%', width: '22.5%', height: '45%' });
    expect(grid.querySelector('.hud-grid__card')).toHaveStyle({ opacity: '0.4' });
    expect(screen.getByText('Game area')).toBeInTheDocument();
    resize({ ...viewport, game: false });
    expect(screen.getByText('Desktop preview')).toBeInTheDocument();
  });

  it('keeps the original grab offset when moving across the scaled preview and releases at the edge', () => {
    const { grid, change } = setup();
    const capture = vi.spyOn(grid, 'setPointerCapture');
    const pointer = { pointerId: 7, button: 0 };
    fireEvent.pointerDown(grid, { ...pointer, clientX: 403, clientY: 108 });
    expect(capture).toHaveBeenCalledWith(7);
    expect(change).not.toHaveBeenCalled();
    fireEvent.pointerMove(grid, { ...pointer, clientX: 383, clientY: 138 });
    expect(grid).toHaveAccessibleName('Move HUD · X 1724 · Y 282 px');
    fireEvent.pointerUp(grid, { ...pointer, clientX: -100, clientY: 400 });
    expect(change).toHaveBeenLastCalledWith({ x: 0, y: 1 });
    expect(grid).toHaveAccessibleName('Move HUD · X 0 · Y 550 px');
    fireEvent.pointerMove(grid, { ...pointer, clientX: 180, clientY: 115 });
    expect(change).toHaveBeenCalledTimes(2);
  });

  it('centers a click in free space, ignores unrelated pointers and cancels cleanly', () => {
    const { grid, change } = setup();
    fireEvent.pointerDown(grid, { pointerId: 2, button: 2, clientX: 270, clientY: 160 });
    expect(change).not.toHaveBeenCalled();
    fireEvent.pointerDown(grid, { pointerId: 3, button: 0, clientX: 270, clientY: 160 });
    expect(change).toHaveBeenCalledWith({ x: 0.5, y: 0.5 });
    fireEvent.pointerMove(grid, { pointerId: 4, clientX: 440, clientY: 260 });
    fireEvent.pointerCancel(grid, { pointerId: 3 });
    fireEvent.pointerMove(grid, { pointerId: 3, clientX: 440, clientY: 260 });
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('preserves the fractional placement on resize and allows one- and ten-pixel keyboard nudges', () => {
    const { grid, resize, change } = setup({ x: 0.5, y: 1 });
    resize({ ...viewport, width: 1920, height: 1080, hudWidth: 360, hudHeight: 340 });
    expect(grid).toHaveAccessibleName('Move HUD · X 780 · Y 740 px');
    fireEvent.keyDown(grid, { key: 'ArrowDown' });
    expect(change).not.toHaveBeenCalled();
    fireEvent.keyDown(grid, { key: 'ArrowRight' });
    fireEvent.keyDown(grid, { key: 'ArrowUp', shiftKey: true });
    expect(grid).toHaveAccessibleName('Move HUD · X 781 · Y 730 px');
  });

  it('keeps the unused axis stable when a long HUD fills the full screen height', () => {
    const { grid, change, resize } = setup({ x: 1, y: 0.7 });
    resize({ ...viewport, hudHeight: viewport.height });
    fireEvent.keyDown(grid, { key: 'ArrowLeft', shiftKey: true });
    expect(change).toHaveBeenCalledWith({ x: 1850 / 1860, y: 0.7 });
    expect(grid).toHaveAccessibleName('Move HUD · X 1850 · Y 0 px');
  });
});
