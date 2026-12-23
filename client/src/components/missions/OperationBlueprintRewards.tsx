import { useMemo, useState } from 'react';
import type { Blueprint, Lang } from '../../types';
import type { MissionOperation } from '../../types/missionOperations';
import { useCraft } from '../../store/CraftContext';
import { loc, useI18n } from '../../i18n/I18nContext';
import { CATEGORY_LABEL } from '../../utils/categoryLabels';
import { AppButton } from '../ui/controls';
import { toSlug } from '../../utils/slug';
import { resolveMissionTokens } from './operationText';

function RewardArtwork({ url }: { url?: string | null }) {
  const [failed, setFailed] = useState(false);
  return <div className="operation-blueprint-art">{url && !failed ? <img src={url} alt="" loading="lazy" onError={() => setFailed(true)} /> : <i className="pi pi-box" aria-hidden="true" />}</div>;
}

type Piece = 'Helmet' | 'Core' | 'Arms' | 'Legs';
const PIECES: Piece[] = ['Helmet', 'Core', 'Arms', 'Legs'];
const ARMOUR_NAME = /^(.+?) (?:Armor )?(Helmet|Core|Arms|Legs)(?: (.+))?$/;

type Reward = { id: string; name: string | null };

function rewardLookup(blueprints: Blueprint[]) {
  const byId = new Map<string, Blueprint>();
  const byName = new Map<string, Blueprint>();
  for (const blueprint of blueprints) {
    byId.set(blueprint.id, blueprint);
    if (!byName.has(blueprint.name)) byName.set(blueprint.name, blueprint);
  }
  // A translated or reused name must never take precedence over the game's id.
  return ({ id, name }: Reward) => byId.get(id) ?? (name ? byName.get(name) : undefined);
}

/**
 * Armour pieces of one set across its colour variants. A set becomes a matrix
 * (piece × variant) when it has at least two pieces in at least two variants;
 * everything else stays in the picture grid.
 */
function splitArmour(items: Reward[]) {
  const sets = new Map<string, {
    variants: Set<string>;
    pieces: Set<string>;
    cells: Map<string, { id: string; name: string }>;
  }>();
  for (const item of items) {
    if (!item.name) continue;
    const match = ARMOUR_NAME.exec(item.name);
    if (!match) continue;
    const [, setName, piece, variant = ''] = match;
    const set = sets.get(setName) ?? { variants: new Set<string>(), pieces: new Set<string>(), cells: new Map() };
    set.variants.add(variant);
    set.pieces.add(piece);
    set.cells.set(`${piece}|${variant}`, { id: item.id, name: item.name });
    sets.set(setName, set);
  }
  const matrices = [...sets]
    .filter(([, set]) => set.pieces.size >= 2 && set.variants.size >= 2)
    .map(([name, set]) => ({
      name,
      pieces: PIECES.filter((piece) => set.pieces.has(piece)),
      variants: [...set.variants].sort((a, b) => a.localeCompare(b)),
      cells: set.cells,
    }));
  const inMatrix = new Set(matrices.flatMap((set) => [...set.cells.values()].map((cell) => cell.id)));
  return { matrices, rest: items.filter((item) => !inMatrix.has(item.id)) };
}

interface PoolGroup {
  poolId: string;
  chance: number | null;
  contracts: Set<string>;
  blueprints: Reward[];
}

/**
 * Blueprints grouped by the list each contract draws from, with that list's
 * chance: Hathor mixes 25 % and 100 % lists, which a flat grid used to hide.
 */
function rewardPools(operation: MissionOperation, lang: Lang) {
  const groups = new Map<string, PoolGroup>();
  for (const contract of operation.contracts) {
    const title = resolveMissionTokens(contract.title, lang);
    for (const pool of contract.blueprintRewards) {
      if (!pool.blueprints.length) continue;
      const key = `${pool.poolId}:${pool.chance ?? 'unknown'}`;
      const group = groups.get(key) ?? { ...pool, contracts: new Set<string>() };
      group.contracts.add(title);
      groups.set(key, group);
    }
  }
  return [...groups.values()]
    .sort((a, b) => (b.chance ?? 0) - (a.chance ?? 0))
    .map((pool) => ({ ...pool, contracts: [...pool.contracts], ...splitArmour(pool.blueprints) }));
}

export function OperationBlueprintRewards({ operation, buildNumber }: { operation: MissionOperation; buildNumber: string }) {
  const { t, lang } = useI18n();
  const { activeDataset, blueprints = [] } = useCraft();
  const [expanded, setExpanded] = useState<string[]>([]);
  const sameBuild = String(activeDataset.buildNumber) === String(buildNumber) && activeDataset.channel === 'live';
  const pools = useMemo(() => rewardPools(operation, lang), [operation, lang]);
  const lookup = useMemo(() => rewardLookup(sameBuild ? blueprints : []), [sameBuild, blueprints]);
  const pieceLabel: Record<Piece, string> = {
    Helmet: t('Helmet', 'Casque', 'Helm'),
    Core: t('Core', 'Torse', 'Torso'),
    Arms: t('Arms', 'Bras', 'Arme'),
    Legs: t('Legs', 'Jambes', 'Beine'),
  };
  const linkFor = (item: Reward) => {
    if (!sameBuild || !item.name || item.name.startsWith('BP_')) return undefined;
    return `/item/${toSlug(lookup(item)?.name ?? item.name)}`;
  };
  const unique = new Set(pools.flatMap((pool) => pool.blueprints.map((blueprint) => blueprint.id))).size;
  const percent = (chance: number) => new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : lang === 'de' ? 'de-DE' : 'en-US', { style: 'percent', maximumFractionDigits: 0 }).format(chance);

  return <section className="operation-blueprints op-section" aria-labelledby="op-rewards-title">
    <div className="op-section-heading">
      <h2 id="op-rewards-title">{t('Blueprints to earn', 'Blueprints à obtenir', 'Erhältliche Blueprints')}</h2>
      {unique > 0 && <span>{unique === 1 ? t('1 possible blueprint', '1 blueprint possible', '1 möglicher Blueprint') : t(`${unique} possible blueprints`, `${unique} blueprints possibles`, `${unique} mögliche Blueprints`)}</span>}
    </div>
    {pools.length === 0 ? <p>{t('No blueprint reward confirmed for this operation.', 'Aucune récompense blueprint confirmée pour cette opération.', 'Für diese Operation ist keine Blueprint-Belohnung bestätigt.')}</p> : <>
      <p>{t('No blueprint is guaranteed: each contract draws from its own list.', 'Aucun blueprint n’est garanti : chaque contrat tire dans sa propre liste.', 'Kein Blueprint ist garantiert: Jeder Auftrag zieht aus seiner eigenen Liste.')}</p>
      {pools.map((pool) => {
        const key = `${pool.poolId}:${pool.chance}`;
        const open = expanded.includes(key);
        const { matrices, rest } = pool;
        return <div key={key} className="op-pool">
          <div className="op-pool-heading">
            <strong title={pool.contracts.length > 2 ? pool.contracts.join(' · ') : undefined}>
              {pool.contracts.slice(0, 2).join(' · ')}
              {pool.contracts.length === 3 && ` ${t('+ 1 more contract', '+ 1 autre contrat', '+ 1 weiterer Auftrag')}`}
              {pool.contracts.length > 3 && ` ${t(`+ ${pool.contracts.length - 2} more contracts`, `+ ${pool.contracts.length - 2} autres contrats`, `+ ${pool.contracts.length - 2} weitere Aufträge`)}`}
            </strong>
            <span>{pool.chance == null
              ? t('List chance: [not established]', 'Chance de la liste : [non établie]', 'Chance der Liste: [nicht ermittelt]')
              : t(`List chance: ${percent(pool.chance)}`, `Chance de la liste : ${percent(pool.chance)}`, `Chance der Liste: ${percent(pool.chance)}`)}</span>
          </div>
          {matrices.map((set) => <div key={set.name} className="op-armour-wrap">
            <table className="op-armour">
              <caption>{set.name}</caption>
              <thead><tr>
                <th scope="col"><span className="if-visually-hidden">{t('Piece', 'Pièce', 'Teil')}</span></th>
                {set.variants.map((variant) => <th key={variant} scope="col">{variant || t('Standard', 'Standard', 'Standard')}</th>)}
              </tr></thead>
              <tbody>{set.pieces.map((piece) => <tr key={piece}>
                <th scope="row">{pieceLabel[piece]}</th>
                {set.variants.map((variant) => {
                  const cell = set.cells.get(`${piece}|${variant}`);
                  if (!cell) return <td key={variant} className="op-armour-none"><span aria-hidden="true">—</span><span className="if-visually-hidden">{t('Not in this list', 'Absent de cette liste', 'Nicht in dieser Liste')}</span></td>;
                  const href = linkFor(cell);
                  const mark = <><i className="pi pi-check" aria-hidden="true" /><span className="if-visually-hidden">{cell.name}</span></>;
                  return <td key={variant}>{href ? <a href={href} title={cell.name}>{mark}</a> : <span title={cell.name}>{mark}</span>}</td>;
                })}
              </tr>)}</tbody>
            </table>
          </div>)}
          {rest.length > 0 && <div className="operation-blueprint-grid">{rest.slice(0, open ? undefined : 6).map((item) => {
            const known = item.name && !item.name.startsWith('BP_');
            const name = known ? item.name! : t('Unidentified blueprint', 'Blueprint non identifié', 'Nicht identifizierter Blueprint');
            const blueprint = lookup(item);
            const media = blueprint?.media;
            const url = media?.image?.imageUrl ?? (media?.primaryVisual?.imageUrl !== media?.manufacturerLogo?.imageUrl ? media?.primaryVisual?.imageUrl : null);
            // Kind under the name: the category, and « variant » when a shorter name of the same kind is in the list.
            const variant = Boolean(blueprint && known && rest.some((other) => other.id !== item.id && other.name && item.name!.startsWith(`${other.name} `)
              && lookup(other)?.category === blueprint.category));
            const kind = blueprint ? `${loc(CATEGORY_LABEL[blueprint.category], lang)}${variant ? ` · ${t('variant', 'variante', 'Variante')}` : ''}` : null;
            const content = <><RewardArtwork url={url} /><span>{name}{kind && <small className="operation-blueprint-kind">{kind}</small>}</span></>;
            const href = linkFor(item);
            return href ? <a className="operation-blueprint" key={item.id} href={href}>{content}</a> : <div className="operation-blueprint" key={item.id}>{content}</div>;
          })}</div>}
          {rest.length > 6 && <AppButton size="sm" variant="ghost" onClick={() => setExpanded(open ? expanded.filter((value) => value !== key) : [...expanded, key])}>
            {open ? t('Show less', 'Réduire', 'Weniger anzeigen') : `${t('Show all blueprints', 'Voir tous les blueprints', 'Alle Blueprints anzeigen')} (${rest.length})`}
          </AppButton>}
        </div>;
      })}
      {!sameBuild && <p className="op-muted">{t('Blueprint links are unavailable for the selected game version.', 'Les liens vers les blueprints sont indisponibles pour la version du jeu sélectionnée.', 'Blueprint-Links sind für die gewählte Spielversion nicht verfügbar.')}</p>}
    </>}
  </section>;
}
