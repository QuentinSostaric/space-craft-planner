import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState,
  type CSSProperties, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { StarDeckIcon, type StarDeckGlyph } from './StarDeckIcon';
import type { OverlayContext } from './types';

export const HudListContext = createContext<{ interactive: boolean; lang: OverlayContext['lang'] }>({
  interactive: false, lang: 'en',
});

type Props<T> = {
  title: string;
  items: T[];
  lines: number;
  lineHeight?: number;
  icon?: StarDeckGlyph;
  className?: string;
  detail?: ReactNode;
  searchText: (item: T) => string;
  children: (item: T) => ReactNode;
};

const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[-_\s]+/g, '');

// WebKitGTK and WebView2 can hide native scrollbars until a wheel event.
// Mirror the native scroll position so the handle remains visible in game.
export function HudRail({ viewport }: { viewport: RefObject<HTMLElement | null> }) {
  const rail = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const grab = useRef(0);
  const sync = useCallback(() => {
    const node = viewport.current;
    if (!node || !rail.current || !thumb.current) return;
    const { clientHeight: height, scrollHeight, scrollTop } = node;
    const range = scrollHeight - height;
    rail.current.hidden = !height || range <= 0;
    if (rail.current.hidden) return;
    const size = Math.min(height - 4, Math.max(12, Math.round(height * height / scrollHeight)));
    thumb.current.style.height = size + 'px';
    thumb.current.style.top = Math.round(scrollTop / range * (height - size)) + 'px';
  }, [viewport]);
  useLayoutEffect(sync);
  useLayoutEffect(() => {
    const node = viewport.current!;
    const track = rail.current!;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const step = event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? node.clientHeight : 1;
      node.scrollTop += event.deltaY * step;
    };
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null;
    resize?.observe(node);
    node.addEventListener('scroll', sync);
    track.addEventListener('wheel', wheel, { passive: false });
    return () => {
      resize?.disconnect();
      node.removeEventListener('scroll', sync);
      track.removeEventListener('wheel', wheel);
    };
  }, [sync, viewport]);

  function move(event: PointerEvent<HTMLDivElement>) {
    const node = viewport.current!;
    const y = event.clientY - event.currentTarget.getBoundingClientRect().top - grab.current;
    node.scrollTop = y * (node.scrollHeight - node.clientHeight) / Math.max(1, node.clientHeight - thumb.current!.offsetHeight);
  }
  return <div ref={rail} hidden aria-hidden="true" className="quest-rail"
    onPointerDown={event => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      const handle = thumb.current!.getBoundingClientRect();
      grab.current = event.target === thumb.current ? event.clientY - handle.top : handle.height / 2;
      move(event);
    }}
    onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event); }}>
    <span ref={thumb} />
  </div>;
}

// The list itself stays mounted when the game regains focus. Keep both its
// scroll position and its filter, but remove every focusable control.
export function HudList<T>({ title, items, lines, lineHeight = 20, icon, className, detail, searchText, children }: Props<T>) {
  const { interactive, lang } = useContext(HudListContext);
  const [query, setQuery] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const filter = { en: 'Filter', fr: 'Filtrer', de: 'Filtern' }[lang];
  const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean);
  const results = terms.length ? items.filter(item => {
    const text = normalize(searchText(item));
    return terms.every(term => text.includes(term));
  }) : items;
  const maxRows = Math.max(1, Math.min(12, lines || 12));
  const style = {
    '--quest-line-height': lineHeight + 'px',
    maxHeight: maxRows * lineHeight,
    // Keep neighbouring sections in place while the player types.
    minHeight: Math.min(maxRows, items.length) * lineHeight,
  } as CSSProperties;
  return <div className="quest-list">
    <div className="quest-row quest-list-heading">
      <h3>{icon && <StarDeckIcon name={icon} size={15} />}{title}</h3>
      <span className="quest-count">{terms.length > 0 && results.length + '/'}{items.length}</span>
      {interactive && items.length > 0 ? <label className="quest-search">
        <svg width="12" height="12" viewBox="0 0 16 16" stroke="currentColor" fill="none" strokeWidth="1.8" aria-hidden="true">
          <circle cx="6.5" cy="6.5" r="5" /><path d="M10 10l5 5" />
        </svg>
        <input type="search" aria-label={filter + ' · ' + title} autoComplete="off" spellCheck={false}
          placeholder={filter} maxLength={96} value={query} onChange={event => {
            if (list.current) list.current.scrollTop = 0;
            setQuery(event.currentTarget.value);
          }} />
      </label> : items.length > 0 && <span className="quest-filter">{terms.length > 0 ? query : null}</span>}
    </div>
    {detail}
    {items.length > 0 && <div className="quest-scroll">
      <ul aria-label={title} className={className} style={style} ref={list} tabIndex={interactive ? 0 : -1}>
        {results.length ? results.map(children) : <li className="quest-muted quest-empty">
          {{ en: 'No matches', fr: 'Aucun résultat', de: 'Keine Treffer' }[lang]}
        </li>}
      </ul>
      <HudRail viewport={list} />
    </div>}
  </div>;
}
