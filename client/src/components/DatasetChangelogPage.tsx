import { Box, Paper, Stack, Typography, alpha, useTheme } from '../ui/system';
import type { Theme } from '../ui/system';
import { Table, TableBody, TableCell, TableHead, TableRow } from './ui/primitives';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchPublishedDatasetById } from '../hooks/gameDataApi';
import { useI18n } from '../i18n/I18nContext';
import { useCraft } from '../store/CraftContext';
import { FONT_DISPLAY, FONT_MONO, TEXT_LABEL_SM } from '../theme';
import type {
  Blueprint,
  DatasetSummary,
  GppModifier,
  GameDataset,
  ItemStats,
  Lang,
  LocalizedString,
  Resource,
} from '../types';
import { CATEGORY_LABELS, GPP_LABELS, GPP_LOWER_IS_BETTER, STAT_LABELS, STAT_LOWER_IS_BETTER } from '../types';
import { AppChip } from './ui/data-display/AppChip';
import { AppButton, AppSelect, AppTextField } from './ui/controls';
import { AppDialog } from './ui/overlays/AppDialog';
import { SurfaceState } from './ui/feedback';
import { PageHeader, PageLayout } from './ui/page';
import './changelog-focus.css';

function compareDatasetSummaries(a: DatasetSummary, b: DatasetSummary) {
  const channelOrder = a.channel.localeCompare(b.channel);
  if (channelOrder !== 0) return channelOrder;
  const dateA = Date.parse(a.updatedAt ?? a.importedAt ?? '') || 0;
  const dateB = Date.parse(b.updatedAt ?? b.importedAt ?? '') || 0;
  if (dateA !== dateB) return dateB - dateA;
  const buildA = Number(a.buildNumber ?? 0);
  const buildB = Number(b.buildNumber ?? 0);
  if (buildA !== buildB) return buildB - buildA;
  return b.version.localeCompare(a.version, undefined, { numeric: true, sensitivity: 'base' });
}

/** Category ids are data keys; show the translated category name instead. */
function typeLabel(type: string, lang: Lang): string {
  const label = (CATEGORY_LABELS as Record<string, { en: string; fr: string; de?: string } | undefined>)[type];
  if (label) return loc(label, lang);
  if (type === 'resource') return lang === 'fr' ? 'Ressource' : lang === 'de' ? 'Ressource' : 'Resource';
  return type;
}

function datasetOptionLabel(dataset: DatasetSummary | GameDataset) {
  return `${dataset.channel.toUpperCase()} ${dataset.version}${dataset.buildNumber ? ` #${dataset.buildNumber}` : ''}`;
}

function stableStringify(value: unknown): string {
  if (value == null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const objectValue = value as Record<string, unknown>;
  return `{${Object.keys(objectValue).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(objectValue[key])}`).join(',')}}`;
}

function loc(label: LocalizedString | undefined, lang: Lang) {
  return label?.[lang] ?? label?.en ?? '';
}

function statLabel(stat: string, lang: Lang) {
  return loc(STAT_LABELS[stat as keyof ItemStats], lang) || stat;
}

function gppLabel(gppId: string, lang: Lang) {
  return loc(GPP_LABELS[gppId], lang) || gppId.replace(/^GPP_/, '').replaceAll('_', ' ');
}

function formatScalar(value: unknown) {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? String(value) : String(Math.round(value * 1000) / 1000);
  }
  if (value == null || value === '') return '-';
  return String(value);
}

function formatDelta(before: unknown, after: unknown) {
  if (typeof before !== 'number' || typeof after !== 'number' || before === 0) return null;
  const pct = Math.round(((after / before) - 1) * 1000) / 10;
  if (Math.abs(pct) < 0.05) return null;
  return `${pct > 0 ? '+' : ''}${Number.isInteger(pct) ? pct.toFixed(0) : pct.toFixed(1)}%`;
}

function formatModifierValue(value: number, modifierType: GppModifier['modifierType'] = 'multiplier') {
  if (modifierType === 'additive') {
    return `${value > 0 ? '+' : ''}${Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1)}`;
  }
  const pct = Math.round((value - 1) * 1000) / 10;
  return `${pct > 0 ? '+' : ''}${Number.isInteger(pct) ? pct.toFixed(0) : pct.toFixed(1)}%`;
}

function modifierRangeText(modifier: Pick<GppModifier, 'modAtMin' | 'modAtMax' | 'modifierType'>) {
  return `${formatModifierValue(modifier.modAtMin, modifier.modifierType)} <-> ${formatModifierValue(modifier.modAtMax, modifier.modifierType)}`;
}

function modifierScore(modifier: Pick<GppModifier, 'modAtMin' | 'modAtMax'>) {
  return (modifier.modAtMin + modifier.modAtMax) / 2;
}

function collectModifierRanges(blueprint: Blueprint, lang: Lang) {
  const byGpp = new Map<string, { gppId: string; label: string; modAtMin: number; modAtMax: number; modifierType: GppModifier['modifierType'] }>();
  for (const slot of blueprint.slots ?? []) {
    for (const modifier of slot.modifiers ?? []) {
      const current = byGpp.get(modifier.gppId);
      if (!current) {
        byGpp.set(modifier.gppId, {
          gppId: modifier.gppId,
          label: gppLabel(modifier.gppId, lang),
          modAtMin: modifier.modAtMin,
          modAtMax: modifier.modAtMax,
          modifierType: modifier.modifierType,
        });
        continue;
      }
      current.modAtMin = Math.min(current.modAtMin, modifier.modAtMin);
      current.modAtMax = Math.max(current.modAtMax, modifier.modAtMax);
    }
  }
  return [...byGpp.values()].sort((a, b) => a.label.localeCompare(b.label));
}

function statEntries(blueprint: Blueprint, lang: Lang) {
  return Object.entries(blueprint.baseStats ?? {})
    .filter(([key, value]) => key !== 'displayName' && value != null && value !== '')
    .map(([key, value]) => `${statLabel(key, lang)}: ${formatScalar(value)}`)
    .sort((a, b) => a.localeCompare(b));
}

function changedStatEntries(before: Blueprint, after: Blueprint, lang: Lang) {
  const beforeStats = before.baseStats ?? {};
  const afterStats = after.baseStats ?? {};
  const keys = new Set([...Object.keys(beforeStats), ...Object.keys(afterStats)]);
  return [...keys]
    .filter((key) => key !== 'displayName' && stableStringify(beforeStats[key as keyof ItemStats]) !== stableStringify(afterStats[key as keyof ItemStats]))
    .map((key) => `${statLabel(key, lang)}: ${formatScalar(beforeStats[key as keyof ItemStats])} -> ${formatScalar(afterStats[key as keyof ItemStats])}`)
    .sort((a, b) => a.localeCompare(b));
}

function changedModifierEntries(before: Blueprint, after: Blueprint, lang: Lang) {
  const beforeMods = new Map(collectModifierRanges(before, lang).map((modifier) => [modifier.label, modifier]));
  const afterMods = new Map(collectModifierRanges(after, lang).map((modifier) => [modifier.label, modifier]));
  const labels = new Set([...beforeMods.keys(), ...afterMods.keys()]);
  return [...labels]
    .map((label) => {
      const previous = beforeMods.get(label);
      const next = afterMods.get(label);
      if (previous && next && previous.modAtMin === next.modAtMin && previous.modAtMax === next.modAtMax) return null;
      if (!previous && next) return `${label} modifier: added ${modifierRangeText(next)}`;
      if (previous && !next) return `${label} modifier: removed ${modifierRangeText(previous)}`;
      if (previous && next) return `${label} modifier: previous ${modifierRangeText(previous)}, new ${modifierRangeText(next)}`;
      return null;
    })
    .filter((entry): entry is string => Boolean(entry))
    .sort((a, b) => a.localeCompare(b));
}

function allModifierEntries(blueprint: Blueprint, lang: Lang) {
  return collectModifierRanges(blueprint, lang).map((modifier) => `${modifier.label} modifier: ${modifierRangeText(modifier)}`);
}

function materialChanged(before: Blueprint, after: Blueprint) {
  return stableStringify(blueprintMaterialSignature(before)) !== stableStringify(blueprintMaterialSignature(after));
}

type ChangeStatus = 'Added' | 'Changed' | 'Removed';
type StatusFilter = 'all' | ChangeStatus;
type ChangeDomain = 'stats' | 'modifiers' | 'materials' | 'craft' | 'identity' | 'resources';
type DomainFilter = 'all' | ChangeDomain;
type ImpactFilter = 'all' | 'buffs' | 'nerfs' | 'neutral';
type SortOption = 'status' | 'name' | 'type';
type ChangeTone = 'positive' | 'negative' | 'neutral' | 'added' | 'removed';

interface StructuredChangeDetail {
  id: string;
  domain: ChangeDomain;
  label: string;
  before?: string;
  after?: string;
  delta?: string | null;
  tone: ChangeTone;
}

interface FlatChangeRow {
  id: string;
  name: string;
  type: string;
  status: ChangeStatus;
  details: string;
  detailItems: StructuredChangeDetail[];
  domains: ChangeDomain[];
  impact: ImpactFilter;
}

function toneFromStatChange(key: string, before: unknown, after: unknown): ChangeTone {
  if (typeof before !== 'number' || typeof after !== 'number' || before === after) return 'neutral';
  const lowerIsBetter = STAT_LOWER_IS_BETTER.has(key as never);
  const improved = lowerIsBetter ? after < before : after > before;
  return improved ? 'positive' : 'negative';
}

function toneFromModifierChange(gppId: string, before: Pick<GppModifier, 'modAtMin' | 'modAtMax'> | null, after: Pick<GppModifier, 'modAtMin' | 'modAtMax'> | null): ChangeTone {
  if (!before && after) return 'added';
  if (before && !after) return 'removed';
  if (!before || !after) return 'neutral';
  const beforeScore = modifierScore(before);
  const afterScore = modifierScore(after);
  if (beforeScore === afterScore) return 'neutral';
  const lowerIsBetter = GPP_LOWER_IS_BETTER.has(gppId);
  const improved = lowerIsBetter ? afterScore < beforeScore : afterScore > beforeScore;
  return improved ? 'positive' : 'negative';
}

function computeImpact(detailItems: StructuredChangeDetail[]): ImpactFilter {
  if (detailItems.some((item) => item.tone === 'positive')) return 'buffs';
  if (detailItems.some((item) => item.tone === 'negative')) return 'nerfs';
  return 'neutral';
}

function domainsFromDetails(detailItems: StructuredChangeDetail[]) {
  return [...new Set(detailItems.map((item) => item.domain))];
}

function structuredAddedBlueprintDetails(blueprint: Blueprint, lang: Lang): StructuredChangeDetail[] {
  const modifiers = collectModifierRanges(blueprint, lang).map((modifier) => ({
    id: `modifier-${modifier.label}`,
    domain: 'modifiers' as const,
    label: modifier.label,
    after: modifierRangeText(modifier),
    tone: 'added' as const,
  }));
  const stats = Object.entries(blueprint.baseStats ?? {})
    .filter(([key, value]) => key !== 'displayName' && value != null && value !== '')
    .map(([key, value]) => ({
      id: `stat-${key}`,
      domain: 'stats' as const,
      label: statLabel(key, lang),
      after: formatScalar(value),
      tone: 'added' as const,
    }));
  return [...modifiers, ...stats].sort((a, b) => a.domain.localeCompare(b.domain) || a.label.localeCompare(b.label));
}

function structuredRemovedBlueprintDetails(blueprint: Blueprint, lang: Lang): StructuredChangeDetail[] {
  return structuredAddedBlueprintDetails(blueprint, lang).map((item) => ({
    ...item,
    before: item.after,
    after: undefined,
    tone: 'removed',
  }));
}

function structuredChangedBlueprintDetails(before: Blueprint, after: Blueprint, lang: Lang): StructuredChangeDetail[] {
  const detailItems: StructuredChangeDetail[] = [];
  const beforeMods = new Map(collectModifierRanges(before, lang).map((modifier) => [modifier.label, modifier]));
  const afterMods = new Map(collectModifierRanges(after, lang).map((modifier) => [modifier.label, modifier]));
  const modifierLabels = new Set([...beforeMods.keys(), ...afterMods.keys()]);
  for (const label of modifierLabels) {
    const previous = beforeMods.get(label) ?? null;
    const next = afterMods.get(label) ?? null;
    if (previous && next && previous.modAtMin === next.modAtMin && previous.modAtMax === next.modAtMax) continue;
    detailItems.push({
      id: `modifier-${label}`,
      domain: 'modifiers',
      label,
      before: previous ? modifierRangeText(previous) : undefined,
      after: next ? modifierRangeText(next) : undefined,
      tone: toneFromModifierChange(previous?.gppId ?? next?.gppId ?? label, previous, next),
    });
  }

  const beforeStats = before.baseStats ?? {};
  const afterStats = after.baseStats ?? {};
  const statKeys = new Set([...Object.keys(beforeStats), ...Object.keys(afterStats)]);
  for (const key of statKeys) {
    if (key === 'displayName' || stableStringify(beforeStats[key as keyof ItemStats]) === stableStringify(afterStats[key as keyof ItemStats])) continue;
    detailItems.push({
      id: `stat-${key}`,
      domain: 'stats',
      label: statLabel(key, lang),
      before: formatScalar(beforeStats[key as keyof ItemStats]),
      after: formatScalar(afterStats[key as keyof ItemStats]),
      delta: formatDelta(beforeStats[key as keyof ItemStats], afterStats[key as keyof ItemStats]),
      tone: toneFromStatChange(key, beforeStats[key as keyof ItemStats], afterStats[key as keyof ItemStats]),
    });
  }

  if (materialChanged(before, after)) {
    detailItems.push({ id: 'materials', domain: 'materials', label: 'Materials', after: 'changed', tone: 'neutral' });
  }
  if (before.craftTimeSecs !== after.craftTimeSecs) {
    detailItems.push({
      id: 'craft-time',
      domain: 'craft',
      label: 'Craft time',
      before: `${before.craftTimeSecs}s`,
      after: `${after.craftTimeSecs}s`,
      delta: formatDelta(before.craftTimeSecs, after.craftTimeSecs),
      tone: before.craftTimeSecs < after.craftTimeSecs ? 'negative' : 'positive',
    });
  }
  if (before.name !== after.name) {
    detailItems.push({ id: 'name', domain: 'identity', label: 'Name', before: before.name, after: after.name, tone: 'neutral' });
  }
  if (before.category !== after.category) {
    detailItems.push({ id: 'type', domain: 'identity', label: 'Type', before: before.category, after: after.category, tone: 'neutral' });
  }

  return detailItems.sort((a, b) => a.domain.localeCompare(b.domain) || a.label.localeCompare(b.label));
}

function resourceDetailItems(status: ChangeStatus, before: Resource | null, after: Resource | null): StructuredChangeDetail[] {
  if (status === 'Added' && after) return [{ id: 'resource-added', domain: 'resources', label: 'Resource entry', after: after.description || after.visualStatus || 'added', tone: 'added' }];
  if (status === 'Removed' && before) return [{ id: 'resource-removed', domain: 'resources', label: 'Resource entry', before: before.description || before.visualStatus || 'removed', tone: 'removed' }];
  if (!before || !after) return [];
  const detailItems: StructuredChangeDetail[] = [];
  if (before.name !== after.name) detailItems.push({ id: 'name', domain: 'resources', label: 'Name', before: before.name, after: after.name, tone: 'neutral' });
  if (before.description !== after.description) detailItems.push({ id: 'description', domain: 'resources', label: 'Description', after: 'changed', tone: 'neutral' });
  if (before.visualKind !== after.visualKind) detailItems.push({ id: 'visual-kind', domain: 'resources', label: 'Visual type', before: before.visualKind ?? '-', after: after.visualKind ?? '-', tone: 'neutral' });
  if (before.visualStatus !== after.visualStatus) detailItems.push({ id: 'visual-status', domain: 'resources', label: 'Visual status', before: before.visualStatus ?? '-', after: after.visualStatus ?? '-', tone: 'neutral' });
  if (stableStringify(before.visual) !== stableStringify(after.visual)) detailItems.push({ id: 'visual', domain: 'resources', label: 'Visual', after: 'changed', tone: 'neutral' });
  return detailItems;
}

function buildBlueprintDetails(status: ChangeStatus, before: Blueprint | null, after: Blueprint | null, lang: Lang) {
  if (status === 'Added' && after) {
    const parts = [...allModifierEntries(after, lang), ...statEntries(after, lang)];
    return parts.length > 0 ? parts.join('; ') : 'No stats or modifiers exposed';
  }

  if (status === 'Removed' && before) {
    const parts = [...allModifierEntries(before, lang), ...statEntries(before, lang)];
    return parts.length > 0 ? `Previous: ${parts.join('; ')}` : 'Removed from target dataset';
  }

  if (before && after) {
    const parts = [...changedModifierEntries(before, after, lang), ...changedStatEntries(before, after, lang)];
    if (materialChanged(before, after)) parts.push('materials changed');
    if (before.craftTimeSecs !== after.craftTimeSecs) parts.push(`craft time: ${before.craftTimeSecs}s -> ${after.craftTimeSecs}s`);
    if (before.name !== after.name) parts.push(`name: ${before.name} -> ${after.name}`);
    if (before.category !== after.category) parts.push(`type: ${before.category} -> ${after.category}`);
    return parts.length > 0 ? parts.join('; ') : 'Changed';
  }

  return '';
}

function buildBlueprintDetailItems(status: ChangeStatus, before: Blueprint | null, after: Blueprint | null, lang: Lang) {
  if (status === 'Added' && after) return structuredAddedBlueprintDetails(after, lang);
  if (status === 'Removed' && before) return structuredRemovedBlueprintDetails(before, lang);
  if (before && after) return structuredChangedBlueprintDetails(before, after, lang);
  return [];
}

function resourceDetails(status: ChangeStatus, before: Resource | null, after: Resource | null) {
  if (status === 'Added' && after) return after.description || after.visualStatus || 'New resource entry';
  if (status === 'Removed' && before) return before.description || before.visualStatus || 'Removed resource entry';
  if (before && after) {
    const parts: string[] = [];
    if (before.name !== after.name) parts.push(`name: ${before.name} -> ${after.name}`);
    if (before.description !== after.description) parts.push('description changed');
    if (before.visualKind !== after.visualKind) parts.push(`visual type: ${before.visualKind ?? '-'} -> ${after.visualKind ?? '-'}`);
    if (before.visualStatus !== after.visualStatus) parts.push(`visual status: ${before.visualStatus ?? '-'} -> ${after.visualStatus ?? '-'}`);
    if (stableStringify(before.visual) !== stableStringify(after.visual)) parts.push('visual changed');
    return parts.join('; ') || 'Changed';
  }
  return '';
}

function makeFlatChangeRow({
  id,
  name,
  type,
  status,
  details,
  detailItems,
}: {
  id: string;
  name: string;
  type: string;
  status: ChangeStatus;
  details: string;
  detailItems: StructuredChangeDetail[];
}): FlatChangeRow {
  return {
    id,
    name,
    type,
    status,
    details,
    detailItems,
    domains: domainsFromDetails(detailItems),
    impact: computeImpact(detailItems),
  };
}

function buildFlatChangeRows(baseDataset: GameDataset, targetDataset: GameDataset, lang: Lang): FlatChangeRow[] {
  const rows: FlatChangeRow[] = [];
  const baseBlueprints = new Map(baseDataset.blueprints.map((blueprint) => [blueprint.id, blueprint]));
  const targetBlueprints = new Map(targetDataset.blueprints.map((blueprint) => [blueprint.id, blueprint]));
  const baseResources = new Map(baseDataset.resources.map((resource) => [resource.id, resource]));
  const targetResources = new Map(targetDataset.resources.map((resource) => [resource.id, resource]));

  for (const blueprint of targetDataset.blueprints) {
    const previous = baseBlueprints.get(blueprint.id) ?? null;
    const status: ChangeStatus = previous ? 'Changed' : 'Added';
    const details = buildBlueprintDetails(status, previous, blueprint, lang);
    if (status === 'Added' || details !== 'Changed') {
      rows.push(makeFlatChangeRow({
        id: `blueprint-${blueprint.id}`,
        name: blueprint.name,
        type: blueprint.category,
        status,
        details,
        detailItems: buildBlueprintDetailItems(status, previous, blueprint, lang),
      }));
    }
  }

  for (const blueprint of baseDataset.blueprints) {
    if (!targetBlueprints.has(blueprint.id)) {
      const details = buildBlueprintDetails('Removed', blueprint, null, lang);
      rows.push(makeFlatChangeRow({
        id: `blueprint-${blueprint.id}`,
        name: blueprint.name,
        type: blueprint.category,
        status: 'Removed',
        details,
        detailItems: buildBlueprintDetailItems('Removed', blueprint, null, lang),
      }));
    }
  }

  for (const resource of targetDataset.resources) {
    const previous = baseResources.get(resource.id) ?? null;
    const status: ChangeStatus = previous ? 'Changed' : 'Added';
    const details = resourceDetails(status, previous, resource);
    if (status === 'Added' || details !== 'Changed') {
      rows.push(makeFlatChangeRow({
        id: `resource-${resource.id}`,
        name: resource.name,
        type: 'resource',
        status,
        details,
        detailItems: resourceDetailItems(status, previous, resource),
      }));
    }
  }

  for (const resource of baseDataset.resources) {
    if (!targetResources.has(resource.id)) {
      const details = resourceDetails('Removed', resource, null);
      rows.push(makeFlatChangeRow({
        id: `resource-${resource.id}`,
        name: resource.name,
        type: 'resource',
        status: 'Removed',
        details,
        detailItems: resourceDetailItems('Removed', resource, null),
      }));
    }
  }

  const statusOrder: Record<ChangeStatus, number> = { Added: 0, Changed: 1, Removed: 2 };
  return rows.sort((a, b) => statusOrder[a.status] - statusOrder[b.status] || a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
}

function filterFlatChangeRows(rows: FlatChangeRow[], searchQuery: string, statusFilter: StatusFilter, domainFilter: DomainFilter, typeFilter: string, impactFilter: ImpactFilter) {
  const normalizedSearch = searchQuery.trim().toLowerCase();
  return rows.filter((row) => {
    if (statusFilter !== 'all' && row.status !== statusFilter) return false;
    if (domainFilter !== 'all' && !row.domains.includes(domainFilter)) return false;
    if (typeFilter !== 'all' && row.type !== typeFilter) return false;
    if (impactFilter !== 'all' && row.impact !== impactFilter) return false;
    if (!normalizedSearch) return true;
    return `${row.name} ${row.type} ${row.status} ${row.details}`.toLowerCase().includes(normalizedSearch);
  });
}

function blueprintMaterialSignature(blueprint: Blueprint) {
  return (blueprint.slots ?? []).map((slot) => ({
    id: slot.id,
    requirementType: slot.requirementType,
    requirementName: slot.requirementName,
    requiredResource: slot.requiredResource,
    requiredItem: slot.requiredItem,
    requiredItemClass: slot.requiredItemClass,
    minQuality: slot.minQuality,
    quantityValue: slot.quantityValue,
    quantityUnit: slot.quantityUnit,
    quantityMultiplier: slot.quantityMultiplier,
    modifiers: slot.modifiers,
  }));
}

function DatasetSelect({
  label,
  value,
  datasets,
  onChange,
}: {
  label: string;
  value: string;
  datasets: DatasetSummary[];
  onChange: (datasetId: string) => void;
}) {
  return (
    <AppSelect
      label={label}
      value={value}
      options={datasets.map((dataset) => ({
        value: dataset.datasetId,
        label: `${datasetOptionLabel(dataset)} — ${dataset.label}`,
      }))}
      onValueChange={(datasetId) => {
        if (datasetId) onChange(datasetId);
      }}
      ariaLabel={label}
      fieldSx={{ minWidth: 0, flex: 1 }}
    />
  );
}

function toneColor(tone: ChangeTone, theme: Theme) {
  if (tone === 'positive' || tone === 'added') return theme.palette.success.main;
  if (tone === 'negative' || tone === 'removed') return theme.palette.error.main;
  return theme.palette.text.secondary;
}

function domainLabel(domain: ChangeDomain, lang: Lang) {
  const labels: Record<ChangeDomain, { en: string; fr: string; de: string }> = {
    stats: { en: 'Stats', fr: 'Statistiques', de: 'Werte' },
    modifiers: { en: 'Modifiers', fr: 'Modificateurs', de: 'Modifikatoren' },
    materials: { en: 'Materials', fr: 'Matériaux', de: 'Materialien' },
    craft: { en: 'Craft', fr: 'Fabrication', de: 'Fertigung' },
    identity: { en: 'Identity', fr: 'Identité', de: 'Identität' },
    resources: { en: 'Resources', fr: 'Ressources', de: 'Ressourcen' },
  };
  return loc(labels[domain], lang);
}

function DetailPill({ item }: { item: StructuredChangeDetail }) {
  const theme = useTheme();
  const color = toneColor(item.tone, theme);
  return (
    <Box
      sx={{
        minWidth: 0,
        px: 1,
        py: 0.75,
        border: 1,
        borderColor: alpha(color, 0.32),
        backgroundColor: alpha(color, 0.07),
        display: 'grid',
        gridTemplateColumns: { xs: '1fr', sm: 'minmax(80px, .75fr) minmax(100px, 1fr) auto' },
        gap: { xs: 0.35, sm: 1 },
        alignItems: 'center',
      }}
    >
      <Typography variant="caption" sx={{ minWidth: 0, color: 'text.primary', fontWeight: 700, overflowWrap: 'anywhere' }}>
        {item.label}
      </Typography>
      <Typography
        variant="caption"
        sx={{
          minWidth: 0,
          color: 'text.secondary',
          fontFamily: FONT_MONO,
          overflowWrap: 'anywhere',
        }}
      >
        {item.before && item.after ? <><span style={{ opacity: .8 }}>{item.before}</span><span aria-hidden="true"> → </span><strong>{item.after}</strong></> : item.after ?? item.before ?? '-'}
      </Typography>
      {item.delta && (
        <Typography variant="caption" sx={{ color, fontFamily: FONT_MONO, fontWeight: 700, justifySelf: { xs: 'start', sm: 'end' } }}>
          {item.delta}
        </Typography>
      )}
    </Box>
  );
}

function ChangeDetailsCell({ row, lang }: { row: FlatChangeRow; lang: Lang }) {
  const [open, setOpen] = useState(false);
  const orderedDomains: ChangeDomain[] = ['stats', 'modifiers', 'materials', 'craft', 'identity', 'resources'];
  const count = row.detailItems.length;
  const label = count
    ? lang === 'fr' ? (count === 1 ? 'Voir le changement' : `Voir les ${count} changements`) : lang === 'de' ? (count === 1 ? 'Änderung anzeigen' : `Alle ${count} Änderungen`) : (count === 1 ? 'View change' : `View all ${count} changes`)
    : lang === 'fr' ? 'Voir les détails' : lang === 'de' ? 'Details anzeigen' : 'View details';
  return <>
    <AppButton variant="ghost" size="sm" onClick={() => setOpen(true)} ariaLabel={`${label} — ${row.name}`}>{label}<span className="sc-arrow" aria-hidden="true"> →</span></AppButton>
    {open && <AppDialog open onOpenChange={setOpen} title={row.name}
      description={`${typeLabel(row.type, lang)} · ${row.status === 'Added' ? (lang === 'fr' ? 'Ajouté' : lang === 'de' ? 'Neu' : 'Added') : row.status === 'Removed' ? (lang === 'fr' ? 'Retiré' : lang === 'de' ? 'Entfernt' : 'Removed') : (lang === 'fr' ? 'Modifié' : lang === 'de' ? 'Geändert' : 'Changed')}`}
      closeLabel={lang === 'fr' ? 'Fermer' : lang === 'de' ? 'Schließen' : 'Close'} width="min(54rem, calc(100vw - 2rem))"
      partSx={{
        root: { backgroundColor: 'ui.surface', border: '1px solid', borderColor: 'ui.border', borderRadius: '8px', boxShadow: '0 20px 80px #0006', overflow: 'hidden' },
        header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2, py: 1.5, borderBottom: '1px solid', borderColor: 'ui.border' },
        headerTitle: { fontSize: '1rem', fontWeight: 700 },
        closeButton: { width: 34, height: 34 },
        content: { p: 2, overflowY: 'auto', maxHeight: '70dvh' },
        mask: { backgroundColor: '#0008' },
      }}>
      {count === 0 ? <Typography sx={{ overflowWrap: 'anywhere' }}>{row.details}</Typography> : orderedDomains.map(domain => {
        const items = row.detailItems.filter(item => item.domain === domain);
        return items.length ? <Box key={domain} sx={{ mb: 2 }}>
          <Typography component="h3" sx={{ fontSize: '.8rem', fontWeight: 700, color: 'text.secondary', mb: 1 }}>{domainLabel(domain, lang)}</Typography>
          <Stack spacing={0.75}>{items.map(item => <DetailPill key={item.id} item={item} />)}</Stack>
        </Box> : null;
      })}
    </AppDialog>}
  </>;
}

function ChangeIdentity({ row, imageUrl }: { row: FlatChangeRow; imageUrl?: string | null }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [imageUrl]);
  return <div className="changelog-identity">
    <span className="changelog-thumbnail" aria-hidden="true">
      {imageUrl && !failed ? <img src={imageUrl} alt="" loading="lazy" onError={() => setFailed(true)} /> : <span>◇</span>}
    </span>
    <Typography component="h3" variant="body2" sx={{ fontWeight: 700, fontFamily: FONT_DISPLAY, overflowWrap: 'anywhere' }}>{row.name}</Typography>
  </div>;
}

export function DatasetChangelogPage() {
  const { activeDataset, availableDatasets } = useCraft();
  const { lang, t } = useI18n();
  const datasetCacheRef = useRef<Record<string, GameDataset>>({});
  const [baseDatasetId, setBaseDatasetId] = useState('');
  const [targetDatasetId, setTargetDatasetId] = useState(activeDataset.datasetId);
  const [loadedPair, setLoadedPair] = useState<{ base: GameDataset; target: GameDataset } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [domainFilter, setDomainFilter] = useState<DomainFilter>('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [impactFilter, setImpactFilter] = useState<ImpactFilter>('all');
  const [sortOption, setSortOption] = useState<SortOption>('status');
  const [swapTurns, setSwapTurns] = useState(0);

  const selectableDatasets = useMemo(() => {
    const byId = new Map<string, DatasetSummary>();
    for (const dataset of availableDatasets) byId.set(dataset.datasetId, dataset);
    if (activeDataset.datasetId && !byId.has(activeDataset.datasetId)) {
      byId.set(activeDataset.datasetId, {
        channel: activeDataset.channel,
        datasetId: activeDataset.datasetId,
        label: activeDataset.label,
        version: activeDataset.version,
        branch: activeDataset.branch,
        buildNumber: activeDataset.buildNumber,
        buildDateStamp: activeDataset.buildDateStamp,
        buildTimeStamp: activeDataset.buildTimeStamp,
        published: activeDataset.published,
        blueprintCount: activeDataset.blueprintCount,
        resourceCount: activeDataset.resourceCount,
        hasDismantling: activeDataset.hasDismantling,
        hasMissionRewards: activeDataset.hasMissionRewards,
        missionRewardContractCount: 0,
        missionRewardFactionGroupCount: 0,
        importedAt: activeDataset.importedAt,
        updatedAt: activeDataset.updatedAt,
        hasChangelog: activeDataset.hasChangelog,
        hasResourceData: activeDataset.hasResourceData,
        hasShipComponents: activeDataset.hasShipComponents,
      });
    }
    return [...byId.values()].sort(compareDatasetSummaries);
  }, [activeDataset, availableDatasets]);

  const datasetSummaryById = useMemo(() => new Map(selectableDatasets.map((dataset) => [dataset.datasetId, dataset])), [selectableDatasets]);

  useEffect(() => {
    if (activeDataset.datasetId) datasetCacheRef.current[activeDataset.datasetId] = activeDataset;
  }, [activeDataset]);

  useEffect(() => {
    if (selectableDatasets.length === 0) return;
    const latestLive = selectableDatasets.find((dataset) => dataset.channel === 'live');
    const latestPreview = selectableDatasets.find((dataset) => dataset.channel !== 'live');
    const activeSummary = selectableDatasets.find((dataset) => dataset.datasetId === activeDataset.datasetId);
    const firstOther = selectableDatasets.find((dataset) => dataset.datasetId !== activeDataset.datasetId);
    // Read changes forward in time: from the published LIVE build to what is
    // coming next. Comparing LIVE against PTU the other way round listed every
    // PTU addition as "Removed".
    let defaultBase = latestLive ?? firstOther;
    let defaultTarget = activeSummary ?? selectableDatasets[0];
    if (activeSummary?.channel === 'live' && latestPreview) {
      defaultBase = activeSummary;
      defaultTarget = latestPreview;
    } else if (defaultBase?.datasetId === defaultTarget?.datasetId) {
      defaultBase = firstOther;
    }
    setTargetDatasetId((current) => current && datasetSummaryById.has(current) ? current : defaultTarget?.datasetId ?? selectableDatasets[0].datasetId);
    setBaseDatasetId((current) => current && datasetSummaryById.has(current) ? current : defaultBase?.datasetId ?? selectableDatasets[0].datasetId);
  }, [activeDataset.datasetId, datasetSummaryById, selectableDatasets]);

  const loadDataset = useCallback(async (datasetId: string) => {
    const cached = datasetCacheRef.current[datasetId];
    if (cached) return cached;
    const summary = datasetSummaryById.get(datasetId);
    const dataset = await fetchPublishedDatasetById(datasetId, summary?.channel);
    datasetCacheRef.current[datasetId] = dataset;
    return dataset;
  }, [datasetSummaryById]);

  useEffect(() => {
    if (!baseDatasetId || !targetDatasetId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([loadDataset(baseDatasetId), loadDataset(targetDatasetId)])
      .then(([base, target]) => {
        if (!cancelled) setLoadedPair({ base, target });
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadedPair(null);
          setError(err instanceof Error ? err.message : 'Failed to load selected datasets.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [baseDatasetId, loadDataset, targetDatasetId]);

  const flatRows = useMemo(() => (loadedPair ? buildFlatChangeRows(loadedPair.base, loadedPair.target, lang) : []), [lang, loadedPair]);
  const typeOptions = useMemo(() => [...new Set(flatRows.map((row) => row.type))].sort((a, b) => a.localeCompare(b)), [flatRows]);
  const changeStats = useMemo(() => ({
    added: flatRows.filter((row) => row.status === 'Added').length,
    changed: flatRows.filter((row) => row.status === 'Changed').length,
    removed: flatRows.filter((row) => row.status === 'Removed').length,
    statRows: flatRows.filter((row) => row.domains.includes('stats')).length,
  }), [flatRows]);
  const filteredRows = useMemo(() => {
    const rows = filterFlatChangeRows(flatRows, searchQuery, statusFilter, domainFilter, typeFilter, impactFilter);
    const statusOrder: Record<ChangeStatus, number> = { Added: 0, Changed: 1, Removed: 2 };
    return [...rows].sort((a, b) => {
      if (sortOption === 'name') return a.name.localeCompare(b.name) || a.type.localeCompare(b.type);
      if (sortOption === 'type') return a.type.localeCompare(b.type) || a.name.localeCompare(b.name);
      return statusOrder[a.status] - statusOrder[b.status] || a.type.localeCompare(b.type) || a.name.localeCompare(b.name);
    });
  }, [domainFilter, flatRows, impactFilter, searchQuery, sortOption, statusFilter, typeFilter]);
  const rowImages = useMemo(() => {
    const images = new Map<string, string | null>();
    for (const dataset of loadedPair ? [loadedPair.base, loadedPair.target] : []) {
      for (const blueprint of dataset.blueprints) {
        const visual = blueprint.media?.primaryVisual;
        images.set(`blueprint-${blueprint.id}`, blueprint.media?.image?.imageUrl ?? (visual?.imageUrl !== blueprint.media?.manufacturerLogo?.imageUrl ? visual?.imageUrl ?? null : null));
      }
      for (const resource of dataset.resources) images.set(`resource-${resource.id}`, resource.visual?.imageUrl ?? null);
    }
    return images;
  }, [loadedPair]);
  const totalDelta = flatRows.length;

  useEffect(() => {
    if (typeFilter !== 'all' && !typeOptions.includes(typeFilter)) setTypeFilter('all');
  }, [typeFilter, typeOptions]);

  const monoHeaderSx = {
    fontFamily: FONT_MONO,
    fontSize: TEXT_LABEL_SM,
    color: 'text.secondary',
    fontWeight: 600,
    borderColor: 'ui.border',
  };

  return (
    <PageLayout
      width="wide"
      sx={{ animation: 'if-fade-in 280ms cubic-bezier(0.22,1,0.36,1) both' }}
    >
      <PageHeader
        eyebrow={t('Game updates', 'Évolutions du jeu', 'Spieländerungen')}
        title={t('Changelog', 'Changelog', 'Änderungsprotokoll')}
        description={loadedPair
          ? t(
              `What changes from ${loadedPair.base.label} to ${loadedPair.target.label}.`,
              `Ce qui change de ${loadedPair.base.label} à ${loadedPair.target.label}.`,
              `Was sich von ${loadedPair.base.label} zu ${loadedPair.target.label} ändert.`,
            )
          : t('Compare published datasets and isolate gameplay stat, modifier, resource and material changes.', 'Comparez les datasets publiés et isolez les changements de statistiques, de modificateurs, de ressources et de matériaux.', 'Vergleiche veröffentlichte Datensätze und isoliere Änderungen an Werten, Modifikatoren, Ressourcen und Materialien.')}

      />

      {loading && !loadedPair && <SurfaceState tone="loading" title={t('Loading datasets', 'Chargement des datasets', 'Datensätze werden geladen')} />}
      {error && <SurfaceState tone="error" title={t('Unable to load datasets', 'Impossible de charger les datasets', 'Datensätze konnten nicht geladen werden')} description={error} />}
      {selectableDatasets.length === 0 && (
        <SurfaceState title={t('No published dataset is available yet.', 'Aucun dataset publié n’est encore disponible.', 'Es ist noch kein veröffentlichter Datensatz verfügbar.')} />
      )}

      {/* Comparator panel */}
      <Paper variant="outlined" sx={{ bgcolor: 'ui.surface', borderColor: 'ui.border', borderRadius: 2, overflow: 'hidden' }}>
        <Box sx={{ p: 1.5 }}>
          <Stack spacing={2}>
            {/* Dataset pickers */}
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: '1fr auto 1fr' },
                gap: 1.5,
                alignItems: 'end',
              }}
            >
              <DatasetSelect label={t('Base dataset', 'Dataset de référence', 'Referenzdatensatz')} value={baseDatasetId} datasets={selectableDatasets} onChange={setBaseDatasetId} />
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <button
                  type="button"
                  className={`changelog-swap${swapTurns % 2 ? ' is-turned' : ''}`}
                  aria-label={t('Swap the compared datasets', 'Inverser la comparaison', 'Vergleich umkehren')}
                  onClick={() => {
                    setBaseDatasetId(targetDatasetId);
                    setTargetDatasetId(baseDatasetId);
                    setSwapTurns((turns) => turns + 1);
                  }}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 8h14l-3-3M20 16H6l3 3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
              </Box>
              <DatasetSelect label={t('Target dataset', 'Dataset comparé', 'Vergleichsdatensatz')} value={targetDatasetId} datasets={selectableDatasets} onChange={setTargetDatasetId} />
            </Box>

            <div className="changelog-summary" role="group" aria-label={t('Filter changes by status', 'Filtrer les changements par statut', 'Änderungen nach Status filtern')}>
              {([
                { value: 'all', label: t('All', 'Tous', 'Alle'), count: totalDelta, tone: 'all' },
                { value: 'Added', label: t('Added', 'Ajouts', 'Neu'), count: changeStats.added, tone: 'added' },
                { value: 'Changed', label: t('Changed', 'Modifiés', 'Geändert'), count: changeStats.changed, tone: 'changed' },
                { value: 'Removed', label: t('Removed', 'Retirés', 'Entfernt'), count: changeStats.removed, tone: 'removed' },
              ] as const).map((item) => <AppButton key={item.value} size="sm" variant={statusFilter === item.value ? 'secondary' : 'ghost'} ariaPressed={statusFilter === item.value} onClick={() => setStatusFilter(item.value)}>
                <span className={`changelog-status-dot ${item.tone}`} aria-hidden="true" />{item.label}<strong>{item.count}</strong>
              </AppButton>)}
              <span className="changelog-stat-count">{changeStats.statRows} {t('with stat changes', 'avec changements de statistiques', 'mit Werteänderungen')}</span>
            </div>
            <AppTextField type="search" value={searchQuery} onValueChange={setSearchQuery}
              placeholder={t('Name, type, stat or modifier…', 'Nom, type, stat ou modifier…', 'Name, Typ, Wert oder Modifikator…')}
              ariaLabel={t('Search changes', 'Rechercher dans les changements', 'Änderungen durchsuchen')} />
            <details className="workspace-disclosure">
              <summary>{t('Refine & sort', 'Affiner et trier', 'Filtern und sortieren')}
                <span className="workspace-disclosure-count">{[domainFilter, typeFilter, impactFilter].filter((value) => value !== 'all').length || ''}</span>
              </summary>
              <Box className="workspace-disclosure-body" sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' }, gap: 1 }}>
                <AppSelect
                  value={domainFilter}
                  options={[
                    { value: 'all', label: t('All domains', 'Tous domaines') },
                    { value: 'stats', label: 'Stats' },
                    { value: 'modifiers', label: 'Modifiers' },
                    { value: 'materials', label: t('Materials', 'Matériaux') },
                    { value: 'resources', label: t('Resources', 'Ressources') },
                    { value: 'craft', label: 'Craft' },
                    { value: 'identity', label: t('Identity', 'Identité', 'Identität') },
                  ]}
                  onValueChange={(value) => setDomainFilter(value ?? 'all')}
                  ariaLabel={t('Filter by domain', 'Filtrer par domaine', 'Nach Bereich filtern')}
                />
                <AppSelect
                  value={typeFilter}
                  options={[{ value: 'all', label: t('All types', 'Tous types') }, ...typeOptions.map((type) => ({ value: type, label: typeLabel(type, lang) }))]}
                  onValueChange={(value) => setTypeFilter(value ?? 'all')}
                  ariaLabel={t('Filter by type', 'Filtrer par type', 'Nach Typ filtern')}
                />
                <AppSelect
                  value={impactFilter}
                  options={[
                    { value: 'all', label: t('All impacts', 'Tous impacts') },
                    { value: 'buffs', label: t('Buffs', 'Buffs') },
                    { value: 'nerfs', label: t('Nerfs', 'Nerfs') },
                    { value: 'neutral', label: t('Neutral', 'Neutre') },
                  ]}
                  onValueChange={(value) => setImpactFilter(value ?? 'all')}
                  ariaLabel={t('Filter by impact', 'Filtrer par impact', 'Nach Auswirkung filtern')}
                />
                <AppSelect
                  value={sortOption}
                  options={[
                    { value: 'status', label: t('Sort: status', 'Tri : statut', 'Sortierung: Status') },
                    { value: 'name', label: t('Sort: name', 'Tri : nom', 'Sortierung: Name') },
                    { value: 'type', label: t('Sort: type', 'Tri : type', 'Sortierung: Typ') },
                  ]}
                  onValueChange={(value) => setSortOption(value ?? 'status')}
                  ariaLabel={t('Sort changes', 'Trier les changements', 'Änderungen sortieren')}
                />
              </Box>
            </details>
          </Stack>
        </Box>
      </Paper>

      {/* Change table */}
      {loadedPair && (
        <Paper variant="outlined" sx={{ bgcolor: 'ui.surface', borderColor: 'ui.border', borderRadius: 2, overflow: 'hidden' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, px: 1.5, py: 1.25, borderBottom: '1px solid', borderColor: 'ui.border' }}>
            <Box>
              <Typography sx={{ fontFamily: FONT_MONO, fontSize: TEXT_LABEL_SM, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'text.secondary', mb: 0.25 }}>
                {t('History', 'Historique')}
              </Typography>
              <Typography component="h2" sx={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: '0.9688rem' }}>
                {t('All changes', 'Tous les changements')}
              </Typography>
            </Box>
            <Typography variant="caption" aria-live="polite" sx={{ color: 'text.secondary' }}>{filteredRows.length} / {totalDelta}</Typography>
          </Box>
          {filteredRows.length === 0 ? (
            <SurfaceState
              title={t('No differences match the selected filters.', 'Aucune différence ne correspond aux filtres sélectionnés.', 'Keine Unterschiede entsprechen den gewählten Filtern.')}
              sx={{ my: 3 }}
            />
          ) : (
            <>
              <Box sx={{ display: { xs: 'none', md: 'block' }, overflowX: 'auto' }}>
                <Table size="small" aria-label={t('Dataset changes', 'Changements du dataset', 'Änderungen im Datensatz')}>
                  <TableHead>
                    <TableRow sx={{ bgcolor: 'background.paper' }}>
                      <TableCell component="th" scope="col" sx={monoHeaderSx}>{t('Name', 'Nom')}</TableCell>
                      <TableCell component="th" scope="col" sx={monoHeaderSx}>{t('Category', 'Catégorie', 'Kategorie')}</TableCell>
                      <TableCell component="th" scope="col" sx={monoHeaderSx}>{t('Status', 'Statut', 'Status')}</TableCell>
                      <TableCell component="th" scope="col" sx={monoHeaderSx}>{t('Modifications', 'Modifications', 'Änderungen')}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {filteredRows.map((row) => (
                      <TableRow
                        key={row.id}
                        sx={{
                          '&:hover': { bgcolor: (rowTheme) => alpha(rowTheme.palette.primary.main, 0.04) },
                          '& td, & th': { borderColor: 'ui.border', py: 0.5 },
                        }}
                      >
                        <TableCell component="th" scope="row" sx={{ borderColor: 'ui.border' }}>
                          <ChangeIdentity row={row} imageUrl={rowImages.get(row.id)} />
                        </TableCell>
                        <TableCell sx={{ borderColor: 'ui.border' }}>
                          <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: TEXT_LABEL_SM }}>{typeLabel(row.type, lang)}</Typography>
                        </TableCell>
                        <TableCell sx={{ borderColor: 'ui.border' }}>
                          <AppChip
                            label={row.status === 'Added' ? t('Added', 'Ajouté', 'Neu') : row.status === 'Removed' ? t('Removed', 'Retiré', 'Entfernt') : t('Changed', 'Modifié', 'Geändert')}
                            size="sm"
                            outlined
                            tone={row.status === 'Added' ? 'success' : row.status === 'Removed' ? 'danger' : 'warning'}
                            sx={{ height: 20, fontFamily: FONT_MONO, fontSize: TEXT_LABEL_SM, fontWeight: 700 }}
                          />
                        </TableCell>
                        <TableCell sx={{ borderColor: 'ui.border' }}>
                          <ChangeDetailsCell row={row} lang={lang} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>

              <Stack role="list" aria-label={t('Dataset changes', 'Changements du dataset', 'Änderungen im Datensatz')} spacing={1} sx={{ display: { xs: 'flex', md: 'none' }, p: 1.5 }}>
                {filteredRows.map((row) => (
                  <Paper key={row.id} component="article" role="listitem" variant="outlined" sx={{ p: 1, borderColor: 'ui.border', bgcolor: 'background.paper' }}>
                    <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1, mb: 1.25 }}>
                      <Box sx={{ minWidth: 0 }}>
                        <ChangeIdentity row={row} imageUrl={rowImages.get(row.id)} />
                        <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: TEXT_LABEL_SM }}>{typeLabel(row.type, lang)}</Typography>
                      </Box>
                      <AppChip
                        label={row.status === 'Added' ? t('Added', 'Ajouté', 'Neu') : row.status === 'Removed' ? t('Removed', 'Retiré', 'Entfernt') : t('Changed', 'Modifié', 'Geändert')}
                        ariaLabel={`${t('Status', 'Statut', 'Status')}: ${row.status}`}
                        size="sm"
                        outlined
                        tone={row.status === 'Added' ? 'success' : row.status === 'Removed' ? 'danger' : 'warning'}
                        sx={{ flexShrink: 0, height: 20, fontFamily: FONT_MONO, fontSize: TEXT_LABEL_SM, fontWeight: 700 }}
                      />
                    </Box>
                    <ChangeDetailsCell row={row} lang={lang} />
                  </Paper>
                ))}
              </Stack>
            </>
          )}
        </Paper>
      )}
    </PageLayout>
  );
}
