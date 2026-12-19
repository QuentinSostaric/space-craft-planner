import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { useLocalPersist } from '../hooks/useLocalPersist';
import type { HudMonitor, HudViewport } from './types';

function desktopPreview(): HudViewport {
  const scale = window.devicePixelRatio || 1;
  return {
    width: Math.round((window.screen.width || 1920) * scale),
    height: Math.round((window.screen.height || 1080) * scale),
    hudWidth: Math.ceil(360 * scale), hudHeight: Math.ceil(380 * scale),
    game: false, monitor: null, scale,
  };
}

export function useHudViewport(open: boolean) {
  const [stored, setMonitor] = useLocalPersist<string | null>('itemfab:quest:monitor', null);
  const monitor = typeof stored === 'string' && stored.length > 0 && stored.length <= 512 ? stored : null;
  const [monitors, setMonitors] = useState<HudMonitor[]>([]);
  const [viewport, setViewport] = useState(desktopPreview);

  useEffect(() => {
    if (!open) return;
    let disposed = false;
    let timer: number | undefined;
    let unlisten: (() => void) | undefined;
    let revision = 0;

    // Listen for immediate HUD size and game window changes. An old screen's
    // events must not overwrite a newer choice while the overlay moves.
    void getCurrentWebviewWindow().listen<HudViewport>('quest-viewport', ({ payload }) => {
      if (disposed || (payload.monitor ?? null) !== monitor) return;
      revision++;
      setViewport(payload);
    }).then(stop => {
      if (disposed) stop();
      else unlisten = stop;
    }).catch(() => undefined);

    // Poll only while the dialog is open, including when tracking is off.
    // The chosen ID survives a disconnect. Native placement and the grid
    // temporarily use the automatic area until that screen returns.
    async function refresh() {
      const before = revision;
      const [screens, area] = await Promise.all([
        invoke<HudMonitor[]>('quest_monitors').catch(() => null),
        invoke<HudViewport | null>('quest_viewport', { monitor }).catch(() => null),
      ]);
      if (disposed) return;
      if (screens) setMonitors(old => JSON.stringify(old) === JSON.stringify(screens) ? old : screens);
      if (area && revision === before) {
        setViewport(old => JSON.stringify(old) === JSON.stringify(area) ? old : area);
      }
      timer = window.setTimeout(refresh, 1000);
    }
    void refresh();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      unlisten?.();
    };
  }, [open, monitor]);

  return { viewport, monitor, monitors, setMonitor };
}
