import { useI18n } from '../../i18n/I18nContext';
import { SurfaceState } from '../ui/feedback';
import { PageLayout } from '../ui/page';
import { useMissionSnapshot } from '../../hooks/useMissionSnapshot';
import type { MissionOperationsData } from '../../types/missionOperations';
import { OperationPage } from './OperationPage';
import './mission-operations.css';

export function MissionOperationsPanel({ operationId }: { operationId?: string } = {}) {
  const { t } = useI18n();
  const { data, loading, error, retry } = useMissionSnapshot<MissionOperationsData>('operations');
  const selected = operationId ? data?.operations.find((operation) => operation.id === operationId) : data?.operations[0];
  return <PageLayout width="wide">
    {loading ? <SurfaceState tone="loading" title={t('Loading operations…', 'Chargement des opérations…', 'Operationen werden geladen…')} />
      : error || !data ? <SurfaceState tone="error" title={t('Operations unavailable', 'Opérations indisponibles', 'Operationen nicht verfügbar')} actionLabel={t('Retry', 'Réessayer', 'Erneut versuchen')} onAction={retry} />
        : selected ? <OperationPage key={`${data.build.buildNumber}:${selected.id}`} operation={selected} operations={data.operations} buildNumber={data.build.buildNumber} dataLabel={`${data.build.channel.toUpperCase()} ${data.build.version} · build ${data.build.buildNumber}`} /> : <SurfaceState title={t('Operation not found', 'Opération introuvable', 'Operation nicht gefunden')} />}
  </PageLayout>;
}
