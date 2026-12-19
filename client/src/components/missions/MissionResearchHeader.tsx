import { Box, Typography } from '../../ui/system';
import { useCraft } from '../../store/CraftContext';
import { useI18n } from '../../i18n/I18nContext';
import { AppChip } from '../ui/data-display/AppChip';
import { MISSION_REFERENCE_ALPHA, MISSION_REFERENCE_DATE } from '../../data/missionReference';
import { MISSION_REFERENCE_BUILD } from '../../hooks/useMissionSnapshot';

export function MissionResearchHeader() {
  const { activeDataset } = useCraft();
  const { t, lang } = useI18n();
  const sameBuild = String(activeDataset.buildNumber) === MISSION_REFERENCE_BUILD && activeDataset.channel === 'live';
  const date = new Date(MISSION_REFERENCE_DATE).toLocaleDateString(lang, {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  });
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
      <AppChip label={`LIVE ${MISSION_REFERENCE_ALPHA} · ${MISSION_REFERENCE_BUILD}`} size="small" variant="outlined" />
      <Typography variant="caption" sx={{ color: sameBuild ? 'text.secondary' : 'warning.main' }}>
        {sameBuild
          ? t(`Game data · ${date} · Server availability unverified`, `Données du jeu · ${date} · Disponibilité serveur non vérifiée`, `Spieldaten · ${date} · Serververfügbarkeit ungeprüft`)
          : t('Reference build shown. This research does not describe your selected dataset.', 'Build de référence affiché. Cette recherche ne décrit pas le dataset sélectionné.', 'Referenz-Build angezeigt. Diese Auswertung beschreibt nicht deinen gewählten Datensatz.')}
      </Typography>
    </Box>
  );
}
