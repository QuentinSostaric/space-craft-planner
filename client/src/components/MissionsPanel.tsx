import { Box, Stack, Typography, alpha, useTheme, motion } from '../ui/system';
import { countLabel, NOUNS } from '../utils/plural';
import { Card, Link } from './ui/primitives';
import { AppProgressBar } from './ui/feedback';
import { AppChip } from './ui/data-display/AppChip';
import { ExpandMoreIcon, FilterListOffOutlinedIcon, TuneIcon, FlagIcon, LeaderboardOutlinedIcon, MilitaryTechOutlinedIcon, PaidOutlinedIcon, ChevronRightIcon, OpenInNewIcon, PlaceOutlinedIcon, PublicOutlinedIcon, TravelExploreOutlinedIcon, VerifiedOutlinedIcon } from '../ui/icons';
import { memo, startTransition, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getMainContentScrollRoot, useInfiniteScroll } from '../hooks/useInfiniteScroll';
import { BlueprintCard } from './BlueprintGrid';
import { AppButton, AppSelect, AppTextField, AppToggleGroup } from './ui/controls';
import { SurfaceState } from './ui/feedback';
import { FilterSheet, PageHeader, PageLayout } from './ui/page';
import { CategoryBadge } from './ui/Badge';
import { DatasetTooOldNotice } from './ui/DatasetTooOldNotice';
import { PageStatCard } from './ui/PageStatCard';
import { Panel } from './ui/Panel';
import { ScaleBadge } from './ui/RarityBadge';
import { StarCitizenLicensedIcon, getLocationIconName } from './ui/StarCitizenLicensedIcon';
import { loc, useI18n } from '../i18n/I18nContext';
import { formatUec } from './fabricator/AcquisitionRoutes';
import { useCraft } from '../store/CraftContext';
import {
  formatProbabilityPercent,
  getStandingBucket,
  getMissionBlueprintDropChance,
  getMissionContractName,
  formatScaleLabel,
  ls,
  STANDING_OPTIONS,
} from '../utils/crafting';
import { missionPathFromSlug, missionSlugFromContract, missionSlugFromPathname, navigateToPath, toSlug } from '../utils/slug';
import { shouldHandleInternalLinkClick } from '../utils/spaLinks';
import { useBreadcrumb } from '../services/breadcrumb';
import { sanitizeExternalHttpsUrl } from '../utils/urlSafety';
import type {
  Blueprint,
  MissionContract,
  MissionEmployerRef,
  MissionSort,
  MissionRequiredStanding,
  MissionPayouts,
  MissionRewardFactionGroup,
  Resource,
  Lang,
  LocalizedString,
  StandingBucket,
} from '../types';
import { FONT_DISPLAY, FONT_MONO, TEXT_LABEL, TEXT_LABEL_LG, TEXT_LABEL_SM} from '../theme';
import { MissionWorkspace } from './missions/MissionWorkspace';


const MISSION_SORT_OPTIONS: { value: MissionSort; label: LocalizedString }[] = [
  { value: 'name-asc', label: ls('Mission name', 'Nom de mission', 'Missionsname') },
  { value: 'employer-asc', label: ls('Employer', 'Employeur', 'Arbeitgeber') },
  { value: 'standing-asc', label: ls('Lowest standing', 'Réputation croissante', 'Niedrigster Ruf') },
  { value: 'standing-desc', label: ls('Highest standing', 'Réputation décroissante', 'Höchster Ruf') },
  { value: 'scale-asc', label: ls('Scale', 'Portée', 'Reichweite') },
  { value: 'location-asc', label: ls('Location', 'Lieu', 'Ort') },
  { value: 'blueprint-count-asc', label: ls('Fewest blueprints', 'Moins de blueprints', 'Wenigste Blueprints') },
  { value: 'blueprint-count-desc', label: ls('Most blueprints', 'Plus de blueprints', 'Meiste Blueprints') },
  { value: 'chance-desc', label: ls('Best chance', 'Meilleure chance', 'Beste Chance') },
];

const RESOURCE_OBJECTIVE_OPTIONS = [
  { value: 'all', label: ls('All missions', 'Toutes les missions', 'Alle Missionen') },
  { value: 'with', label: ls('With resource goals', 'Avec objectifs ressource', 'Mit Ressourcenzielen') },
  { value: 'without', label: ls('Without resource goals', 'Sans objectifs ressource', 'Ohne Ressourcenziele') },
] as const;

interface FlatContract {
  contract: MissionContract;
  group: MissionRewardFactionGroup;
}

function getContractKey(contract: MissionContract): string {
  return [
    contract.contractFile,
    contract.handlerDebugName,
    contract.contractDebugName,
    contract.contractorDisplayName,
  ]
    .filter(Boolean)
    .join('::');
}

function getMissionLocalities(contract: MissionContract): string[] {
  return [...new Set([
    ...contract.availability.localities,
    ...contract.availability.explicitLocations,
  ])];
}

function getPrimaryMissionLocation(contract: MissionContract): string | null {
  return getMissionLocalities(contract)[0] ?? null;
}

function getMissionEmployer(contract: MissionContract, group: MissionRewardFactionGroup): MissionEmployerRef | null {
  return contract.employer ?? group.employer ?? null;
}

function getMissionEmployerAssetUrl(employer: MissionEmployerRef | null | undefined): string | null {
  return employer?.logo?.imageUrl ?? employer?.icon?.imageUrl ?? null;
}

function getMissionEmployerName(contract: MissionContract, group: MissionRewardFactionGroup): string {
  return getMissionEmployer(contract, group)?.displayName ?? group.contractorDisplayName;
}

function getMissionSlug(contract: MissionContract, group: MissionRewardFactionGroup): string {
  return missionSlugFromContract(contract.contractDebugName, group.contractorDisplayName);
}

function getMissionHeroAsset(contract: MissionContract, group: MissionRewardFactionGroup): string | null {
  const employer = getMissionEmployer(contract, group);
  return getMissionEmployerAssetUrl(employer);
}

function getEmployerInitials(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.slice(0, 3).map((w) => w[0]).join('').toUpperCase();
}

type MissionActivityKind = 'combat' | 'recovery' | 'objective';

function getMissionActivityKind(contract: MissionContract): MissionActivityKind {
  if (contract.resourceObjectives.length > 0) {
    return 'objective';
  }

  const haystack = `${contract.contractDebugName ?? ''} ${contract.handlerDebugName ?? ''}`.toLowerCase();
  if (/(eliminate|kill|clear|bounty|assassinate|hunt|hostile|combat)/.test(haystack)) {
    return 'combat';
  }
  if (/(retrieve|recover|search|investigate|survey|locate|blackbox|explore)/.test(haystack)) {
    return 'recovery';
  }

  return 'objective';
}

function MissionActivityIcon({
  kind,
  size = '1.15rem',
}: {
  kind: MissionActivityKind;
  size?: string;
}) {
  switch (kind) {
    case 'combat':
      return <MilitaryTechOutlinedIcon sx={{ fontSize: size }} />;
    case 'recovery':
      return <TravelExploreOutlinedIcon sx={{ fontSize: size }} />;
    case 'objective':
    default:
      return <FlagIcon sx={{ fontSize: size }} />;
  }
}

function dedupeMissionBlueprints(contract: MissionContract, blueprints: Blueprint[]): Blueprint[] {
  const neededIds = new Set(contract.rewardedBlueprints.map((rewarded) => rewarded.id));
  if (neededIds.size === 0) {
    return [];
  }

  // Index only the blueprints this contract actually rewards, rather than
  // materializing a Map of the entire catalog just to resolve a handful of ids.
  const neededById = new Map<string, Blueprint>();
  for (const blueprint of blueprints) {
    if (neededIds.has(blueprint.id)) {
      neededById.set(blueprint.id, blueprint);
      if (neededById.size === neededIds.size) {
        break;
      }
    }
  }

  const seen = new Set<string>();
  const results: Blueprint[] = [];
  for (const rewardedBlueprint of contract.rewardedBlueprints) {
    if (seen.has(rewardedBlueprint.id)) {
      continue;
    }
    seen.add(rewardedBlueprint.id);
    const blueprint = neededById.get(rewardedBlueprint.id);
    if (blueprint) {
      results.push(blueprint);
    }
  }

  return results;
}

function getMissionMaxStanding(contract: MissionContract): number {
  return Math.max(0, ...contract.minimumRequiredStandings.map((standing) => standing.minReputation ?? 0));
}

function getMissionReputationActivity(contract: MissionContract): string | null {
  const primaryScope = contract.reputationScope?.displayName?.trim()
    || contract.reputationScope?.scopeName?.trim();
  if (primaryScope) {
    return primaryScope;
  }

  for (const standing of contract.minimumRequiredStandings) {
    const standingScope = standing.scopeName?.trim() || standing.scopeKey?.trim();
    if (standingScope) {
      return standingScope;
    }
  }

  return null;
}

function getMissionRewardedBlueprintCount(contract: MissionContract): number {
  return new Set(
    contract.rewardedBlueprints
      .map((rewardedBlueprint) => rewardedBlueprint.id)
      .filter(Boolean),
  ).size;
}

function getScaleRank(scale: string): number {
  switch (scale) {
    case 'specific-location':
      return 0;
    case 'regional-sector':
      return 1;
    case 'planetary-cluster':
      return 2;
    case 'system':
      return 3;
    case 'universe':
      return 4;
    default:
      return 5;
  }
}

function MissionFact({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
}) {
  return (
    <Stack direction="row" spacing={1.25} alignItems="flex-start">
      <Box sx={{ color: 'secondary.main', mt: '2px', lineHeight: 0 }}>
        {icon}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography
          variant="caption"
          sx={{
            color: 'text.secondary',
            display: 'block',
          }}
        >
          {label}
        </Typography>
        <Box sx={{ color: 'text.primary' }}>
          {typeof value === 'string' ? (
            <Typography variant="body2">{value}</Typography>
          ) : (
            value
          )}
        </Box>
      </Box>
    </Stack>
  );
}

/**
 * Payout facts for one contract.
 *
 * Contract generator missions carry no aUEC: the game computes the payout server-side from
 * the difficulty tiers. So this shows an amount only when the contract declares one, the
 * difficulty band otherwise, and — separately labelled — the employer's declared range,
 * which comes from that employer's other missions and is never this contract's pay.
 */
function MissionPayoutFact({
  contract,
  group,
  bare = false,
}: {
  contract: MissionContract;
  group: MissionRewardFactionGroup;
  /** Render the value only, for a definition list that carries its own label. */
  bare?: boolean;
}) {
  const { t, lang } = useI18n();
  const explicitReward = contract.payout?.rewardUec ?? null;
  const difficulty = contract.difficulty ?? null;
  const employerRange = group.payoutRange ?? null;

  if (explicitReward === null && !difficulty && !employerRange) {
    return bare ? <Typography variant="body2" sx={{ color: 'text.secondary' }}>{t('Calculated in game', 'Calculé en jeu', 'Im Spiel berechnet')}</Typography> : null;
  }

  const value = (
        <Stack spacing={0.5}>
          {explicitReward !== null && explicitReward > 0 ? (
            <Typography variant="body2" sx={{ fontWeight: 700 }}>{formatUec(explicitReward)}</Typography>
          ) : (
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {t('Calculated in game from difficulty', 'Calculé en jeu selon la difficulté', 'Im Spiel nach Schwierigkeit berechnet')}
            </Typography>
          )}
          {difficulty && (
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {t('Difficulty', 'Difficulté', 'Schwierigkeit')}{t(': ', '\u00a0: ', ': ')}{difficultyText(difficulty.label, lang)}
              {' '}({difficulty.weightedRank}/{difficulty.maxRank})
            </Typography>
          )}
          {employerRange && (
            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
              {t('This employer pays', 'Cet employeur paie', 'Dieser Auftraggeber zahlt')} {formatUec(employerRange.minRewardUec)}
              {' – '}{formatUec(employerRange.maxRewardUec)}
              {' '}({t('across', 'sur', 'über')} {employerRange.missionCount} {t('missions', 'missions', 'Missionen')})
            </Typography>
          )}
        </Stack>
  );
  if (bare) return value;
  return (
    <MissionFact
      icon={<PaidOutlinedIcon fontSize="small" />}
      label={t('Payout', 'Paiement', 'Auszahlung')}
      value={value}
    />
  );
}

const PAYOUT_PAGE_SIZE = 25;

/**
 * The mission broker missions that declare a real aUEC reward.
 *
 * These are a different set from the contracts listed below on this page: contract
 * generator missions reward blueprints but never declare an amount, while these declare an
 * amount but never reward blueprints. Keeping them in their own section avoids implying
 * that either number applies to the other.
 */
function MissionPayoutsSection({ payouts }: { payouts: MissionPayouts | null }) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const [category, setCategory] = useState<string | null>(null);

  const matching = useMemo(
    () =>
      category
        ? payouts?.missions.filter((mission) => mission.category === category) ?? []
        : payouts?.missions ?? [],
    [payouts, category],
  );
  const visible = expanded ? matching : matching.slice(0, PAYOUT_PAGE_SIZE);

  if (!payouts || payouts.missionCount === 0) {
    return null;
  }

  return (
    <Panel
      component="section"
      title={t('Mission payouts', 'Paiements de mission', 'Missionsauszahlungen')}
      titleComponent="h2"
      variant="raised"
    >
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        {t(
          'Missions that declare a reward in the game files. Contracts rewarding blueprints compute their payout in game and are listed separately below.',
          'Missions déclarant une récompense dans les fichiers du jeu. Les contrats récompensant des blueprints calculent leur paiement en jeu et sont listés séparément ci-dessous.',
        )}
      </Typography>

      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 1.5, mt: 1.5 }}>
        <PageStatCard label={t('Missions', 'Missions')} value={String(payouts.missionCount)} domain="blue" />
        <PageStatCard label={t('Median', 'Médiane', 'Median')} value={formatUec(payouts.medianRewardUec)} domain="magenta" />
        <PageStatCard label={t('Highest', 'Maximum', 'Höchstwert')} value={formatUec(payouts.maxRewardUec)} />
      </Box>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mt: 1.5 }}>
        <AppChip
          label={t('All', 'Toutes')}
          size="sm"
          color={category === null ? 'primary' : undefined}
          variant={category === null ? 'filled' : 'outlined'}
          onClick={() => setCategory(null)}
        />
        {payouts.categories.map((name) => (
          <AppChip
            key={name}
            label={name}
            size="sm"
            color={category === name ? 'primary' : undefined}
            variant={category === name ? 'filled' : 'outlined'}
            onClick={() => setCategory(name)}
          />
        ))}
      </Box>

      <Stack spacing={0} sx={{ mt: 1.5 }}>
        {visible.map((mission) => (
          <Box
            key={mission.id}
            sx={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              gap: 1.5,
              py: 0.75,
              borderBottom: (theme) => `1px solid ${theme.palette.divider}`,
            }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {mission.title}
                {mission.titleIsTemplated && (
                  <Box component="span" sx={{ color: 'text.disabled' }} title={t(
                    'The game fills this title in at runtime.',
                    'Le jeu complète ce titre au runtime.',
                  )}> *</Box>
                )}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {[mission.giver, mission.lawful ? t('Lawful', 'Légale') : t('Unlawful', 'Illégale')]
                  .filter(Boolean)
                  .join(' · ')}
                {mission.buyInUec > 0 && ` · ${t('Buy-in', 'Mise', 'Einsatz')} ${formatUec(mission.buyInUec)}`}
              </Typography>
            </Box>
            <Typography variant="body2" sx={{ fontFamily: FONT_MONO, fontWeight: 700, whiteSpace: 'nowrap' }}>
              {formatUec(mission.rewardUec)}
              {mission.maxRewardUec != null && ` – ${formatUec(mission.maxRewardUec)}`}
              {mission.plusBonuses && '+'}
            </Typography>
          </Box>
        ))}
      </Stack>

      {matching.length > visible.length && (
        <AppButton variant="secondary" size="sm" onClick={() => setExpanded(true)} sx={{ mt: 1.5 }}>
          {t('Show all', 'Tout afficher', 'Alle anzeigen')} ({matching.length})
        </AppButton>
      )}
    </Panel>
  );
}

function MissionsFilterBar({
  locations,
  employers,
  rewardBlueprints,
  selectedLocation: locationFilter,
  selectedLegality: legalityFilter,
  selectedEmployer: employerFilter,
  selectedStandingBucket: standingBucketFilter,
  selectedRewardBlueprint: rewardBlueprintFilter,
  selectedResourceObjectiveMode: resourceObjectiveMode,
  selectedSort: sortBy,
  search,
  onLocationChange,
  onLegalityChange,
  onEmployerChange,
  onStandingBucketChange,
  onRewardBlueprintChange,
  onResourceObjectiveModeChange,
  onSortChange,
  onSearchChange,
}: {
  locations: string[];
  employers: string[];
  rewardBlueprints: string[];
  selectedLocation: string | null;
  selectedLegality: string;
  selectedEmployer: string | null;
  selectedStandingBucket: StandingBucket;
  selectedRewardBlueprint: string | null;
  selectedResourceObjectiveMode: 'all' | 'with' | 'without';
  selectedSort: MissionSort;
  search: string;
  onLocationChange: (v: string | null) => void;
  onLegalityChange: (v: string) => void;
  onEmployerChange: (v: string | null) => void;
  onStandingBucketChange: (v: StandingBucket) => void;
  onRewardBlueprintChange: (v: string | null) => void;
  onResourceObjectiveModeChange: (v: 'all' | 'with' | 'without') => void;
  onSortChange: (v: MissionSort) => void;
  onSearchChange: (v: string) => void;
}) {
  const { t, lang } = useI18n();
  const [sheetOpen, setSheetOpen] = useState(false);
  const stringOptions = (options: string[]) => options.map((value) => ({ label: value, value }));
  const chips = [
    employerFilter && { key: 'employer', label: `${t('Employer', 'Employeur', 'Auftraggeber')} : ${employerFilter}`, clear: () => onEmployerChange(null) },
    locationFilter && { key: 'location', label: `${t('Location', 'Lieu', 'Ort')} : ${locationFilter}`, clear: () => onLocationChange(null) },
    rewardBlueprintFilter && { key: 'blueprint', label: `${t('Blueprint', 'Blueprint', 'Blueprint')} : ${rewardBlueprintFilter}`, clear: () => onRewardBlueprintChange(null) },
    standingBucketFilter !== 'all' && { key: 'standing', label: `${t('Reputation', 'Réputation', 'Ruf')} : ${loc(STANDING_OPTIONS.find((option) => option.value === standingBucketFilter)?.label ?? STANDING_OPTIONS[0].label, lang)}`, clear: () => onStandingBucketChange('all') },
    resourceObjectiveMode !== 'all' && { key: 'objective', label: loc(RESOURCE_OBJECTIVE_OPTIONS.find((option) => option.value === resourceObjectiveMode)?.label ?? RESOURCE_OBJECTIVE_OPTIONS[0].label, lang), clear: () => onResourceObjectiveModeChange('all') },
  ].filter((chip): chip is { key: string; label: string; clear: () => void } => Boolean(chip));
  const clearSheet = () => { for (const chip of chips) chip.clear(); };

  return (
    <Box component="section" aria-label={t('Mission filters', 'Filtres des missions', 'Missionsfilter')} sx={{ display: 'grid', gap: 1 }}>
      <div className="bp-toolbar">
        <AppTextField
          type="search"
          placeholder={t('Contract, employer, location, blueprint…', 'Contrat, employeur, lieu, blueprint…', 'Auftrag, Auftraggeber, Ort, Blueprint…')}
          value={search}
          onValueChange={onSearchChange}
          ariaLabel={t('Search missions', 'Rechercher des missions', 'Missionen durchsuchen')}
          fieldSx={{ flex: '1 1 280px', minWidth: 0 }}
          sx={{ minHeight: 38 }}
        />
        <AppToggleGroup
          value={legalityFilter}
          options={[
            { value: 'all', label: t('All', 'Tous', 'Alle') },
            { value: 'lawful', label: t('Lawful', 'Légal', 'Legal') },
            { value: 'unlawful', label: t('Unlawful', 'Illégal', 'Illegal') },
          ]}
          onValueChange={onLegalityChange}
          ariaLabel={t('Legality filter', 'Filtre de légalité', 'Legalitätsfilter')}
          partSx={{ button: { minHeight: 38, px: 1.5, fontSize: '0.8125rem' } }}
        />
        <AppButton
          variant="secondary"
          ariaPressed={sheetOpen}
          ariaLabel={chips.length
            ? t(`Filters, ${chips.length} active`, `Filtres, ${chips.length} actif${chips.length > 1 ? 's' : ''}`, `Filter, ${chips.length} aktiv`)
            : t('Filters', 'Filtres', 'Filter')}
          startIcon={<TuneIcon sx={{ fontSize: 16 }} />}
          onClick={() => setSheetOpen(true)}
          sx={{ minHeight: 38, flexShrink: 0, borderColor: chips.length ? 'primary.main' : undefined }}
        >
          {t('Filters', 'Filtres', 'Filter')}
          {chips.length > 0 && <span className="bp-filter-count" aria-hidden="true">{chips.length}</span>}
        </AppButton>
      </div>
      {chips.length > 0 && (
        <div className="bp-active-filters" role="group" aria-label={t('Active filters', 'Filtres actifs', 'Aktive Filter')}>
          {chips.map((chip) => (
            <AppChip key={chip.key} label={chip.label} size="sm" tone="primary" onRemove={chip.clear}
              removeLabel={t(`Remove filter ${chip.label}`, `Retirer le filtre ${chip.label}`, `Filter ${chip.label} entfernen`)} />
          ))}
          <AppButton variant="ghost" size="sm" startIcon={<FilterListOffOutlinedIcon sx={{ fontSize: 14 }} />} onClick={clearSheet}
            ariaLabel={t('Reset mission filters', 'Réinitialiser les filtres de mission', 'Missionsfilter zurücksetzen')}>
            {t('Clear all', 'Tout effacer', 'Alle löschen')}
          </AppButton>
        </div>
      )}
      <FilterSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={t('Mission filters', 'Filtres des missions', 'Missionsfilter')}
        closeLabel={t('Close mission filters', 'Fermer les filtres de mission', 'Missionsfilter schließen')}
        clearLabel={t('Clear all', 'Tout effacer', 'Alle löschen')}
        showLabel={t('Show missions', 'Afficher les missions', 'Missionen anzeigen')}
        canClear={chips.length > 0}
        onClear={clearSheet}
        groups={[
          {
            key: 'order',
            title: t('Order', 'Ordre', 'Reihenfolge'),
            children: (
              <AppSelect
                label={t('Sort by', 'Trier par', 'Sortieren nach')}
                value={sortBy}
                options={MISSION_SORT_OPTIONS.map((option) => ({ value: option.value, label: loc(option.label, lang) }))}
                onValueChange={(value) => { if (value) onSortChange(value); }}
                ariaLabel={t('Sort missions', 'Trier les missions', 'Missionen sortieren')}
              />
            ),
          },
          {
            key: 'contract',
            title: t('Contract', 'Contrat', 'Auftrag'),
            children: (
              <>
                <AppSelect label={t('Employer', 'Employeur', 'Auftraggeber')} value={employerFilter} options={stringOptions(employers)} onValueChange={onEmployerChange}
                  placeholder={t('Any employer', 'Tous les employeurs', 'Alle Auftraggeber')} ariaLabel={t('Filter by employer', 'Filtrer par employeur', 'Nach Auftraggeber filtern')} clearable filterable />
                <AppSelect label={t('Location', 'Lieu', 'Ort')} value={locationFilter} options={stringOptions(locations)} onValueChange={onLocationChange}
                  placeholder={t('Any location', 'Tous les lieux', 'Alle Orte')} ariaLabel={t('Filter by location', 'Filtrer par lieu', 'Nach Ort filtern')} clearable filterable />
                <AppSelect label={t('Required reputation', 'Réputation requise', 'Benötigter Ruf')} value={standingBucketFilter} options={STANDING_OPTIONS.map((option) => ({ value: option.value, label: loc(option.label, lang) }))}
                  onValueChange={(value) => { if (value) onStandingBucketChange(value); }} ariaLabel={t('Standing requirement', 'Réputation requise', 'Benötigter Ruf')} />
                <AppSelect label={t('Resource objective', 'Objectif de ressource', 'Ressourcenziel')} value={resourceObjectiveMode} options={RESOURCE_OBJECTIVE_OPTIONS.map((option) => ({ value: option.value, label: loc(option.label, lang) }))}
                  onValueChange={(value) => { if (value) onResourceObjectiveModeChange(value); }} ariaLabel={t('Resource objective filter', 'Filtre d’objectif de ressource', 'Filter für Ressourcenziele')} />
              </>
            ),
          },
          {
            key: 'rewards',
            title: t('Rewards', 'Récompenses', 'Belohnungen'),
            children: (
              <AppSelect label={t('Reward blueprint', 'Blueprint en récompense', 'Belohnungs-Blueprint')} value={rewardBlueprintFilter} options={stringOptions(rewardBlueprints)} onValueChange={onRewardBlueprintChange}
                placeholder={t('Any blueprint', 'Tous les blueprints', 'Alle Blueprints')} ariaLabel={t('Filter by reward blueprint', 'Filtrer par blueprint récompense', 'Nach Belohnungs-Blueprint filtern')} clearable filterable />
            ),
          },
        ]}
      />
    </Box>
  );
}

type ContractRowEntry = { contract: MissionContract; group: MissionRewardFactionGroup };

/** Difficulty tiers with their accents and German names; the dataset ships English and unaccented French. */
const DIFFICULTY_LABELS: Record<string, LocalizedString> = {
  'Very easy': ls('Very easy', 'Très facile', 'Sehr leicht'),
  Easy: ls('Easy', 'Facile', 'Leicht'),
  Medium: ls('Medium', 'Moyenne', 'Mittel'),
  Hard: ls('Hard', 'Difficile', 'Schwer'),
  'Very hard': ls('Very hard', 'Très difficile', 'Sehr schwer'),
};

function difficultyText(label: LocalizedString, lang: Lang): string {
  return loc(DIFFICULTY_LABELS[label.en] ?? label, lang);
}

function getMissionStandingName(contract: MissionContract): string | null {
  let best: MissionRequiredStanding | null = null;
  for (const standing of contract.minimumRequiredStandings) {
    if (!best || (standing.minReputation ?? 0) > (best.minReputation ?? 0)) best = standing;
  }
  return best && (best.minReputation ?? 0) > 0 ? best.standingName : null;
}

/** Sortable contract table, grouped by employer; each group folds. */
function ContractTable({ rows, sortBy, onSortChange, onOpen }: {
  rows: ContractRowEntry[];
  sortBy: MissionSort;
  onSortChange: (sort: MissionSort) => void;
  onOpen: (contract: MissionContract, group: MissionRewardFactionGroup) => void;
}) {
  const { t, lang } = useI18n();
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const groups = useMemo(() => {
    const byEmployer = new Map<string, { name: string; lawful: boolean; rows: ContractRowEntry[] }>();
    for (const row of rows) {
      const name = getMissionEmployerName(row.contract, row.group);
      const entry = byEmployer.get(name) ?? { name, lawful: (row.group.faction?.factionType?.toLowerCase() ?? '') !== 'unlawful', rows: [] };
      entry.rows.push(row);
      byEmployer.set(name, entry);
    }
    return [...byEmployer.values()];
  }, [rows]);
  const columns: Array<{ key: string; label: string; sorts: MissionSort[]; className?: string }> = [
    { key: 'contract', label: t('Contract', 'Contrat', 'Auftrag'), sorts: ['name-asc'] },
    { key: 'location', label: t('Location', 'Lieu', 'Ort'), sorts: ['location-asc'], className: 'contract-col-location' },
    { key: 'reputation', label: t('Reputation', 'Réputation', 'Ruf'), sorts: ['standing-asc', 'standing-desc'], className: 'contract-col-reputation' },
    { key: 'blueprints', label: 'Blueprints', sorts: ['blueprint-count-desc', 'blueprint-count-asc'], className: 'contract-col-blueprints' },
    { key: 'chance', label: t('Chance', 'Chance', 'Chance'), sorts: ['chance-desc'], className: 'contract-col-chance' },
  ];
  const toggleGroup = (name: string) => setCollapsed((previous) => {
    const next = new Set(previous);
    if (next.has(name)) next.delete(name); else next.add(name);
    return next;
  });

  return (
    <table className="contract-table" aria-label={t('Contract list', 'Liste des contrats', 'Auftragsliste')}>
      <thead>
        <tr>
          {columns.map((column) => {
            const active = column.sorts.indexOf(sortBy);
            const ariaSort = active < 0 ? 'none' : sortBy.endsWith('desc') ? 'descending' : 'ascending';
            return (
              <th key={column.key} scope="col" aria-sort={ariaSort} className={column.className}>
                <button type="button" onClick={() => onSortChange(column.sorts[active < 0 ? 0 : (active + 1) % column.sorts.length])}>
                  {column.label}
                  {active >= 0 && <ExpandMoreIcon aria-hidden="true" className="contract-sort-mark" data-dir={sortBy.endsWith('desc') ? 'desc' : 'asc'} sx={{ fontSize: 14 }} />}
                </button>
              </th>
            );
          })}
        </tr>
      </thead>
      {groups.map((group) => {
        const open = !collapsed.has(group.name);
        return (
          <tbody key={group.name} className="contract-group" data-open={open}>
            <tr className="contract-group-head">
              <th scope="rowgroup" colSpan={5}>
                <button type="button" aria-expanded={open} onClick={() => toggleGroup(group.name)}>
                  <ChevronRightIcon aria-hidden="true" className="contract-group-chevron" sx={{ fontSize: 16 }} />
                  <span className="contract-group-mark" aria-hidden="true">{getEmployerInitials(group.name)}</span>
                  <strong>{group.name}</strong>
                  <span className="contract-legality" data-lawful={group.lawful}>{group.lawful ? t('Lawful', 'Légal', 'Legal') : t('Unlawful', 'Illégal', 'Illegal')}</span>
                  <span className="contract-group-count">{group.rows.length === 1 ? t('1 contract', '1 contrat', '1 Auftrag') : t(`${group.rows.length} contracts`, `${group.rows.length} contrats`, `${group.rows.length} Aufträge`)}</span>
                </button>
              </th>
            </tr>
            {open && group.rows.map(({ contract, group: faction }) => {
              const name = getMissionContractName(contract) ?? t('Unnamed contract', 'Contrat sans nom', 'Unbenannter Auftrag');
              const href = missionPathFromSlug(getMissionSlug(contract, faction));
              const chance = getMissionBlueprintDropChance(contract);
              const count = getMissionRewardedBlueprintCount(contract);
              const scale = contract.availability.derivedScale;
              const subline = [scale ? formatScaleLabel(scale, lang) : null, contract.difficulty ? difficultyText(contract.difficulty.label, lang) : null].filter(Boolean).join(' · ');
              return (
                <tr key={getContractKey(contract)} className="contract-row">
                  <td>
                    <a href={href} onClick={(event) => {
                      if (!shouldHandleInternalLinkClick(event)) return;
                      event.preventDefault();
                      onOpen(contract, faction);
                    }} aria-label={`${t('Open mission dossier', 'Ouvrir le dossier mission', 'Missionsakte öffnen')}: ${name}`}>{name}</a>
                    {subline && <small>{subline}</small>}
                  </td>
                  <td className="contract-col-location">{getPrimaryMissionLocation(contract) ?? '—'}</td>
                  <td className="contract-col-reputation">{getMissionStandingName(contract) ?? t('None', 'Aucune', 'Keiner')}</td>
                  <td className="contract-col-blueprints">{count === 1 ? '1 blueprint' : `${count} blueprints`}</td>
                  <td className="contract-col-chance">
                    {chance > 0 ? (
                      <span className="contract-chance">
                        <span className="contract-chance-bar" aria-hidden="true"><span style={{ width: `${Math.round(chance * 100)}%` }} /></span>
                        {formatProbabilityPercent(chance)}
                      </span>
                    ) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        );
      })}
    </table>
  );
}

const ContractCard = memo(function ContractCard({
  contract,
  group,
  onBlueprintClick,
  onOpen,
}: {
  contract: MissionContract;
  group: MissionRewardFactionGroup;
  onBlueprintClick: (blueprintId: string) => void;
  onOpen: (contract: MissionContract, group: MissionRewardFactionGroup) => void;
}) {
  const { lang, t } = useI18n();
  const theme = useTheme();
  const href = missionPathFromSlug(getMissionSlug(contract, group));
  const factionType = group.faction?.factionType?.toLowerCase() ?? '';
  const isUnlawful = factionType === 'unlawful';
  const blueprintDropChance = getMissionBlueprintDropChance(contract);
  const blueprintCount = getMissionRewardedBlueprintCount(contract);
  const primaryLocation = getPrimaryMissionLocation(contract);
  const locationIconName = primaryLocation ? getLocationIconName(primaryLocation) : null;
  const activityKind = getMissionActivityKind(contract);
  const employerName = getMissionEmployerName(contract, group);
  const employerLogoUrl = getMissionHeroAsset(contract, group);
  const initials = getEmployerInitials(employerName);
  const factionColor = isUnlawful ? theme.palette.warning.main : theme.palette.primary.main;
  const maxStanding = getMissionMaxStanding(contract);
  const topStanding = contract.minimumRequiredStandings.length > 0
    ? [...contract.minimumRequiredStandings].sort((a, b) => (b.minReputation ?? 0) - (a.minReputation ?? 0))[0]
    : null;
  const standingLabel = maxStanding > 0 && topStanding
    ? (topStanding.standingName?.trim() || topStanding.scopeName?.trim() || null)
    : null;

  return (
    <Card
      role="listitem"
      aria-label={getMissionContractName(contract)}
      sx={{
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        borderColor: 'ui.border',
        bgcolor: 'ui.surface',
        overflow: 'hidden',
        transition: motion(['border-color', 'box-shadow', 'transform']),
        '&:hover': {
          borderColor: alpha(theme.palette.primary.main, 0.55),
          boxShadow: `0 8px 24px ${alpha(theme.palette.common.black, 0.28)}`,
          transform: 'translateY(-1px)',
        },
      }}
    >
      {/* Clickable overlay */}
      <Box
        component="a"
        href={href}
        aria-label={t('Open mission dossier', 'Ouvrir le dossier mission')}
        onClick={(event) => {
          if (!shouldHandleInternalLinkClick(event)) return;
          event.preventDefault();
          onOpen(contract, group);
        }}
        sx={{
          position: 'absolute',
          inset: 0,
          zIndex: 1,
          cursor: 'pointer',
          '&:focus-visible': {
            outline: `2px solid ${theme.palette.primary.main}`,
            outlineOffset: -2,
          },
        }}
      />

      {/* Colored top stripe */}
      <Box sx={{ height: 3, bgcolor: isUnlawful ? 'warning.main' : 'primary.main', opacity: 0.85, flexShrink: 0 }} />

      {/* Card head */}
      <Box sx={{ p: '16px 20px 12px', display: 'flex', flexDirection: 'column', gap: 0.75 }}>
        {/* Eyebrow row: faction glyph + name + legal badge */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, justifyContent: 'space-between' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
            {/* Employer logo or initials fallback */}
            {employerLogoUrl ? (
              <Box
                component="img"
                src={employerLogoUrl}
                alt={employerName}
                sx={{
                  width: 36,
                  height: 36,
                  objectFit: 'contain',
                  borderRadius: 'var(--sc-radius-control)',
                  flexShrink: 0,
                  filter: `drop-shadow(0 2px 6px ${alpha(theme.palette.common.black, 0.5)})`,
                }}
              />
            ) : (
              <Box
                sx={{
                  width: 36,
                  height: 36,
                  borderRadius: 1,
                  bgcolor: alpha(factionColor, 0.14),
                  color: factionColor,
                  border: `1px solid ${alpha(factionColor, 0.42)}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontFamily: FONT_DISPLAY,
                  fontWeight: 700,
                  fontSize: 12,
                  flexShrink: 0,
                  userSelect: 'none',
                }}
              >
                {initials}
              </Box>
            )}
            <Typography
              noWrap
              sx={{
                fontFamily: FONT_DISPLAY,
                fontWeight: 600,
                fontSize: TEXT_LABEL_LG,
                color: 'text.secondary',
                minWidth: 0,
              }}
            >
              {employerName}
            </Typography>
          </Box>
          {/* Legal badge */}
          <Box
            sx={{
              display: 'inline-flex',
              alignItems: 'center',
              px: 0.875,
              py: 0.25,
              borderRadius: 'var(--sc-radius-control)',
              bgcolor: isUnlawful ? alpha(theme.palette.warning.main, 0.12) : alpha(theme.palette.primary.main, 0.1),
              color: isUnlawful ? 'warning.main' : 'primary.main',
              fontFamily: FONT_MONO,
              fontSize: TEXT_LABEL_SM,
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              flexShrink: 0,
            }}
          >
            {isUnlawful ? t('Unlawful', 'Illégal') : t('Lawful', 'Légal')}
          </Box>
        </Box>

        {/* Mission title */}
        <Typography
          component="h3"
          sx={{
            fontFamily: FONT_DISPLAY,
            fontWeight: 700,
            fontSize: '1rem',
            lineHeight: 1.25,
            color: 'text.primary',
            overflow: 'hidden',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
          }}
        >
          {getMissionContractName(contract)}
        </Typography>

        {/* Location row */}
        {primaryLocation && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.625, color: 'text.secondary' }}>
            {locationIconName ? (
              <StarCitizenLicensedIcon name={locationIconName} size={14} dimmed />
            ) : (
              <PlaceOutlinedIcon sx={{ fontSize: 14 }} />
            )}
            <Typography noWrap sx={{ fontSize: TEXT_LABEL_LG, color: 'text.secondary' }}>
              {primaryLocation}
              {contract.availability.derivedScale && (
                <Box component="span" sx={{ ml: 0.75, color: 'text.disabled', fontSize: TEXT_LABEL }}>
                  · {formatScaleLabel(contract.availability.derivedScale, lang)}
                </Box>
              )}
            </Typography>
          </Box>
        )}
      </Box>

      {/* Facts grid */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 1fr)',
          borderTop: '1px solid',
          borderColor: 'ui.border',
          bgcolor: 'background.paper',
        }}
      >
        {/* The blueprint count is stated once, in the reward section below. */}
        {[
          {
            label: t('Scale', 'Portée', 'Umfang'),
            value: contract.availability.derivedScale
              ? formatScaleLabel(contract.availability.derivedScale, lang)
              : '—',
          },
          {
            label: t('Standing', 'Réputation', 'Ruf'),
            value: standingLabel ?? (maxStanding > 0 ? String(maxStanding) : t('None', 'Aucune', 'Keiner')),
          },
        ].map((fact, i) => (
          <Box
            key={i}
            sx={{
              p: '8px 12px',
              display: 'flex',
              flexDirection: 'column',
              gap: 0.25,
              borderRight: i < 1 ? '1px solid' : 'none',
              borderColor: 'ui.border',
            }}
          >
            <Typography
              sx={{
                fontFamily: FONT_MONO,
                fontSize: TEXT_LABEL_SM,
                color: 'text.secondary',
              }}
            >
              {fact.label}
            </Typography>
            <Typography
              noWrap
              sx={{
                fontFamily: FONT_DISPLAY,
                fontWeight: 700,
                fontSize: TEXT_LABEL_LG,
                color: 'text.primary',
              }}
            >
              {fact.value}
            </Typography>
          </Box>
        ))}
      </Box>

      {/* Blueprint pool section */}
      {contract.rewardedBlueprints.length > 0 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', borderTop: '1px solid', borderColor: 'ui.border', flex: 1, minHeight: 0 }}>
          {/* Pool header */}
          <Box sx={{ px: 2, py: 1.25, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
            <Typography sx={{ fontFamily: FONT_MONO, fontSize: TEXT_LABEL_SM, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              {blueprintCount === 1
                ? t('Possible reward · 1 blueprint', 'Récompense possible · 1 blueprint', 'Mögliche Belohnung · 1 Blueprint')
                : t(`Possible rewards · ${blueprintCount} blueprints`, `Récompenses possibles · ${blueprintCount} blueprints`, `Mögliche Belohnungen · ${blueprintCount} Blueprints`)}
            </Typography>
            {blueprintDropChance > 0 && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexShrink: 0 }}>
                <Box
                  sx={{
                    width: 64,
                    height: 4,
                    borderRadius: 99,
                    bgcolor: alpha(theme.palette.primary.main, 0.18),
                    overflow: 'hidden',
                  }}
                >
                  <Box
                    sx={{
                      height: '100%',
                      width: `${Math.min(blueprintDropChance * 100, 100)}%`,
                      bgcolor: 'primary.main',
                      borderRadius: 99,
                    }}
                  />
                </Box>
                <Typography sx={{ fontFamily: FONT_MONO, fontSize: TEXT_LABEL_SM, color: 'primary.main', fontWeight: 600 }}>
                  {formatProbabilityPercent(blueprintDropChance)}
                </Typography>
              </Box>
            )}
          </Box>

          {/* Pool list */}
          <Box
            onClick={(event) => event.stopPropagation()}
            sx={{
              position: 'relative',
              zIndex: 2,
              overflowY: 'auto',
              maxHeight: 264,
              scrollbarWidth: 'thin',
              scrollbarColor: `${alpha(theme.palette.primary.main, 0.28)} transparent`,
              '&::-webkit-scrollbar': { width: 4 },
              '&::-webkit-scrollbar-thumb': { bgcolor: alpha(theme.palette.primary.main, 0.28), borderRadius: 99 },
            }}
          >
            {contract.rewardedBlueprints.map((blueprint, index) => {
              const rarityColor = alpha(theme.palette.primary.main, 0.7);
              const bpChance = blueprintDropChance > 0 && blueprintCount > 0
                ? blueprintDropChance / blueprintCount
                : null;

              return (
                <Box
                  key={`${blueprint.id}-${index}`}
                  component="a"
                  href={`/item/${toSlug(blueprint.name)}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (!shouldHandleInternalLinkClick(event)) return;
                    event.preventDefault();
                    onBlueprintClick(blueprint.id);
                  }}
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: '3px 20px 1fr auto auto 20px',
                    alignItems: 'center',
                    gap: 0.75,
                    px: 1,
                    py: 0.875,
                    textDecoration: 'none',
                    color: 'text.primary',
                    borderBottom: '1px solid',
                    borderColor: alpha(theme.palette.divider, 0.5),
                    '&:last-child': { borderBottom: 'none' },
                    '&:hover': {
                      bgcolor: alpha(theme.palette.primary.main, 0.06),
                    },
                  }}
                >
                  {/* Rarity stripe */}
                  <Box sx={{ width: 3, height: 28, borderRadius: 99, bgcolor: rarityColor, flexShrink: 0 }} />
                  {/* Category icon */}
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'text.disabled' }}>
                    {blueprint.category ? (
                      <CategoryBadge category={blueprint.category} iconOnly />
                    ) : (
                      <MissionActivityIcon kind={activityKind} size="1rem" />
                    )}
                  </Box>
                  {/* Name */}
                  <Typography
                    noWrap
                    sx={{
                      fontSize: TEXT_LABEL_LG,
                      fontWeight: 500,
                      color: 'text.primary',
                      minWidth: 0,
                    }}
                  >
                    {blueprint.name}
                  </Typography>
                  {/* Manufacturer */}
                  {blueprint.manufacturer && (
                    <Typography
                      noWrap
                      sx={{
                        fontFamily: FONT_MONO,
                        fontSize: TEXT_LABEL_SM,
                        color: 'text.disabled',
                        flexShrink: 0,
                        maxWidth: 64,
                      }}
                    >
                      {blueprint.manufacturer}
                    </Typography>
                  )}
                  {/* Chance */}
                  {bpChance !== null && (
                    <Typography
                      sx={{
                        fontFamily: FONT_MONO,
                        fontSize: TEXT_LABEL_SM,
                        color: 'primary.main',
                        fontWeight: 600,
                        flexShrink: 0,
                        textAlign: 'right',
                      }}
                    >
                      {formatProbabilityPercent(bpChance)}
                    </Typography>
                  )}
                  {/* Chevron */}
                  <ChevronRightIcon sx={{ fontSize: 16, color: 'text.disabled', flexShrink: 0 }} />
                </Box>
              );
            })}
          </Box>
        </Box>
      )}
    </Card>
  );
});

function MissionDetail({
  selection,
  blueprints,
  favoriteIds,
  inventoryIds,
  resources,
  onBlueprintOpen,
  onToggleFavorite,
  onToggleInventory,
}: {
  selection: FlatContract;
  blueprints: Blueprint[];
  favoriteIds: string[];
  inventoryIds: string[];
  resources: Resource[];
  onBlueprintOpen: (blueprintId: string) => void;
  onToggleFavorite: (blueprintId: string) => void;
  onToggleInventory: (blueprintId: string) => void;
}) {
  const { t, lang } = useI18n();
  const { contract, group } = selection;
  const employer = getMissionEmployer(contract, group);
  const employerAssetUrl = getMissionEmployerAssetUrl(employer);
  const employerSourceUrl = sanitizeExternalHttpsUrl(employer?.sourcePageUrl);
  const localities = getMissionLocalities(contract);
  const missionBlueprints = useMemo(() => dedupeMissionBlueprints(contract, blueprints), [contract, blueprints]);
  const blueprintDropChance = getMissionBlueprintDropChance(contract);

  const employerName = employer?.displayName ?? group.contractorDisplayName ?? t('Unknown employer', 'Employeur inconnu', 'Unbekannter Auftraggeber');
  const factionType = contract.faction?.factionType?.toLowerCase() ?? group.faction?.factionType?.toLowerCase() ?? '';
  const lawful = factionType !== 'unlawful';
  const contractName = getMissionContractName(contract) ?? t('Unnamed contract', 'Contrat sans nom', 'Unbenannter Auftrag');
  useBreadcrumb([
    { label: t('Reputation', 'Réputation', 'Ruf'), href: '/missions' },
    { label: t('All contracts', 'Tous les contrats', 'Alle Aufträge'), href: '/missions?view=contracts' },
    { label: contractName },
  ]);
  const reputationTracks = group.reputationScopes
    .filter((scope, index, all) => scope.standings && scope.standings.length > 0
      && all.findIndex((candidate) => (candidate.displayName ?? candidate.scopeName) === (scope.displayName ?? scope.scopeName)) === index);
  const standingText = (standing: MissionRequiredStanding) => {
    const scope = standing.scopeName?.trim() || employerName;
    const rank = standing.standingName?.trim();
    const minimum = standing.minReputation != null && standing.minReputation > 0
      ? ` (${standing.minReputation.toLocaleString(lang === 'fr' ? 'fr-FR' : lang === 'de' ? 'de-DE' : 'en-US')})`
      : '';
    return `${scope}${rank ? ` · ${rank}` : ''}${minimum}`;
  };

  return (
    <>
      <PageHeader
        variant="compact"
        title={contractName}
        description={`${employerName}${localities[0] ? ` · ${localities[0]}` : ''}`}
        actions={(
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
            <ScaleBadge scale={contract.availability.derivedScale} label={formatScaleLabel(contract.availability.derivedScale, lang)} />
            <span className="contract-legality" data-lawful={lawful}>{lawful ? t('Lawful', 'Légal', 'Legal') : t('Unlawful', 'Illégal', 'Illegal')}</span>
          </Box>
        )}
      />

      <dl className="contract-facts">
        <div>
          <dt><VerifiedOutlinedIcon aria-hidden="true" />{t('Employer', 'Employeur', 'Auftraggeber')}</dt>
          <dd>
            <span className="contract-employer">
              {employerAssetUrl && <img src={employerAssetUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />}
              {employerName}
            </span>
            {employerSourceUrl && (
              <Link href={employerSourceUrl} target="_blank" rel="noopener noreferrer" underline="hover" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontSize: TEXT_LABEL }}>
                {t('Open source page', 'Ouvrir la source', 'Quellseite öffnen')}
                <OpenInNewIcon sx={{ fontSize: '0.9rem' }} />
              </Link>
            )}
          </dd>
        </div>
        <div>
          <dt><PublicOutlinedIcon aria-hidden="true" />{t('Jurisdiction', 'Juridiction', 'Zuständigkeit')}</dt>
          <dd>
            {group.faction?.displayName ?? employerName}
            <small>{formatScaleLabel(contract.availability.derivedScale, lang)}</small>
          </dd>
        </div>
        <div>
          <dt><PaidOutlinedIcon aria-hidden="true" />{t('Payout', 'Paiement', 'Auszahlung')}</dt>
          <dd><MissionPayoutFact contract={contract} group={group} bare /></dd>
        </div>
        <div>
          <dt><PlaceOutlinedIcon aria-hidden="true" />{t('Locations', 'Lieux', 'Orte')}</dt>
          <dd>
            {localities.length > 0 ? (
              <span className="contract-fact-chips">
                {localities.map((location) => {
                  const iconName = getLocationIconName(location);
                  return <AppChip key={location} label={location} size="small" variant="outlined" icon={iconName ? <StarCitizenLicensedIcon name={iconName} size={14} dimmed /> : undefined} />;
                })}
              </span>
            ) : <small>{t('No locality data', 'Aucune localisation', 'Keine Ortsdaten')}</small>}
          </dd>
        </div>
        <div>
          <dt><MilitaryTechOutlinedIcon aria-hidden="true" />{t('Standing requirements', 'Conditions de réputation', 'Rufvoraussetzungen')}</dt>
          <dd>
            {contract.minimumRequiredStandings.length > 0
              ? contract.minimumRequiredStandings.map((standing, index) => <span key={`${standing.standingKey ?? 'standing'}-${index}`} className="contract-fact-line">{standingText(standing)}</span>)
              : <small>{t('No standing gate', 'Aucune restriction', 'Keine Rufschwelle')}</small>}
          </dd>
        </div>
        {contract.rewardedBlueprints.length > 0 && (
          <div>
            <dt><LeaderboardOutlinedIcon aria-hidden="true" />{t('Blueprint chance', 'Chance de blueprint', 'Blueprint-Chance')}</dt>
            <dd>
              <span className="contract-chance">
                <span className="contract-chance-bar" aria-hidden="true"><span style={{ width: `${Math.round(blueprintDropChance * 100)}%` }} /></span>
                {formatProbabilityPercent(blueprintDropChance)}
              </span>
            </dd>
          </div>
        )}
        {reputationTracks.length > 0 && (
          <div className="contract-facts-wide">
            <dt><LeaderboardOutlinedIcon aria-hidden="true" />{t('Reputation tracks', 'Voies de réputation', 'Rufwege')}</dt>
            <dd className="contract-tracks">
              {reputationTracks.map((scope) => (
                <span key={scope.guid ?? scope.scopeName}>
                  <strong>{scope.displayName ?? scope.scopeName}</strong>
                  {scope.standings!
                    .filter((tier) => (tier.minReputation ?? 0) >= 0)
                    .sort((a, b) => (a.minReputation ?? 0) - (b.minReputation ?? 0))
                    .map((tier) => tier.displayName)
                    .join(' → ')}
                </span>
              ))}
            </dd>
          </div>
        )}
        {(contract.resourceObjectives.length > 0 || contract.itemAwards.length > 0) && (
          <div className="contract-facts-wide">
            <dt><TravelExploreOutlinedIcon aria-hidden="true" />{t('Operational notes', 'Notes opérationnelles', 'Einsatzhinweise')}</dt>
            <dd>
              {contract.resourceObjectives.length > 0 && (
                <span className="contract-fact-chips">
                  {contract.resourceObjectives.map((objective) => (
                    <AppChip key={`${objective.resourceId}-${objective.minScu}-${objective.maxScu}`} label={`${objective.displayName} ${objective.minScu}–${objective.maxScu} SCU`} size="small" variant="outlined" />
                  ))}
                </span>
              )}
              {contract.itemAwards.length > 0 && (
                <small>{contract.itemAwards.length === 1 ? t('1 item award', '1 récompense d’objet', '1 Gegenstandsbelohnung') : t(`${contract.itemAwards.length} item awards`, `${contract.itemAwards.length} récompenses d’objet`, `${contract.itemAwards.length} Gegenstandsbelohnungen`)}</small>
              )}
            </dd>
          </div>
        )}
      </dl>

      <Box component="section" aria-labelledby="contract-blueprints-title" sx={{ display: 'grid', gap: 1.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
          <Typography id="contract-blueprints-title" component="h2" sx={{ fontFamily: FONT_DISPLAY, fontSize: '1.0625rem', fontWeight: 700 }}>
            {t('Blueprints to earn', 'Blueprints à obtenir', 'Erhältliche Blueprints')}
            <Box component="span" sx={{ ml: 1, fontFamily: FONT_MONO, fontSize: '0.75rem', color: 'text.secondary', fontWeight: 500 }}>{missionBlueprints.length}</Box>
          </Typography>
          <Typography sx={{ fontSize: '0.8125rem', color: 'text.secondary' }}>
            {t('Open a blueprint to simulate it in the workbench.', 'Ouvrez un blueprint pour le simuler dans l’atelier.', 'Öffne einen Blueprint, um ihn in der Werkbank zu simulieren.')}
          </Typography>
        </Box>
        {missionBlueprints.length === 0 ? (
          <SurfaceState
            title={t(
              'No blueprint rewards are linked to this mission in the current dataset.',
              'Aucune récompense blueprint n’est liée à cette mission dans le dataset actuel.',
              'Mit dieser Mission sind im aktuellen Datensatz keine Blueprint-Belohnungen verknüpft.',
            )}
          />
        ) : (
          <Box
            sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(var(--workspace-card-width), 100%), 1fr))', gap: 'var(--workspace-gap)' }}
            role="list"
            aria-label={t('Lootable blueprint list', 'Liste des blueprints récupérables', 'Liste der erhältlichen Blueprints')}
          >
            {missionBlueprints.map((blueprint) => (
              <BlueprintCard
                key={blueprint.id}
                blueprint={blueprint}
                isActive={false}
                isFavorite={favoriteIds.includes(blueprint.id)}
                isInInventory={inventoryIds.includes(blueprint.id)}
                resources={resources}
                onSelect={(bp) => { if (bp) onBlueprintOpen(bp.id); }}
                onToggleFavorite={onToggleFavorite}
                onToggleInventory={onToggleInventory}
              />
            ))}
          </Box>
        )}
      </Box>
    </>
  );
}

function missionGetColumns(containerWidth: number): number {
  if (containerWidth >= 1200) return 3;
  if (containerWidth >= 760) return 2;
  return 1;
}

export function MissionsPanel() {
  return <MissionWorkspace catalog={<MissionCatalog />} />;
}

function MissionCatalog() {
  const {
    missionRewards,
    missionRewardsLoading,
    missionRewardsError,
    ensureMissionRewardsLoaded,
    ensureFactionContractsLoaded,
    factionContractsByFactionId,
    factionContractsLoadingIds,
    blueprints,
    favoriteIds,
    inventoryIds,
    setActiveBlueprint,
    toggleFavorite,
    toggleInventory,
    activeDataset,
  } = useCraft();
  const { t, lang } = useI18n();

  useEffect(() => {
    void ensureMissionRewardsLoaded();
  }, [ensureMissionRewardsLoaded]);

  const [locationFilter, setLocationFilter] = useState<string | null>(null);
  const [legalityFilter, setLegalityFilter] = useState('all');
  const [employerFilter, setEmployerFilter] = useState<string | null>(null);
  const [standingBucketFilter, setStandingBucketFilter] = useState<StandingBucket>('all');
  const [rewardBlueprintFilter, setRewardBlueprintFilter] = useState<string | null>(null);
  const [resourceObjectiveMode, setResourceObjectiveMode] = useState<'all' | 'with' | 'without'>('all');
  const [sortBy, setSortBy] = useState<MissionSort>('name-asc');
  const [search, setSearch] = useState('');
  const [missionView, setMissionView] = useState<'cards' | 'rows'>('rows');
  const [selectedMissionSlug, setSelectedMissionSlug] = useState<string | null>(() =>
    missionSlugFromPathname(window.location.pathname),
  );

  useEffect(() => {
    if (!missionRewards) return;

    const requestedFactionId = selectedMissionSlug ? null : missionRewards.factionGroups[0]?.id ?? null;
    if (requestedFactionId) {
      void ensureFactionContractsLoaded(requestedFactionId);
    }
  }, [missionRewards, selectedMissionSlug, ensureFactionContractsLoaded]);

  const resources = activeDataset.resources;
  const allContracts = useMemo<FlatContract[]>(() => {
    if (!missionRewards) return [];
    const results: FlatContract[] = [];
    for (const group of missionRewards.factionGroups) {
      // New datasets: contracts are lazy-loaded per faction.
      // Old datasets (backward compat): contracts are still embedded.
      const contracts = factionContractsByFactionId[group.id] ?? group.contracts ?? [];
      for (const contract of contracts) {
        results.push({ contract, group });
      }
    }
    return results.sort((a, b) =>
      getMissionContractName(a.contract).localeCompare(getMissionContractName(b.contract)),
    );
  }, [missionRewards, factionContractsByFactionId]);

  const allLocations = useMemo(() => {
    const set = new Set<string>();
    for (const { contract } of allContracts) {
      for (const location of getMissionLocalities(contract)) {
        set.add(location);
      }
    }
    return [...set].sort();
  }, [allContracts]);

  const allEmployers = useMemo(() => {
    const set = new Set<string>();
    for (const group of missionRewards?.factionGroups ?? []) {
      const employerLabel = group.employer?.displayName ?? group.contractorDisplayName;
      if (employerLabel) {
        set.add(employerLabel);
      }
    }
    for (const { contract, group } of allContracts) {
      set.add(getMissionEmployerName(contract, group));
    }
    return [...set].sort();
  }, [allContracts, missionRewards]);

  const allRewardBlueprints = useMemo(() => {
    const set = new Set<string>();
    for (const { contract } of allContracts) {
      for (const blueprint of contract.rewardedBlueprints) {
        if (blueprint.name) {
          set.add(blueprint.name);
        }
      }
    }
    return [...set].sort();
  }, [allContracts]);

  const searchLower = search.toLowerCase().trim();

  const filteredContracts = useMemo<FlatContract[]>(() => {
    const filtered = allContracts.filter(({ contract, group }) => {
      const employerName = getMissionEmployerName(contract, group);
      const factionName = group.faction?.displayName ?? contract.faction?.displayName ?? null;
      const maxStanding = getMissionMaxStanding(contract);

      if (legalityFilter !== 'all') {
        const factionType = group.faction?.factionType?.toLowerCase() ?? null;
        const isExplicitlyUnlawful = factionType === 'unlawful';
        if (legalityFilter === 'unlawful' && !isExplicitlyUnlawful) {
          return false;
        }
        if (legalityFilter === 'lawful' && isExplicitlyUnlawful) {
          return false;
        }
      }
      if (employerFilter && employerName !== employerFilter) {
        return false;
      }
      if (locationFilter && !getMissionLocalities(contract).includes(locationFilter)) {
        return false;
      }
      if (standingBucketFilter !== 'all' && getStandingBucket(maxStanding) !== standingBucketFilter) {
        return false;
      }
      if (
        rewardBlueprintFilter &&
        !contract.rewardedBlueprints.some((rewardedBlueprint) => rewardedBlueprint.name === rewardBlueprintFilter)
      ) {
        return false;
      }
      if (resourceObjectiveMode === 'with' && contract.resourceObjectives.length === 0) {
        return false;
      }
      if (resourceObjectiveMode === 'without' && contract.resourceObjectives.length > 0) {
        return false;
      }
      if (!searchLower) {
        return true;
      }
      const haystack = [
        getMissionContractName(contract),
        contract.contractDebugName ?? '',
        contract.contractorDisplayName ?? '',
        group.contractorDisplayName,
        employerName,
        factionName ?? '',
        getMissionReputationActivity(contract) ?? '',
        ...getMissionLocalities(contract),
        ...contract.rewardedBlueprints.map((rewardedBlueprint) => rewardedBlueprint.name),
        ...contract.rewardedBlueprints.map((rewardedBlueprint) => rewardedBlueprint.manufacturer ?? ''),
        ...contract.resourceObjectives.map((objective) => objective.displayName),
      ].join(' ').toLowerCase();
      return haystack.includes(searchLower);
    });

    return filtered.sort((left, right) => {
      switch (sortBy) {
        case 'employer-asc':
          return getMissionEmployerName(left.contract, left.group).localeCompare(getMissionEmployerName(right.contract, right.group), undefined, { numeric: true, sensitivity: 'base' })
            || getMissionContractName(left.contract).localeCompare(getMissionContractName(right.contract), undefined, { numeric: true, sensitivity: 'base' });
        case 'standing-asc':
          return getMissionMaxStanding(left.contract) - getMissionMaxStanding(right.contract)
            || getMissionContractName(left.contract).localeCompare(getMissionContractName(right.contract), undefined, { numeric: true, sensitivity: 'base' });
        case 'standing-desc':
          return getMissionMaxStanding(right.contract) - getMissionMaxStanding(left.contract)
            || getMissionContractName(left.contract).localeCompare(getMissionContractName(right.contract), undefined, { numeric: true, sensitivity: 'base' });
        case 'scale-asc':
          return getScaleRank(left.contract.availability.derivedScale) - getScaleRank(right.contract.availability.derivedScale)
            || getMissionContractName(left.contract).localeCompare(getMissionContractName(right.contract), undefined, { numeric: true, sensitivity: 'base' });
        case 'location-asc':
          return String(getPrimaryMissionLocation(left.contract) ?? '').localeCompare(String(getPrimaryMissionLocation(right.contract) ?? ''), undefined, { numeric: true, sensitivity: 'base' })
            || getMissionContractName(left.contract).localeCompare(getMissionContractName(right.contract), undefined, { numeric: true, sensitivity: 'base' });
        case 'blueprint-count-asc':
          return getMissionRewardedBlueprintCount(left.contract) - getMissionRewardedBlueprintCount(right.contract)
            || getMissionContractName(left.contract).localeCompare(getMissionContractName(right.contract), undefined, { numeric: true, sensitivity: 'base' });
        case 'blueprint-count-desc':
          return getMissionRewardedBlueprintCount(right.contract) - getMissionRewardedBlueprintCount(left.contract)
            || getMissionContractName(left.contract).localeCompare(getMissionContractName(right.contract), undefined, { numeric: true, sensitivity: 'base' });
        case 'chance-desc':
          return getMissionBlueprintDropChance(right.contract) - getMissionBlueprintDropChance(left.contract)
            || getMissionContractName(left.contract).localeCompare(getMissionContractName(right.contract), undefined, { numeric: true, sensitivity: 'base' });
        case 'name-asc':
        default:
          return getMissionContractName(left.contract).localeCompare(
            getMissionContractName(right.contract),
            undefined,
            { numeric: true, sensitivity: 'base' },
          );
      }
    });
  }, [
    allContracts,
    employerFilter,
    legalityFilter,
    locationFilter,
    resourceObjectiveMode,
    rewardBlueprintFilter,
    searchLower,
    sortBy,
    standingBucketFilter,
  ]);

  const { sentinelRef, visibleCount } =
    useInfiniteScroll(filteredContracts, {
      getColumns: missionGetColumns,
      getScrollRoot: getMainContentScrollRoot,
    });

  useEffect(() => {
    if (!missionRewards || selectedMissionSlug) return;
    if (factionContractsLoadingIds.size > 0) return;

    const loadedFactionIds = new Set(Object.keys(factionContractsByFactionId));
    const nextFaction = missionRewards.factionGroups.find(
      (group) => group.id && !loadedFactionIds.has(group.id),
    );
    if (!nextFaction?.id) return;

    const shouldLoadNext =
      search.trim().length > 0 ||
      filteredContracts.length <= visibleCount + 6;
    if (shouldLoadNext) {
      void ensureFactionContractsLoaded(nextFaction.id);
    }
  }, [
    factionContractsByFactionId,
    factionContractsLoadingIds.size,
    filteredContracts.length,
    missionRewards,
    search,
    selectedMissionSlug,
    visibleCount,
    ensureFactionContractsLoaded,
  ]);

  useEffect(() => {
    const syncSelectedMissionFromPath = () => {
      setSelectedMissionSlug(missionSlugFromPathname(window.location.pathname));
    };

    syncSelectedMissionFromPath();
    window.addEventListener('popstate', syncSelectedMissionFromPath);
    return () => window.removeEventListener('popstate', syncSelectedMissionFromPath);
  }, []);

  const selectedMission = useMemo(() => {
    if (!selectedMissionSlug) {
      return null;
    }
    return allContracts.find(({ contract, group }) => getMissionSlug(contract, group) === selectedMissionSlug) ?? null;
  }, [allContracts, selectedMissionSlug]);

  const handleBlueprintClick = useCallback((blueprintId: string) => {
    const blueprint = blueprints.find((candidate) => candidate.id === blueprintId);
    if (blueprint) {
      startTransition(() => setActiveBlueprint(blueprint));
    }
  }, [blueprints, setActiveBlueprint]);

  // Stable across renders so memoized ContractCard/ContractRow don't re-render
  // the whole visible list when the panel re-renders for unrelated reasons.
  const handleSelectContract = useCallback(
    (contract: MissionContract, group: MissionRewardFactionGroup) => {
      const missionSlug = getMissionSlug(contract, group);
      startTransition(() => setSelectedMissionSlug(missionSlug));
      navigateToPath(missionPathFromSlug(missionSlug), { missionSlug, mainView: 'missions' });
    },
    [setSelectedMissionSlug],
  );

  const factionsLoading = factionContractsLoadingIds.size > 0;
  // Contracts arrive one employer at a time while scrolling. Until every pool
  // is loaded, say how many are known in total so a partial list does not read
  // as the full result (the cards view once showed 6 where rows later showed 24).
  const totalContractCount = missionRewards?.factionGroups.reduce((sum, group) => sum + (group.contractCount ?? 0), 0) ?? 0;
  const allFactionsLoaded = Boolean(missionRewards)
    && missionRewards!.factionGroups.every((group) => !group.id || Boolean(factionContractsByFactionId[group.id]));
  const shownCount = filteredContracts.length;
  const contractCountLabel = !allFactionsLoaded && totalContractCount > shownCount
    ? t(
        `${shownCount} of ${countLabel(lang, totalContractCount, NOUNS.contract)} loaded · more load as you scroll`,
        `${shownCount} sur ${countLabel(lang, totalContractCount, NOUNS.contract)} chargés · la suite arrive au défilement`,
        `${shownCount} von ${totalContractCount} Aufträgen geladen · weitere beim Scrollen`,
      )
    : shownCount === 1
      ? t('1 contract', '1 contrat', '1 Auftrag')
      : countLabel(lang, shownCount, NOUNS.contract);

  if (missionRewardsLoading) {
    return (
      <PageLayout width="wide">
        <SurfaceState
          tone="loading"
          title={t('Loading mission rewards…', 'Chargement des récompenses de mission…', 'Missionsbelohnungen werden geladen…')}
        />
      </PageLayout>
    );
  }

  if (missionRewardsError) {
    return (
      <PageLayout width="wide">
        <SurfaceState
          tone="error"
          title={t('Mission rewards unavailable', 'Récompenses de mission indisponibles', 'Missionsbelohnungen nicht verfügbar')}
          description={missionRewardsError}
        />
      </PageLayout>
    );
  }

  if (!missionRewards || missionRewards.factionGroups.length === 0) {
    return (
      <PageLayout width="wide">
        <SurfaceState
          title={t('No mission data', 'Aucune donnée de mission')}
          icon={<FlagIcon sx={{ opacity: 0.55, fontSize: '3rem' }} />}
          description={<DatasetTooOldNotice />}
        />
      </PageLayout>
    );
  }


  return (
    <PageLayout
      width="wide"
      sx={{ animation: 'if-fade-in 240ms cubic-bezier(0.22,1,0.36,1) both' }}
    >
      {factionsLoading && <AppProgressBar sx={{ position: 'fixed', top: 0, left: 0, right: 0, borderRadius: 0, zIndex: 9999 }} />}

      {selectedMission ? (
        <MissionDetail
          selection={selectedMission}
          blueprints={blueprints}
          favoriteIds={favoriteIds}
          inventoryIds={inventoryIds}
          resources={resources}
          onToggleFavorite={toggleFavorite}
          onToggleInventory={toggleInventory}
          onBlueprintOpen={handleBlueprintClick}
        />
      ) : (
        <>
          {/*
            A slug that resolves to nothing used to drop the user on the full
            index with no explanation, so a broken deep link was indistinguishable
            from a working one — and the acquisition rail links here by deriving
            slugs, which is exactly the case that can go stale. This stays a
            notice rather than an error page because faction contracts load
            lazily, so "no match yet" is not the same as "no such mission".
          */}
          {selectedMissionSlug && (
            <SurfaceState
              tone="error"
              title={t('Mission not found', 'Mission introuvable', 'Mission nicht gefunden')}
              description={t(
                `Nothing in this dataset matches “${selectedMissionSlug}”. Showing every contract instead.`,
                `Rien dans ce dataset ne correspond à « ${selectedMissionSlug} ». Affichage de tous les contrats à la place.`,
              )}
            />
          )}
          {/* Filter bar */}
          <MissionsFilterBar
            locations={allLocations}
            employers={allEmployers}
            rewardBlueprints={allRewardBlueprints}
            selectedLocation={locationFilter}
            selectedLegality={legalityFilter}
            selectedEmployer={employerFilter}
            selectedStandingBucket={standingBucketFilter}
            selectedRewardBlueprint={rewardBlueprintFilter}
            selectedResourceObjectiveMode={resourceObjectiveMode}
            selectedSort={sortBy}
            search={search}
            onLocationChange={setLocationFilter}
            onLegalityChange={setLegalityFilter}
            onEmployerChange={setEmployerFilter}
            onStandingBucketChange={setStandingBucketFilter}
            onRewardBlueprintChange={setRewardBlueprintFilter}
            onResourceObjectiveModeChange={setResourceObjectiveMode}
            onSortChange={setSortBy}
            onSearchChange={setSearch}
          />

          {/* Results count + view toggle */}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
            <Typography
              variant="body2"
              sx={{ color: 'text.primary', fontWeight: 600 }}
              aria-live="polite"
            >
              {contractCountLabel}
            </Typography>
            <AppToggleGroup
              value={missionView}
              options={[
                { value: 'rows', label: t('Table', 'Tableau', 'Tabelle') },
                { value: 'cards', label: t('Cards', 'Cartes', 'Karten') },
              ]}
              onValueChange={(value) => setMissionView(value)}
              ariaLabel={t('View mode', 'Mode d’affichage', 'Ansicht')}
              partSx={{ button: { minHeight: 34, px: 1.5, fontSize: '0.8125rem' } }}
            />
          </Box>

          {/* Contract grid / rows */}
          {filteredContracts.length === 0 ? (
            <Typography sx={{ color: 'text.secondary', py: 4, textAlign: 'center' }} role="status">
              {t('No contracts match your filters.', 'Aucun contrat ne correspond à vos filtres.', 'Keine Aufträge entsprechen deinen Filtern.')}
            </Typography>
          ) : (
            <>
              {missionView === 'cards' ? (
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: {
                      xs: 'minmax(0, 1fr)',
                      sm: 'repeat(2, minmax(0, 1fr))',
                      lg: 'repeat(3, minmax(0, 1fr))',
                      xl: 'repeat(4, minmax(0, 1fr))',
                    },
                    gap: 2,
                    alignItems: 'start',
                  }}
                  role="list"
                  aria-label={t('Contract list', 'Liste des contrats')}
                >
                  {filteredContracts.slice(0, visibleCount).map(({ contract, group }) => (
                    <ContractCard
                      key={getContractKey(contract)}
                      contract={contract}
                      group={group}
                      onBlueprintClick={handleBlueprintClick}
                      onOpen={handleSelectContract}
                    />
                  ))}
                </Box>
              ) : (
                <ContractTable
                  rows={filteredContracts.slice(0, visibleCount)}
                  sortBy={sortBy}
                  onSortChange={setSortBy}
                  onOpen={handleSelectContract}
                />
              )}
              {visibleCount < filteredContracts.length && (
                <div ref={sentinelRef} style={{ height: 1 }} aria-hidden="true" />
              )}
            </>
          )}
          <Box component="details" sx={{ borderTop: '1px solid', borderColor: 'ui.border', pt: 1.5 }}>
            <summary style={{ cursor: 'pointer', fontSize: 13 }}>{t('Other contracts & aUEC payouts', 'Autres contrats & paiements aUEC', 'Weitere Aufträge & aUEC-Auszahlungen')}</summary>
            <MissionPayoutsSection payouts={missionRewards?.missionPayouts ?? null} />
          </Box>
        </>
      )}
    </PageLayout>
  );
}
