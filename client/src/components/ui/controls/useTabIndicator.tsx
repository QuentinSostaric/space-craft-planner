import type { DependencyList } from 'react';
import { useSlidingIndicator } from './useSlidingIndicator';

/**
 * Underline that slides to the selected tab of a hand-built tablist. Put
 * `hostRef` on the element with role="tablist" (class `sc-underline-tabs`)
 * and render `indicator` as its last child.
 */
export function useTabIndicator<T extends HTMLElement = HTMLDivElement>(deps: DependencyList) {
  const { hostRef, style, animated } = useSlidingIndicator<T>('[role="tab"][aria-selected="true"]', deps);
  const indicator = style ? (
    <span
      aria-hidden="true"
      className="sc-indicator-line"
      style={{ left: 0, width: style.width, transform: style.transform, transition: animated ? undefined : 'none' }}
    />
  ) : null;
  return { hostRef, indicator };
}
