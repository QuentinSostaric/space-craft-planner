import { useI18n } from '../i18n/I18nContext';
import { Box } from '../ui/system';

interface TelemetryHelpProps {
  showPassphrase: boolean;
  receiving: boolean;
  debugInfo: boolean | null;
}

export function TelemetryHelp({ showPassphrase, receiving, debugInfo }: TelemetryHelpProps) {
  const { t } = useI18n();
  const hasDebug = receiving && debugInfo === true;
  const debugLabel = hasDebug ? t('Detected', 'Détecté', 'Erkannt')
    : receiving && debugInfo === false ? t('Not received', 'Non reçu', 'Nicht empfangen')
      : t('Optional', 'Facultatif', 'Optional');
  const rows = [
    { label: 'Local Services Access', value: t('Local Only suggested', 'Local Only conseillé', 'Local Only empfohlen') },
    { label: 'Game Telemetry', detected: receiving, value: receiving
      ? t('Stream received', 'Flux reçu', 'Daten empfangen')
      : t('Yes required', 'Yes requis', 'Yes erforderlich') },
    { label: 'Game Telemetry Actions', value: t('Not reported', 'Non communiqué', 'Nicht gemeldet') },
    { label: 'Game Telemetry Debug Info', value: debugLabel, detected: hasDebug },
  ];
  return <Box sx={{ display: 'grid', gap: 1.25, fontSize: 13, lineHeight: 1.45 }}>
    <Box>
      <Box sx={{ color: 'text.secondary', mb: 0.5 }}>
        {t('In Star Citizen, open the last tab on the right and scroll to the bottom.',
          'Dans Star Citizen, ouvre le dernier onglet à droite et descends tout en bas.',
          'Öffne in Star Citizen den letzten Reiter rechts und scrolle ganz nach unten.')}
      </Box>
      <strong>Options → Comms, FOIP, VR &amp; Head Tracking</strong>
    </Box>
    <Box sx={{ bgcolor: 'action.hover', borderRadius: 1, px: 1.5, py: 1 }}>
      {rows.map(({ label, value, detected }) => <Box key={label}
        sx={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 0.5, py: 0.25 }}>
        <span>{label}</span>
        <Box component="strong" sx={{ color: detected ? 'success.main' : 'text.secondary', ml: 'auto' }}>{value}</Box>
      </Box>)}
    </Box>
    <Box sx={{ color: 'text.secondary', fontSize: 12 }}>
      {t('Actions and Debug Info are optional. The game does not report the Actions setting. ItemFab only reads telemetry.',
        'Actions et Debug Info sont facultatifs. Le jeu ne transmet pas le réglage Actions. ItemFab lit uniquement la télémétrie.',
        'Actions und Debug Info sind optional. Das Spiel übermittelt die Einstellung für Actions nicht. ItemFab liest nur die Telemetrie.')}
    </Box>
    {showPassphrase && <Box>
      {t('Click ', 'Clique sur ', 'Klicke auf ')}<strong>Game Telemetry Passphrase</strong>
      {t(' and paste it below. Keep port 2942.', ' et colle la phrase ci-dessous. Garde le port 2942.',
        ' und füge sie unten ein. Belasse den Port auf 2942.')}
    </Box>}
  </Box>;
}
