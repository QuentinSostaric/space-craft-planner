import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { StarDeckIcon } from './StarDeckIcon';
import type { OverlayContext } from './types';
import './hud-surface.css';

type Lang = OverlayContext['lang'];
export type DockEdge = 'left' | 'right' | 'top' | 'bottom';
export type Motion = {
  edge: DockEdge;
  cardsX: number;
  cardsY: number;
  tabX: number;
  tabY: number;
  tabWidth: number;
  tabHeight: number;
};

const icons = { contract: 'objective', map: 'map', planner: 'cargo' } as const;
type Card = keyof typeof icons;
const words = {
  fr: { expand: 'Déplier le HUD', dock: 'HUD replié', contract: 'Contrat suivi', planner: 'Planificateur', map: 'Star Map' },
  en: { expand: 'Expand HUD', dock: 'HUD folded', contract: 'Tracked contract', planner: 'Planner', map: 'Star Map' },
  de: { expand: 'HUD ausklappen', dock: 'HUD eingeklappt', contract: 'Verfolgter Auftrag', planner: 'Planer', map: 'Star Map' },
};

type SurfaceProps = {
  edge: DockEdge | null;
  motion: Motion | null;
  lang: Lang;
  opacity: number;
  children: ReactNode;
  onUnfold?: () => void;
};

export function FoldedHud({ edge, cards, lang, opacity, onUnfold }: Omit<SurfaceProps, 'motion' | 'children' | 'edge'> & {
  edge: DockEdge;
  cards: Card[];
}) {
  const t = words[lang];
  const label = [onUnfold ? t.expand : t.dock, ...cards.map(key => t[key])].join(' · ');
  const props = { lang, 'aria-label': label, 'data-edge': edge, className: 'hud-tab', style: { opacity: opacity / 100 } };
  const symbols = <>
    {cards.map(card => <span key={card} className="hud-tab-card" data-card={card} title={t[card]}>
      <StarDeckIcon name={icons[card]} size={18} />
    </span>)}
    <span className="hud-tab-chevron" aria-hidden="true" />
  </>;
  return onUnfold
    ? <button {...props} type="button" onClick={onUnfold}>{symbols}</button>
    : <aside {...props}>{symbols}</aside>;
}

// Keep exactly one mounted stack, even behind the tab. Read the cards actually
// rendered (including solo mode, unknown places and inactive plans) in DOM order.
// No query, card names or scroll positions leave this webview.
export function HudSurface({ edge, motion, lang, opacity, children, onUnfold }: SurfaceProps) {
  const stack = useRef<HTMLDivElement>(null);
  const [cards, setCards] = useState<Card[]>([]);
  useLayoutEffect(() => {
    const node = stack.current!;
    const read = () => {
      const current = new Set<Card>();
      for (const card of node.querySelectorAll<HTMLElement>('[data-hud-card]')) {
        const key = card.dataset.hudCard;
        if (key === 'contract' || key === 'planner' || key === 'map') current.add(key);
      }
      const next = [...current];
      setCards(prev => prev.length === next.length && prev.every((key, i) => key === next[i]) ? prev : next);
      const width = node.offsetWidth, height = node.offsetHeight;
      if (width > 0 && height > 0) {
        void invoke('quest_measured', { width, height, cards: current.size });
      }
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(node);
    const changes = new MutationObserver(records => {
      // A replacement may have the exact same height as the previous card.
      if (records.some(r => r.type === 'attributes' || [...r.addedNodes, ...r.removedNodes]
        .some(n => n instanceof Element && (n.matches('[data-hud-card]') || n.querySelector('[data-hud-card]'))))) read();
    });
    changes.observe(node, { childList: true, subtree: true, attributeFilter: ['data-hud-card'] });
    return () => { observer.disconnect(); changes.disconnect(); };
  }, []);
  const tab = edge ?? motion?.edge;
  const phase = motion ? (edge ? 'closing' : 'opening') : (edge ? 'closed' : 'open');
  const offsets = motion ? {
    '--cards-x': motion.cardsX + 'px', '--cards-y': motion.cardsY + 'px',
    '--tab-x': motion.tabX + 'px', '--tab-y': motion.tabY + 'px',
    '--tab-width': motion.tabWidth + 'px', '--tab-height': motion.tabHeight + 'px',
    '--travel-x': (motion.tabX + motion.tabWidth / 2 - motion.cardsX) + 'px',
    '--travel-y': (motion.tabY + motion.tabHeight / 2 - motion.cardsY) + 'px',
  } as CSSProperties : undefined;
  return <div className="hud-surface" data-phase={phase} data-edge={tab} style={offsets}>
    <div ref={stack} className="hud-cards" aria-hidden={!!edge}>{children}</div>
    {tab && <FoldedHud edge={tab} cards={cards} lang={lang} opacity={opacity} onUnfold={onUnfold} />}
  </div>;
}
