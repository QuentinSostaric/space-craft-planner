import { ValueFeedback } from '../ui/ValueFeedback';
import { Box, IconButton, Typography, alpha, useTheme, motion } from '../../ui/system';
import type { Theme } from '../../ui/system';
import { AddIcon, CloseIcon, RemoveIcon } from '../../ui/icons';
import { AppSlider } from '../ui/controls';
import { ResourceIcon } from '../ui/ResourceIcon';
import { GameIcon } from '../ui/GameIcon';
import { CATEGORY_ICON } from '../ui/categoryIcon';
import { loc, useI18n } from '../../i18n/I18nContext';
import { FONT_DISPLAY, FONT_MONO } from '../../theme';
import type { Blueprint, ItemCategory, ItemStats, MaterialSlot, NumericItemStatKey } from '../../types';
import {
  NUMERIC_ITEM_STAT_KEYS,
  STAT_LABELS,
  STAT_LOWER_IS_BETTER,
} from '../../types';
import { formatStatValue } from '../../utils/statFormatting';
import {
  clampQualityValue,
  formatSlotQuantity,
  getSlotRequirementName,
  isPlaceholderResourceSlot,
  isResourceSlot,
} from '../../utils/crafting';
import { BUILD_INDEX_MAX } from '../../hooks/useCraftSimulator';

const QUALITY_STEP = 50;

/** Quality → tone. Mirrors the thresholds used across the craft UI. */
export function qualityTone(theme: Theme, quality: number | undefined): string {
  if (quality == null) return theme.palette.text.disabled;
  if (quality >= 600) return theme.palette.success.main;
  if (quality >= 400) return theme.palette.primary.main;
  if (quality >= 200) return theme.palette.warning.main;
  return theme.palette.error.main;
}

/**
 * Simulator row: material, then its quality track with the optimal range drawn
 * on it, then a compact field. Value and minimum no longer get columns of their
 * own: the field shows the value and the caption carries the minimum.
 */
const SLOT_GRID = '26px minmax(0, 1fr) auto';

/** Lowest quality (as a percentage) from which a slot's modifiers apply. */
function optimalStartPercent(slot: MaterialSlot): number {
  const deadZoneEnd = slot.modifiers.length > 0 ? Math.min(...slot.modifiers.map((m) => m.qualityStart)) : 0;
  return Math.round((slot.minQuality ?? deadZoneEnd) / 10);
}

/** Explains the green range, only when a slot has a range narrower than the whole scale. */
export function SlotTableHint({ slots }: { slots: MaterialSlot[] }) {
  const { t } = useI18n();
  if (!slots.some((slot) => slot.modifiers.length > 0 && optimalStartPercent(slot) > 0)) return null;
  return (
    <Typography sx={{ px: 1.5, py: 1.25, fontSize: '0.75rem', color: 'text.secondary', lineHeight: 1.5 }}>
      {t(
        'The green range marks the material’s optimal quality.',
        'La plage verte indique la qualité optimale du matériau.',
        'Der grüne Bereich zeigt die optimale Qualität des Materials.',
      )}
    </Typography>
  );
}

export function SlotRow({
  slot,
  quality,
  onQualityChange,
  category,
}: {
  slot: MaterialSlot;
  quality: number | undefined;
  onQualityChange: (value: number | undefined) => void;
  category?: ItemCategory;
}) {
  const theme = useTheme();
  const { lang, t } = useI18n();

  const assigned = quality !== undefined;
  const current = quality ?? 500;
  const tone = qualityTone(theme, quality);
  const requirementName = getSlotRequirementName(slot);
  const optimalStart = optimalStartPercent(slot);
  const minQuality = slot.minQuality ?? 0;
  const meetsMin = minQuality === 0 || (assigned && current >= minQuality);
  const multiplier = slot.quantityMultiplier;
  const hasMultiplier = multiplier != null && multiplier > 1;

  // On an unassigned slot either stepper assigns the neutral 500 baseline —
  // stepping from an implicit value the row doesn't display would be arbitrary.
  const nudge = (delta: number) => onQualityChange(assigned ? clampQualityValue(current + delta) : 500);

  const optimalFrom = slot.modifiers.length > 0 ? optimalStart : null;
  const success = theme.palette.success.main;

  return (
    <Box
      role="listitem"
      className="workspace-slot"
      data-assigned={assigned}
      aria-label={`${requirementName} — ${loc(slot.label, lang)}`}
      sx={{
        position: 'relative',
        display: 'grid',
        gridTemplateColumns: SLOT_GRID,
        columnGap: 1.5,
        rowGap: 0.5,
        alignItems: 'center',
        px: 1.5,
        py: 1.25,
        borderBottom: (t: Theme) => `1px solid ${t.palette.ui.border}`,
        transition: motion('background-color'),
        '&:hover': { backgroundColor: (t: Theme) => alpha(t.palette.primary.main, 0.04) },
        '&:hover .slot-clear, &:focus-within .slot-clear': { opacity: 1 },
      }}
    >
      <Box
        aria-hidden
        sx={{
          gridColumn: 1,
          gridRow: { xs: 1, md: '1 / 3' },
          width: 26,
          height: 26,
          borderRadius: 'var(--sc-radius-control)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: `1px solid ${assigned ? theme.palette.ui.borderAccent : theme.palette.ui.border}`,
          backgroundColor: assigned ? alpha(theme.palette.primary.main, 0.1) : 'transparent',
          color: assigned ? 'primary.main' : 'text.disabled',
          transition: motion(['border-color', 'background-color', 'color']),
        }}
      >
        {isResourceSlot(slot) ? (
          <ResourceIcon name={slot.requiredResource} size={16} />
        ) : (
          <GameIcon name={category ? CATEGORY_ICON[category] : 'utilities'} size={14} />
        )}
      </Box>

        <Box sx={{ gridColumn: 2, gridRow: 1, display: 'flex', alignItems: 'baseline', gap: 1, minWidth: 0 }}>
          <Typography
            sx={{ minWidth: 0, fontSize: '0.8125rem', lineHeight: 1.3, color: 'text.secondary', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            <Box component="strong" sx={{ fontFamily: FONT_DISPLAY, fontWeight: 700, color: 'text.primary' }}>
              {isPlaceholderResourceSlot(slot) ? t('System slot', 'Slot système', 'System-Slot') : requirementName}
            </Box>
            {' · '}{loc(slot.label, lang)} · {formatSlotQuantity(slot)}
          </Typography>
          <Box sx={{ ml: 'auto', display: 'inline-flex', alignItems: 'baseline', gap: 0.75, flexShrink: 0, fontFamily: FONT_MONO, fontSize: '0.6875rem' }}>
            {minQuality > 0 && (
              <Box component="span" title={`${t('Minimum quality', 'Qualité minimum', 'Mindestqualität')} ${minQuality}`} sx={{ color: meetsMin ? 'success.main' : 'warning.main', fontWeight: 700 }}>
                min {minQuality}
              </Box>
            )}
            {hasMultiplier && (
              <Box component="span" title={t('Quantity multiplier', 'Multiplicateur de quantité', 'Mengenmultiplikator')} sx={{ color: 'text.disabled', fontWeight: 700 }}>×{multiplier}</Box>
            )}
            {/* A range covering the whole scale says nothing, so only a narrower one is written out. */}
            {optimalFrom !== 0 && (
              <Box component="span" sx={{ color: optimalFrom === null ? 'text.disabled' : 'success.main' }}>
                {optimalFrom === null
                  // Slots without modifiers still count in the quality index but move no stat.
                  ? t('no effect on stats', 'sans effet sur les statistiques', 'ohne Einfluss auf Werte')
                  : t(`opt. ${optimalFrom}–100%`, `opt. ${optimalFrom}–100 %`, `opt. ${optimalFrom}–100 %`)}
              </Box>
            )}
          </Box>
        </Box>

        <Box sx={{ gridColumn: { xs: '1 / -1', md: 2 }, gridRow: 2, display: 'flex', alignItems: 'center', gap: { xs: 0.5, md: 0 }, minWidth: 0, pt: { md: 0.25 } }}>
          <IconButton
            size="small"
            onClick={() => nudge(-QUALITY_STEP)}
            disabled={assigned && current <= 0}
            aria-label={t('Decrease quality', 'Réduire la qualité', 'Qualität verringern')}
            sx={{ display: { xs: 'inline-flex', md: 'none' }, minWidth: 44, minHeight: 44, flexShrink: 0 }}
          >
            <RemoveIcon sx={{ fontSize: 15 }} />
          </IconButton>
          {/* The slider needs a sized flex parent: PrimeReact's track is width-driven. */}
          <Box
            className="slot-track"
            sx={{
              flex: 1, minWidth: 0, position: 'relative',
              '&:focus-within .slot-bubble, &:active .slot-bubble': { opacity: 1, transform: 'translate(-50%, 0)' },
            }}
          >
            {assigned && (
              <Box
                aria-hidden="true"
                className="slot-bubble"
                sx={{
                  position: 'absolute', left: `${current / 10}%`, bottom: 'calc(100% + 8px)', transform: 'translate(-50%, 3px)',
                  px: 0.625, py: 0.125, borderRadius: 'var(--sc-radius-control)', backgroundColor: tone, color: theme.palette.background.default,
                  fontFamily: FONT_MONO, fontSize: '0.6875rem', fontWeight: 700, lineHeight: 1.4, pointerEvents: 'none', opacity: 0, whiteSpace: 'nowrap', zIndex: 1,
                  transition: motion(['opacity', 'transform']),
                }}
              >
                {current}
              </Box>
            )}
            <AppSlider
              min={0}
              max={1000}
              step={QUALITY_STEP}
              value={assigned ? current : 0}
              onValueChange={(value) => onQualityChange(clampQualityValue(value))}
              label={t(`Quality for ${requirementName}`, `Qualité pour ${requirementName}`, `Qualität für ${requirementName}`)}
              formatValue={(value) => t(
                assigned ? `${Math.round(value / 10)}% quality, ${value} of 1000` : 'Quality not assigned',
                assigned ? `${Math.round(value / 10)} % de qualité, ${value} sur 1000` : 'Qualité non définie',
                assigned ? `${Math.round(value / 10)} % Qualität, ${value} von 1000` : 'Qualität nicht festgelegt',
              )}
              sx={{
                width: '100%',
                minWidth: 0,
                '& > div:first-of-type': { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' },
              }}
              partSx={{
                // The optimal range is drawn on the track itself, so the target
                // reads without the caption.
                root: {
                  height: 6,
                  borderRadius: '999px',
                  border: 'none',
                  background: optimalFrom === null
                    ? theme.palette.ui.surface3
                    : `linear-gradient(to right, ${theme.palette.ui.surface3} 0 ${optimalFrom}%, ${alpha(success, 0.32)} ${optimalFrom}% 100%)`,
                },
                range: { borderRadius: '999px', backgroundColor: assigned ? alpha(tone, 0.85) : 'transparent' },
                handle: {
                  width: 16,
                  height: 16,
                  borderRadius: '50%',
                  border: `3px solid ${assigned ? tone : theme.palette.text.secondary}`,
                  backgroundColor: theme.palette.ui.bgElev,
                  boxShadow: '0 1px 4px rgba(0,0,0,0.35)',
                },
              }}
            />
          </Box>
          <IconButton
            size="small"
            onClick={() => nudge(QUALITY_STEP)}
            disabled={assigned && current >= 1000}
            aria-label={t('Increase quality', 'Augmenter la qualité', 'Qualität erhöhen')}
            sx={{ display: { xs: 'inline-flex', md: 'none' }, minWidth: 44, minHeight: 44, flexShrink: 0 }}
          >
            <AddIcon sx={{ fontSize: 15 }} />
          </IconButton>
        </Box>

      <Box sx={{ gridColumn: 3, gridRow: { xs: 1, md: '1 / 3' }, display: 'flex', alignItems: 'center', gap: 0.25 }}>
        <Box
          component="input"
          type="number"
          min={0}
          max={1000}
          step={QUALITY_STEP}
          value={assigned ? Math.round(current) : ''}
          placeholder="–"
          aria-label={t(
            `Quality value for ${requirementName}`,
            `Valeur qualité pour ${requirementName}`,
            `Qualitätswert für ${requirementName}`,
          )}
          onChange={(event: { currentTarget: { value: string } }) => {
            if (event.currentTarget.value === '') {
              onQualityChange(undefined);
              return;
            }
            onQualityChange(clampQualityValue(Number(event.currentTarget.value)));
          }}
          sx={{
            width: { xs: 64, md: 72 },
            height: { xs: 44, md: 32 },
            border: `1px solid ${theme.palette.ui.borderStrong}`,
            borderRadius: 'var(--sc-radius-control)',
            backgroundColor: alpha(theme.palette.background.default, 0.4),
            color: assigned ? 'text.primary' : 'text.disabled',
            fontFamily: FONT_MONO,
            fontSize: '0.8125rem',
            fontWeight: 600,
            fontVariantNumeric: 'tabular-nums',
            textAlign: 'right',
            px: 1,
            transition: motion('border-color'),
            '&:focus-visible': { outline: 'none', borderColor: 'primary.main' },
          }}
        />
        <IconButton
          className="slot-clear"
          size="small"
          onClick={() => onQualityChange(undefined)}
          disabled={!assigned}
          aria-label={t('Clear this slot', 'Vider ce slot', 'Slot leeren')}
          title={t('Clear this slot', 'Vider ce slot', 'Slot leeren')}
          sx={{
            minWidth: { xs: 44, md: 24 },
            minHeight: { xs: 44, md: 24 },
            p: 0,
            color: 'text.disabled',
            opacity: { xs: 1, md: 0 },
            transition: motion('opacity'),
            '&:hover, &:focus-visible': { color: 'primary.main', opacity: 1 },
          }}
        >
          <CloseIcon sx={{ fontSize: 13 }} />
        </IconButton>
      </Box>
    </Box>
  );
}

// ─── Projected result ─────────────────────────────────────────────────────────

export function BuildIndexKnob({ score, color }: { score: number; color: string }) {
  const theme = useTheme();
  const { t } = useI18n();
  const size = 112;
  const stroke = 9;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <Box sx={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={theme.palette.ui.surface3} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - Math.max(0, Math.min(BUILD_INDEX_MAX, score)) / BUILD_INDEX_MAX)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: motion(['stroke-dashoffset', 'stroke'], 'enter') }}
        />
      </svg>
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Typography
          sx={{
            fontFamily: FONT_DISPLAY,
            fontWeight: 800,
            // Four digits now fit inside the ring, so the type has to come down
            // a step from the 2rem the two-digit 0–100 index used.
            fontSize: '1.625rem',
            lineHeight: 1,
            color: 'text.primary',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <ValueFeedback value={score} />
        </Typography>
        <Typography
          sx={{
            fontFamily: FONT_MONO,
            fontSize: '0.6875rem',
            textAlign: 'center',
            maxWidth: 90,
            lineHeight: 1.25,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: 'text.disabled',
            mt: 0.25,
          }}
        >
          {t('Build index', 'Indice de qualité', 'Build-Index')}
        </Typography>
      </Box>
    </Box>
  );
}

interface StatMeter {
  key: NumericItemStatKey;
  label: string;
  base: number;
  final: number;
  deltaPct: number;
  fillBase: number;
  fillFinal: number;
  improved: boolean;
  neutral: boolean;
}

export function buildStatMeters(
  blueprint: Blueprint,
  projectedStats: ItemStats,
  lang: 'en' | 'fr' | 'de',
): StatMeter[] {
  const base = blueprint.baseStats;
  return NUMERIC_ITEM_STAT_KEYS.filter((key) => typeof base[key] === 'number' && base[key] !== 0)
    .map((key) => {
      const baseVal = base[key] as number;
      const finalVal = typeof projectedStats[key] === 'number' ? (projectedStats[key] as number) : baseVal;
      const delta = finalVal - baseVal;
      const lowerIsBetter = STAT_LOWER_IS_BETTER.has(key);
      const maxRef = Math.max(Math.abs(baseVal), Math.abs(finalVal)) * 1.15 || 1;
      const labelObj = STAT_LABELS[key] ?? { en: String(key), fr: String(key) };
      return {
        key,
        label: loc(labelObj, lang),
        base: baseVal,
        final: finalVal,
        deltaPct: baseVal !== 0 ? (finalVal / baseVal - 1) * 100 : 0,
        fillBase: Math.min(100, (Math.abs(baseVal) / maxRef) * 100),
        fillFinal: Math.min(100, (Math.abs(finalVal) / maxRef) * 100),
        improved: lowerIsBetter ? delta < 0 : delta > 0,
        neutral: Math.abs(baseVal !== 0 ? (finalVal / baseVal - 1) * 100 : 0) < 0.005,
      };
    });
}

export function StatMeterRow({ meter }: { meter: StatMeter }) {
  const theme = useTheme();
  const { t } = useI18n();
  const color = meter.neutral
    ? theme.palette.text.disabled
    : meter.improved
      ? theme.palette.success.main
      : theme.palette.error.main;
  const outcome = meter.neutral
    ? t('Unchanged', 'Inchangé', 'Unverändert')
    : meter.improved
      ? t('Improved', 'Amélioré', 'Verbessert')
      : t('Degraded', 'Dégradé', 'Verschlechtert');

  return (
    <Box component="article" aria-label={`${meter.label}: ${outcome}`} sx={{ minWidth: 0 }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 0.625, mb: 0.375 }}>
        <Typography
          sx={{ fontSize: '0.75rem', fontWeight: 600, color: 'text.secondary', overflowWrap: 'anywhere' }}
        >
          {meter.label}
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5, flexShrink: 0, fontFamily: FONT_MONO }}>
          {/* An unchanged stat shows its value once; the base appears when there is something to compare. */}
          {!meter.neutral && (
            <>
              <Typography
                title={t('Base value', 'Valeur de base', 'Basiswert')}
                sx={{ fontSize: '0.6875rem', color: 'text.disabled' }}
              >
                {formatStatValue(meter.key, meter.base)}
              </Typography>
              <Typography sx={{ fontSize: '0.6875rem', color: 'text.disabled' }}>→</Typography>
            </>
          )}
          <Typography
            title={t('Projected value', 'Valeur projetée', 'Voraussichtlicher Wert')}
            sx={{ fontSize: '0.72rem', fontWeight: 700, color: 'text.primary' }}
          >
            <ValueFeedback value={formatStatValue(meter.key, meter.final)} />
          </Typography>
          {!meter.neutral && (
            <Typography sx={{ fontSize: '0.6875rem', fontWeight: 700, color }}>
              {`${meter.improved ? '▲' : '▼'}${Math.abs(meter.deltaPct).toFixed(0)}%`}
            </Typography>
          )}
        </Box>
      </Box>
      <Box
        sx={{
          position: 'relative',
          height: 3,
          borderRadius: '2px',
          overflow: 'hidden',
          backgroundColor: (tt: Theme) => alpha(tt.palette.text.primary, 0.08),
        }}
      >
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            width: `${meter.fillBase}%`,
            backgroundColor: (tt: Theme) => alpha(tt.palette.text.secondary, 0.28),
          }}
        />
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            width: `${meter.fillFinal}%`,
            backgroundColor: meter.neutral ? theme.palette.primary.main : color,
            opacity: 0.85,
            transition: motion('width', 'enter'),
          }}
        />
      </Box>
    </Box>
  );
}
