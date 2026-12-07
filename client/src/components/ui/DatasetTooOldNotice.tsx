import { Box, Typography } from '../../ui/system';
import { useI18n } from '../../i18n/I18nContext';
import { AppButton } from './controls';

/**
 * Shown where a feature relies on data that older datasets do not publish
 * (mission rewards, material sources, dismantling). It says what is missing
 * and how to get it, instead of a bare "Dataset too old."
 */
export function DatasetTooOldNotice({
  variant = 'body2',
  action,
}: {
  variant?: 'body2' | 'caption';
  action?: { label: string; onClick: () => void };
}) {
  const { t } = useI18n();

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
      <Typography
        variant={variant}
        sx={{ color: 'text.secondary', maxWidth: '72ch' }}
      >
        {t(
          'This dataset does not include this information yet: it arrived with later game builds. Choose a recent LIVE dataset in the header to see it.',
          'Ce dataset ne contient pas encore cette information : elle est arrivée avec des versions plus récentes du jeu. Choisissez un dataset LIVE récent dans l’en-tête pour l’afficher.',
          'Dieser Datensatz enthält diese Information noch nicht: Sie kam mit neueren Spielversionen. Wähle oben einen aktuellen LIVE-Datensatz, um sie zu sehen.',
        )}
      </Typography>
      {action && (
        <AppButton variant="secondary" size="sm" onClick={action.onClick}>
          {action.label}
        </AppButton>
      )}
    </Box>
  );
}
