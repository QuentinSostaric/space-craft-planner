import { Box, Typography, Paper } from '../ui/system';
import { AppButton } from './ui/controls';
import { Component, type ReactNode, type ErrorInfo } from 'react';
import { FONT_HEADING } from '../theme';
import { LS_KEYS, type Lang } from '../types';

/** The boundary sits above the language provider, so it reads the stored choice directly. */
function storedLang(): Lang {
  try {
    const raw = localStorage.getItem(LS_KEYS.LANG);
    const value = raw ? (JSON.parse(raw) as unknown) : null;
    return value === 'fr' || value === 'de' ? value : 'en';
  } catch {
    return 'en';
  }
}

const COPY: Record<Lang, { title: string; body: string; retry: string; reload: string }> = {
  en: {
    title: 'Something went wrong',
    body: 'We couldn’t load this part of the app. Try again or reload the page.',
    retry: 'Try again',
    reload: 'Reload page',
  },
  fr: {
    title: 'Une erreur est survenue',
    body: 'Cette partie de l’application n’a pas pu se charger. Réessayez ou rechargez la page.',
    retry: 'Réessayer',
    reload: 'Recharger la page',
  },
  de: {
    title: 'Etwas ist schiefgelaufen',
    body: 'Dieser Teil der App konnte nicht geladen werden. Versuche es erneut oder lade die Seite neu.',
    retry: 'Erneut versuchen',
    reload: 'Seite neu laden',
  },
};

interface Props { children: ReactNode }
interface State { error: Error | null }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      const copy = COPY[storedLang()];
      return (
        <Box
          role="alert"
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flex: 1,
            p: 4,
            minHeight: '100dvh',
            backgroundColor: 'background.default',
          }}
        >
          <Paper
            variant="outlined"
            sx={{
              p: 4,
              textAlign: 'center',
              maxWidth: 480,
              borderColor: 'error.main',
              backgroundColor: 'rgba(248, 71, 71, 0.05)',
            }}
          >
            <Typography
              variant="h5"
              sx={{
                fontFamily: FONT_HEADING,
                fontWeight: 700,
                mb: 2,
                color: 'error.main',
              }}
            >
              {copy.title}
            </Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3, lineHeight: 1.6 }}>
              {copy.body}
            </Typography>
            <Box sx={{ display: 'flex', justifyContent: 'center', gap: 1, flexWrap: 'wrap' }}>
              <AppButton
                variant="secondary"
                onClick={() => this.setState({ error: null })}
                sx={{ minHeight: 44 }}
              >
                {copy.retry}
              </AppButton>
              <AppButton
                variant="primary"
                onClick={() => window.location.reload()}
                sx={{ minHeight: 44 }}
              >
                {copy.reload}
              </AppButton>
            </Box>
          </Paper>
        </Box>
      );
    }
    return this.props.children;
  }
}
