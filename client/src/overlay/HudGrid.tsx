import { useId, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { useI18n } from '../i18n/I18nContext';
import type { HudPosition, HudViewport } from './types';
import './HudGrid.css';

interface HudGridProps {
  viewport: HudViewport;
  position: HudPosition | null;
  corner: 'left' | 'right';
  opacity: number;
  onChange: (position: HudPosition) => void;
}

type Pointer = PointerEvent<HTMLButtonElement>;
const clamp = (value: number, max: number) => Math.min(max, Math.max(0, Math.round(value)));

/** Mirror native placement in physical game pixels. Only the free space can be traversed. */
export function HudGrid({ viewport, position, corner, opacity, onChange }: HudGridProps) {
  const { t } = useI18n();
  const help = useId();
  const drag = useRef<{ id: number; offsetX: number; offsetY: number } | null>(null);
  const { width, height, scale, game } = viewport;
  const w = Math.min(width, viewport.hudWidth);
  const h = Math.min(height, viewport.hudHeight);
  const dx = width - w;
  const dy = height - h;
  const inset = Math.round(24 * scale);
  const x = clamp(position ? position.x * dx : corner === 'left' ? inset : dx - inset, dx);
  const y = clamp(position ? position.y * dy : 88 * scale, dy);

  function move(left: number, top: number) {
    const nextX = clamp(left, dx);
    const nextY = clamp(top, dy);
    if (nextX === x && nextY === y) return;
    onChange({
      x: dx ? nextX / dx : position?.x ?? (corner === 'right' ? 1 : 0),
      y: dy ? nextY / dy : position?.y ?? 0,
    });
  }

  function point(event: Pointer) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: (event.clientX - rect.left) * width / rect.width,
      y: (event.clientY - rect.top) * height / rect.height,
    };
  }

  function startDrag(event: Pointer) {
    if (event.button !== 0 || drag.current) return;
    const p = point(event);
    if (!p) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    const inside = p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
    drag.current = {
      id: event.pointerId,
      offsetX: inside ? p.x - x : w / 2,
      offsetY: inside ? p.y - y : h / 2,
    };
    if (!inside) move(p.x - w / 2, p.y - h / 2);
  }

  function dragTo(event: Pointer) {
    const grab = drag.current;
    if (!grab || grab.id !== event.pointerId) return;
    const p = point(event);
    if (p) move(p.x - grab.offsetX, p.y - grab.offsetY);
  }

  function stopDrag(event: Pointer) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function nudge(event: KeyboardEvent<HTMLButtonElement>) {
    const step = event.shiftKey ? 10 : 1;
    switch (event.key) {
      case 'ArrowLeft': move(x - step, y); break;
      case 'ArrowRight': move(x + step, y); break;
      case 'ArrowUp': move(x, y - step); break;
      case 'ArrowDown': move(x, y + step); break;
      default: return;
    }
    event.preventDefault();
  }

  return <div className="hud-grid">
    <div className="hud-grid__info">
      <span>
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <rect x="1.5" y="3" width="17" height="11" rx="1.5" />
          <path d="M10 14v3M6 17h8" />
        </svg>
        {viewport.monitor ? t('Selected screen', 'Écran sélectionné', 'Gewählter Bildschirm')
          : game ? t('Game area', 'Zone de jeu', 'Spielfläche') : t('Desktop preview', 'Aperçu du bureau', 'Desktop-Vorschau')}
        <strong>{width} × {height}</strong>
      </span>
      <span className="hud-grid__coords">X <strong>{x}</strong> Y <strong>{y}</strong> px</span>
    </div>
    <button className="hud-grid__screen" type="button" aria-describedby={help}
      aria-label={t('Move HUD', 'Déplacer le HUD', 'HUD verschieben') + ' · X ' + x + ' · Y ' + y + ' px'}
      style={{ aspectRatio: width + ' / ' + height, width: 'min(100%, ' + (300 * width / height) + 'px)' }}
      onPointerDown={startDrag} onPointerMove={dragTo}
      onPointerUp={event => { dragTo(event); stopDrag(event); }}
      onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}
      onKeyDown={nudge} onClick={event => { if (!event.detail) move(dx / 2, dy / 2); }}>
      <span className="hud-grid__block" aria-hidden="true" style={{
        left: 100 * x / width + '%', top: 100 * y / height + '%',
        width: 100 * w / width + '%', height: 100 * h / height + '%',
      }}>
        <svg className="hud-grid__card" style={{ opacity: opacity / 100 }}
          viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" strokeWidth="3" strokeLinecap="round">
          <path stroke="#aab7fa" d="M10 14h48" />
          <path stroke="#7890af" d="M10 24h66M10 75h56M10 86h35" />
          <path stroke="#80daca" d="M80 75h11M80 86h11" />
        </svg>
        <svg className="hud-grid__grip" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 2v16M2 10h16M7 5l3-3 3 3M7 15l3 3 3-3M5 7l-3 3 3 3M15 7l3 3-3 3"/>
        </svg>
      </span>
    </button>
    <div id={help} className="hud-grid__help">
      {t('Drag the HUD or click the grid. Arrows move 1 px, Shift + arrows move 10 px.',
        'Glisse le HUD ou clique sur la grille. Flèches · 1 px, Maj + flèches · 10 px.',
        'HUD ziehen oder ins Raster klicken. Pfeiltasten · 1 px, Umschalt + Pfeil · 10 px.')}
    </div>
  </div>;
}
