import { useState } from 'react';
import { PlannerNumberInput } from '../../components/planner/PlannerControls';
import { AppButton, AppCheckbox } from '../../components/ui/controls';
import { CATEGORY_ICON } from '../../components/ui/categoryIcon';
import { GameIcon } from '../../components/ui/GameIcon';
import { useCraftSimulator } from '../../hooks/useCraftSimulator';
import { useI18n, loc } from '../../i18n/I18nContext';
import { NUMERIC_ITEM_STAT_KEYS, STAT_LABELS, type Blueprint, type CraftGoal } from '../../types';
import { clampQualityValue, getSlotQuantityValue, getSlotRequirementName } from '../../utils/crafting';
import { formatStatValue } from '../../utils/statFormatting';
import { StarDeckLabel } from '../StarDeckIcon';
import { materialLabel } from './materials';
import { CatalogSearch, FormActions, formatted, RemoveButton, ResourceGlyph, Stepper, type AddProps } from './PlannerFields';
import { matchesCraft, type PlannerProps } from './protocol';

function duration(bp?: Blueprint) {
  if (!bp) return '';
  const total = Math.round(bp.craftTimeSecs);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  const time = [minutes && minutes + ' min', seconds && seconds + ' s'].filter(Boolean).join(' ');
  return [bp.manufacturer, time].filter(Boolean).join(' · ');
}

function Visual({ bp, wide }: { bp?: Blueprint; wide?: boolean }) {
  const url = bp?.media?.image?.imageUrl ?? undefined;
  const [failed, setFailed] = useState<string>();
  const show = url?.startsWith('https://media.starcitizen.tools/') && url !== failed;
  return <div className={wide && show ? 'planner-image wide' : 'planner-image'}>
    {show && url ? <img alt="" src={url} referrerPolicy="no-referrer" onError={() => setFailed(url)} />
      : <GameIcon name={bp && CATEGORY_ICON[bp.category] || 'utilities'} size={31} />}
  </div>;
}

export function CraftTitle({ goal, blueprint }: { goal: CraftGoal; blueprint?: Blueprint }) {
  return <>
    <Visual bp={blueprint} />
    <div className="planner-grow">
      <strong className="planner-title">{goal.blueprintName} × {goal.quantity}</strong>
      <div className="planner-meta">{duration(blueprint)}</div>
    </div>
  </>;
}

function CraftQuantity({ value, change }: { value: number; change: (n: number) => void }) {
  const { t } = useI18n();
  return <Stepper label={t('Craft quantity', 'Quantité à fabriquer', 'Fertigungsmenge')}
    value={value} min={1} max={99} change={change} />;
}

export function AddBlueprint({ data, send, cancel, added }: AddProps) {
  const { t, lang } = useI18n();
  const [id, select] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [follow, setFollow] = useState(true);
  const [owned, setOwned] = useState(false);
  const bp = id ? data.details[id] : undefined;
  const totals = { scu: 0, count: 0 };
  for (const slot of bp?.slots ?? []) totals[slot.quantityUnit] += getSlotQuantityValue(slot) * quantity;
  return <>
    <div className="planner-between">
      <h2 className="planner-title">{t('Add blueprint', 'Ajouter un plan', 'Bauplan hinzufügen')}</h2>
      <AppCheckbox checked={owned} label={t('My blueprints', 'Mes plans', 'Meine Baupläne')}
        onCheckedChange={next => { setOwned(next); select(null); }} />
    </div>
    <CatalogSearch label={t('Search blueprints', 'Rechercher un plan', 'Bauplan suchen')}
      options={data.blueprints.filter(b => !owned || b.owned).map(b => ({ id: b.id, name: b.name, extra: b.manufacturer }))}
      selected={id} choose={next => {
        select(next);
        if (next && !data.details[next]) send({ type: 'detail', id: next });
      }} />
    {bp ? <>
      <div className="planner-preview">
        <Visual bp={bp} wide />
        <div className="planner-line">
          <div className="planner-grow">
            <strong className="planner-title">{bp.name}</strong>
            <div className="planner-meta">{duration(bp)}</div>
          </div>
          <CraftQuantity value={quantity} change={setQuantity} />
        </div>
      </div>
      <div>
        <div className="planner-between">
          <h3 className="planner-section"><StarDeckLabel icon="cargo">
            {t('Required materials', 'Matériaux requis', 'Benötigtes Material')}
          </StarDeckLabel></h3>
          <span className="planner-number">{(['scu', 'count'] as const).filter(u => totals[u])
            .map(u => formatted(totals[u], u, lang)).join(' · ')}</span>
        </div>
        {bp.slots.map(slot => <div key={slot.id} className="planner-line planner-row">
          <ResourceGlyph name={slot.requiredResource} />
          <span className="planner-grow">{materialLabel(getSlotRequirementName(slot), lang)}
            {!!slot.minQuality && <small className="planner-meta"> · Min {slot.minQuality}</small>}</span>
          <span className="planner-number">{formatted(getSlotQuantityValue(slot) * quantity, slot.quantityUnit, lang)}</span>
        </div>)}
      </div>
      <AppCheckbox checked={follow} onCheckedChange={setFollow}
        label={t('Track this craft in the HUD', 'Suivre cette fabrication dans le HUD', 'Diese Fertigung im HUD verfolgen')} />
    </> : id && <AppButton size="sm" disabled={data.loading} onClick={() => send({ type: 'detail', id })}>
      {data.loading ? t('Loading…', 'Chargement…', 'Laden…') : t('Load recipe', 'Charger la recette', 'Rezept laden')}
    </AppButton>}
    <FormActions cancel={cancel} label={t('+ Add to queue', '+ Ajouter à la file', '+ Zur Liste hinzufügen')}
      disabled={!bp} confirm={() => {
        if (!bp) return;
        send({ type: 'add', blueprintId: bp.id, quantity, follow });
        added(follow);
      }} />
  </>;
}

export function CraftQueue({ data, send, edit }: PlannerProps & { edit: (id: string) => void }) {
  const { t } = useI18n();
  if (!data.goals.length) return <span className="planner-meta">
    {t('Choose a blueprint or collect a resource on its own.', 'Choisis un plan ou collecte une ressource seule.',
      'Wähle einen Bauplan oder sammle eine einzelne Ressource.')}
  </span>;
  return <div>
    {data.goals.map((goal, i) => {
      const pinned = data.pin?.kind === 'goal' && data.pin.id === goal.id;
      const name = goal.blueprintName;
      return <div className="planner-craft" key={goal.id}>
        <div className="planner-line">
          <CraftTitle goal={goal} blueprint={data.details[goal.blueprintId]} />
          <AppButton size="sm" variant={pinned ? 'primary' : 'secondary'} ariaPressed={pinned}
            onClick={() => send({ type: 'pin', pin: pinned ? null : { kind: 'goal', id: goal.id } })}>
            <StarDeckLabel icon="objective">{pinned ? t('Unpin', 'Détacher', 'Lösen') : t('Track', 'Suivre', 'Verfolgen')}</StarDeckLabel>
          </AppButton>
        </div>
        <div className="planner-between">
          <AppCheckbox label={t('Done', 'Fait', 'Fertig')} checked={data.doneIds.includes(goal.id)}
            onCheckedChange={done => send({ type: 'done', id: goal.id, done })} />
          {data.goals.length > 1 && <div className="planner-line">
            <AppButton size="sm" disabled={!i} ariaLabel={t('Move up', 'Monter', 'Nach oben') + ' ' + name}
              onClick={() => send({ type: 'move', id: goal.id, direction: -1 })}>↑</AppButton>
            <AppButton size="sm" disabled={i === data.goals.length - 1} ariaLabel={t('Move down', 'Descendre', 'Nach unten') + ' ' + name}
              onClick={() => send({ type: 'move', id: goal.id, direction: 1 })}>↓</AppButton>
          </div>}
          <AppButton size="sm" onClick={() => edit(goal.id)}>{t('Edit', 'Modifier', 'Bearbeiten')}</AppButton>
          <RemoveButton name={name} remove={() => send({ type: 'remove', id: goal.id })} />
        </div>
      </div>;
    })}
    <div className="planner-meta">{t('Marking a craft done keeps its material requirements.',
      'Cocher « Fait » conserve les besoins en matériaux.', 'Die Markierung „Fertig“ behält den Materialbedarf bei.')}</div>
  </div>;
}

export function EditCraft({ data, send, goal, cancel }: PlannerProps & { goal: CraftGoal; cancel: () => void }) {
  const { t, lang } = useI18n();
  const bp = data.details[goal.blueprintId];
  const { blueprintId, quantity: currentQuantity, slotAssignments } = goal;
  const current = { blueprintId, quantity: currentQuantity, slotAssignments };
  const [base, setBase] = useState(current);
  const stale = !matchesCraft(goal, base);
  const [quantity, setQuantity] = useState(goal.quantity);
  const [assignments, setAssignments] = useState(goal.slotAssignments);
  const { qualityScore, projectedStats } = useCraftSimulator(bp ?? null, assignments);
  const stats = NUMERIC_ITEM_STAT_KEYS.filter(key => typeof projectedStats[key] === 'number');
  return <>
    <div className="planner-line">
      <Visual bp={bp} />
      <div className="planner-grow">
        <strong className="planner-title">{goal.blueprintName}</strong>
        <div className="planner-meta">{duration(bp)}</div>
      </div>
      <CraftQuantity value={quantity} change={setQuantity} />
    </div>
    {bp ? <>
      <h2 className="planner-section"><StarDeckLabel icon="customize">
        {t('Material quality', 'Qualité des matériaux', 'Materialqualität')}
      </StarDeckLabel></h2>
      <div className="planner-between">
        {t('Build index', 'Indice de qualité', 'Qualitätsindex')}
        <strong className="planner-number">{qualityScore} / 1 000</strong>
      </div>
      <div>{bp.slots.map(slot => {
        const name = materialLabel(getSlotRequirementName(slot), lang);
        const change = (n: number | '') => setAssignments(prev => {
          const next = { ...prev };
          if (n === '') delete next[slot.id];
          else next[slot.id] = clampQualityValue(n);
          return next;
        });
        return <div className="planner-line planner-row" key={slot.id}>
          <ResourceGlyph name={slot.requiredResource} />
          <span className="planner-grow">{name}{!!slot.minQuality && <small className="planner-meta"> · Min {slot.minQuality}</small>}</span>
          <PlannerNumberInput value={assignments[slot.id] ?? ''} onValueChange={change}
            ariaLabel={t('Quality', 'Qualité', 'Qualität') + ' · ' + name} min={0} max={1000}
            sx={{ width: 58, minHeight: 30, px: 0, textAlign: 'center' }} />
          <AppButton size="sm" onClick={() => change(slot.minQuality ?? 0)}>Min</AppButton>
          <AppButton size="sm" onClick={() => change(1000)}>Max</AppButton>
        </div>;
      })}</div>
      {bp.slots.some(s => (assignments[s.id] ?? Infinity) < (s.minQuality ?? 0)) &&
        <div className="planner-warning" role="status">{t(
          'Quality below the minimum does not count towards the build index.',
          'Une qualité inférieure au minimum ne compte pas dans l’indice de qualité.',
          'Werte unter der Mindestqualität zählen nicht zum Qualitätsindex.')}</div>}
      {!!stats.length && <details className="sc-own-marker">
        <summary>{t('Projected stats', 'Statistiques prévues', 'Erwartete Werte')}</summary>
        {stats.map(key => <div key={key} className="planner-between planner-row">
          {loc(STAT_LABELS[key], lang) || key}
          <span className="planner-number">{formatStatValue(key, projectedStats[key]!)}</span>
        </div>)}
      </details>}
    </> : <AppButton size="sm" disabled={data.loading} onClick={() => send({ type: 'detail', id: goal.blueprintId })}>
      {t('Load recipe', 'Charger la recette', 'Rezept laden')}
    </AppButton>}
    {stale && <div role="alert" className="planner-warning">
      {t('This craft changed in ItemFab. Reload to replace your draft with the latest values.',
        'La fabrication a changé dans ItemFab. Rechargez pour remplacer votre brouillon par les valeurs actuelles.',
        'Die Fertigung wurde in ItemFab geändert. Ersetze den Entwurf durch die aktuellen Werte.')}
      <AppButton size="sm" onClick={() => {
        setBase(current);
        setQuantity(current.quantity);
        setAssignments(current.slotAssignments);
      }}>{t('Reload', 'Recharger', 'Neu laden')}</AppButton>
    </div>}
    <FormActions label={t('Save', 'Enregistrer', 'Speichern')} cancel={cancel} disabled={!bp || stale}
      confirm={() => { send({ type: 'edit', id: goal.id, base, quantity, assignments }); cancel(); }} />
  </>;
}
