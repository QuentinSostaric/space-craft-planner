import { useState } from 'react';
import { AppButton, AppCheckbox, AppToggleGroup } from '../../components/ui/controls';
import { useI18n } from '../../i18n/I18nContext';
import type { ResourceMethod } from '../../types';
import { formatMaterialSourceMethod } from '../../utils/crafting';
import { StarDeckIcon } from '../StarDeckIcon';
import { catalog } from '../catalog';
import { materialLabel, materialPercent, materialSources } from './materials';
import { CatalogSearch, FormActions, formatted, RemoveButton, ResourceGlyph, Stepper, type AddProps } from './PlannerFields';
import type { PlannerMaterial, PlannerProps } from './protocol';

export function AddResource({ data, send, cancel, added }: AddProps) {
  const { t, lang } = useI18n();
  const [name, select] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [follow, setFollow] = useState(true);
  const [unit, setUnit] = useState<'scu' | 'count'>('scu');
  const existing = data.materials.find(row => row.name === name);
  const options = data.resources.map(id => {
    const label = materialLabel(id, lang);
    return { id, name: label, extra: label !== id ? id : undefined };
  });
  return <>
    <h2 className="planner-title">{t('Add resource', 'Ajouter une ressource', 'Ressource hinzufügen')}</h2>
    <CatalogSearch label={t('Find a resource', 'Rechercher une ressource', 'Ressource suchen')}
      options={options} selected={name} choose={id => {
        select(id);
        setQuantity(1);
        setUnit(data.materials.find(row => row.name === id)?.unit === 'count' ? 'count' : 'scu');
      }} />
    {name && <>
      <div className="planner-line">
        <ResourceGlyph name={name} />
        <strong className="planner-grow">{materialLabel(name, lang)}</strong>
        <Stepper label={t('Quantity needed', 'Quantité requise', 'Benötigte Menge')} value={quantity}
          decimal={unit === 'scu'} min={unit === 'scu' ? 0.001 : 1} max={999999999} change={setQuantity} />
        <AppToggleGroup<'scu' | 'count'> value={unit} disabled={!!existing}
          ariaLabel={t('Unit', 'Unité', 'Einheit')}
          options={[{ value: 'scu', label: 'SCU' }, { value: 'count', label: t('Items', 'Objets', 'Stück') }]}
          onValueChange={next => { setUnit(next); setQuantity(1); }} />
      </div>
      {existing?.unit === 'mixed' && <span className="planner-meta">{t('Mixed units', 'Unités mixtes', 'Gemischte Einheiten')}</span>}
      <AppCheckbox checked={follow} onCheckedChange={setFollow} label={t('Track only this resource',
        'Suivre uniquement cette ressource', 'Nur diese Ressource verfolgen')} />
    </>}
    <FormActions label={t('+ Add', '+ Ajouter', '+ Hinzufügen')} cancel={cancel}
      disabled={!name || existing?.unit === 'mixed'} confirm={() => {
        if (!name) return;
        send({ type: 'resource', name, quantity, unit, follow });
        added(follow);
      }} />
  </>;
}

export function MaterialList({ data, send, all, setAll }: PlannerProps & { all: boolean; setAll: (all: boolean) => void }) {
  const { t } = useI18n();
  const focused = !all && data.focused.length > 0;
  const rows = focused ? data.focused : data.materials;
  const percent = materialPercent(rows);
  const label = t('Collection', 'Collecte', 'Sammlung');
  const whole = t('Full queue', 'File entière', 'Gesamte Liste');
  if (!rows.length) return <span className="planner-meta">
    {t('No materials yet.', 'Aucun matériau pour le moment.', 'Noch kein Material.')}
  </span>;
  return <div>
    <div className="planner-between">
      <strong>{label}</strong>
      {!!data.focused.length && <AppButton size="sm" variant="ghost" className="planner-link"
        ariaPressed={all} onClick={() => setAll(!all)}>
        {all ? t('Tracked objective', 'Objectif suivi', 'Verfolgtes Ziel') : whole}
      </AppButton>}
      <strong className="planner-number planner-percent">{percent} %</strong>
    </div>
    <div className="planner-progress" role="progressbar" aria-label={label} aria-valuenow={percent}>
      <div style={{ width: percent + '%' }} />
    </div>
    {rows.map(row => <MaterialRow key={(focused ? data.pin?.id : null) + '/' + row.name} data={data} send={send}
      focused={focused} row={row} showAll={() => setAll(true)} />)}
  </div>;
}

function MaterialRow({ data, send, row, focused, showAll }: PlannerProps & {
  row: PlannerMaterial; focused: boolean; showAll: () => void;
}) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const { name, total, stock, unit, method, manual } = row;
  const collected = focused ? row.collected : stock;
  const label = materialLabel(name, lang);
  const sources = materialSources(name);
  const mixed = unit === 'mixed';
  const complete = !mixed && collected >= total;
  const pinned = data.pin?.kind === 'resource' && data.pin.id === name;
  const surplus = stock > (data.materials.find(item => item.name === name)?.total ?? total);
  const reservedLater = stock > Number((row.offset + total).toFixed(6));
  const blocked = focused && (stock < row.offset || reservedLater);
  const collect = (amount: number) => send({ type: 'collect', amount, name, focused, stock });
  const methods: Record<ResourceMethod, string> = {
    mission: t('Mission', 'Mission', 'Mission'), mining: t('Mining', 'Minage', 'Bergbau'),
    dismantle: t('Dismantle', 'Démantelé', 'Zerlegen'), buy: t('Buy', 'Achat', 'Kauf'),
  };
  return <div className="planner-material">
    <div className="planner-line">
      {!mixed && <AppCheckbox checked={complete} disabled={blocked || surplus}
        ariaLabel={t('Fully collected', 'Entièrement collecté', 'Vollständig gesammelt') + ' · ' + label}
        onCheckedChange={done => collect(done ? total : 0)} />}
      <ResourceGlyph name={name} />
      <AppButton className="planner-material-name" size="sm" variant="ghost" ariaPressed={open}
        title={t('Methods and sources', 'Méthodes et sources', 'Methoden und Quellen')}
        onClick={() => setOpen(!open)}>
        <span>
          <strong>{label}</strong>
          <span className={complete ? 'planner-complete' : 'planner-meta'}>
            {complete ? t('Complete', 'Terminé', 'Fertig') : method ? methods[method]
              : data.sources && sources.length ? <><StarDeckIcon name="mining" size={12} /> {sources[0].name}</>
              : t('Details', 'Détails', 'Details')}
            {!!row.minQuality && ' · Min ' + row.minQuality}
          </span>
        </span>
      </AppButton>
      {mixed ? <span className="planner-meta">{t('Mixed units', 'Unités mixtes', 'Gemischte Einheiten')}</span>
        : <div className="planner-amount">
          <Stepper label={t('Collected', 'Quantité collectée', 'Gesammelt') + ' · ' + label}
            min={0} max={Math.max(total, collected)} disabled={blocked} decimal={unit === 'scu'} value={collected} change={collect} />
          <span className="planner-number">/ {formatted(total, unit, lang)}</span>
        </div>}
    </div>
    {blocked && <AppButton className="planner-link" variant="ghost" size="sm" onClick={showAll}>
      {surplus
        ? t('Stock exceeds current needs. View full queue', 'Le stock dépasse les besoins actuels. Voir la file entière',
          'Vorrat übersteigt den Bedarf. Gesamte Liste ansehen')
        : reservedLater
        ? t('Stock also covers later needs. View full queue', 'Le stock couvre aussi les besoins suivants. Voir la file entière',
          'Vorrat deckt auch späteren Bedarf. Gesamte Liste ansehen')
        : t('Earlier crafts need this material. View full queue', 'Réservé aux fabrications précédentes. Voir la file entière',
          'Für frühere Fertigungen reserviert. Gesamte Liste ansehen')}
    </AppButton>}
    {open && <div className="planner-detail">
      <div className="planner-between">
        {!mixed && <AppButton size="sm" ariaPressed={pinned}
          onClick={() => send({ type: 'pin', pin: pinned ? null : { kind: 'resource', id: name } })}>
          {pinned ? t('Unpin', 'Détacher', 'Lösen') : t('Track resource', 'Suivre la ressource', 'Ressource verfolgen')}
        </AppButton>}
        {!!manual && <>
          {!mixed && <span className="planner-meta">{t('Manual', 'Manuel', 'Manuell')} · {formatted(manual, unit, lang)}</span>}
          <RemoveButton name={t('manual request', 'la demande manuelle', 'manuellen Bedarf')}
            remove={() => send({ type: 'removeResource', id: name })} />
        </>}
      </div>
      <div className="planner-line planner-methods">
        {(Object.keys(methods) as ResourceMethod[]).map(key => <AppButton key={key} size="sm"
          variant={method === key ? 'primary' : 'secondary'} ariaPressed={method === key}
          onClick={() => send({ type: 'method', name, method: method === key ? null : key })}>
          {methods[key]}
        </AppButton>)}
      </div>
      <div className="planner-between">
        <strong>{t('Possible sources', 'Sources possibles', 'Mögliche Quellen')}</strong>
        <span className="planner-meta">{catalog.build.channel.toUpperCase()} {catalog.build.buildNumber}</span>
      </div>
      <div className="planner-sources planner-meta">
        {sources.length ? sources.map(place => <div key={place.key}>
          {place.name} · {place.methods.map(m => formatMaterialSourceMethod(m, lang)).join(', ')}
        </div>) : t('No source listed', 'Aucune source recensée', 'Keine Quelle verzeichnet')}
      </div>
    </div>}
  </div>;
}
