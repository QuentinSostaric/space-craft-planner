import { useEffect, type MouseEvent } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { useBreadcrumbTrail, type Crumb } from '../services/breadcrumb';
import { navigateToPath } from '../utils/slug';
import { shouldHandleInternalLinkClick } from '../utils/spaLinks';
import type { MainView } from './NavRail';
import { KeyboardArrowLeftIcon } from '../ui/icons';

/**
 * The one trail of the workspace: Item Fabricator / section / page.
 * Section labels are the page titles; every parent segment is a link back.
 */
export function WorkspaceToolbar({ view }: { view: MainView }) {
  const { t } = useI18n();
  const registered = useBreadcrumbTrail();
  useEffect(() => { document.documentElement.dataset.density = 'compact'; }, []);
  const sections: Record<MainView, Crumb> = {
    fabricator: { label: t('Workbench', 'Atelier', 'Werkbank'), href: '/' },
    blueprints: { label: t('Blueprints', 'Blueprints', 'Blueprints'), href: '/blueprints' },
    missions: { label: t('Reputation', 'Réputation', 'Ruf'), href: '/missions' },
    resources: { label: t('Resources', 'Ressources', 'Ressourcen'), href: '/resources' },
    planner: { label: t('Planner', 'Planificateur', 'Planer'), href: '/planner' },
    organizations: { label: t('Organizations', 'Organisations', 'Organisationen'), href: '/organizations' },
    marketplace: { label: t('Marketplace', 'Marketplace', 'Marktplatz'), href: '/marketplace' },
    account: { label: t('Account', 'Compte', 'Konto'), href: '/account' },
    changelog: { label: t('Changelog', 'Changelog', 'Änderungen'), href: '/changelog' },
    privacy: { label: t('Privacy', 'Confidentialité', 'Datenschutz'), href: '/privacy' },
  };
  const crumbs = registered?.crumbs.length ? registered.crumbs : [{ label: sections[view].label }];
  const follow = (href: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (!shouldHandleInternalLinkClick(event)) return;
    event.preventDefault();
    navigateToPath(href);
  };

  return (
    <div className="workspace-toolbar">
      <nav aria-label={t('Breadcrumb', 'Fil d’Ariane', 'Brotkrumen')} className="workspace-trail">
        <ol>
          <li className="workspace-trail-root">
            <a href="/" onClick={follow('/')}>Item Fabricator</a>
          </li>
          {crumbs.map((crumb, index) => {
            const last = index === crumbs.length - 1;
            return (
              <li key={`${index}:${crumb.label}`} className={!last && index === crumbs.length - 2 ? 'workspace-trail-parent' : undefined}>
                {last || !crumb.href
                  ? <span aria-current={last ? 'page' : undefined}>{crumb.label}</span>
                  : <a href={crumb.href} onClick={follow(crumb.href)}>
                    {index === crumbs.length - 2 && <KeyboardArrowLeftIcon aria-hidden="true" sx={{ fontSize: 13 }} />}
                    {crumb.label}
                  </a>}
              </li>
            );
          })}
        </ol>
      </nav>
      {registered?.note && <p className="workspace-trail-note">{registered.note}</p>}
    </div>
  );
}
