import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useI18n } from '../i18n/I18nContext';
import { act, fireEvent, renderWithProviders, screen, waitFor } from '../test/render';
import QuestSettings from './QuestSettings';
import { DEFAULT_FOLD_SHORTCUT, DEFAULT_SHORTCUT } from './HudShortcut';
import type { HudCustomization } from './types';
import { DEFAULT_MAP, DEFAULT_OPTIONS, sanitizeOptions, sanitizePosition } from './preferences';

vi.hoisted(() => vi.resetModules());
const desktop = vi.hoisted(() => ({ invoke: vi.fn(), listen: vi.fn(), plan: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: desktop.invoke }));
vi.mock('@tauri-apps/api/webviewWindow', () => ({ getCurrentWebviewWindow: () => ({ listen: desktop.listen }) }));
vi.mock('../store/CraftContext', () => ({ useCraft: () => ({ activeDataset: { channel: 'live', buildNumber: '123' } }) }));
vi.mock('./useOverlayPlan', () => ({ useOverlayPlan: desktop.plan }));

const pref = 'itemfab:quest:credential';
const secret = 'test-telemetry-passphrase';
const plan = { reputation: { 'org:track': 100 } };
const off = { status: 'off', debugInfo: null };
let emit: (status: string, debugInfo?: boolean | null) => void;
let customize: (value: HudCustomization) => void;
let shortcutReport: (shortcut: string, unavailable: boolean) => void;
let foldReport: typeof shortcutReport;

function actions(action: string) {
  return desktop.invoke.mock.calls
    .filter(([command, args]) => command === 'quest_control' && args.action === action)
    .map(([, args]) => args);
}

function LanguageSwitch() {
  const { setLang } = useI18n();
  return <button onClick={() => setLang('fr')}>Français</button>;
}

async function openSettings() {
  await waitFor(() => expect(desktop.invoke).toHaveBeenCalledWith('quest_status'));
  fireEvent.click(screen.getByRole('button', { name: 'HUD settings' }));
  await screen.findByRole('dialog');
}

function enable() {
  fireEvent.change(screen.getByLabelText('Telemetry passphrase'), { target: { value: secret } });
  fireEvent.click(screen.getByRole('button', { name: 'Enable' }));
}

beforeEach(() => {
  vi.clearAllMocks();
  desktop.plan.mockReturnValue(plan);
  desktop.invoke.mockImplementation(async command => command === 'quest_status' ? off : undefined);
  desktop.listen.mockImplementation(async (event, listener) => {
    if (event === 'quest-status') {
      emit = (status, debugInfo = null) => act(() => listener({ payload: { status, debugInfo } }));
    } else if (event === 'quest-customization') {
      customize = value => act(() => listener({ payload: value }));
    } else if (event === 'quest-shortcut') {
      shortcutReport = (shortcut, unavailable) => act(() => listener({ payload: { shortcut, unavailable } }));
    } else if (event === 'quest-fold-shortcut') {
      foldReport = (shortcut, unavailable) => act(() => listener({ payload: { shortcut, unavailable } }));
    } else expect(['quest-viewport', 'quest-planner-request']).toContain(event);
    return vi.fn();
  });
});

describe('desktop tracker settings', () => {
  it('previews without a passphrase or a planner subscription, following corner and desktop language', async () => {
    renderWithProviders(<><QuestSettings /><LanguageSwitch /></>);
    await openSettings();
    expect(screen.getByRole('button', { name: 'Enable' })).toBeDisabled();
    fireEvent.click(screen.getByText('Top left'));
    fireEvent.click(screen.getByRole('button', { name: /Preview/ }));
    await waitFor(() => expect(actions('preview')).toEqual([{
      action: 'preview', context: { lang: 'en', channel: 'live', build: '123', corner: 'left', position: null, monitor: null, options: DEFAULT_OPTIONS, map: { ...DEFAULT_MAP, pinned: null }, mirror: true, shortcut: DEFAULT_SHORTCUT, foldShortcut: DEFAULT_FOLD_SHORTCUT, editing: true, hideInEditor: false },
      passphrase: null, remember: false,
    }]));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByText('Français'));
    await waitFor(() => expect(actions('update').at(-1)?.context).toMatchObject({ lang: 'fr', corner: 'left' }));
    expect(actions('start')).toHaveLength(0);
    expect(actions('resume')).toHaveLength(0);
    expect(desktop.plan).not.toHaveBeenCalled();
  });

  it('only sends reputation once armed, without global planner balances', async () => {
    renderWithProviders(<QuestSettings />);
    await openSettings();
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    enable();
    await waitFor(() => expect(screen.queryByLabelText('Telemetry passphrase')).toBeNull());
    expect(actions('start')).toMatchObject([{ passphrase: secret, remember: false }]);
    expect(localStorage.getItem(pref)).toBeNull();
    expect(desktop.plan).not.toHaveBeenCalled();
    emit('waiting');
    expect(actions('update').at(-1)?.context).toMatchObject({ ...plan, corner: 'right' });
    expect(actions('update').at(-1)?.context).not.toHaveProperty('needs');
    fireEvent.click(screen.getByText('Top left'));
    expect(actions('update').at(-1)).toMatchObject({ context: { ...plan, corner: 'left' }, passphrase: null });
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(actions('stop')).toMatchObject([{ remember: false, passphrase: null }]));
  });

  it('resumes once after explicit opt-in and never writes the passphrase to web storage', async () => {
    const writes = vi.spyOn(Storage.prototype, 'setItem');
    const page = renderWithProviders(<QuestSettings />);
    await openSettings();
    fireEvent.click(screen.getByRole('checkbox'));
    enable();
    await waitFor(() => expect(localStorage.getItem(pref)).toBe('resume'));
    expect(actions('start')).toMatchObject([{ passphrase: secret, remember: true }]);
    expect(JSON.stringify(writes.mock.calls)).not.toContain(secret);
    writes.mockRestore();
    page.unmount();

    renderWithProviders(<StrictMode><QuestSettings /></StrictMode>);
    await waitFor(() => expect(actions('resume')).toHaveLength(1));
    expect(actions('resume')[0].passphrase).toBeNull();
    emit('active');
    await openSettings();
    fireEvent.click(screen.getByText('Connection'));
    expect(screen.getByText('Passphrase saved in the system keyring.')).toBeInTheDocument();
    expect(screen.queryByText('Game Telemetry Passphrase')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Stop and forget' }));
    await waitFor(() => expect(localStorage.getItem(pref)).toBeNull());
    expect(actions('forget')).toMatchObject([{ remember: true, passphrase: null }]);
    expect(actions('resume')).toHaveLength(1);
  });

  it('stops automatic retries when the game rejects a saved passphrase', async () => {
    localStorage.setItem(pref, 'resume');
    const page = renderWithProviders(<QuestSettings />);
    await waitFor(() => expect(actions('resume')).toHaveLength(1));
    emit('rejected');
    await openSettings();
    expect(screen.getByRole('status')).toHaveTextContent('Passphrase rejected');
    expect(screen.getByLabelText('Telemetry passphrase')).toHaveValue('');
    expect(localStorage.getItem(pref)).not.toBe('resume');
    page.unmount();
    desktop.invoke.mockClear();
    renderWithProviders(<QuestSettings />);
    await openSettings();
    expect(actions('resume')).toHaveLength(0);
  });

  it('explains keyring failure without starting a session or silently retrying', async () => {
    localStorage.setItem(pref, 'resume');
    desktop.invoke.mockImplementation(async (command, args) => {
      if (command === 'quest_status') return off;
      if (command !== 'quest_control') return null;
      if (args.action === 'resume') throw 'keyring';
    });
    renderWithProviders(<QuestSettings />);
    await openSettings();
    expect(screen.getByRole('status')).toHaveTextContent('System keyring unavailable');
    expect(localStorage.getItem(pref)).toBe('resume');
    expect(actions('resume')).toHaveLength(1);
    expect(actions('start')).toHaveLength(0);
    expect(desktop.plan).not.toHaveBeenCalled();
  });

  it('explains the in-game path, separates required and optional settings and never fills in a secret', async () => {
    renderWithProviders(<QuestSettings />);
    await openSettings();
    expect(screen.getByText('Options → Comms, FOIP, VR & Head Tracking')).toBeInTheDocument();
    for (const [label, mode] of [['Local Services Access', 'Local Only suggested'], ['Game Telemetry', 'Yes required'],
      ['Game Telemetry Actions', 'Not reported'], ['Game Telemetry Debug Info', 'Optional']]) {
      expect(screen.getByText(label).parentElement).toHaveTextContent(mode);
    }
    expect(screen.getByText('Game Telemetry Passphrase')).toBeInTheDocument();
    expect(screen.getByLabelText('Telemetry passphrase')).toHaveValue('');
  });

  it('updates debug evidence during an active stream and clears it when the feed stops', async () => {
    desktop.invoke.mockImplementation(async command => command === 'quest_status'
      ? { status: 'active', debugInfo: true } : undefined);
    renderWithProviders(<QuestSettings />);
    await openSettings();
    fireEvent.click(screen.getByText('Connection'));
    const game = screen.getByText('Game Telemetry').parentElement;
    const debug = screen.getByText('Game Telemetry Debug Info').parentElement;
    expect(game).toHaveTextContent('Stream received');
    expect(debug).toHaveTextContent('Detected');
    emit('active', false);
    expect(debug).toHaveTextContent('Not received');
    emit('active', true);
    expect(debug).toHaveTextContent('Detected');
    emit('menu');
    expect(game).toHaveTextContent('Stream received');
    expect(debug).toHaveTextContent('Optional');
    emit('standby', true);
    expect(game).toHaveTextContent('Stream received');
    expect(debug).toHaveTextContent('Detected');
    expect(screen.getByText('Game Telemetry Actions').parentElement).toHaveTextContent('Not reported');
    emit('unavailable');
    expect(game).toHaveTextContent('Yes required');
    expect(debug).toHaveTextContent('Optional');
    expect(actions('start')).toHaveLength(0);
    expect(actions('resume')).toHaveLength(0);
  });

  it('tracks a game resize, saves custom coordinates and resets the layout without stopping the game', async () => {
    const page = renderWithProviders(<QuestSettings />);
    await openSettings();
    emit('active');
    await waitFor(() => expect(desktop.listen.mock.calls.some(([name]) => name === 'quest-viewport')).toBe(true));
    const onViewport = desktop.listen.mock.calls.find(([name]) => name === 'quest-viewport')![1];
    act(() => onViewport({ payload: { width: 2560, height: 1080, hudWidth: 360, hudHeight: 420, scale: 1, game: true } }));
    const grid = screen.getByRole('button', { name: /Move HUD/ });
    expect(grid.style.aspectRatio).toBe('2560 / 1080');
    fireEvent.keyDown(grid, { key: 'Enter' });
    fireEvent.click(grid, { detail: 0 });
    expect(actions('update').at(-1)?.context).toMatchObject({
      editing: true, position: { x: 0.5, y: 0.5 },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(actions('update').at(-1)?.context.editing).toBe(false);
    expect(actions('stop')).toHaveLength(0);
    page.unmount();
    renderWithProviders(<QuestSettings />);
    await openSettings();
    emit('active');
    expect(actions('update').at(-1)?.context.position).toEqual({ x: 0.5, y: 0.5 });
    fireEvent.click(screen.getByText('Reset layout'));
    expect(actions('update').at(-1)?.context).toMatchObject({ corner: 'right', position: null, options: DEFAULT_OPTIONS });
  });

  it('opens the in-HUD controls without a game, a planner or any credentials', async () => {
    renderWithProviders(<QuestSettings />);
    await openSettings();
    fireEvent.change(screen.getByLabelText('Telemetry passphrase'), { target: { value: secret } });
    fireEvent.click(screen.getByText('Display'));
    expect(screen.getByText(/without starting the game/)).toBeInTheDocument();
    expect(screen.getByText('HUD opacity')).toBeInTheDocument();
    for (const removed of ['Resources only', 'Blueprints only', 'Keep the HUD visible while editing', 'Star Map']) {
      expect(screen.queryByText(removed)).toBeNull();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Edit in HUD' }));
    await waitFor(() => expect(actions('customize')).toMatchObject([{
      passphrase: null, remember: false, context: { editing: true, shortcut: 'F8', foldShortcut: 'F9' },
    }]));
    expect(JSON.stringify(actions('customize'))).not.toContain(secret);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(actions('start')).toHaveLength(0);
    expect(actions('resume')).toHaveLength(0);
    expect(desktop.plan).not.toHaveBeenCalled();
  });

  it('rebinds the shortcut live and handles conflicting, stale and restored shortcuts', async () => {
    const page = renderWithProviders(<QuestSettings />);
    await openSettings();
    emit('active');
    expect(screen.getByText('F8')).toBeInTheDocument();
    shortcutReport(DEFAULT_SHORTCUT, true);
    expect(screen.getByRole('alert')).toHaveTextContent('shortcut is unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Change shortcut' }));
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('F8')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Change shortcut' }));
    fireEvent.keyDown(document, { key: 'F8', code: 'F8' });
    expect(screen.getByRole('alert')).toHaveTextContent('shortcut is unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Change shortcut' }));
    fireEvent.keyDown(document, { key: 'F10', code: 'F10', shiftKey: true });
    expect(actions('update').at(-1)?.context.shortcut).toBe('Shift+F10');
    expect(localStorage.getItem('itemfab:quest:shortcut')).toBe('"Shift+F10"');
    shortcutReport(DEFAULT_SHORTCUT, true);
    expect(screen.queryByRole('alert')).toBeNull();
    shortcutReport('Shift+F10', true);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    shortcutReport('Shift+F10', false);
    expect(screen.queryByRole('alert')).toBeNull();
    page.unmount();
    renderWithProviders(<QuestSettings />);
    await openSettings();
    emit('active');
    expect(screen.getByText('Shift + F10')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Restore shortcuts'));
    expect(actions('update').at(-1)?.context.shortcut).toBe(DEFAULT_SHORTCUT);
    expect(actions('stop')).toHaveLength(0);
  });

  it('stores the fold shortcut separately, blocks collisions in both directions and restores both defaults', async () => {
    const page = renderWithProviders(<QuestSettings />);
    await openSettings();
    emit('active');
    expect(screen.getByText('F9')).toBeInTheDocument();
    const previous = actions('update').length;
    fireEvent.click(screen.getByRole('button', { name: 'Change fold shortcut' }));
    fireEvent.keyDown(document, { key: 'F8' });
    expect(screen.getByText(/other HUD control already uses/)).toBeInTheDocument();
    expect(actions('update')).toHaveLength(previous);
    fireEvent.keyDown(document, { key: 'F11' });
    expect(localStorage.getItem('itemfab:quest:foldShortcut')).toBe('"F11"');
    expect(actions('update').at(-1)?.context).toMatchObject({ shortcut: DEFAULT_SHORTCUT, foldShortcut: 'F11' });
    foldReport('F11', true);
    expect(screen.getByRole('alert')).toHaveTextContent('shortcut is unavailable');
    shortcutReport(DEFAULT_SHORTCUT, false);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    foldReport('F11', false);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Change shortcut' }));
    fireEvent.keyDown(document, { key: 'F11' });
    expect(screen.getByText(/other HUD control already uses/)).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'F9', ctrlKey: true });
    expect(actions('update').at(-1)?.context).toMatchObject({ shortcut: 'Ctrl+F9', foldShortcut: 'F11' });
    page.unmount();
    renderWithProviders(<QuestSettings />);
    await openSettings();
    emit('active');
    expect(screen.getByText('F11')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Restore shortcuts'));
    expect(actions('update').at(-1)?.context).toMatchObject({ shortcut: DEFAULT_SHORTCUT, foldShortcut: DEFAULT_FOLD_SHORTCUT });
    expect(actions('stop')).toHaveLength(0);
  });

  it('migrates both legacy defaults once and honors a deliberate reassignment on restart', async () => {
    localStorage.setItem('itemfab:quest:shortcut', '"Ctrl+F8"');
    localStorage.setItem('itemfab:quest:foldShortcut', '"Ctrl+F9"');
    localStorage.setItem('itemfab:quest:options', JSON.stringify({ opacity: 60 }));
    localStorage.setItem(pref, 'resume');
    const page = renderWithProviders(<StrictMode><QuestSettings /></StrictMode>);
    await waitFor(() => expect(actions('resume')).toHaveLength(1));
    expect(actions('resume')[0].context).toMatchObject({ shortcut: 'F8', foldShortcut: 'F9', options: { opacity: 60 } });
    emit('active');
    await openSettings();
    expect(actions('update').at(-1)?.context).toMatchObject({ shortcut: 'F8', foldShortcut: 'F9' });
    expect(localStorage.getItem('itemfab:quest:shortcut')).toBe('"F8"');
    expect(localStorage.getItem('itemfab:quest:foldShortcut')).toBe('"F9"');
    fireEvent.click(screen.getByRole('button', { name: 'Change shortcut' }));
    fireEvent.keyDown(document, { key: 'F8', ctrlKey: true });
    fireEvent.click(screen.getByRole('button', { name: 'Change fold shortcut' }));
    fireEvent.keyDown(document, { key: 'F9', ctrlKey: true });
    page.unmount();
    renderWithProviders(<QuestSettings />);
    await openSettings();
    emit('active');
    expect(actions('update').at(-1)?.context).toMatchObject({ shortcut: 'Ctrl+F8', foldShortcut: 'Ctrl+F9' });
  });

  it.each([
    ['Ctrl+F9', 'Ctrl+F9', 'Ctrl+F9', 'F9'],
    ['Ctrl+F8', 'Alt+R', 'F8', 'Alt+R'],
    ['Shift+F7', 'Ctrl+F9', 'Shift+F7', 'F9'],
    ['Ctrl+F9', 'Ctrl+F8', 'Ctrl+F9', 'Ctrl+F8'],
    ['Ctrl+F8', 'F8', 'F9', 'F8'],
    ['F9', 'Ctrl+F9', 'F9', 'F8'],
    ['F9', 'F9', 'F9', 'F8'],
    ['Alt+F4', 'F8', 'F9', 'F8'],
  ])('preserves custom bindings and handles collisions when upgrading %s and %s', async (edit, fold, shortcut, foldShortcut) => {
    localStorage.setItem('itemfab:quest:shortcut', JSON.stringify(edit));
    localStorage.setItem('itemfab:quest:foldShortcut', JSON.stringify(fold));
    renderWithProviders(<QuestSettings />);
    await openSettings();
    emit('active');
    expect(actions('update').at(-1)?.context).toMatchObject({ shortcut, foldShortcut });
    expect(localStorage.getItem('itemfab:quest:shortcut')).toBe(JSON.stringify(shortcut));
    expect(localStorage.getItem('itemfab:quest:foldShortcut')).toBe(JSON.stringify(foldShortcut));
  });

  it('removes obsolete settings before activation, preserving row limits, explicit map mode and Windows Interaction', async () => {
    localStorage.setItem('itemfab:quest:options', JSON.stringify({
      opacity: 45, autoFold: false, rotateSeconds: 30, materials: true, interactionKey: 71,
      mission: false, reputation: false, blueprints: false, questResources: true, materialLimit: 4, blueprintLimit: 0,
    }));
    localStorage.setItem('itemfab:quest:map', JSON.stringify({ mode: 'target', lines: 6, rotateSeconds: 8 }));
    renderWithProviders(<QuestSettings />);
    await openSettings();
    emit('active');
    const expected = { ...DEFAULT_OPTIONS, opacity: 45, interactionKey: 71, mission: false, reputation: false,
      blueprints: false, questResources: true, materialLimit: 4, blueprintLimit: 12 };
    expect(actions('update').at(-1)?.context.options).toEqual(expected);
    expect(JSON.parse(localStorage.getItem('itemfab:quest:options')!)).toEqual(expected);
    expect(JSON.parse(localStorage.getItem('itemfab:quest:map')!)).toEqual({ ...DEFAULT_MAP, mode: 'target', lines: 6 });
    expect(screen.queryByText(/Auto-fold/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Change fold shortcut' })).toBeEnabled();
  });

  it('uses the HUD toggle for initial setup and resumes from memory without a second password entry', async () => {
    renderWithProviders(<QuestSettings />);
    const toggle = screen.getByRole('button', { name: 'HUD' });
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    await screen.findByRole('dialog');
    enable();
    await waitFor(() => expect(actions('start')).toHaveLength(1));
    emit('active');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(actions('update').at(-1)?.context).toMatchObject({ editing: false, hideInEditor: false });
    expect(actions('stop')).toHaveLength(0);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(toggle);
    await waitFor(() => expect(actions('stop')).toHaveLength(1));
    emit('off');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(toggle);
    await waitFor(() => expect(actions('resume')).toHaveLength(1));
    expect(actions('resume')[0].passphrase).toBeNull();
    expect(actions('forget')).toHaveLength(0);
    expect(localStorage.getItem(pref)).toBeNull();
  });

  it('keeps the keyring entry when switched off and starts paused after a relaunch', async () => {
    localStorage.setItem(pref, 'resume');
    const page = renderWithProviders(<QuestSettings />);
    await waitFor(() => expect(actions('resume')).toHaveLength(1));
    emit('active');
    fireEvent.click(screen.getByRole('button', { name: 'HUD' }));
    await waitFor(() => expect(actions('stop')).toMatchObject([{ remember: false }]));
    expect(localStorage.getItem(pref)).toBe('saved');
    expect(actions('forget')).toHaveLength(0);
    page.unmount();
    desktop.invoke.mockClear();
    renderWithProviders(<QuestSettings />);
    const toggle = screen.getByRole('button', { name: 'HUD' });
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(actions('resume')).toHaveLength(0);
    fireEvent.click(toggle);
    await waitFor(() => expect(localStorage.getItem(pref)).toBe('resume'));
    expect(actions('resume')).toMatchObject([{ passphrase: null }]);
    expect(actions('forget')).toHaveLength(0);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('can persist an already running in-memory session without exposing its passphrase', async () => {
    renderWithProviders(<QuestSettings />);
    await openSettings();
    emit('active');
    fireEvent.click(screen.getByText('Connection'));
    expect(screen.queryByLabelText('Telemetry passphrase')).toBeNull();
    fireEvent.click(screen.getByText('Save in keyring'));
    await waitFor(() => expect(localStorage.getItem(pref)).toBe('resume'));
    expect(actions('save')).toMatchObject([{ passphrase: null, remember: true }]);
    expect(screen.getByText('Passphrase saved in the system keyring.')).toBeInTheDocument();
    expect(actions('stop')).toHaveLength(0);
  });

  it('asks for a fresh passphrase when an entry is missing without erasing any keyring data', async () => {
    localStorage.setItem(pref, 'resume');
    desktop.invoke.mockImplementation(async (command, args) => {
      if (command === 'quest_status') return off;
      if (command === 'quest_control' && args.action === 'resume') throw 'missing';
    });
    renderWithProviders(<QuestSettings />);
    await openSettings();
    expect(screen.getByRole('status')).toHaveTextContent('Passphrase not found');
    expect(localStorage.getItem(pref)).toBeNull();
    expect(screen.getByLabelText('Telemetry passphrase')).toHaveValue('');
    expect(actions('forget')).toHaveLength(0);
  });

  it('never signals a remembered passphrase after a failed keyring write', async () => {
    desktop.invoke.mockImplementation(async (command, args) => {
      if (command === 'quest_status') return off;
      if (command === 'quest_control' && args.action === 'start') throw 'keyring';
    });
    renderWithProviders(<QuestSettings />);
    await openSettings();
    fireEvent.click(screen.getByRole('checkbox'));
    enable();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('System keyring unavailable'));
    expect(localStorage.getItem(pref)).toBeNull();
    expect(screen.getByLabelText('Telemetry passphrase')).toHaveValue(secret);
    expect(actions('forget')).toHaveLength(0);
  });

  it('remains armed while paused in menus and restores visibility after dismissing the modal', async () => {
    renderWithProviders(<QuestSettings />);
    await openSettings();
    emit('menu');
    expect(screen.getByRole('status')).toHaveTextContent('HUD paused in menus');
    customize({ options: DEFAULT_OPTIONS, map: { ...DEFAULT_MAP, pinned: null }, mirror: false });
    fireEvent.click(screen.getByText('Top left'));
    expect(actions('update').at(-1)?.context.hideInEditor).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(actions('update').at(-1)?.context).toMatchObject({ editing: false, hideInEditor: false });
    expect(screen.getByRole('button', { name: 'HUD' })).toHaveAttribute('aria-pressed', 'true');
    expect(actions('stop')).toHaveLength(0);
    expect(actions('forget')).toHaveLength(0);
  });

  it('persists in-HUD changes without echoing them, discarding desktop opacity or saving the session pin', async () => {
    localStorage.setItem('itemfab:quest:options', JSON.stringify({ ...DEFAULT_OPTIONS, opacity: 60, blueprintLimit: 7 }));
    localStorage.setItem('itemfab:quest:map', JSON.stringify({ ...DEFAULT_MAP, lines: 5 }));
    localStorage.setItem('itemfab:quest:shortcut', '"Alt+F4"');
    const page = renderWithProviders(<QuestSettings />);
    await openSettings();
    emit('active');
    expect(actions('update').at(-1)?.context).toMatchObject({
      shortcut: DEFAULT_SHORTCUT, options: { opacity: 60, blueprintLimit: 7 }, map: { lines: 5 },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit in HUD' }));
    await waitFor(() => expect(actions('customize')[0]).toMatchObject({
      context: { options: { opacity: 60, blueprintLimit: 7 }, map: { lines: 5 } },
    }));
    const previous = actions('update').length;
    const options = { ...DEFAULT_OPTIONS, questResources: false, blueprintLimit: 3 };
    const map = { ...DEFAULT_MAP, lines: 6, route: false, pinned: 'stanton2b' };
    customize({ options, map, mirror: false });
    expect(actions('update')).toHaveLength(previous);
    expect(screen.getByText('60 %')).toBeInTheDocument();
    expect(localStorage.getItem('itemfab:quest:map')).not.toContain('stanton2b');
    fireEvent.click(screen.getByText('Top left'));
    expect(actions('update').at(-1)?.context).toMatchObject({
      corner: 'left', options: { ...options, opacity: 60 }, map, mirror: false, hideInEditor: true,
    });
    fireEvent.click(screen.getByText('Reset layout'));
    expect(actions('update').at(-1)?.context).toMatchObject({
      corner: 'right', options, map, mirror: false, hideInEditor: true,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(actions('update').at(-1)?.context.map.pinned).toBe('stanton2b');
    customize({ options, map: { ...map, lines: 4 }, mirror: false });
    page.unmount();
    renderWithProviders(<QuestSettings />);
    await openSettings();
    emit('active');
    expect(actions('update').at(-1)?.context).toMatchObject({
      options, map: { ...map, lines: 4, pinned: null }, mirror: false, hideInEditor: true,
    });
  });

  it('keeps preferences safe if the local configuration is stale', () => {
    expect(sanitizeOptions({ opacity: 0, blueprintLimit: -1, materialLimit: 75 })).toEqual(DEFAULT_OPTIONS);
    expect(sanitizeOptions({ mission: false, reputation: false, questResources: false, blueprints: false }).mission).toBe(true);
    expect(sanitizeOptions({ mission: false, reputation: false, questResources: false, blueprints: false, materials: true }))
      .toMatchObject({ questResources: true, mission: false });
    expect(sanitizeOptions({ materialLimit: 0 }).materialLimit).toBe(12);
    expect(sanitizePosition({ x: 2, y: -3 })).toEqual({ x: 1, y: 0 });
    expect(sanitizePosition({ x: NaN, y: 0 })).toBeNull();
  });
});
