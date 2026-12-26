import type { MouseEvent } from 'react';
import { navigateToPath } from '../../utils/slug';
import { shouldHandleInternalLinkClick } from '../../utils/spaLinks';

export function contractDisplayName(contract: {
  title?: { displayText?: string | null; template?: string | null } | null;
  contractDebugName?: string | null;
}): string {
  const display = contract.title?.displayText?.trim() || contract.title?.template?.trim();
  if (display) return display.replace(/~mission\((\w+)\)/g, '<$1>');
  const debug = contract.contractDebugName ?? '';
  return debug.replace(/_/g, ' ').trim() || 'Contract';
}

/**
 * Click handling shared by every link in the panel — contract rows and the
 * blueprints inside a reward pool alike.
 *
 * Middle click never reaches this at all — browsers dispatch `auxclick` for it
 * — which is exactly why these have to be real anchors carrying a real href;
 * that is what makes open-in-new-tab work. `shouldHandleInternalLinkClick` lets
 * the modified clicks through for the same reason.
 */
export function spaLinkHandler(href: string, state: Record<string, unknown>) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (!shouldHandleInternalLinkClick(event)) return;
    event.preventDefault();
    navigateToPath(href, state);
  };
}

export const handleMissionClick = (href: string) => spaLinkHandler(href, { mainView: 'missions' });
