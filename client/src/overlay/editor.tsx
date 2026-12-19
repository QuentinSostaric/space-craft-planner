import { useLayoutEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { HudEditor } from './HudEditor';
import type { HudCustomization, OverlayContext } from './types';

import type { PlannerAction, PlannerData } from './planner/protocol';
type Snapshot = {
  id: number;
  lang: OverlayContext['lang'];
  shortcut: string;
  returnToApp: boolean;
  value: HudCustomization;
};

// Subscribe to planner data only on its tab. Keep typing, private search
// strings and tab state inside this webview, and unmount between sessions.
function Editor({ snapshot, write }: { snapshot: Snapshot; write: (value: HudCustomization) => void }) {
  const [value, setValue] = useState(snapshot.value);
  const [planner, setPlanner] = useState<PlannerData | null>(null);
  useLayoutEffect(() => {
    receive = setPlanner;
    return () => { receive = null; };
  }, []);
  const send = (action: PlannerAction) => {
    const { id } = snapshot;
    if (active !== id) return;
    if (action.type === 'unsubscribe') setPlanner(null);
    pending = pending.then(() => invoke<void>('quest_planner_request', { id, action }))
      .catch(() => { closePanel(id); });
  };
  return <HudEditor planner={planner} send={send} lang={snapshot.lang} shortcut={snapshot.shortcut} returnToApp={snapshot.returnToApp} value={value}
    onChange={next => { setValue(next); write(next); }}
    onClose={() => closePanel(snapshot.id)} />;
}

let receive: ((data: PlannerData) => void) | null = null;
let active: number | null = null;
let pending = Promise.resolve();

function closePanel(id: number) {
  if (active !== id) return;
  active = null;
  void pending.finally(() => invoke('quest_editor_close', { id })).catch(() => undefined);
}

async function start() {
  const panel = getCurrentWebviewWindow();
  if (panel.label !== 'quest-controls') return;
  const root = createRoot(document.getElementById('root')!);
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && active !== null && !event.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      closePanel(active);
    }
  }, true);
  await panel.listen<{ id: number; data: PlannerData }>('quest-planner-data', ({ payload }) => {
    if (active === payload.id) receive?.(payload.data);
  });
  await panel.listen<Snapshot | null>('quest-editor', ({ payload }) => {
    active = payload?.id ?? null;
    if (!payload) return root.render(null);
    const { id, lang } = payload;
    document.documentElement.lang = lang;
    // Serialize writes so rapid consecutive clicks cannot reapply an old value.
    const write = (value: HudCustomization) => {
      if (active !== id) return;
      pending = pending.then(() => invoke<void>('quest_editor_change', { id, value }))
        .catch(() => { closePanel(id); });
    };
    root.render(<Editor key={id} snapshot={payload} write={write} />);
  });
  await invoke('quest_editor_ready');
}

if ('__TAURI_INTERNALS__' in window) void start();
