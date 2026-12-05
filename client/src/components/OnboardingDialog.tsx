import { Box, Stack, Typography, alpha, useTheme } from '../ui/system';
import { AppButton } from './ui/controls';
import { AppDialog } from './ui/overlays';
import { DownloadOutlinedIcon } from '../ui/icons';
import { useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { getDesktopInstallerUrl, isTauriRuntime } from '../services/apiBaseUrl';
import { CitizenIdIcon, CitizenIdSignInButton } from './CitizenIdBrand';

export function OnboardingDialog() {
  const {
    account,
    user,
    citizenIdRsiLinkEnabled,
    citizenIdBrandEnvironment,
    linkRsiAccountWithCitizenId,
    updateOnboardingState,
  } = useAuth();
  const { t } = useI18n();
  const theme = useTheme();
  const [busy, setBusy] = useState(false);
  const isDesktop = isTauriRuntime();

  const step = useMemo(() => {
    if (!account || account.onboardingCompletedAt || account.onboardingDismissedAt) {
      return null;
    }
    if (!account.rsi?.handle) {
      return 'rsi';
    }
    if (!isDesktop) {
      return 'desktop';
    }
    return 'complete';
  }, [account, isDesktop]);

  if (!user || !account || !step) {
    return null;
  }

  const markDismissed = async () => {
    setBusy(true);
    try {
      await updateOnboardingState({ dismissed: true });
    } finally {
      setBusy(false);
    }
  };

  const markCompleted = async () => {
    setBusy(true);
    try {
      await updateOnboardingState({ completed: true });
    } finally {
      setBusy(false);
    }
  };

  const title =
    step === 'rsi'
      ? t('Link your RSI account', 'Lier votre compte RSI', 'RSI-Konto verknüpfen')
      : step === 'desktop'
        ? t('Install the desktop app', 'Installer l’app desktop', 'Desktop-App installieren')
        : t('Setup complete', 'Configuration terminée', 'Einrichtung abgeschlossen');

  const footer = (
    <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, flexWrap: 'wrap' }}>
      <AppButton variant="ghost" onClick={() => { void markDismissed(); }} disabled={busy} sx={{ minHeight: 44 }}>
        {t('Later', 'Plus tard', 'Später')}
      </AppButton>
      {step === 'rsi' && (
        <CitizenIdSignInButton
          environment={citizenIdBrandEnvironment}
          disabled={busy || !citizenIdRsiLinkEnabled}
          onClick={() => { linkRsiAccountWithCitizenId('/account'); }}
        />
      )}
      {step === 'desktop' && (
        <>
          <Box
            component="a"
            href={getDesktopInstallerUrl()}
            sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75, minHeight: 44, px: 2, borderRadius: 'var(--sc-radius-control)', textDecoration: 'none', backgroundColor: 'primary.main', color: 'primary.contrastText', fontWeight: 700 }}
          >
            <DownloadOutlinedIcon />
            {t('Download app', 'Télécharger l’app', 'App herunterladen')}
          </Box>
          <AppButton variant="secondary" onClick={() => { void markCompleted(); }} disabled={busy} sx={{ minHeight: 44 }}>
            {t('Done', 'Terminer', 'Fertig')}
          </AppButton>
        </>
      )}
      {step === 'complete' && (
        <AppButton variant="primary" onClick={() => { void markCompleted(); }} disabled={busy} sx={{ minHeight: 44 }}>
          {t('Finish', 'Terminer', 'Abschließen')}
        </AppButton>
      )}
    </Box>
  );

  return (
    <AppDialog
      open
      onOpenChange={() => undefined}
      title={title}
      dismissable={false}
      width="min(35rem, calc(100vw - 1.5rem))"
      footer={footer}
      partSx={{ content: { px: { xs: 2, sm: 3 }, pb: 2 }, footer: { px: { xs: 2, sm: 3 }, pb: 2.5 } }}
    >
      <Stack spacing={2}>
          {step === 'rsi' && (
            <>
              <Typography sx={{ color: 'text.secondary' }}>
                {t(
                  'Citizen iD links your RSI handle and synchronizes your public RSI organizations automatically.',
                  'Citizen iD lie votre handle RSI et synchronise automatiquement vos organisations RSI publiques.',
                  'Citizen iD verknüpft deinen RSI-Handle und synchronisiert deine öffentlichen RSI-Organisationen automatisch.',
                )}
              </Typography>
              <Box
                sx={{
                  p: 1.5,
                  borderRadius: 1,
                  border: `1px solid ${alpha(theme.palette.primary.main, 0.2)}`,
                  backgroundColor: alpha(theme.palette.primary.main, 0.06),
                }}
              >
                <Stack direction="row" spacing={1.25} alignItems="center">
                  <CitizenIdIcon environment={citizenIdBrandEnvironment} />
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {t(
                      'This lets Item Fabricator add your organizations without manual SID entry.',
                      'Cela permet à Item Fabricator d’ajouter vos organisations sans saisie manuelle de SID.',
                      'So kann Item Fabricator deine Organisationen ohne manuelle SID-Eingabe hinzufügen.',
                    )}
                  </Typography>
                </Stack>
              </Box>
            </>
          )}

          {step === 'desktop' && (
            <>
              <Typography sx={{ color: 'text.secondary' }}>
                {t(
                  'The desktop app reads Star Citizen logs locally so your blueprints can update automatically in real time.',
                  'L’app desktop lit localement les logs Star Citizen afin de mettre à jour vos blueprints automatiquement, en temps réel.',
                  'Die Desktop-App liest Star-Citizen-Logs lokal, damit deine Blueprints automatisch in Echtzeit aktualisiert werden.',
                )}
              </Typography>
              <Box
                sx={{
                  p: 1.5,
                  borderRadius: 1,
                  border: `1px solid ${alpha(theme.palette.success.main, 0.22)}`,
                  backgroundColor: alpha(theme.palette.success.main, 0.06),
                }}
              >
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  {t(
                    'You can keep using the web app, but real-time blueprint capture is available from the desktop app.',
                    'Vous pouvez continuer avec l’app web, mais la capture des blueprints en temps réel passe par l’app desktop.',
                    'Du kannst die Web-App weiter nutzen, die Echtzeit-Erfassung der Blueprints läuft aber über die Desktop-App.',
                  )}
                </Typography>
              </Box>
            </>
          )}

          {step === 'complete' && (
            <Typography sx={{ color: 'text.secondary' }}>
              {t(
                'Your RSI account is linked and you are already using the desktop app.',
                'Votre compte RSI est lié et vous utilisez déjà l’app desktop.',
                'Dein RSI-Konto ist verknüpft und du nutzt bereits die Desktop-App.',
              )}
            </Typography>
          )}
      </Stack>
    </AppDialog>
  );
}
