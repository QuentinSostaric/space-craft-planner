import { useLayoutEffect, useRef, useState, type CSSProperties, type DependencyList } from 'react';

/**
 * Measures the selected item inside `hostRef` and returns the style of an
 * indicator that slides between items instead of jumping. The first position
 * is applied without transition so the indicator never flies in from the edge.
 */
export function useSlidingIndicator<T extends HTMLElement = HTMLSpanElement>(selector: string, deps: DependencyList) {
  const hostRef = useRef<T | null>(null);
  const [style, setStyle] = useState<CSSProperties | null>(null);
  const [animated, setAnimated] = useState(false);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    const measure = () => {
      const target = host.querySelector<HTMLElement>(selector);
      if (!target) {
        setStyle(null);
        return;
      }
      const hostRect = host.getBoundingClientRect();
      const rect = target.getBoundingClientRect();
      // Offsets are taken in the host's content box, so a scrolled host keeps the indicator on its item.
      setStyle({
        top: rect.top - hostRect.top + host.scrollTop,
        left: 0,
        height: rect.height,
        width: rect.width,
        transform: `translateX(${rect.left - hostRect.left + host.scrollLeft}px)`,
      });
    };

    measure();
    const frame = requestAnimationFrame(() => setAnimated(true));
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(host);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { hostRef, style, animated };
}
