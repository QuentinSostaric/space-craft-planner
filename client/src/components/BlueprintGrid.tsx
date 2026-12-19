import { Box, Typography, alpha, useTheme, motion } from '../ui/system';
import { Avatar, Card, CardActionArea, CardMedia } from './ui/primitives';
import { AppButton, AppSelect, AppToggleGroup } from './ui/controls';
import { AppTooltip } from './ui/overlays';
import { AppProgressSpinner } from './ui/feedback';
import { AccessTimeIcon, ArrowForwardIcon, DifferenceOutlinedIcon, GroupsIcon, GroupsOutlinedIcon, Inventory2OutlinedIcon, PlaylistAddIcon, StarBorderIcon, StarIcon, SyncIcon, DownloadOutlinedIcon } from '../ui/icons';
import { memo, startTransition, useCallback, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import { calcProjectedStats, calcQualityScore } from '../hooks/useCraftSimulator';

import { useCraft, DEFAULT_INVENTORY_IDS } from '../store/CraftContext';
import { useFilters } from '../store/FilterContext';
import { loc, useI18n } from '../i18n/I18nContext';
import { getMainContentScrollRoot, useInfiniteScroll } from '../hooks/useInfiniteScroll';
import { GameIcon } from './ui/GameIcon';
import { RarityBadge } from './ui/RarityBadge';
import { MaterialChips } from './ui/MaterialChips';
import { getObtainableBlueprintIds, getStandingBucket, minimumDropStanding, isResourceSlot, recipeOptions } from '../utils/crafting';
import { compareBlueprintRecency } from '../utils/blueprintRecency';
import { BlueprintExplorer } from './BlueprintExplorer';
import { ShipComponentCard } from './ShipComponentCard';
import { SurfaceState } from './ui/feedback';
import { HeaderStats, PageHeader, PageLayout } from './ui/page';
import { BLUEPRINT_SORT_OPTIONS } from '../utils/blueprintSortOptions';
import { useAuth } from '../auth/AuthContext';
import { isTauriRuntime } from '../services/apiBaseUrl';
import { navigateToPath } from '../utils/slug';
import { SyncBlueprintsButton } from './ScLogSyncDialog';
import {
  buildShipComponentCardModel,
  isDisplayableShipComponent,
} from '../utils/shipComponents';
import { useFlag } from '../hooks/useFeatureFlag';
import { useCountUp } from '../hooks/useCountUp';
import { CATEGORY_LABEL } from '../utils/categoryLabels';
import { NOUNS, countLabel, pluralWord } from '../utils/plural';
import type {
  AcquisitionGraphEntry,
  Blueprint,
  Resource,
  ShipComponentEntry,
} from '../types';
import { CATEGORY_ICON } from './ui/categoryIcon';
import { FONT_HEADING, FONT_MONO, TEXT_LABEL } from '../theme';
import { toSlug } from '../utils/slug';
import { shouldHandleInternalLinkClick } from '../utils/spaLinks';
import { trackEvent } from '../analytics/posthog';
import './fabricator/fabricator-focus.css';

const EMPTY_ID_SET: ReadonlySet<string> = new Set<string>();

const CAT_LABEL = CATEGORY_LABEL;

/** Resolves the thumbnail URL and mode from the blueprint media fallback chain. */
function resolveThumb(bp: Blueprint): { url: string | null; mode: 'item' | 'logo' } {
  const m = bp.media;
  if (m?.image?.imageUrl) return { url: m.image.imageUrl, mode: 'item' };
  if (m?.primaryVisual?.imageUrl) return { url: m.primaryVisual.imageUrl, mode: m.primaryVisual.imageUrl === m.manufacturerLogo?.imageUrl ? 'logo' : 'item' };
  if (m?.manufacturerLogo?.imageUrl) return { url: m.manufacturerLogo.imageUrl, mode: 'logo' };
  return { url: null, mode: 'item' };
}

function formatCraftTime(secs: number): string {
  if (secs < 60) return `${secs}s`;
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

function getCraftTimeBucket(craftTimeSecs: number): string {
  if (craftTimeSecs <= 60) return '<=60';
  if (craftTimeSecs <= 120) return '61-120';
  if (craftTimeSecs <= 180) return '121-180';
  return '180+';
}

function getRarityRank(rarity?: Blueprint['rarity']): number {
  if (rarity === 'legendary') return 3;
  if (rarity === 'rare') return 2;
  if (rarity === 'common') return 1;
  return 0;
}

/** Column mapping for the blueprint grid (5-column max). */
function blueprintGetColumns(containerWidth: number): number {
  if (containerWidth >= 1536) return 5; // xl
  if (containerWidth >= 1200) return 4; // lg
  if (containerWidth >= 900)  return 3; // md
  if (containerWidth >= 600)  return 2; // sm
  return 1;
}

// Search haystacks are derived from immutable dataset entities, so cache them by
// object identity. Without this, every (deferred) keystroke rebuilds the haystack
// string — with several array allocations — for the entire catalog.
const blueprintHaystackCache = new WeakMap<Blueprint, string>();
const shipComponentHaystackCache = new WeakMap<ShipComponentEntry, string>();

function getBlueprintSearchHaystack(blueprint: Blueprint): string {
  const cached = blueprintHaystackCache.get(blueprint);
  if (cached !== undefined) {
    return cached;
  }

  const factText = (blueprint.identity?.descriptionFacts ?? [])
    .flatMap((fact) => [fact.label, fact.value])
    .filter(Boolean)
    .join(' ');

  const haystack = [
    blueprint.name,
    blueprint.manufacturer,
    blueprint.category,
    blueprint.identity?.shortName,
    blueprint.identity?.descriptionBody,
    factText,
    blueprint.baseStats.weaponType,
    blueprint.baseStats.ammoType,
    blueprint.baseStats.ammoFlavor,
    blueprint.baseStats.armorType,
    blueprint.baseStats.armorSlot,
    ...(blueprint.requiredResourceIds ?? []),
    ...recipeOptions(blueprint.slots).map((slot) => slot.requirementName || slot.requiredResource),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  blueprintHaystackCache.set(blueprint, haystack);
  return haystack;
}

function getShipComponentSearchHaystack(component: ShipComponentEntry): string {
  const cached = shipComponentHaystackCache.get(component);
  if (cached !== undefined) {
    return cached;
  }

  const factText = (component.descriptionFacts ?? [])
    .flatMap((fact) => [fact.label, fact.value])
    .filter(Boolean)
    .join(' ');
  const model = buildShipComponentCardModel(component);
  const metricText = [...model.heroMetrics, ...model.chipMetrics, ...model.detailMetrics]
    .map((metric) => metric.value)
    .join(' ');

  const haystack = [
    component.name,
    component.manufacturer,
    component.family,
    component.category,
    component.displayType,
    component.shortName,
    component.descriptionBody,
    factText,
    model.profileKey,
    metricText,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  shipComponentHaystackCache.set(component, haystack);
  return haystack;
}

function compareText(left: string | null | undefined, right: string | null | undefined): number {
  return String(left ?? '').localeCompare(String(right ?? ''), undefined, { numeric: true, sensitivity: 'base' });
}

function compareNumberDesc(left: number | null | undefined, right: number | null | undefined): number {
  const leftValue = left ?? Number.NEGATIVE_INFINITY;
  const rightValue = right ?? Number.NEGATIVE_INFINITY;
  if (leftValue === rightValue) {
    return 0;
  }
  return rightValue - leftValue;
}

/** Square icon action of a blueprint card: the label is the accessible name and the tooltip. */
function CardIconAction({
  active,
  label,
  icon,
  onClick,
  color,
  disabled = false,
  ariaLabel,
}: {
  active?: boolean;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  color?: string;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const theme = useTheme();
  const resolvedColor = color ?? theme.palette.primary.main;
  return (
    <Box
      component="button"
      type="button"
      className="blueprint-card-icon"
      disabled={disabled}
      aria-label={ariaLabel ?? label}
      aria-pressed={active}
      title={label}
      onClick={(e: { stopPropagation: () => void }) => { e.stopPropagation(); onClick(); }}
      sx={{
        '& svg': { fontSize: 16 },
        display: 'inline-grid',
        placeItems: 'center',
        width: 32,
        height: 32,
        flexShrink: 0,
        border: '1px solid',
        borderColor: active ? alpha(resolvedColor, 0.55) : 'transparent',
        bgcolor: active ? alpha(resolvedColor, 0.14) : 'transparent',
        color: active ? resolvedColor : 'text.secondary',
        borderRadius: 'var(--sc-radius-control)',
        p: 0,
        cursor: 'pointer',
        transition: motion(['border-color', 'background-color', 'color']),
        '&:hover': {
          bgcolor: active ? alpha(resolvedColor, 0.2) : alpha(theme.palette.text.primary, 0.06),
          color: active ? resolvedColor : 'text.primary',
        },
        '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 1 },
        '&[aria-pressed="true"] svg': { animation: 'sc-pop var(--motion-state) var(--motion-ease)' },
        '&:disabled': { cursor: 'not-allowed', opacity: 0.55 },
        '@media (pointer: coarse)': { width: 44, height: 44 },
      }}
    >
      {icon}
    </Box>
  );
}

export interface BlueprintCardQuickAction {
  key: string;
  label: string;
  ariaLabel: string;
  tooltip: string;
  onClick: (blueprintId: string) => void;
  selected?: boolean;
  busy?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  avatarSrc?: string | null;
  avatarAlt?: string;
}

export const BlueprintCard = memo(function BlueprintCard({
  blueprint,
  isActive,
  isFavorite,
  isInInventory,
  isObtainable,
  isCompared = false,
  buildShownAbove = false,
  organizationShareAction,
  extraQuickActions,
  resources,
  priority = false,
  actionsAlwaysVisible = false,
  onSelect,
  onToggleFavorite,
  onToggleInventory,
  onToggleCompare,
  onAddToPlanner,
}: {
  blueprint: Blueprint;
  isActive: boolean;
  isFavorite: boolean;
  isInInventory: boolean;
  isObtainable?: boolean;
  /** The blueprint sits in the comparison tray. */
  isCompared?: boolean;
  /** The list already heads this group with its build: the card does not repeat it. */
  buildShownAbove?: boolean;
  organizationShareAction?: {
    selected: boolean;
    busy?: boolean;
    disabled?: boolean;
    label: string;
    ariaLabel: string;
    tooltip: string;
    onToggle: (blueprintId: string) => void;
  } | null;
  extraQuickActions?: BlueprintCardQuickAction[];
  resources: Resource[];
  priority?: boolean;
  actionsAlwaysVisible?: boolean;
  onSelect: (bp: Blueprint | null) => void;
  onToggleFavorite: (blueprintId: string) => void;
  onToggleInventory?: (blueprintId: string) => void;
  onToggleCompare?: (blueprint: Blueprint) => void;
  onAddToPlanner?: (blueprintId: string) => void;
}) {
  const { t, lang } = useI18n();
  const theme = useTheme();
  const { url: thumbUrl, mode: thumbMode } = resolveThumb(blueprint);
  const [imgError, setImgError] = useState(false);
  const showImage = thumbUrl && !imgError;
  const blueprintHref = `/item/${toSlug(blueprint.name)}`;
  const slotCount = blueprint.slotCount ?? blueprint.slots.length;

  return (
    <Card
      className="blueprint-card"
      role="listitem"
      sx={{
        position: 'relative',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        // CSS-level virtualization: the browser skips layout/paint for cards
        // scrolled off-screen. contain-intrinsic-size reserves an estimated box
        // so the scrollbar stays stable ('auto' reuses the last measured size).
        contentVisibility: 'auto',
        containIntrinsicSize: 'auto 300px',
        borderColor: isActive ? 'primary.main' : (isInInventory ? alpha(theme.palette.primary.main, 0.42) : 'ui.border'),
        backgroundColor: 'ui.surface',
        transition: motion(['border-color', 'transform', 'box-shadow'], 'state'),
        overflow: 'hidden',
        borderRadius: 'var(--sc-radius-panel)',
        '&:hover': {
          borderColor: 'brand.accentBorder',
          transform: 'translateY(-2px)',
          boxShadow: `0 8px 22px ${alpha('#000', theme.palette.mode === 'dark' ? 0.38 : 0.1)}`,
        },
      }}
    >
      {/* The whole card opens the item; the actions below sit outside the link. */}
      <CardActionArea
        className="blueprint-card-link"
        component="a"
        href={blueprintHref}
        onClick={(event) => {
          if (!shouldHandleInternalLinkClick(event)) return;
          event.preventDefault();
          onSelect(blueprint);
        }}
        aria-pressed={isActive}
        aria-label={t(
          `${blueprint.rarity ? blueprint.rarity + ' ' : ''}Blueprint ${blueprint.name} by ${blueprint.manufacturer}`,
          `Blueprint ${blueprint.rarity ? blueprint.rarity + ' ' : ''}${blueprint.name} par ${blueprint.manufacturer}`,
          `${blueprint.rarity ? blueprint.rarity + ' ' : ''}Blueprint ${blueprint.name} von ${blueprint.manufacturer}`,
        )}
        sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}
      >
        <Box
          className="blueprint-card-preview"
          sx={{
            position: 'relative',
            height: 124,
            background: theme.palette.mode === 'dark'
              ? `radial-gradient(ellipse at 50% 60%, ${alpha(theme.palette.primary.main, 0.16)}, ${alpha(theme.palette.background.default, 0.5)} 70%)`
              : `radial-gradient(ellipse at 50% 60%, ${alpha(theme.palette.primary.main, 0.08)}, ${alpha(theme.palette.primary.main, 0.02)} 70%)`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            borderBottom: `1px solid ${theme.palette.divider}`,
          }}
        >
          {/* Top-left slot is reserved for rarity only, so its position stays learnable. */}
          {blueprint.rarity && (
            <Box sx={{ position: 'absolute', top: 8, left: 8, zIndex: 1 }}>
              <RarityBadge rarity={blueprint.rarity} />
            </Box>
          )}

          <Box sx={{ width: '100%', height: '100%', p: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {showImage ? (
              <CardMedia
                component="img"
                image={thumbUrl}
                alt=""
                loading={priority ? 'eager' : 'lazy'}
                fetchPriority={priority ? 'high' : 'auto'}
                decoding={priority ? 'sync' : 'async'}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                sx={{
                  width: '100%',
                  height: '100%',
                  maxHeight: thumbMode === 'logo' ? 72 : '100%',
                  maxWidth: thumbMode === 'logo' ? 96 : '100%',
                  objectFit: 'contain',
                  filter: thumbMode === 'item' ? (theme.palette.mode === 'dark' ? 'drop-shadow(0 8px 16px rgba(0,0,0,0.6))' : 'drop-shadow(0 8px 16px rgba(0,0,0,0.1))') : 'none',
                  p: thumbMode === 'logo' ? 1.5 : 0,
                  transition: motion('transform', 'state'),
                  '.blueprint-card:hover &': { transform: 'scale(1.05)' },
                }}
              />
            ) : (
              <GameIcon name={CATEGORY_ICON[blueprint.category]} size={40} shimmer={false} />
            )}
          </Box>
        </Box>

        <Box className="blueprint-card-details" sx={{ p: 1.5, display: 'flex', flexDirection: 'column', gap: 0.75, flex: 1 }}>
          <Box>
            <Typography
              sx={{
                fontFamily: FONT_HEADING,
                fontWeight: 700,
                fontSize: '0.9375rem',
                lineHeight: 1.25,
                color: 'text.primary',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
              }}
            >
              {blueprint.name}
            </Typography>
            <Typography
              sx={{ color: 'text.secondary', fontSize: '0.75rem', mt: 0.375, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {blueprint.manufacturer} · {loc(CAT_LABEL[blueprint.category], lang)}
            </Typography>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 1.25, rowGap: 0.25, color: 'text.secondary', fontFamily: FONT_MONO, fontSize: TEXT_LABEL, fontVariantNumeric: 'tabular-nums' }}>
            <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, whiteSpace: 'nowrap' }}>
              <AccessTimeIcon aria-hidden="true" sx={{ fontSize: 12 }} />
              {formatCraftTime(blueprint.craftTimeSecs)}
            </Box>
            <span>{slotCount === 1 ? t('1 slot', '1 emplacement', '1 Slot') : t(`${slotCount} slots`, `${slotCount} emplacements`, `${slotCount} Slots`)}</span>
            {isObtainable && <Box component="span" sx={{ color: 'secondary.main' }}>{t('Mission', 'Mission', 'Mission')}</Box>}
          </Box>

          {!buildShownAbove && blueprint.introducedInBuild && (
            <Typography sx={{ color: 'text.disabled', fontSize: TEXT_LABEL }}>
              {blueprint.introductionIsBaseline
                ? t('Observed by build', 'Présent dès la build', 'Seit Build beobachtet')
                : t('Catalogue since build', 'Catalogue depuis la build', 'Im Katalog seit Build')}
              {' '}{blueprint.introducedInBuild}
            </Typography>
          )}

          <Box sx={{ mt: 'auto', pt: 0.5 }}>
            <MaterialChips
              slots={blueprint.slots}
              resources={resources}
              resourceIds={blueprint.requiredResourceIds}
            />
          </Box>
        </Box>
      </CardActionArea>

      <Box
        className="blueprint-card-actions"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.25,
          px: 1,
          py: 0.75,
          borderTop: `1px solid ${theme.palette.divider}`,
          // On pointer devices the quick actions rest at 60 % so they stay
          // discoverable, and reach full strength on hover/focus. Touch devices
          // (no hover) always show them at full strength.
          '@media (hover: hover) and (pointer: fine)': {
            '& .blueprint-card-icon:not([aria-pressed="true"])': {
              opacity: actionsAlwaysVisible ? 1 : 0.6,
              transition: motion('opacity'),
            },
            '.blueprint-card:hover & .blueprint-card-icon, .blueprint-card:focus-within & .blueprint-card-icon': { opacity: 1 },
          },
        }}
      >
        <Box
          component="button"
          type="button"
          aria-label={onAddToPlanner ? t('Planner', 'Planificateur', 'Planer') : t('Simulate', 'Simuler', 'Simulieren')}
          onClick={() => onAddToPlanner ? onAddToPlanner(blueprint.id) : onSelect(blueprint)}
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.5,
            minHeight: 32,
            px: 0.75,
            mr: 'auto',
            border: 0,
            borderRadius: 'var(--sc-radius-control)',
            bgcolor: 'transparent',
            color: 'primary.main',
            fontFamily: 'inherit',
            fontSize: '0.8125rem',
            fontWeight: 700,
            cursor: 'pointer',
            transition: motion('background-color'),
            '& .sc-arrow': { transition: motion('transform') },
            '&:hover': { bgcolor: alpha(theme.palette.primary.main, 0.1) },
            '&:hover .sc-arrow, .blueprint-card:hover & .sc-arrow': { transform: 'translateX(3px)' },
            '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 1 },
            '@media (pointer: coarse)': { minHeight: 44 },
          }}
        >
          {onAddToPlanner ? <PlaylistAddIcon aria-hidden="true" sx={{ fontSize: 16 }} /> : null}
          {onAddToPlanner ? t('Planner', 'Planificateur', 'Planer') : t('Simulate', 'Simuler', 'Simulieren')}
          {!onAddToPlanner && <ArrowForwardIcon className="sc-arrow" aria-hidden="true" sx={{ fontSize: 14 }} />}
        </Box>
        <CardIconAction
          active={isFavorite}
          onClick={() => onToggleFavorite(blueprint.id)}
          label={t('Favorite', 'Favori', 'Favorit')}
          icon={isFavorite ? <StarIcon /> : <StarBorderIcon />}
          color={theme.palette.warning.main}
        />
        {onToggleInventory && (
          <CardIconAction
            active={isInInventory}
            onClick={() => onToggleInventory(blueprint.id)}
            label={t('Inventory', 'Inventaire', 'Inventar')}
            icon={<Inventory2OutlinedIcon />}
            color={theme.palette.success.main}
          />
        )}
        {onToggleCompare && (
          <CardIconAction
            active={isCompared}
            onClick={() => onToggleCompare(blueprint)}
            label={t('Compare', 'Comparer', 'Vergleichen')}
            icon={<DifferenceOutlinedIcon />}
          />
        )}
        {organizationShareAction && (
          <AppTooltip content={organizationShareAction.tooltip}>
            <span>
              <CardIconAction
                active={organizationShareAction.selected}
                disabled={organizationShareAction.disabled || organizationShareAction.busy}
                onClick={() => organizationShareAction.onToggle(blueprint.id)}
                label={organizationShareAction.label}
                ariaLabel={organizationShareAction.ariaLabel}
                icon={
                  organizationShareAction.busy ? (
                    <AppProgressSpinner size={14} strokeWidth={4} />
                  ) : organizationShareAction.selected ? (
                    <GroupsIcon />
                  ) : (
                    <GroupsOutlinedIcon />
                  )
                }
              />
            </span>
          </AppTooltip>
        )}
        {(extraQuickActions ?? []).map((action) => (
          <AppTooltip key={action.key} content={action.tooltip}>
            <span>
              <CardIconAction
                active={Boolean(action.selected)}
                disabled={action.disabled || action.busy}
                onClick={() => action.onClick(blueprint.id)}
                label={action.label}
                ariaLabel={action.ariaLabel}
                icon={
                  action.busy ? (
                    <AppProgressSpinner size={14} strokeWidth={4} />
                  ) : action.avatarSrc ? (
                    <Avatar
                      src={action.avatarSrc}
                      alt={action.avatarAlt ?? action.label}
                      sx={{ width: 16, height: 16 }}
                    >
                      {(action.avatarAlt ?? action.label).charAt(0).toUpperCase()}
                    </Avatar>
                  ) : (
                    action.icon
                  )
                }
              />
            </span>
          </AppTooltip>
        ))}
      </Box>
    </Card>
  );
}, (prev, next) =>
  prev.blueprint === next.blueprint &&
  prev.isActive === next.isActive &&
  prev.isFavorite === next.isFavorite &&
  prev.isInInventory === next.isInInventory &&
  prev.actionsAlwaysVisible === next.actionsAlwaysVisible &&
  prev.isObtainable === next.isObtainable &&
  prev.buildShownAbove === next.buildShownAbove &&
  prev.isCompared === next.isCompared &&
  prev.onToggleCompare === next.onToggleCompare &&
  prev.organizationShareAction?.selected === next.organizationShareAction?.selected &&
  prev.organizationShareAction?.busy === next.organizationShareAction?.busy &&
  prev.organizationShareAction?.disabled === next.organizationShareAction?.disabled &&
  prev.organizationShareAction?.label === next.organizationShareAction?.label &&
  prev.organizationShareAction?.ariaLabel === next.organizationShareAction?.ariaLabel &&
  prev.organizationShareAction?.tooltip === next.organizationShareAction?.tooltip &&
  prev.extraQuickActions === next.extraQuickActions &&
  prev.resources === next.resources &&
  prev.priority === next.priority &&
  prev.onToggleFavorite === next.onToggleFavorite &&
  (prev.onToggleInventory === next.onToggleInventory || (!prev.onToggleInventory && !next.onToggleInventory)) &&
  prev.onAddToPlanner === next.onAddToPlanner
);

export function BlueprintGrid() {
  const [catalogueView, setCatalogueView] = useState<'rows' | 'cards'>('cards');
  const shipComponentBlueprintsEnabled = useFlag('ship-component-blueprints');
  const {
    activeBlueprint,
    setActiveBlueprint,
    favoriteIds,
    inventoryIds,
    toggleFavorite,
    toggleInventory,
    blueprints: allBlueprints,
    missionRewards,
    missionRewardsLoading,
    activeDataset,
    comparisonItems,
    addToComparison,
    removeFromComparison,
    ensureBlueprintDetailLoaded,
  } = useCraft();
  const {
    categoryFilter,
    searchQuery,
    librarySegment,
    manufacturerFilter,
    shipComponentFamilyFilter,
    shipComponentProfileFilter,
    shipComponentSizeFilter,
    shipComponentGradeFilter,
    legalityFilter,
    locationFilter,
    materialFilter,
    rarityFilter,
    slotCountFilter,
    craftTimeFilter,
    weaponTypeFilter,
    ammoTypeFilter,
    ammoFlavorFilter,
    armorTypeFilter,
    armorSlotFilter,
    acquisitionEmployerFilter,
    acquisitionScaleFilter,
    acquisitionStandingFilter,
    blueprintSort,
    setBlueprintSort,
    setSearchQuery,
  } = useFilters();
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const isDesktop = isTauriRuntime();

  const defaultInventoryIdSet = useMemo(() => new Set<string>(DEFAULT_INVENTORY_IDS), []);
  const hasOnlyDefaultInventory = useMemo(
    () => inventoryIds.length === 0 || inventoryIds.every((id) => defaultInventoryIdSet.has(id)),
    [inventoryIds, defaultInventoryIdSet],
  );

  const resources = activeDataset.resources;
  const allShipComponents = activeDataset.shipComponents?.entries ?? [];
  const favoriteIdSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const inventoryIdSet = useMemo(() => new Set(inventoryIds), [inventoryIds]);

  // Defer the (potentially large) blueprint/ship-component filtering off the
  // keystroke path: the search input stays responsive while the expensive
  // filter+sort runs at lower priority on the deferred query.
  const deferredSearchQuery = useDeferredValue(searchQuery);

  // Stable callbacks so the memoised BlueprintCard isn't invalidated on every
  // grid render (e.g. each keystroke). The inventory handler only changes when
  // the inventory set itself changes.
  const handleSelectBlueprint = useCallback(
    (bp: Blueprint | null) => startTransition(() => setActiveBlueprint(bp)),
    [setActiveBlueprint],
  );
  const handleToggleInventory = useCallback(
    (blueprintId: string) => {
      trackEvent('blueprint_inventory_cta_clicked', {
        action: inventoryIdSet.has(blueprintId) ? 'remove' : 'add',
      });
      toggleInventory(blueprintId);
    },
    [inventoryIdSet, toggleInventory],
  );

  const libraryStats = useMemo(() => ({
    blueprints: allBlueprints.length,
    manufacturers: new Set(allBlueprints.map((blueprint) => blueprint.manufacturer).filter(Boolean)).size,
    missionLinked: missionRewards?.blueprintAcquisitionGraph.length ?? 0,
  }), [allBlueprints, missionRewards]);

  // Cards compare at the neutral 500 baseline; a blueprint whose recipe is not
  // loaded yet joins the tray once its detail arrives.
  const comparedIds = useMemo(() => new Set(comparisonItems.map((item) => item.blueprintId)), [comparisonItems]);
  const [pendingCompareId, setPendingCompareId] = useState<string | null>(null);
  const compareAtBaseline = useCallback((blueprint: Blueprint) => {
    const assignments = Object.fromEntries(blueprint.slots.map((slot) => [slot.id, 500])) as Record<string, number | undefined>;
    addToComparison(calcQualityScore(blueprint, assignments), calcProjectedStats(blueprint, assignments), { blueprint, slotAssignments: assignments });
  }, [addToComparison]);
  const handleToggleCompare = useCallback((blueprint: Blueprint) => {
    const existing = comparisonItems.find((item) => item.blueprintId === blueprint.id);
    if (existing) { removeFromComparison(existing.id); return; }
    if (blueprint.detailsLoaded) { compareAtBaseline(blueprint); return; }
    setPendingCompareId(blueprint.id);
    void ensureBlueprintDetailLoaded(blueprint.id);
  }, [comparisonItems, compareAtBaseline, ensureBlueprintDetailLoaded, removeFromComparison]);
  useEffect(() => {
    if (!pendingCompareId) return;
    const blueprint = allBlueprints.find((candidate) => candidate.id === pendingCompareId);
    if (!blueprint?.detailsLoaded) return;
    setPendingCompareId(null);
    compareAtBaseline(blueprint);
  }, [allBlueprints, compareAtBaseline, pendingCompareId]);

  // Stabilized sets for the filteredBlueprints memo: only change when the
  // corresponding library segment is active, preventing a full grid reset
  // (and scroll position loss) when toggling a favorite/inventory item while
  // viewing a different segment.
  const filterFavoriteIdSet = useMemo(
    () => (librarySegment === 'favorites' ? favoriteIdSet : EMPTY_ID_SET),
    [librarySegment, favoriteIdSet],
  );
  const filterInventoryIdSet = useMemo(
    () => (librarySegment === 'inventory' ? inventoryIdSet : EMPTY_ID_SET),
    [librarySegment, inventoryIdSet],
  );
  const acquisitionByBlueprintId = useMemo(() => {
    const map = new Map<string, AcquisitionGraphEntry>();
    for (const entry of missionRewards?.blueprintAcquisitionGraph ?? []) {
      map.set(entry.blueprint.id, entry);
    }
    return map;
  }, [missionRewards]);

  const obtainableIds = useMemo(() => {
    return getObtainableBlueprintIds(missionRewards);
  }, [missionRewards]);

  // Build legality-based blueprint id set from acquisition graph (slim chunk)
  const legalityBlueprintIds = useMemo(() => {
    if (legalityFilter === 'all' || !missionRewards) return null;
    const ids = new Set<string>();
    for (const entry of missionRewards.blueprintAcquisitionGraph) {
      const hasMatch = entry.factions.some(
        (f) => f.faction?.factionType?.toLowerCase() === legalityFilter,
      );
      if (hasMatch) ids.add(entry.blueprint.id);
    }
    return ids;
  }, [legalityFilter, missionRewards]);

  // Build location-based blueprint id set from acquisition graph (slim chunk)
  const locationBlueprintIds = useMemo(() => {
    if (!locationFilter || !missionRewards) return null;
    const ids = new Set<string>();
    for (const entry of missionRewards.blueprintAcquisitionGraph) {
      if (entry.localities.includes(locationFilter)) ids.add(entry.blueprint.id);
    }
    return ids;
  }, [locationFilter, missionRewards]);

  const manufacturerCanonicalMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of activeDataset.manufacturers ?? []) {
      if (!entry?.manufacturer) continue;
      map.set(entry.manufacturer, entry.canonicalManufacturer ?? entry.manufacturer);
    }
    return map;
  }, [activeDataset.manufacturers]);

  const filteredBlueprints = useMemo(() => {
    let list = allBlueprints;

    // Library Segment
    if (librarySegment === 'inventory') {
      list = list.filter((bp) => filterInventoryIdSet.has(bp.id));
    } else if (librarySegment === 'favorites') {
      list = list.filter((bp) => filterFavoriteIdSet.has(bp.id));
    } else if (librarySegment === 'obtainable') {
      list = list.filter((bp) => obtainableIds.has(bp.id));
    }

    // Category
    if (categoryFilter !== 'all') {
      list = list.filter((bp) => bp.category === categoryFilter);
    }

    // Manufacturer
    if (manufacturerFilter) {
      list = list.filter((bp) => bp.manufacturer === manufacturerFilter);
    }

    if (materialFilter) {
      const normalizedMaterial = materialFilter
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      list = list.filter((bp) =>
        (bp.requiredResourceIds?.includes(normalizedMaterial) ?? false) ||
        recipeOptions(bp.slots).some((slot) => isResourceSlot(slot) && slot.requiredResource === materialFilter),
      );
    }

    // Legality
    if (legalityBlueprintIds) {
      list = list.filter((bp) => legalityBlueprintIds.has(bp.id));
    }

    // Location
    if (locationBlueprintIds) {
      list = list.filter((bp) => locationBlueprintIds.has(bp.id));
    }

    if (rarityFilter !== 'all') {
      list = list.filter((bp) =>
        rarityFilter === 'unknown' ? !bp.rarity : bp.rarity === rarityFilter,
      );
    }

    if (slotCountFilter !== 'all') {
      list = list.filter((bp) => String(bp.slotCount ?? bp.slots.length) === slotCountFilter);
    }

    if (craftTimeFilter !== 'all') {
      list = list.filter((bp) => getCraftTimeBucket(bp.craftTimeSecs) === craftTimeFilter);
    }

    if (weaponTypeFilter) {
      list = list.filter((bp) => bp.baseStats.weaponType === weaponTypeFilter);
    }

    if (ammoTypeFilter) {
      list = list.filter((bp) => bp.baseStats.ammoType === ammoTypeFilter);
    }

    if (ammoFlavorFilter) {
      list = list.filter((bp) => bp.baseStats.ammoFlavor === ammoFlavorFilter);
    }

    if (armorTypeFilter) {
      list = list.filter((bp) => bp.baseStats.armorType === armorTypeFilter);
    }

    if (armorSlotFilter) {
      list = list.filter((bp) => bp.baseStats.armorSlot === armorSlotFilter);
    }

    if (acquisitionEmployerFilter || acquisitionScaleFilter || acquisitionStandingFilter !== 'all') {
      list = list.filter((bp) => {
        const entry = acquisitionByBlueprintId.get(bp.id);
        if (!entry) return false;
        if (
          acquisitionEmployerFilter &&
          !entry.factions.some((faction) => faction.contractorDisplayName === acquisitionEmployerFilter)
        ) {
          return false;
        }
        if (acquisitionScaleFilter && !entry.derivedScales.includes(acquisitionScaleFilter)) {
          return false;
        }
        if (acquisitionStandingFilter !== 'all' && getStandingBucket(minimumDropStanding(entry)?.minReputation) !== acquisitionStandingFilter) {
          return false;
        }
        return true;
      });
    }

    // Search
    if (deferredSearchQuery.trim()) {
      const q = deferredSearchQuery.toLowerCase();
      list = list.filter((bp) => getBlueprintSearchHaystack(bp).includes(q));
    }

    return [...list].sort((left, right) => {
      const leftAcquisition = acquisitionByBlueprintId.get(left.id);
      const rightAcquisition = acquisitionByBlueprintId.get(right.id);

      switch (blueprintSort) {
        case 'newest-desc':
          return compareBlueprintRecency(left, right);
        case 'manufacturer-asc':
          return compareText(left.manufacturer, right.manufacturer) || compareText(left.name, right.name);
        case 'craft-time-asc':
          return left.craftTimeSecs - right.craftTimeSecs || compareText(left.name, right.name);
        case 'craft-time-desc':
          return right.craftTimeSecs - left.craftTimeSecs || compareText(left.name, right.name);
        case 'slot-count-desc':
          return (right.slotCount ?? right.slots.length) - (left.slotCount ?? left.slots.length) || compareText(left.name, right.name);
        case 'rarity-desc':
          return getRarityRank(right.rarity) - getRarityRank(left.rarity) || compareText(left.name, right.name);
        case 'acquisition-desc':
          return compareNumberDesc(leftAcquisition?.dropScore, rightAcquisition?.dropScore) || compareText(left.name, right.name);
        case 'damage-desc':
          return compareNumberDesc(left.baseStats.damage, right.baseStats.damage) || compareText(left.name, right.name);
        case 'range-desc':
          return compareNumberDesc(left.baseStats.effectiveRange, right.baseStats.effectiveRange) || compareText(left.name, right.name);
        case 'rate-of-fire-desc':
          return compareNumberDesc(left.baseStats.rateOfFire, right.baseStats.rateOfFire) || compareText(left.name, right.name);
        case 'magazine-desc':
          return compareNumberDesc(left.baseStats.magazineSize, right.baseStats.magazineSize) || compareText(left.name, right.name);
        case 'kinetic-desc':
          return compareNumberDesc(left.baseStats.damageResistanceKinetic, right.baseStats.damageResistanceKinetic) || compareText(left.name, right.name);
        case 'energy-desc':
          return compareNumberDesc(left.baseStats.damageResistanceEnergy, right.baseStats.damageResistanceEnergy) || compareText(left.name, right.name);
        case 'temp-max-desc':
          return compareNumberDesc(left.baseStats.temperatureMax, right.baseStats.temperatureMax) || compareText(left.name, right.name);
        case 'name-asc':
        default:
          return compareText(left.name, right.name);
      }
    });
  }, [
    acquisitionByBlueprintId,
    acquisitionEmployerFilter,
    acquisitionScaleFilter,
    acquisitionStandingFilter,
    allBlueprints,
    ammoFlavorFilter,
    ammoTypeFilter,
    armorSlotFilter,
    armorTypeFilter,
    blueprintSort,
    categoryFilter,
    craftTimeFilter,
    filterFavoriteIdSet,
    filterInventoryIdSet,
    legalityBlueprintIds,
    librarySegment,
    locationBlueprintIds,
    manufacturerFilter,
    materialFilter,
    obtainableIds,
    rarityFilter,
    deferredSearchQuery,
    slotCountFilter,
    weaponTypeFilter,
  ]);

  const { sentinelRef, visibleCount, initialCount } =
    useInfiniteScroll(filteredBlueprints, {
      getColumns: blueprintGetColumns,
      getScrollRoot: getMainContentScrollRoot,
    });

  const shipComponentFiltersBlocked =
    !shipComponentBlueprintsEnabled;

  const filteredShipComponents = useMemo(() => {
    if (shipComponentFiltersBlocked) {
      return [];
    }

    let list = allShipComponents.filter(isDisplayableShipComponent);

    if (manufacturerFilter) {
      const selectedCanonical =
        manufacturerCanonicalMap.get(manufacturerFilter) ?? manufacturerFilter;
      list = list.filter((component) => {
        const componentManufacturer = component.manufacturer;
        if (!componentManufacturer) {
          return false;
        }

        const componentCanonical =
          manufacturerCanonicalMap.get(componentManufacturer) ?? componentManufacturer;
        return (
          componentManufacturer === manufacturerFilter ||
          componentCanonical === selectedCanonical
        );
      });
    }

    if (shipComponentFamilyFilter) {
      list = list.filter((component) => component.family === shipComponentFamilyFilter);
    }

    if (shipComponentProfileFilter) {
      list = list.filter((component) => {
        const model = buildShipComponentCardModel(component);
        return model.profileKey === shipComponentProfileFilter;
      });
    }

    if (shipComponentSizeFilter) {
      list = list.filter(
        (component) =>
          String(component.identity?.attachDef?.size ?? '') === shipComponentSizeFilter,
      );
    }

    if (shipComponentGradeFilter) {
      list = list.filter(
        (component) =>
          String(component.identity?.attachDef?.grade ?? '') === shipComponentGradeFilter,
      );
    }

    if (deferredSearchQuery.trim()) {
      const q = deferredSearchQuery.toLowerCase();
      list = list.filter((component) => getShipComponentSearchHaystack(component).includes(q));
    }

    return list.sort(
      (left, right) =>
        compareText(left.manufacturer, right.manufacturer) ||
        compareText(left.name, right.name) ||
        compareText(left.family, right.family),
    );
  }, [
    allShipComponents,
    manufacturerCanonicalMap,
    manufacturerFilter,
    deferredSearchQuery,
    shipComponentFamilyFilter,
    shipComponentFiltersBlocked,
    shipComponentGradeFilter,
    shipComponentProfileFilter,
    shipComponentSizeFilter,
  ]);

  const emptyMessage = librarySegment === 'inventory'
    ? (inventoryIds.length === 0
      ? t('No blueprints in inventory.', 'Aucun blueprint dans l’inventaire.', 'Keine Blueprints im Inventar.')
      : t('No blueprints match your filters.', 'Aucun blueprint ne correspond aux filtres.'))
    : librarySegment === 'favorites'
      ? t('No favorites yet. Star a blueprint to save it here.', 'Aucun favori pour le moment.')
      : librarySegment === 'obtainable'
        ? (missionRewardsLoading
          ? t('Loading obtainable blueprints...', 'Chargement des blueprints obtenables...')
          : t('No obtainable blueprints found.', 'Aucun blueprint obtenable trouvé.'))
        : t('No blueprints found.', 'Aucun blueprint trouvé.');
  const normalizedSearchQuery = searchQuery.trim();
  const emptyDescription = normalizedSearchQuery
    ? t(
      `No results match “${normalizedSearchQuery}”.`,
      `Aucun résultat ne correspond à « ${normalizedSearchQuery} ».`,
    )
    : undefined;

  const hasVisibleBlueprints = filteredBlueprints.length > 0;
  const hasVisibleShipComponents = filteredShipComponents.length > 0;
  const isCompletelyEmpty = !hasVisibleBlueprints && !hasVisibleShipComponents;
  const shownBlueprintCount = useCountUp(filteredBlueprints.length);
  const shipCountText = !shipComponentFiltersBlocked
    ? ` · ${filteredShipComponents.length} ${t('ship components', 'composants de vaisseau', 'Schiffskomponenten')}`
    : '';
  // A new result set (filters, order or presentation) enters in a short stagger;
  // loading the next batch while scrolling keeps the same key, so nothing replays.
  const resultsKey = `${catalogueView}|${blueprintSort}|${filteredBlueprints.length}|${filteredBlueprints[0]?.id ?? ''}|${filteredBlueprints[filteredBlueprints.length - 1]?.id ?? ''}`;

  // Newest first reads build by build, so each build is named once above its
  // cards. Any other order mixes builds and each card keeps its own line.
  const visibleBlueprints = filteredBlueprints.slice(0, visibleCount);
  const buildGroups = blueprintSort !== 'newest-desc' ? null : visibleBlueprints.reduce<Blueprint[][]>((groups, blueprint) => {
    const last = groups[groups.length - 1];
    if (last && (last[0].introducedInBuild ?? null) === (blueprint.introducedInBuild ?? null)) last.push(blueprint);
    else groups.push([blueprint]);
    return groups;
  }, []);
  const buildHeading = (blueprint: Blueprint) => !blueprint.introducedInBuild
    ? t('Build unknown', 'Build inconnue', 'Build unbekannt')
    : `${blueprint.introductionIsBaseline
      ? t('Observed by build', 'Présent dès la build', 'Seit Build beobachtet')
      : t('Catalogue since build', 'Catalogue depuis la build', 'Im Katalog seit Build')} ${blueprint.introducedInBuild}`;
  const renderBlueprints = (blueprints: Blueprint[], offset: number, label: string) => (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: catalogueView === 'rows' ? 'repeat(auto-fill, minmax(min(470px, 100%), 1fr))' : 'repeat(auto-fill, minmax(min(var(--workspace-card-width), 100%), 1fr))',
        gap: 'var(--workspace-gap)',
      }}
      role="list"
      aria-label={label}
      className={catalogueView === 'rows' ? 'workspace-blueprint-register sc-stagger' : 'sc-stagger'}
    >
      {blueprints.map((blueprint, index) => (
        <BlueprintCard
          key={blueprint.id}
          blueprint={blueprint}
          isActive={activeBlueprint?.id === blueprint.id}
          isFavorite={favoriteIdSet.has(blueprint.id)}
          isInInventory={inventoryIdSet.has(blueprint.id)}
          // The "Obtainable" view holds nothing but mission rewards: the tag would repeat its name.
          isObtainable={librarySegment !== 'obtainable' && obtainableIds.has(blueprint.id)}
          isCompared={comparedIds.has(blueprint.id)}
          buildShownAbove={buildGroups !== null}
          resources={resources}
          priority={offset + index < initialCount}
          onSelect={handleSelectBlueprint}
          onToggleFavorite={toggleFavorite}
          onToggleInventory={handleToggleInventory}
          onToggleCompare={handleToggleCompare}
        />
      ))}
    </Box>
  );

  return (
    <PageLayout
      width="wide"
      sx={{ flex: '1 0 auto', minHeight: 0, animation: 'if-fade-in var(--motion-enter) var(--motion-ease) both' }}
    >
      <PageHeader
        title={t('Blueprints', 'Blueprints', 'Blueprints')}
        actions={(
          <HeaderStats
            label={t('Library summary', 'Résumé de la bibliothèque', 'Bibliotheksübersicht')}
            items={[
              { value: libraryStats.blueprints, label: libraryStats.blueprints === 1 ? 'blueprint' : 'blueprints' },
              { value: libraryStats.manufacturers, label: libraryStats.manufacturers === 1 ? t('manufacturer', 'fabricant', 'Hersteller') : t('manufacturers', 'fabricants', 'Hersteller') },
              { value: libraryStats.missionLinked, label: t('mission-linked', 'liés à des missions', 'mit Missionsbezug') },
            ]}
          />
        )}
      />

      <BlueprintExplorer />

      {/* Counts, order and presentation are one toolbar, directly above the results. */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
        <Typography variant="body2" sx={{ color: 'text.primary', fontWeight: 600 }}>
          <span aria-hidden="true">
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>{shownBlueprintCount.toLocaleString(lang === 'fr' ? 'fr-FR' : lang === 'de' ? 'de-DE' : 'en-US')}</span>{' '}
            {pluralWord(lang, filteredBlueprints.length, NOUNS.blueprint)}{shipCountText}
          </span>
          <span className="if-visually-hidden" aria-live="polite">{countLabel(lang, filteredBlueprints.length, NOUNS.blueprint)}{shipCountText}</span>
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <AppSelect
            value={blueprintSort}
            options={BLUEPRINT_SORT_OPTIONS.map((option) => ({ value: option.value, label: loc(option.label, lang) }))}
            onValueChange={(value) => { if (value) setBlueprintSort(value); }}
            ariaLabel={t('Sort blueprints', 'Trier les blueprints', 'Blueprints sortieren')}
            fieldSx={{ minWidth: 170 }}
            partSx={{ root: { minHeight: 34 } }}
          />
          <AppToggleGroup
            value={catalogueView}
            options={[
              { value: 'cards', label: t('Cards', 'Cartes', 'Karten') },
              { value: 'rows', label: t('Register', 'Registre', 'Register') },
            ]}
            onValueChange={(value) => setCatalogueView(value)}
            ariaLabel={t('Catalogue presentation', 'Présentation du catalogue', 'Katalogdarstellung')}
            partSx={{ button: { minHeight: 34, px: 1.5, fontSize: '0.8125rem' } }}
          />
        </Box>
      </Box>

      {/* ── Grid area — IntersectionObserver root ── */}
      <Box sx={{ pb: 4 }}>
        {isCompletelyEmpty ? (
          <SurfaceState
            title={emptyMessage}
            description={emptyDescription}
            actionLabel={normalizedSearchQuery ? t('Clear search', 'Effacer la recherche', 'Suche leeren') : undefined}
            onAction={normalizedSearchQuery ? () => setSearchQuery('') : undefined}
          />
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {hasVisibleBlueprints && (
                <Box>
                  <Box key={resultsKey} sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {buildGroups
                      ? buildGroups.map((group) => (
                        <Box key={group[0].introducedInBuild ?? 'unknown'} component="section" aria-label={buildHeading(group[0])} sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                          <Typography component="h2" sx={{ fontSize: '0.75rem', fontWeight: 600, color: 'text.secondary' }}>{buildHeading(group[0])}</Typography>
                          {renderBlueprints(group, visibleBlueprints.indexOf(group[0]), t('Blueprint list', 'Liste des blueprints', 'Blueprint-Liste'))}
                        </Box>
                      ))
                      : renderBlueprints(visibleBlueprints, 0, t('Blueprint list', 'Liste des blueprints', 'Blueprint-Liste'))}
                  </Box>
                  {/* Sentinel: triggers next batch when it enters the scroll container */}
                  {visibleCount < filteredBlueprints.length && (
                    <div ref={sentinelRef} style={{ height: 1 }} aria-hidden="true" />
                  )}
                </Box>
              )}

              {hasVisibleShipComponents && (
                <Box>
                  <Typography
                    sx={{
                      mb: 0.75,
                      color: 'text.secondary',
                      fontFamily: FONT_HEADING,
                      fontSize: '1.15rem',
                      fontWeight: 700,
                      letterSpacing: '-0.008em',
                    }}
                  >
                    {t('Ship Components', 'Composants de vaisseau', 'Schiffskomponenten')}
                  </Typography>
                  <Typography variant="body2" sx={{ mb: 1.5, color: 'text.secondary' }}>
                    {t(
                      'Prepared card profiles for future blueprint support. These entries are currently informational.',
                      'Cartes préparées pour les futurs blueprints. Ces entrées sont pour l’instant informatives.',
                      'Vorbereitete Karten für künftige Blueprints. Diese Einträge dienen vorerst nur zur Information.',
                    )}
                  </Typography>
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: {
                        xs: '1fr',
                        sm: 'repeat(2, 1fr)',
                        md: 'repeat(3, 1fr)',
                        lg: 'repeat(4, 1fr)',
                        xl: 'repeat(5, 1fr)',
                      },
                      gap: { xs: 1.5, sm: 2, lg: 3 },
                    }}
                    role="list"
                    aria-label={t('Ship component list', 'Liste des composants de vaisseau', 'Schiffskomponenten-Liste')}
                  >
                    {filteredShipComponents.map((component, index) => (
                      <ShipComponentCard
                        key={component.id}
                        component={component}
                        priority={index < 6}
                      />
                    ))}
                  </Box>
                </Box>
              )}
          </Box>
        )}

        {/* ── Inventory sync CTA — shown when inventory has only default blueprints ── */}
        {librarySegment === 'inventory' && hasOnlyDefaultInventory && (
            <Box
              sx={{
                mt: 3,
                py: { xs: 4, md: 5 },
                textAlign: 'center',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 1.5,
                border: '1px dashed',
                borderColor: 'divider',
                borderRadius: 1,
              }}
            >
              <Typography variant="subtitle1" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                {t('Sync your game inventory', 'Synchronisez votre inventaire de jeu')}
              </Typography>
              <Typography variant="body2" sx={{ color: 'text.disabled', maxWidth: 440 }}>
                {isDesktop && Boolean(user)
                  ? t(
                      'Scan your Star Citizen game logs to automatically detect all blueprints you own.',
                      'Analysez vos logs Star Citizen pour détecter automatiquement tous vos blueprints.',
                    )
                  : isDesktop && !user
                    ? t(
                        'Connect your Discord account on the Account page to enable game log sync.',
                        'Connectez votre compte Discord sur la page Compte pour activer la synchronisation.',
                      )
                    : t(
                        'Install the desktop app to sync blueprints directly from your Star Citizen logs.',
                        'Installez l’application de bureau pour synchroniser depuis vos logs Star Citizen.',
                      )}
              </Typography>
              {isDesktop && Boolean(user) ? (
                <SyncBlueprintsButton variant="contained" size="small" />
              ) : isDesktop && !user ? (
                <AppButton
                  variant="primary"
                  size="sm"
                  startIcon={<SyncIcon sx={{ fontSize: 14 }} />}
                  onClick={() => navigateToPath('/account', { mainView: 'account' })}
                  sx={{ fontWeight: 700 }}
                >
                  {t('Go to Account', 'Aller sur le Compte')}
                </AppButton>
              ) : (
                <AppButton
                  href="/api/desktop/latest-installer"
                  variant="primary"
                  size="sm"
                  startIcon={<DownloadOutlinedIcon sx={{ fontSize: 14 }} />}
                  sx={{ fontWeight: 700 }}
                >
                  {t('Download desktop app', 'Télécharger l’app bureau', 'Desktop-App herunterladen')}
                </AppButton>
              )}
            </Box>
        )}
      </Box>
    </PageLayout>
  );
}
