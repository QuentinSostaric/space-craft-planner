import { describe, expect, it, vi } from 'vitest';
import { fireEvent, renderWithProviders, screen } from '../test/render';
import { DEFAULT_FOLD_SHORTCUT, DEFAULT_SHORTCUT, HudShortcut, validShortcut } from './HudShortcut';

function mount() {
  const change = vi.fn();
  const view = renderWithProviders(<HudShortcut value={DEFAULT_SHORTCUT} unavailable={false}
    foldValue={DEFAULT_FOLD_SHORTCUT} foldUnavailable={false} onChange={change} />);
  fireEvent.click(screen.getByRole('button', { name: 'Change shortcut' }));
  return { ...view, change };
}

describe('HUD keyboard shortcut', () => {
  it('uses only the supported names in native modifier order', () => {
    for (const key of ['F1', 'F12', 'Ctrl+Shift+Alt+F9', 'Shift+F4', 'Ctrl+Alt+0', 'Alt+W',
      'Insert', 'Home', 'End', 'PageUp', 'PageDown', 'Pause', 'ScrollLock']) {
      expect(validShortcut(key), key).toBe(true);
    }
    for (const key of ['', 'a', 'A', '0', 'Shift+X', 'Shift+5', 'Escape', 'Alt+F4', 'Ctrl+Shift+Alt+F4',
      'F0', 'F13', 'Ctrl+Ctrl+F2', 'Alt+Ctrl+F6', 'CTRL+M', 'Meta+F8', 'Ctrl+f', 'Ctrl', 'Ctrl+', 'Space', ' F8']) {
      expect(validShortcut(key), key).toBe(false);
    }
    expect(validShortcut(null)).toBe(false);
  });

  it('captures localized letters and digits, ignoring modifier presses and repeats', () => {
    const { change } = mount();
    fireEvent.keyDown(document, { key: 'Control', ctrlKey: true });
    fireEvent.keyDown(document, { key: 'F3', repeat: true });
    expect(change).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'z', code: 'KeyW', ctrlKey: true, shiftKey: true, altKey: true });
    expect(change).toHaveBeenLastCalledWith('Ctrl+Shift+Alt+Z', DEFAULT_FOLD_SHORTCUT);
    fireEvent.click(screen.getByRole('button', { name: 'Change shortcut' }));
    fireEvent.keyDown(document, { key: 'é', code: 'Digit2', ctrlKey: true });
    expect(change).toHaveBeenLastCalledWith('Ctrl+2', DEFAULT_FOLD_SHORTCUT);
    fireEvent.keyDown(document, { key: 'F10' });
    expect(change).toHaveBeenCalledTimes(2);
  });

  it('recognises the dedicated Insert key with the WebKitGTK key code', () => {
    const { change } = mount();
    fireEvent.keyDown(document, { key: 'Insert', code: 'Numpad0', location: 3 });
    expect(change).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Insert', code: 'NumpadDivide', location: 0 });
    expect(change).toHaveBeenLastCalledWith('Insert', DEFAULT_FOLD_SHORTCUT);
  });

  it('rejects unsupported input and cancels on Escape, tab, click outside or loss of focus', () => {
    const { change, unmount } = mount();
    fireEvent.keyDown(document, { key: 'f' });
    expect(screen.getByText('Unsupported shortcut.')).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'F4', altKey: true });
    expect(change).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText('Unsupported shortcut.')).toBeNull();
    for (const cancel of [
      () => fireEvent.keyDown(document, { key: 'Tab' }),
      () => fireEvent.pointerDown(document.body),
      () => fireEvent.blur(window),
      () => {
        const button = screen.getByRole('button', { name: 'Cancel' });
        fireEvent.pointerDown(button);
        fireEvent.click(button);
      },
    ]) {
      fireEvent.click(screen.getByRole('button', { name: 'Change shortcut' }));
      cancel();
      expect(screen.queryByText('Cancel')).toBeNull();
      fireEvent.keyDown(document, { key: 'F3' });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Change shortcut' }));
    unmount();
    fireEvent.keyDown(document, { key: 'F4' });
    expect(change).not.toHaveBeenCalled();
  });
});
