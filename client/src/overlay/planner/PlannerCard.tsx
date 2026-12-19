import { StarDeckIcon } from '../StarDeckIcon';
import type { OverlayView } from '../model';
import type { OverlayContext, OverlayOptions } from '../types';
import { HudList } from '../HudList';

type Props = {
  planner: NonNullable<OverlayView['planner']>;
  context: OverlayContext;
  options: OverlayOptions;
};

// Only these icons are packaged in the offline client. Never turn arbitrary
// user input or a reported location into an asset URL.
const icons = new Set([
  'agricium', 'aluminum', 'aslarite', 'beryl', 'copper', 'corundum', 'gold', 'hephaestanite',
  'iron', 'laranite', 'lindinium', 'ouratite', 'quartz', 'riccite', 'savrilium', 'silicon',
  'stileron', 'taranite', 'tin', 'titanium', 'torite', 'tungsten',
]);

function MaterialIcon({ id }: { id: string }) {
  const file = id === 'aluminium' ? 'aluminum' : id;
  if (!icons.has(file)) return <StarDeckIcon name="mining" size={20} />;
  const mask = `url("/icons/resources/${file}.png") center / contain no-repeat`;
  return <span aria-hidden="true" className="quest-mineral" style={{ mask, WebkitMask: mask }} />;
}

export function PlannerCard({ planner, context, options }: Props) {
  const { lang } = context;
  const t = (en: string, fr: string, de: string) => ({ en, fr, de })[lang];
  const { title, kind, quantity, percent, task, done, items, places } = planner;
  const heading = {
    goal: t('Tracked craft', 'Fabrication suivie', 'Verfolgte Fertigung'),
    resource: t('Collection target', 'Collecte suivie', 'Sammelziel'),
    task: t('Tracked task', 'Tâche suivie', 'Verfolgte Aufgabe'),
    note: t('Session note', 'Note de session', 'Sitzungsnotiz'),
  }[kind];
  const { first, next } = places ?? {};
  const here = t('Here', 'Ici', 'Hier');
  const destination = t('Destination', 'Destination', 'Ziel');
  const possible = t('Possible source', 'Source possible', 'Mögliche Quelle');
  return <section className="quest-panel quest-planner" data-hud-card="planner" aria-label={heading}>
    <header className="quest-row">
      <StarDeckIcon name={kind === 'goal' || kind === 'resource' ? 'cargo' : 'objective'} size={18} />
      {heading}
      <span className="quest-brand">ItemFab</span>
    </header>
    {!planner.verified && <p className="quest-note">
      {t('Planner', 'Planificateur', 'Planer')} · {context.channel.toUpperCase()} {context.build}
    </p>}
    <div className="quest-row quest-planner-title">
      <h2 className="quest-clamp" dir="auto">{title}</h2>
      {kind === 'goal' && <span className="quest-muted">× {quantity}</span>}
      {percent !== null && <strong className="quest-score">{percent} %</strong>}
    </div>
    {percent !== null && <progress aria-label={heading} max={100} value={percent} />}
    {done && <p className="quest-score">{t('Done', 'Fait', 'Erledigt')}</p>}
    {items.length > 0 && <div className="quest-divider">
      <HudList items={items} title={t('Still needed', 'Reste à collecter', 'Noch benötigt')} icon="mining"
        lines={options.materialLimit} lineHeight={26} searchText={item => [item.name, item.id, item.unit].join(' ')}>
        {item =>
        <li className="quest-row quest-line" key={item.id + '/' + item.unit}>
          <MaterialIcon id={item.id} />
          <span className="quest-fit">{item.name}</span>
          <strong>{item.unit === 'mixed' ? t('Mixed units', 'Unités mixtes', 'Gemischte Einheiten') : <>
            {item.unit === 'count' && '× '}{item.quantity.toLocaleString(lang, {
              minimumFractionDigits: item.unit === 'scu' ? 2 : 0, maximumFractionDigits: 6,
            })}
            {item.unit === 'scu' && ' SCU'}
          </>}</strong>
        </li>}
      </HudList>
    </div>}
    {first && <div className="quest-divider quest-planner-source">
      <h3 className="quest-row"><StarDeckIcon name={first.priority === 0 ? 'here' : 'navigate'} />
        <span className="quest-fit">{first.priority === 0 ? here : first.priority === 1 ? destination : possible} · {first.source.name}</span>
      </h3>
      <strong className="quest-clamp">{t('Mine', 'À miner', 'Abbauen')} · {first.resource}</strong>
      {next && <p className="quest-row">
        <StarDeckIcon name="navigate" size={14} />
        {next.priority === 1 ? destination : t('Next', 'Ensuite', 'Danach')}
        <strong className="quest-fit">{next.source.name}</strong> · {next.resource}
      </p>}
    </div>}
    {task && task !== title && <div className="quest-divider">
      <h3>{t('Next task', 'Prochaine tâche', 'Nächste Aufgabe')}</h3>
      <p dir="auto" className="quest-clamp">{task}</p>
    </div>}
  </section>;
}
