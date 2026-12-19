import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { MenuNotice, QuestOverlay } from './QuestOverlay';
import { HudSurface, type DockEdge, type Motion } from './HudSurface';
import { catalog } from './catalog';
import type { MapOptions, OverlayContext, OverlayFrame, OverlayOptions } from './types';

type Display = {
  context: OverlayContext & { options: OverlayOptions; map: MapOptions };
  preview: boolean;
  menu: boolean;
  dock: DockEdge | null;
  motion: Motion | null;
  editorId: number | null;
  frame: OverlayFrame | null;
  maxWidth: number;
  screenWidth: number;
  maxHeight: number;
  revealControls: boolean;
  shortcutUnavailable: boolean;
};

function sample(lang: OverlayContext['lang']): { context: OverlayContext; frame: OverlayFrame } {
  const { buildNumber: build, channel } = catalog.build;
  const [title, objective] = {
    en: ['Preview · Research supplies', 'Deliver Carinite to Daymar'],
    fr: ['Aperçu · Approvisionnement', 'Livrer de la carinite sur Daymar'],
    de: ['Vorschau · Forschungsmaterial', 'Carinit nach Daymar liefern'],
  }[lang];
  return {
    context: {
      build, channel, lang,
      reputation: { 'afc25254-554d-4409-8893-383a58eb7e8a:d31bd373-35ab-4ea4-b0a7-0ccc867ef082': 800 },
    },
    frame: {
      build, channel,
      locations: [{ id: 'Stanton1', name: 'Hurston' }],
      destination: { id: 'Stanton2b', name: 'Daymar' },
      contract: {
        id: '5e4608e6-cf31-4f36-a82a-9e8540934e0b', title, giver: 'Rayari Incorporated',
        objective, completed: 1, total: 4, remainingSeconds: 798,
      },
    },
  };
}

async function start() {
  const hud = getCurrentWebviewWindow();
  if (hud.label !== 'quest') return;
  const host = document.getElementById('root')!;
  const root = createRoot(host);
  let editorId: number | null = null;
  window.addEventListener('keydown', event => {
    if (editorId !== null && event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) {
      event.preventDefault();
      void invoke('quest_editor_close', { id: editorId }).catch(() => undefined);
    }
  });
  await hud.listen<Display | null>('quest-display', ({ payload }) => {
    editorId = payload?.editorId ?? null;
    if (!payload) return root.render(null);
    const { frame, context } = payload.preview ? sample(payload.context.lang) : payload;
    if (payload.preview && payload.context.planner && frame) {
      Object.assign(context, { planner: payload.context.planner,
        channel: payload.context.channel, build: payload.context.build });
      frame.locations = [];
      frame.contract = null;
      frame.destination = null;
    }
    document.documentElement.lang = context.lang;
    host.style.opacity = payload.revealControls ? '0.12' : '1';
    const id = payload.editorId;
    root.render(
      <HudSurface edge={payload.dock} motion={payload.motion} lang={context.lang}
        opacity={payload.context.options.opacity} onUnfold={id !== null && payload.dock
          ? () => { void invoke('quest_unfold', { id }).catch(() => undefined); }
          : undefined}>
        {payload.menu
          ? <MenuNotice lang={context.lang} opacity={payload.context.options.opacity} maxWidth={payload.maxWidth} />
          : frame && <QuestOverlay frame={frame} context={context} options={payload.context.options}
              map={payload.context.map} preview={payload.preview} interactive={id !== null && !payload.dock}
              shortcutUnavailable={payload.shortcutUnavailable} screenWidth={payload.screenWidth} maxWidth={payload.maxWidth} maxHeight={payload.maxHeight} />}
      </HudSurface>
    );
  });
  await invoke('quest_ready');
}

if ('__TAURI_INTERNALS__' in window) void start();
