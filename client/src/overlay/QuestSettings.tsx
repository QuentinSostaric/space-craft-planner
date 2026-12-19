import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { AppButton, AppCheckbox, AppSlider, AppTextField, AppToggleGroup } from '../components/ui/controls';
import { AppDialog, AppTooltip } from '../components/ui/overlays';
import { useLocalPersist } from '../hooks/useLocalPersist';
import { useI18n } from '../i18n/I18nContext';
import { useCraft } from '../store/CraftContext';
import { Box } from '../ui/system';
import { ExpandMoreIcon } from '../ui/icons';
import type { HudCustomization, HudPosition, OverlayContext, OverlayOptions } from './types';
import { HudGrid } from './HudGrid';
import { HudMonitorSelect } from './HudMonitorSelect';
import { useHudViewport } from './useHudViewport';
import { HudShortcut, useHudShortcuts } from './HudShortcut';
import { TelemetryHelp } from './TelemetryHelp';
import { DEFAULT_MAP, DEFAULT_OPTIONS, sanitizeMap, sanitizeOptions, sanitizePosition } from './preferences';
import { usePlannerLink, type PlannerRequest } from './planner/usePlannerLink';
import { useOverlayPlan } from './useOverlayPlan';

type Corner = 'left' | 'right';
type Settings = OverlayContext & HudCustomization & {
  corner: Corner;
  monitor: string | null;
  position: HudPosition | null;
  shortcut: string;
  foldShortcut: string;
  editing: boolean;
  hideInEditor: boolean;
};
type Panel = 'connection' | 'display';
type Status = 'off' | 'waiting' | 'connecting' | 'unavailable' | 'menu' | 'standby' | 'active' | 'rejected' | 'failed';
type StatusReport = { status: Status; debugInfo: boolean | null };
type Action = 'start' | 'resume' | 'preview' | 'customize' | 'stop' | 'forget' | 'save' | 'update';
type Failure = 'keyring' | 'missing' | 'invalid' | 'window' | 'storage';
type Saved = 'none' | 'resume' | 'saved' | 'forget';
const STORAGE = 'itemfab:quest:credential';

function control(action: Action, context: Settings | null, passphrase: string | null = null, remember = false) {
  return invoke<void>('quest_control', { action, context, passphrase, remember });
}

function readSaved(): Saved {
  try {
    const value = localStorage.getItem(STORAGE);
    if (value === 'resume' || value === 'saved' || value === 'forget') return value;
  } catch { /* No automatic restart without local storage. */ }
  return 'none';
}

// Content, map filters and mirroring are already applied by the HUD. Send
// them with the next desktop-side change, without echoing the HUD event.
function useDesktopUpdates(settings: Settings, send: () => void) {
  const update = useEffectEvent(send);
  useEffect(() => {
    update();
  }, [settings.lang, settings.build, settings.channel, settings.corner, settings.monitor,
    settings.position, settings.options.opacity, settings.editing, settings.shortcut, settings.foldShortcut, settings.reputation, settings.planner]);
}

// Only subscribe to reputation and planner detail changes when tracking is enabled.
// Game events never enter this webview, the account store or analytics.
function PlannerBridge({ settings }: { settings: Settings }) {
  const { reputation } = useOverlayPlan();
  const context = { ...settings, reputation };
  useDesktopUpdates(context, () => {
    void control('update', context).catch(() => undefined);
  });
  return null;
}

export default function QuestSettings() {
  const { t, lang } = useI18n();
  const { activeDataset: { buildNumber, channel } } = useCraft();
  const [storedCorner, setCorner] = useLocalPersist<Corner>('itemfab:quest:corner', 'right');
  const corner = storedCorner === 'left' ? 'left' : 'right';
  const [open, setOpen] = useState(false);
  const [selectedPanel, setPanel] = useState<Panel | null>(null);
  const [custom, setCustom] = useLocalPersist<HudPosition | null>('itemfab:quest:position', null);
  const [storedOptions, setOptions] = useLocalPersist<OverlayOptions>('itemfab:quest:options', DEFAULT_OPTIONS);
  const [storedMap, setMap] = useLocalPersist('itemfab:quest:map', DEFAULT_MAP);
  // Persist the cleaned schema even when the user never opens the editor.
  useEffect(() => {
    setOptions(sanitizeOptions);
    setMap(sanitizeMap);
  }, [setOptions, setMap]);
  const [pinned, setPinned] = useState<string | null>(null);
  const map = useMemo(() => ({ ...sanitizeMap(storedMap), pinned }), [storedMap, pinned]);
  const [storedMirror, setMirror] = useLocalPersist('itemfab:quest:mirror', true);
  const mirror = storedMirror !== false;
  const [{ shortcut, foldShortcut }, setShortcuts] = useHudShortcuts();
  const [conflict, setConflict] = useState<string | null>(null);
  const [foldConflict, setFoldConflict] = useState<string | null>(null);
  const { viewport, monitor, monitors, setMonitor } = useHudViewport(open);
  const position = useMemo(() => sanitizePosition(custom), [custom]);
  const options = useMemo(() => sanitizeOptions(storedOptions), [storedOptions]);
  const [{ status, debugInfo }, setReport] = useState<StatusReport>({ status: 'off', debugInfo: null });
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, setPending] = useState(true);
  const [saved, setSaved] = useState<Saved>(readSaved);
  const [remember, setRemember] = useState(saved !== 'none');
  const [sessionReady, setSessionReady] = useState(false);
  const rejected = useRef(false);
  const [secret, setSecret] = useState('');
  const armed = status !== 'off' && status !== 'rejected' && status !== 'failed';
  const receiving = status === 'active' || status === 'menu' || status === 'standby';
  // 'resume' is also the opt-in from the first HUD. 'saved' is an explicit
  // pause. A rejected entry ('forget') is only retained for deletion.
  const stored = saved === 'resume' || saved === 'saved';
  const canResume = sessionReady || stored;
  const panel = selectedPanel ?? (armed ? 'display' : 'connection');
  const editing = open;
  const hideInEditor = editing && !mirror;
  const { request, summary, subscribed } = usePlannerLink(armed || open, close);
  const handlePlanner = useEffectEvent(request);
  const settings: Settings = {
    lang, corner, monitor, position, options, map, mirror, shortcut, foldShortcut, editing, hideInEditor,
    build: buildNumber ?? '', channel, ...(summary ? { planner: summary } : {}),
  };
  const initial = useRef(settings);
  const previewUntil = useRef(0);

  function store(value: Saved) {
    setSaved(value);
    try {
      if (value === 'none') localStorage.removeItem(STORAGE);
      else localStorage.setItem(STORAGE, value);
    } catch { setFailure('storage'); }
  }

  function handleFailure(error: unknown, action: Action) {
    if (error === 'missing') {
      setSessionReady(false);
      store('none');
    } else if (error === 'invalid' && action === 'resume') {
      setSessionReady(false);
      if (readSaved() !== 'none') store('forget');
    }
    setFailure(error === 'keyring' || error === 'missing' || error === 'invalid' ? error : 'window');
    setPanel('connection');
  }

  useEffect(() => {
    let disposed = false;
    const cleanup: Array<() => void> = [];
    let changed = false;
    const update = (report: StatusReport) => {
      if (disposed) return;
      setReport(report);
      const { status: value } = report;
      if (value === 'rejected' || value === 'failed') setPanel('connection');
      if (value === 'rejected') {
        rejected.current = true;
        setSessionReady(false);
        if (readSaved() !== 'none') store('forget');
      } else if (value !== 'off' && value !== 'failed') {
        setSessionReady(true);
      }
    };
    async function listen<T>(event: string, handler: (value: T) => void) {
      const stop = await getCurrentWebviewWindow().listen<T>(event, ({ payload }) => {
        if (!disposed) handler(payload);
      });
      if (disposed) stop();
      else cleanup.push(stop);
    }
    async function init() {
      await Promise.all([
        listen<PlannerRequest>('quest-planner-request', payload => handlePlanner(payload)),
        listen<StatusReport>('quest-status', report => {
          changed = true;
          update(report);
        }),
        listen<HudCustomization>('quest-customization', payload => {
          setOptions(current => ({ ...sanitizeOptions(payload.options), opacity: sanitizeOptions(current).opacity }));
          setMap(sanitizeMap(payload.map));
          setPinned(payload.map.mode === 'off' ? null : payload.map.pinned);
          setMirror(payload.mirror);
        }),
        listen<{ shortcut: string; unavailable: boolean }>('quest-shortcut', result => {
          setConflict(previous => result.unavailable ? result.shortcut : previous === result.shortcut ? null : previous);
        }),
        listen<{ shortcut: string; unavailable: boolean }>('quest-fold-shortcut', result => {
          setFoldConflict(previous => result.unavailable ? result.shortcut : previous === result.shortcut ? null : previous);
        }),
      ]);
      if (disposed) return;
      const current = await invoke<StatusReport>('quest_status');
      if (disposed || changed) return;
      update(current);
      if (current.status === 'off' && readSaved() === 'resume') {
        try {
          await control('resume', initial.current);
        } catch (error) {
          if (!disposed) handleFailure(error, 'resume');
        }
      }
    }
    void init().catch(() => { if (!disposed) setFailure('window'); })
      .finally(() => { if (!disposed) setPending(false); });
    return () => { disposed = true; cleanup.forEach(stop => stop()); };
  }, []);

  useDesktopUpdates(settings, () => {
    if (!armed && (subscribed || previewUntil.current > Date.now())) {
      void control('update', settings).catch(() => setFailure('window'));
    }
  });

  async function run(action: Exclude<Action, 'update'>) {
    if (pending) return;
    setPending(true);
    setFailure(null);
    try {
      if (action === 'stop') {
        // Pausing affects automatic launch but never deletes a keyring entry.
        await control('stop', null);
        if (stored && !rejected.current) store('saved');
        setPanel('connection');
      } else if (action === 'forget') {
        if (saved !== 'none') store('forget');
        setSessionReady(false);
        await control('forget', null, null, saved !== 'none');
        store('none');
        setRemember(false);
        setSecret('');
        setPanel('connection');
      } else if (action === 'save') {
        await control('save', null, null, true);
        if (!rejected.current) store(armed ? 'resume' : 'saved');
        setRemember(true);
      } else if (action === 'start' || action === 'resume') {
        rejected.current = false;
        const persist = action === 'resume' ? stored : remember;
        await control(action, settings, action === 'start' ? secret : null, action === 'start' && remember);
        if (persist) store(rejected.current ? 'forget' : 'resume');
        if (!rejected.current) {
          setSessionReady(true);
          setPanel(null);
        }
        setSecret('');
      } else if (action === 'customize') {
        await control('customize', settings);
      } else {
        await control('preview', settings);
        previewUntil.current = Date.now() + 12000;
      }
    } catch (error) {
      handleFailure(error, action);
      setOpen(true);
    } finally {
      setPending(false);
    }
  }

  function toggle() {
    if (armed) void run('stop');
    else if (canResume) void run('resume');
    else { setPanel('connection'); setOpen(true); }
  }

  function close() {
    setOpen(false);
    setPanel(null);
    setSecret('');
  }

  const title = t('In-game tracker', 'Suivi en jeu', 'Auftragsanzeige im Spiel');
  const messages = {
    off: t('Off', 'Désactivé', 'Aus'),
    waiting: t('Waiting for Star Citizen in the foreground', 'En attente de Star Citizen au premier plan', 'Warte auf Star Citizen im Vordergrund'),
    connecting: t('Connecting to the game…', 'Connexion au jeu…', 'Verbindung zum Spiel…'),
    unavailable: t('No data. Check Game Telemetry and port 2942.', 'Aucune donnée. Vérifie Game Telemetry et le port 2942.', 'Keine Daten. Prüfe Game Telemetry und Port 2942.'),
    menu: t('HUD paused in menus · Resumes automatically', 'HUD en pause dans les menus · Reprise automatique', 'HUD in Menüs pausiert · Automatische Fortsetzung'),
    standby: t('Waiting for the player', 'En attente du personnage', 'Warte auf die Spielfigur'),
    missing: t('Passphrase not found. Paste it again.', 'Phrase introuvable. Colle-la de nouveau.', 'Passphrase nicht gefunden. Bitte erneut einfügen.'),
    storage: t('Could not save your startup preference.', 'Impossible de mémoriser ton choix de démarrage.', 'Die Starteinstellung konnte nicht gespeichert werden.'),
    active: t('Tracking in progress', 'Suivi en cours', 'Auftragsanzeige aktiv'),
    rejected: t('Passphrase rejected. Copy it again from the game.', 'Phrase de passe refusée. Recopie-la depuis le jeu.', 'Passphrase abgelehnt. Kopiere sie erneut aus dem Spiel.'),
    failed: t('Overlay unavailable', 'Affichage indisponible', 'Anzeige nicht verfügbar'),
    keyring: t('System keyring unavailable. Unlock it and retry.', 'Trousseau indisponible. Déverrouille-le puis réessaie.', 'Schlüsselbund nicht verfügbar. Bitte entsperren und erneut versuchen.'),
    invalid: t('Use the passphrase shown in Game Telemetry.', 'Utilise la phrase de passe affichée dans Game Telemetry.', 'Verwende die Passphrase aus Game Telemetry.'),
    window: t('Could not open the overlay', 'Impossible d’ouvrir le suivi en jeu', 'Anzeige konnte nicht geöffnet werden'),
  };
  const problem = Boolean(failure) || ['unavailable', 'failed', 'rejected'].includes(status);
  const message = messages[failure ?? status];
  const configure = t('HUD settings', 'Réglages du HUD', 'HUD-Einstellungen');
  const toggleLabel = armed ? t('Turn HUD off', 'Désactiver le HUD', 'HUD ausschalten')
    : canResume ? t('Turn HUD on', 'Activer le HUD', 'HUD einschalten') : configure;
  const forgetLabel = armed ? t('Stop and forget', 'Arrêter et oublier', 'Stoppen und löschen')
    : t('Forget passphrase', 'Oublier la phrase', 'Passphrase löschen');
  const statusColor = problem || status === 'menu' ? 'warning.main' : armed ? 'success.main' : 'text.disabled';
  return <>
    {armed && <PlannerBridge settings={settings} />}
    <Box sx={{ display: 'inline-flex', flexShrink: 0 }}>
      <AppTooltip content={toggleLabel + ' · ' + message} position="bottom">
        <AppButton size="sm" variant="secondary" ariaLabel="HUD" ariaPressed={armed} disabled={pending} onClick={toggle}
          sx={{ height: 28, fontSize: 12, fontWeight: 700, gap: 0.75, borderTopRightRadius: 0, borderBottomRightRadius: 0,
            bgcolor: armed ? 'action.selected' : undefined }}>
          <Box component="span" sx={{ width: 7, height: 7, borderRadius: '50%', display: 'inline-block', bgcolor: statusColor }} />
          HUD
        </AppButton>
      </AppTooltip>
      <AppTooltip content={configure} position="bottom">
        <AppButton size="sm" variant="secondary" ariaLabel={configure} onClick={() => setOpen(true)}
          sx={{ height: 28, width: 28, px: 0, justifyContent: 'center', borderTopLeftRadius: 0, borderBottomLeftRadius: 0,
            borderLeftWidth: 0 }}>
          <ExpandMoreIcon sx={{ fontSize: 12 }} />
        </AppButton>
      </AppTooltip>
    </Box>
    <AppDialog open={open} width="min(1020px, calc(100vw - 3rem))"
      onOpenChange={value => value ? setOpen(true) : close()}
      partSx={{
        header: { px: 3, pt: 2, pb: 2, fontSize: 20, fontWeight: 700 },
        closeButton: { width: 32, height: 32 },
        content: { px: 3, pb: 2.5 },
        footer: { px: 3, py: 2, display: 'flex', alignItems: 'center', justifyContent: 'flex-end',
          gap: 1, flexWrap: 'wrap', borderTop: '1px solid', borderColor: 'divider' },
      }}
      title={<Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <span>{title}</span>
        <Box role="status" sx={{ fontWeight: 500, fontSize: 13, display: 'flex', gap: 0.75, alignItems: 'center',
          color: problem ? 'warning.main' : 'text.secondary' }}>
          <Box component="span" sx={{ borderRadius: '50%', width: 7, height: 7, flexShrink: 0,
            bgcolor: statusColor }} />
          {message}
        </Box>
        {panel === 'display' && stored && sessionReady && !failure && <Box sx={{ color: 'success.main', fontSize: 12, fontWeight: 500 }}>
          {t('Passphrase saved', 'Phrase enregistrée', 'Passphrase gespeichert')}
        </Box>}
      </Box>}
      closeLabel={t('Close', 'Fermer', 'Schließen')}
      footer={<>
        <AppButton variant="ghost" sx={{ mr: 'auto' }} onClick={() => {
          setCustom(null); setCorner('right'); setMonitor(null);
          setOptions(current => ({ ...sanitizeOptions(current), opacity: DEFAULT_OPTIONS.opacity }));
        }}>{t('Reset layout', 'Réinitialiser l’affichage', 'Anzeige zurücksetzen')}</AppButton>
        {armed && <AppButton variant="secondary" disabled={pending} onClick={toggle}>
          {t('Stop', 'Arrêter', 'Stoppen')}
        </AppButton>}
        <AppButton variant="secondary" disabled={pending} onClick={() => void run('preview')}>
          {t('Preview · 12 s', 'Aperçu · 12 s', 'Vorschau · 12 s')}
        </AppButton>
        {armed ? <AppButton variant="primary" onClick={close}>{t('Done', 'Terminé', 'Fertig')}</AppButton>
          : canResume ? <AppButton variant="primary" loading={pending} onClick={toggle}>
            {t('Resume', 'Réactiver', 'Fortsetzen')}
          </AppButton> : panel === 'connection' ? <AppButton variant="primary" loading={pending} disabled={!secret || pending}
            onClick={() => void run('start')}>{t('Enable', 'Activer', 'Aktivieren')}</AppButton>
            : <AppButton variant="primary" onClick={() => setPanel('connection')}>{t('Set up', 'Configurer', 'Einrichten')}</AppButton>}
      </>}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1.4fr) minmax(345px, 1fr)' },
        alignItems: 'start', gap: 3, fontSize: 14, lineHeight: 1.45 }}>
        <Box sx={{ display: 'grid', gap: 1.75, minWidth: 0 }}>
          {panel === 'display' && <HudMonitorSelect monitor={monitor} monitors={monitors} onChange={setMonitor} />}
          <HudGrid viewport={viewport} corner={corner} position={position} opacity={options.opacity} onChange={setCustom} />
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
            {(['left', 'right'] as const).map(side =>
              <AppButton key={side} size="sm" variant={!position && corner === side ? 'primary' : 'secondary'}
                ariaPressed={!position && corner === side} onClick={() => { setCustom(null); setCorner(side); }}>
                {side === 'left' ? t('Top left', 'En haut à gauche', 'Oben links')
                  : t('Top right', 'En haut à droite', 'Oben rechts')}
              </AppButton>)}
            {position && <Box sx={{ color: 'text.secondary', fontSize: 12, ml: 'auto' }}>
              {t('Custom position', 'Position libre', 'Freie Position')}
            </Box>}
          </Box>
          <AppSlider label={t('HUD opacity', 'Opacité du HUD', 'Deckkraft des HUD')} min={20} max={100}
            value={options.opacity} onValueChange={opacity => setOptions(current => ({ ...sanitizeOptions(current), opacity }))}
            formatValue={v => v + ' %'} sx={{ px: 1, pb: 1, fontSize: 13, '& .p-slider': { height: 6, borderRadius: 4 } }} />
        </Box>
        <Box sx={{ display: 'grid', gap: 1.75, minWidth: 0 }}>
          <AppToggleGroup<Panel> value={panel} onValueChange={setPanel}
            ariaLabel={t('HUD settings', 'Réglages du HUD', 'HUD-Einstellungen')}
            options={[
              { value: 'connection', label: t('Connection', 'Connexion', 'Verbindung') },
              { value: 'display', label: t('Display', 'Affichage', 'Anzeige') },
            ]} />
          {panel === 'display' ? <>
            <HudShortcut value={shortcut} unavailable={conflict === shortcut}
              foldValue={foldShortcut} foldUnavailable={foldConflict === foldShortcut} onChange={(value, fold) => {
                if (value !== shortcut) setConflict(null);
                if (fold !== foldShortcut) setFoldConflict(null);
                setShortcuts({ shortcut: value, foldShortcut: fold });
              }} />
            <Box sx={{ display: 'grid', gap: 1.25, borderTop: '1px solid', borderColor: 'divider', pt: 2 }}>
              <strong>{t('HUD content', 'Contenu du HUD', 'HUD-Inhalt')}</strong>
              <Box sx={{ fontSize: 13, color: 'text.secondary' }}>
                {t('Choose what to show for quests and the Star Map directly in the HUD.',
                  'Choisis les informations de quête et de la Star Map directement dans le HUD.',
                  'Wähle die Angaben zu Aufträgen und zur Star Map direkt im HUD aus.')}
              </Box>
              <AppButton variant="primary" disabled={pending} onClick={() => void run('customize')}>
                {t('Edit in HUD', 'Modifier dans le HUD', 'Im HUD bearbeiten')}
              </AppButton>
              {!armed && <Box sx={{ fontSize: 12, color: 'text.secondary' }}>
                {t('The preview lets you edit without starting the game or connecting to telemetry.',
                  'L’aperçu permet de régler le HUD sans lancer le jeu ni se connecter à la télémétrie.',
                  'In der Vorschau kannst du das HUD ohne Spielstart und ohne Telemetrieverbindung bearbeiten.')}
              </Box>}
            </Box>
          </> : <>
            <TelemetryHelp showPassphrase={!armed && !canResume} receiving={receiving} debugInfo={debugInfo} />
            {!armed && !canResume && <>
              <AppTextField type="password" autoComplete="off" maxLength={128} value={secret} onValueChange={setSecret}
                disabled={pending} label={t('Telemetry passphrase', 'Phrase de passe de télémétrie', 'Telemetrie-Passphrase')}
                helperText={t('Never enter your RSI password.', 'Ne saisis jamais ton mot de passe RSI.', 'Gib niemals dein RSI-Passwort ein.')} />
              <AppCheckbox checked={remember} onCheckedChange={setRemember} disabled={pending}
                label={t('Save in the system keyring when enabled and resume on launch',
                  'Enregistrer dans le trousseau à l’activation et reprendre le suivi au lancement d’ItemFab',
                  'Beim Aktivieren im Systemschlüsselbund speichern und mit ItemFab starten')} />
            </>}
            {(canResume || saved !== 'none') && <Box sx={{ display: 'grid', gap: 1.25, fontSize: 13 }}>
              {stored && failure !== 'keyring' && <Box sx={{ color: 'success.main' }}>
                {t('Passphrase saved in the system keyring.', 'Phrase enregistrée dans le trousseau du système.',
                  'Passphrase im Systemschlüsselbund gespeichert.')}
              </Box>}
              {stored && <Box sx={{ color: 'text.secondary' }}>
                {saved === 'resume'
                  ? t('Tracking resumes when ItemFab starts.', 'Le suivi reprend au lancement d’ItemFab.', 'Die Anzeige startet mit ItemFab.')
                  : t('Tracking stays off until you enable it.', 'Le suivi reste désactivé jusqu’à ta prochaine activation.', 'Die Anzeige bleibt bis zur Aktivierung aus.')}
              </Box>}
              {sessionReady && !stored && <Box>
                {t('Passphrase available for this session only.', 'Phrase mémorisée pour cette session seulement.',
                  'Passphrase nur für diese Sitzung verfügbar.')}
              </Box>}
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                {sessionReady && !stored && <AppButton size="sm" disabled={pending} onClick={() => void run('save')}>
                  {t('Save in keyring', 'Enregistrer dans le trousseau', 'Im Schlüsselbund speichern')}
                </AppButton>}
                <AppButton size="sm" variant="ghost" disabled={pending} onClick={() => void run('forget')}>{forgetLabel}</AppButton>
              </Box>
            </Box>}
            <Box sx={{ color: 'text.secondary', fontSize: 12 }}>
              {t('Local, read-only connection. Use borderless windowed mode and keep ItemFab open.',
                'Connexion locale en lecture seule. Utilise le mode fenêtré sans bordure et garde ItemFab ouvert.',
                'Lokaler Lesezugriff. Verwende den randlosen Fenstermodus und lass ItemFab geöffnet.')}
            </Box>
          </>}
        </Box>
      </Box>
    </AppDialog>
  </>;
}
