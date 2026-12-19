import { HudList } from './HudList';
import { StarDeckIcon } from './StarDeckIcon';
import type { OverlayView } from './model';
import type { OverlayContext } from './types';

export function QuestResources({ plan, lang, lines }: {
  plan: OverlayView['plan']; lang: OverlayContext['lang']; lines: number;
}) {
  const t = (en: string, fr: string, de: string) => ({ en, fr, de })[lang];
  const title = plan.fromContract
    ? t('Contract area', 'Zone du contrat', 'Auftragsgebiet')
    : t('Quest location', 'Lieu de quête', 'Auftragsziel');
  const message = plan.ambiguous
    ? t('Multiple locations', 'Plusieurs lieux possibles', 'Mehrere mögliche Orte')
    : !plan.key
      ? t('Location not identified', 'Lieu non identifié', 'Ort nicht erkannt')
      : plan.hasResources
        ? t('Shown in the planner', 'Déjà affiché dans le planificateur', 'Im Planer angezeigt')
        : t('No source listed', 'Aucune source recensée', 'Keine Quelle verzeichnet');
  return <section className="quest-divider quest-zones" aria-label={t('Mining', 'Minage', 'Bergbau')}>
    {plan.resources.length ? <HudList key={plan.key} title={title} detail={<strong>{plan.name}</strong>}
      icon="navigate" items={plan.resources} lines={lines} searchText={name => name}>
      {name => <li className="quest-fit" key={name}>{name}</li>}
    </HudList> : <div>
      <h3><StarDeckIcon name="navigate" />{title}</h3>
      {plan.name && <strong>{plan.name}</strong>}
      <p>{message}</p>
    </div>}
  </section>;
}
