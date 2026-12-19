import { useRef } from 'react';
import { StarDeckIcon } from './StarDeckIcon';
import { DEFAULT_OPTIONS } from './preferences';
import { resolveOverlay, type OverlayView } from './model';
import type { MapOptions, OverlayContext, OverlayContract, OverlayFrame, OverlayOptions } from './types';
import { HudList, HudListContext, HudRail } from './HudList';
import { mapTarget } from './starMap';
import { LocationCard } from './LocationCard';
import { QuestResources } from './QuestResources';
import { PlannerCard } from './planner/PlannerCard';
import './quest-overlay.css';

type Lang = OverlayContext['lang'];

export function MenuNotice({ lang, opacity, maxWidth }: { lang: Lang; opacity: number; maxWidth: number }) {
  const text = {
    fr: 'HUD en pause dans les menus',
    en: 'HUD paused in menus',
    de: 'HUD in Menüs pausiert',
  }[lang];
  return <aside lang={lang} role="status" className="quest-overlay" style={{ maxWidth, opacity: opacity / 100 }}>
    <div className="quest-panel quest-menu">
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="7" stroke="currentColor" fill="none" />
        <path d="M6 5v6M10 5v6" stroke="currentColor" strokeWidth="2" />
      </svg>
      <span>{text}</span>
      <span className="quest-brand">ItemFab</span>
    </div>
  </aside>;
}

function words(lang: Lang) {
  const t = (en: string, fr: string, de: string) => ({ en, fr, de })[lang];
  return {
    active: t('Tracked contract', 'Contrat suivi', 'Verfolgter Auftrag'),
    ready: t('Ready', 'Prêt', 'Bereit'),
    idle: t('No tracked contract', 'Aucun contrat suivi', 'Kein Auftrag verfolgt'),
    progress: t('Visible objectives', 'Objectifs visibles', 'Sichtbare Ziele'),
    remaining: t('Time left', 'Temps restant', 'Verbleibende Zeit'),
    guide: t('Guide', 'Guide', 'Leitfaden'),
    unknown: t('Contract not identified', 'Contrat non identifié', 'Auftrag nicht erkannt'),
    version: t('Game version not verified', 'Version du jeu non vérifiée', 'Spielversion nicht bestätigt'),
    rep: t('Reputation on success', 'Réputation en cas de succès', 'Ruf bei Erfolg'),
    threshold: t('Reputation requirement', 'Réputation requise', 'Benötigter Ruf'),
    plans: t('Possible blueprints', 'Plans possibles', 'Mögliche Baupläne'),
    pool: t('Pool chance', 'Tirage du lot', 'Gruppenchance'),
    guides: {
      'qv-breaker': t('QV Breaker Stations', 'Stations QV Breaker', 'QV-Breaker-Stationen'),
      'siege-of-orison': t('Siege of Orison', 'Siège d’Orison', 'Belagerung von Orison'),
      'tactical-strike-groups': t('Tactical Strike Groups', 'Groupes de frappe', 'Einsatzgruppen'),
      'asd-onyx': t('ASD Onyx Facilities', 'Sites ASD Onyx', 'ASD-Onyx-Anlagen'),
      'storm-breaker': 'Storm Breaker',
      hathor: t('Hathor Facilities', 'Sites Hathor', 'Hathor-Anlagen'),
    } as Record<string, string>,
    noPlans: t('No blueprint rewards listed', 'Aucun plan répertorié', 'Keine Baupläne verzeichnet'),
    noRep: t('No reputation data', 'Réputation inconnue', 'Keine Rufdaten'),
    methods: {
      'ship-mining': t('Ship', 'Vaisseau', 'Schiff'),
      'vehicle-mining': t('Vehicle', 'Véhicule', 'Fahrzeug'),
      'hand-mining': t('On foot', 'À pied', 'Zu Fuß'),
    } as Record<string, string>,
    scopes: {
      'Bounty Hunting': t('Bounty hunting', 'Chasse à la prime', 'Kopfgeldjagd'),
      Affinity: t('Affinity', 'Affinité', 'Affinität'),
      Hauling: t('Hauling', 'Transport', 'Fracht'),
      Security: t('Security', 'Sécurité', 'Sicherheit'),
      ShipCombat_HeadHunters: t('Ship combat', 'Combat spatial', 'Raumkampf'),
      Courier: t('Courier', 'Livraison', 'Kurier'),
      'Hired Muscle': t('Hired muscle', 'Mercenariat', 'Söldner'),
      'Barter & Trade': t('Barter & trade', 'Commerce', 'Handel'),
      Spaceship: t('Spaceship', 'Vaisseau', 'Raumschiff'),
    } as Record<string, string>,
  };
}

type Labels = ReturnType<typeof words>;

function clock(seconds: number) {
  const pad = (n: number) => String(n).padStart(2, '0');
  const total = Math.max(0, Math.ceil(seconds));
  const hours = Math.floor(total / 3600);
  return [hours || null, pad(Math.floor(total / 60) % 60), pad(total % 60)].filter(Boolean).join(':');
}

function Heading({ labels, active }: { labels: Labels; active: OverlayContract | null }) {
  const time = active?.remainingSeconds;
  return <header className="quest-row">
    <StarDeckIcon name="objective" size={18} />
    <span>{active ? labels.active : labels.ready}</span>
    {time != null && Number.isFinite(time)
      ? <span className="quest-time" data-urgent={time < 60}>
        <svg width="15" height="15" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="9" cy="9" r="7" /><path d="M9 4.5V9l3 2" />
        </svg>
        <time dateTime={`PT${Math.max(0, Math.ceil(time))}S`} aria-label={labels.remaining}>{clock(time)}</time>
      </span>
      : <span className="quest-brand">ItemFab</span>}
  </header>;
}

function Mission({ active, labels, view }: { active: OverlayContract; labels: Labels; view: OverlayView }) {
  const giver = active.giver.trim() || view.contract?.employer;
  const title = active.title.trim() || view.contract?.title || labels.active;
  const objective = active.objective.trim();
  return <section className="quest-mission" aria-live="polite">
    <h2 className="quest-clamp" dir="auto">{title}</h2>
    {(giver || view.guide) && <div className="quest-row quest-meta">
      {giver && <bdi className="quest-fit">{giver}</bdi>}
      {view.guide && <span className="quest-fit quest-guide">{labels.guide} · {labels.guides[view.contract?.guide ?? ''] ?? view.guide}</span>}
    </div>}
    {objective && <p className="quest-clamp quest-objective" dir="auto">{objective}</p>}
    {active.total > 0 && <div className="quest-row quest-progress">
      <progress aria-label={labels.progress} max={active.total} value={active.completed} />
      <span>{active.completed} / {active.total}</span>
    </div>}
    {view.matchesBuild && !view.contract && <p className="quest-muted">{labels.unknown}</p>}
  </section>;
}

function Rewards({ labels, lang, view, options }: {
  labels: Labels; lang: Lang; view: OverlayView; options: OverlayOptions;
}) {
  const gains = view.reputation.filter(rep => rep.gain !== null);
  const reputation = gains.length ? gains : view.reputation;
  const chance = view.pools.length === 1 ? view.pools[0].chance : null;
  const blueprints = options.blueprints ? [...new Set(view.pools.flatMap(pool => pool.names))] : [];
  const score = (n: number) => n.toLocaleString(lang);
  const label = (rep: typeof reputation[number]) => [rep.faction, labels.scopes[rep.scope]].filter(Boolean).join(' · ');
  return <section className="quest-divider quest-rewards">
    {options.reputation && reputation.length > 0 &&
      <HudList items={reputation} title={gains.length ? labels.rep : labels.threshold} lines={2} lineHeight={21}
        searchText={rep => label(rep) + ' ' + rep.scope}>
        {rep => <li className="quest-row quest-line" key={rep.trackId}>
          <span className="quest-fit">{label(rep)}</span>
          {rep.projected !== null && rep.current !== null &&
            <span className="quest-muted">{score(rep.current)} → {score(rep.projected)}</span>}
          {rep.delta !== null ? <strong className="quest-score">{rep.delta.toLocaleString(lang, { signDisplay: 'exceptZero' })}</strong>
            : rep.min !== null && <strong>≥ {score(rep.min)}</strong>}
        </li>}
      </HudList>}
    {blueprints.length > 0 && <HudList title={labels.plans} className="quest-blueprints" items={blueprints}
      lines={options.blueprintLimit} searchText={name => name} detail={chance !== null && chance < 1 &&
        <span className="quest-note">{labels.pool} {chance.toLocaleString(lang, { style: 'percent', maximumFractionDigits: 2 })}</span>}>
      {name => <li key={name}>{name}</li>}
    </HudList>}
  </section>;
}

type QuestOverlayProps = {
  frame: OverlayFrame;
  context: OverlayContext;
  options?: OverlayOptions;
  map?: MapOptions;
  preview?: boolean;
  interactive?: boolean;
  shortcutUnavailable?: boolean;
  maxWidth?: number;
  screenWidth?: number;
  maxHeight?: number;
};

export function QuestOverlay({ frame, context, map, preview = false, interactive = false,
  shortcutUnavailable = false, options = DEFAULT_OPTIONS, maxWidth = 1920, screenWidth = maxWidth, maxHeight = 1080 }: QuestOverlayProps) {
  const { lang } = context;
  const labels = words(lang);
  const view = resolveOverlay(frame, context);
  const { planner } = view;
  const active = frame.contract;
  const target = map && view.matchesBuild ? mapTarget(frame, map) : null;
  const solo = target && (map?.solo || !active);
  const showRewards = (options.blueprints && view.pools.some(pool => pool.names.length))
    || (options.reputation && view.reputation.length > 0);
  const showZones = active && options.questResources;
  const showQuest = !solo && (!planner || (active && (options.mission || showRewards || showZones)));
  const empty = !active ? labels.idle : !view.contract ? labels.unknown
    : options.blueprints ? labels.noPlans : labels.noRep;
  // The host window follows our dimensions. Use the monitor bounds instead
  // of viewport units and keep the scroll containers mounted between frames.
  const width = Math.min(maxWidth, 360, Math.max(300, Math.floor(screenWidth * 0.24)));
  const stack = useRef<HTMLDivElement>(null);
  return <HudListContext.Provider value={{ interactive, lang }}>
    <aside className="quest-overlay quest-readout" aria-label="ItemFab" lang={lang}
      data-interactive={interactive}
      style={{ opacity: options.opacity / 100, width, maxHeight }}>
      <div className="quest-stack" ref={stack} style={{ maxHeight }} tabIndex={interactive ? 0 : -1}>
        {shortcutUnavailable && <div className="quest-panel quest-menu quest-warning" role="alert">
          {{ fr: 'Raccourci indisponible · HUD → Affichage', en: 'Shortcut unavailable · HUD → Display',
            de: 'Tastenkürzel nicht verfügbar · HUD → Anzeige' }[lang]}
        </div>}
        {planner && <PlannerCard key={planner.kind + '/' + planner.title}
          planner={planner} context={context} options={options} />}
        {showQuest && <div className="quest-panel" data-hud-card="contract">
          {preview && !options.mission && <h3 className="quest-note">
            {{ fr: 'Aperçu', en: 'Preview', de: 'Vorschau' }[lang]} · ItemFab
          </h3>}
          {options.mission && <>
            <Heading labels={labels} active={active} />
            {view.contract?.board && <p className="quest-note">{view.contract.board === 'Career' ? 'Guild Hall' : 'Notice Board'}</p>}
            {view.plan.stops.map(stop => <p key={stop.key} className="quest-note">
              {stop.role === 'pickup' ? {fr:'Récupération', en:'Pickup', de:'Abholung'}[lang]
                : stop.role === 'delivery' ? {fr:'Livraison', en:'Delivery', de:'Lieferung'}[lang]
                : {fr:'Objectif', en:'Objective', de:'Ziel'}[lang]} · {stop.name}
            </p>)}
            {active ? <Mission active={active} view={view} labels={labels} />
              : <p className="quest-idle">{labels.idle}</p>}
          </>}
          {view.matchesBuild ? <>
            {active && showRewards && <Rewards key={active.id} view={view} labels={labels} lang={lang} options={options} />}
            {showZones && <QuestResources key={view.plan.key} plan={view.plan} lang={lang} lines={options.materialLimit} />}
            {!options.mission && !showRewards && !showZones && <p className="quest-muted">{empty}</p>}
          </> : <p className="quest-divider quest-warning">{labels.version}</p>}
        </div>}
        {target && map && <LocationCard key={target.key} target={target} map={map} lang={lang}
          methods={labels.methods} preview={preview && Boolean(solo)} />}
      </div>
      <HudRail viewport={stack} />
    </aside>
  </HudListContext.Provider>;
}
