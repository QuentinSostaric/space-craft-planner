import { useEffect, useState, type ReactNode } from 'react';
import { AppButton } from '../ui/controls';
import { PageHeader, PageLayout } from '../ui/page';
import { useI18n } from '../../i18n/I18nContext';
import { navigateToPath, missionSlugFromPathname } from '../../utils/slug';
import { shouldHandleInternalLinkClick } from '../../utils/spaLinks';
import { MissionProgressionPanel } from './MissionProgressionPanel';
import { MissionOperationsPanel } from './MissionOperationsPanel';
import { MissionContractDirectory } from './MissionContractDirectory';
import { ReputationHome } from '../reputation/ReputationHome';
import { ReputationOrganizationPage } from '../reputation/ReputationOrganizationPage';

function readRoute() {
  const params = new URLSearchParams(window.location.search);
  return { contract: missionSlugFromPathname(window.location.pathname), operation: params.get('operation'), organization: params.get('organization'), legacy: params.get('view') };
}

export function BackToMissions() {
  const { t } = useI18n();
  return <AppButton sx={{ alignSelf: 'flex-start' }} href="/missions" size="sm" variant="ghost" startIcon={<i className="pi pi-arrow-left" aria-hidden="true" />} onClick={(event) => {
    if (!shouldHandleInternalLinkClick(event)) return;
    event.preventDefault(); navigateToPath('/missions', { mainView: 'missions' });
  }}>{t('Back to reputation', 'Retour à la réputation', 'Zurück zum Ruf')}</AppButton>;
}

export function MissionWorkspace({ catalog }: { catalog: ReactNode }) {
  const { t } = useI18n();
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const sync = () => setRoute(readRoute());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  if (route.contract) return <>{catalog}</>;
  // Preserve shared planner/directory links, without making them competing home tabs.
  if (route.legacy === 'reputation' || route.legacy === 'directory') return <><PageLayout sx={{ pb: 0 }}><BackToMissions /></PageLayout>{route.legacy === 'reputation' ? <MissionProgressionPanel /> : <MissionContractDirectory />}</>;
  if (route.operation) return <><PageLayout sx={{ pb: 0 }}><BackToMissions /></PageLayout><MissionOperationsPanel operationId={route.operation} /></>;
  if (route.organization) return <ReputationOrganizationPage key={route.organization} organizationId={route.organization} />;
  if (route.legacy === 'contracts') return <>
    <PageLayout width="wide" sx={{ pb: 0 }}>
      <BackToMissions />
      <PageHeader title={t('All contracts', 'Tous les contrats', 'Alle Aufträge')} description={t('Every contract of the selected dataset, with its filters.', 'Tous les contrats du dataset sélectionné, avec leurs filtres.', 'Alle Aufträge des gewählten Datensatzes, mit ihren Filtern.')} />
    </PageLayout>
    {catalog}
  </>;
  return <ReputationHome />;
}
