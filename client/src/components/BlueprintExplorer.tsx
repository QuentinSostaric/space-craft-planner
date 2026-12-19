import { Box, Typography } from '../ui/system';
import { AppButton, AppSelect, AppTextField, AppToggleGroup } from './ui/controls';
import { FilterListOffOutlinedIcon, TuneIcon, StarIcon, FlagIcon, Inventory2Icon } from '../ui/icons';
import { type ElementType, useEffect, useMemo, useState } from 'react';
import { useCraft } from '../store/CraftContext';
import { useFilters } from '../store/FilterContext';
import { loc, useI18n } from '../i18n/I18nContext';
import { useAuth } from '../auth/AuthContext';
import { isTauriRuntime } from '../services/apiBaseUrl';
import { SyncBlueprintsButton } from './ScLogSyncDialog';
import { useFlag } from '../hooks/useFeatureFlag';
import {
  buildShipComponentCardModel,
  isDisplayableShipComponent,
} from '../utils/shipComponents';
import { isResourceSlot, recipeOptions, ls, STANDING_OPTIONS } from '../utils/crafting';
import { DatasetTooOldNotice } from './ui/DatasetTooOldNotice';
import type {
  CategoryFilter,
  CraftTimeBucket,
  Lang,
  LibrarySegment,
  LocalizedString,
  RarityFilter,
  SlotCountFilter,
  StandingBucket,
} from '../types';
import { TEXT_LABEL } from '../theme';
import { FilterSheet } from './ui/page';
import { AppChip } from './ui/data-display/AppChip';

type LocalizedOption = { label: LocalizedString };

function getOptionText(option: LocalizedOption, lang: Lang): string {
  return loc(option.label, lang);
}

const CATEGORY_FILTERS: Array<{ value: CategoryFilter } & LocalizedOption> = [
  { value: 'all', label: ls('All', 'Tous', 'Alle') },
  { value: 'fps-weapon', label: ls('Weapons', 'Armes', 'Waffen') },
  { value: 'fps-armor', label: ls('Armor', 'Armures', 'Rüstungen') },
  { value: 'fps-helmet', label: ls('Helmets', 'Casques', 'Helme') },
  { value: 'fps-undersuit', label: ls('Undersuits', 'Combinaisons', 'Unteranzüge') },
  { value: 'fps-backpack', label: ls('Backpacks', 'Sacs à dos', 'Rucksäcke') },
  { value: 'fps-magazine', label: ls('Magazines', 'Chargeurs', 'Magazine') },
  { value: 'fps-attachment', label: ls('Weapon attachments', 'Accessoires d’armes', 'Waffenzubehör') },
  { value: 'fps-tool', label: ls('Tools', 'Outils', 'Werkzeuge') },
  { value: 'fps-consumable', label: ls('Consumables', 'Consommables', 'Verbrauchsgegenstände') },
  { value: 'mining-gadget', label: ls('Mining gadgets', 'Gadgets de minage', 'Bergbaugeräte') },
  { value: 'mining-module', label: ls('Mining modules', 'Modules de minage', 'Bergbaumodule') },
  { value: 'mining-pod', label: ls('Mining bags', 'Sacs de minerai', 'Erzbehälter') },
  { value: 'mission-item', label: ls('Mission items', 'Objets de mission', 'Missionsgegenstände') },
  { value: 'powerplant', label: ls('Power plants', 'Centrales', 'Kraftwerke') },
  { value: 'cooler', label: ls('Coolers', 'Refroidisseurs', 'Kühler') },
  { value: 'shield-generator', label: ls('Shields', 'Boucliers', 'Schilde') },
  { value: 'quantum-drive', label: ls('Quantum', 'Quantique', 'Quantum') },
  { value: 'radar', label: ls('Radars', 'Radars', 'Radare') },
  { value: 'fuel-nozzle', label: ls('Fuel nozzles', 'Becs de carburant', 'Tankdüsen') },
  { value: 'ship-weapon', label: ls('Ship guns', 'Armes de vaisseau', 'Schiffswaffen') },
  { value: 'mining-laser', label: ls('Mining lasers', 'Lasers de minage', 'Bergbaulaser') },
  { value: 'salvage-head', label: ls('Salvage heads', 'Têtes de récupération', 'Bergungsköpfe') },
  { value: 'tractor-beam', label: ls('Tractor beams', 'Rayons tracteurs', 'Traktorstrahlen') },
];

const SEGMENTS: Array<{ value: LibrarySegment; icon: ElementType | null } & LocalizedOption> = [
  { value: 'all', label: ls('All', 'Tous', 'Alle'), icon: null },
  { value: 'inventory', label: ls('Owned', 'Possédés', 'Im Besitz'), icon: Inventory2Icon },
  { value: 'favorites', label: ls('Favourites', 'Favoris', 'Favoriten'), icon: StarIcon },
  { value: 'obtainable', label: ls('Obtainable', 'Obtenables', 'Erhältlich'), icon: FlagIcon },
];


const RARITY_OPTIONS: Array<{ value: RarityFilter } & LocalizedOption> = [
  { value: 'all', label: ls('Any rarity', 'Toute rareté', 'Beliebige Seltenheit') },
  { value: 'legendary', label: ls('Legendary', 'Légendaire', 'Legendär') },
  { value: 'rare', label: ls('Rare', 'Rare', 'Selten') },
  { value: 'common', label: ls('Common', 'Commune', 'Gewöhnlich') },
  { value: 'unknown', label: ls('Unknown', 'Inconnue', 'Unbekannt') },
];

const SLOT_COUNT_OPTIONS: Array<{ value: SlotCountFilter } & LocalizedOption> = [
  { value: 'all', label: ls('Any slots', 'Tous les slots', 'Beliebige Slot-Anzahl') },
  { value: '1', label: ls('1 slot', '1 slot', '1 Slot') },
  { value: '2', label: ls('2 slots', '2 slots', '2 Slots') },
  { value: '3', label: ls('3 slots', '3 slots', '3 Slots') },
];

const CRAFT_TIME_OPTIONS: Array<{ value: CraftTimeBucket } & LocalizedOption> = [
  { value: 'all', label: ls('Any duration', 'Toute durée', 'Beliebige Dauer') },
  { value: '<=60', label: ls('≤ 1 min', '≤ 1 min', '≤ 1 Min') },
  { value: '61-120', label: ls('1-2 min', '1-2 min', '1-2 Min') },
  { value: '121-180', label: ls('2-3 min', '2-3 min', '2-3 Min') },
  { value: '180+', label: ls('3+ min', '3+ min', '3+ Min') },
];

function getStandingLabel(value: StandingBucket, lang: Lang): string {
  const option = STANDING_OPTIONS.find((entry) => entry.value === value);
  return option ? getOptionText(option, lang) : value;
}


const SHIP_COMPONENT_FAMILY_OPTIONS: Record<string, LocalizedOption> = {
  scanner: { label: ls('Scanners', 'Scanners', 'Scanner') },
  'refueling-nozzle': {
    label: ls('Refueling nozzles', 'Becs de ravitaillement', 'Betankungsdusen'),
  },
  'fuel-pod': { label: ls('Fuel pods', 'Pods carburant', 'Treibstofftanks') },
  'salvage-head': { label: ls('Salvage heads', 'Têtes de salvage', 'Bergungskopfe') },
  'salvage-modifier': {
    label: ls('Salvage modifiers', 'Modules salvage', 'Bergungsmodule'),
  },
  'mining-laser': { label: ls('Mining lasers', 'Lasers de minage', 'Bergbaulaser') },
  'mining-module': { label: ls('Mining modules', 'Modules de minage', 'Bergbaumodule') },
  powerplant: { label: ls('Power plants', 'Centrales', 'Kraftwerke') },
  cooler: { label: ls('Coolers', 'Refroidisseurs', 'Kühler') },
  'shield-generator': {
    label: ls('Shield generators', 'Générateurs de bouclier', 'Schildgeneratoren'),
  },
  'quantum-drive': { label: ls('Quantum drives', 'Moteurs quantiques', 'Quantenantriebe') },
  radar: { label: ls('Radars', 'Radars', 'Radare') },
  'ship-weapon': { label: ls('Ship weapons', 'Armes de vaisseau', 'Schiffswaffen') },
  'missile-rack': { label: ls('Missile racks', 'Racks missiles', 'Raketenhalterungen') },
  emp: { label: ls('EMPs', 'EMPs', 'EMPs') },
  'qed-qid': { label: ls('QED / QID', 'QED / QID', 'QED / QID') },
  'jump-drive': { label: ls('Jump drives', 'Moteurs de saut', 'Sprungantriebe') },
  thruster: { label: ls('Thrusters', 'Propulseurs', 'Triebwerke') },
  'fuel-tank': { label: ls('Fuel tanks', 'Réservoirs', 'Treibstofftanks') },
  'fuel-intake': { label: ls('Fuel intakes', 'Prises carburant', 'Treibstoffaufnahmen') },
  battery: { label: ls('Batteries', 'Batteries', 'Batterien') },
  computer: { label: ls('Computers', 'Ordinateurs', 'Computer') },
};

function humanizeToken(value: string): string {
  return value
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (match) => match.toUpperCase());
}

function getShipComponentFamilyLabel(value: string, lang: Lang): string {
  const option = SHIP_COMPONENT_FAMILY_OPTIONS[value];
  return option ? getOptionText(option, lang) : humanizeToken(value);
}

export function BlueprintExplorer() {
  const shipComponentBlueprintsEnabled = useFlag('ship-component-blueprints');
  const {
    activeDataset,
    inventoryIds,
    blueprints,
    missionRewards,
    missionRewardsLoading,
    ensureMissionRewardsLoaded,
    ensureShipComponentsLoaded,
  } = useCraft();
  const {
    categoryFilter,
    setCategoryFilter,
    searchQuery,
    setSearchQuery,
    librarySegment,
    setLibrarySegment,
    manufacturerFilter,
    setManufacturerFilter,
    shipComponentFamilyFilter,
    setShipComponentFamilyFilter,
    shipComponentProfileFilter,
    setShipComponentProfileFilter,
    shipComponentSizeFilter,
    setShipComponentSizeFilter,
    shipComponentGradeFilter,
    setShipComponentGradeFilter,
    legalityFilter,
    setLegalityFilter,
    locationFilter,
    setLocationFilter,
    materialFilter,
    setMaterialFilter,
    rarityFilter,
    setRarityFilter,
    slotCountFilter,
    setSlotCountFilter,
    craftTimeFilter,
    setCraftTimeFilter,
    weaponTypeFilter,
    setWeaponTypeFilter,
    ammoTypeFilter,
    setAmmoTypeFilter,
    ammoFlavorFilter,
    setAmmoFlavorFilter,
    armorTypeFilter,
    setArmorTypeFilter,
    armorSlotFilter,
    setArmorSlotFilter,
    acquisitionEmployerFilter,
    setAcquisitionEmployerFilter,
    acquisitionScaleFilter,
    setAcquisitionScaleFilter,
    acquisitionStandingFilter,
    setAcquisitionStandingFilter,
    blueprintSort,
  } = useFilters();
  const { lang, t } = useI18n();
  const { user } = useAuth();
  const isDesktop = isTauriRuntime();

  const [sheetOpen, setSheetOpen] = useState(false);

  const showSyncButton = isDesktop && Boolean(user);

  const manufacturers = useMemo(() => {
    const set = new Set<string>();
    for (const bp of blueprints) {
      if (bp.manufacturer) set.add(bp.manufacturer);
    }
    return [...set].sort();
  }, [blueprints]);

  const materials = useMemo(() => {
    const resources = activeDataset.resources;
    const set = new Set<string>();
    for (const bp of blueprints) {
      for (const id of bp.requiredResourceIds ?? []) {
        const res = resources.find((r) => r.id === id);
        set.add(res?.name ?? id);
      }
      for (const slot of recipeOptions(bp.slots)) {
        if (isResourceSlot(slot) && slot.requiredResource) {
          set.add(slot.requiredResource);
        }
      }
    }
    return [...set].sort();
  }, [blueprints, activeDataset.resources]);

  const weaponTypes = useMemo(() => {
    const set = new Set<string>();
    for (const bp of blueprints) {
      if (bp.baseStats.weaponType) set.add(bp.baseStats.weaponType);
    }
    return [...set].sort();
  }, [blueprints]);

  const ammoTypes = useMemo(() => {
    const set = new Set<string>();
    for (const bp of blueprints) {
      if (bp.baseStats.ammoType) set.add(bp.baseStats.ammoType);
    }
    return [...set].sort();
  }, [blueprints]);

  const ammoFlavors = useMemo(() => {
    const set = new Set<string>();
    for (const bp of blueprints) {
      if (bp.baseStats.ammoFlavor) set.add(bp.baseStats.ammoFlavor);
    }
    return [...set].sort();
  }, [blueprints]);

  const armorTypes = useMemo(() => {
    const set = new Set<string>();
    for (const bp of blueprints) {
      if (bp.baseStats.armorType) set.add(bp.baseStats.armorType);
    }
    return [...set].sort();
  }, [blueprints]);

  const armorSlots = useMemo(() => {
    const set = new Set<string>();
    for (const bp of blueprints) {
      if (bp.baseStats.armorSlot) set.add(bp.baseStats.armorSlot);
    }
    return [...set].sort();
  }, [blueprints]);

  const shipComponents = useMemo(
    () =>
      shipComponentBlueprintsEnabled
        ? (activeDataset.shipComponents?.entries ?? []).filter(isDisplayableShipComponent)
        : [],
    [activeDataset.shipComponents, shipComponentBlueprintsEnabled],
  );

  const shipComponentFamilies = useMemo(() => {
    const set = new Set<string>();
    for (const component of shipComponents) {
      if (component.family) {
        set.add(component.family);
      }
    }

    return [...set].sort((left, right) =>
      getShipComponentFamilyLabel(left, lang).localeCompare(
        getShipComponentFamilyLabel(right, lang),
        undefined,
        { sensitivity: 'base' },
      ),
    );
  }, [lang, shipComponents]);

  const shipComponentProfiles = useMemo(() => {
    const map = new Map<string, string>();
    for (const component of shipComponents) {
      const model = buildShipComponentCardModel(component);
      map.set(
        model.profileKey,
        lang === 'fr'
          ? model.profile.label.fr
          : lang === 'de'
            ? (model.profile.label.de ?? model.profile.label.en)
            : model.profile.label.en,
      );
    }

    return [...map.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((left, right) => left.label.localeCompare(right.label, undefined, { sensitivity: 'base' }));
  }, [lang, shipComponents]);

  const shipComponentSizes = useMemo(() => {
    const set = new Set<string>();
    for (const component of shipComponents) {
      const size = component.identity?.attachDef?.size;
      if (size != null) {
        set.add(String(size));
      }
    }

    return [...set].sort((left, right) => Number(left) - Number(right));
  }, [shipComponents]);

  const shipComponentGrades = useMemo(() => {
    const set = new Set<string>();
    for (const component of shipComponents) {
      const grade = component.identity?.attachDef?.grade;
      if (grade != null) {
        set.add(String(grade));
      }
    }

    return [...set].sort((left, right) => Number(left) - Number(right));
  }, [shipComponents]);

  const shipComponentFiltersEnabled =
    shipComponentBlueprintsEnabled && shipComponents.length > 0;

  const locations = useMemo(() => {
    if (!missionRewards) return [];
    const set = new Set<string>();
    for (const entry of missionRewards.blueprintAcquisitionGraph) {
      for (const loc of entry.localities) set.add(loc);
    }
    return [...set].sort();
  }, [missionRewards]);

  const acquisitionEmployers = useMemo(() => {
    if (!missionRewards) return [];
    const set = new Set<string>();
    for (const entry of missionRewards.blueprintAcquisitionGraph) {
      for (const faction of entry.factions) {
        if (faction.contractorDisplayName) {
          set.add(faction.contractorDisplayName);
        }
      }
    }
    return [...set].sort();
  }, [missionRewards]);

  const acquisitionScales = useMemo(() => {
    if (!missionRewards) return [];
    const set = new Set<string>();
    for (const entry of missionRewards.blueprintAcquisitionGraph) {
      for (const scale of entry.derivedScales) {
        set.add(scale);
      }
    }
    return [...set].sort();
  }, [missionRewards]);





  const requiresMissionRewards =
    librarySegment === 'obtainable' ||
    legalityFilter !== 'all' ||
    locationFilter !== null ||
    acquisitionEmployerFilter !== null ||
    acquisitionScaleFilter !== null ||
    acquisitionStandingFilter !== 'all' ||
    blueprintSort === 'acquisition-desc';

  useEffect(() => {
    if (requiresMissionRewards) {
      void ensureMissionRewardsLoaded();
    }
  }, [ensureMissionRewardsLoaded, requiresMissionRewards]);

  useEffect(() => {
    if (shipComponentBlueprintsEnabled && activeDataset.hasShipComponents) {
      void ensureShipComponentsLoaded();
    }
  }, [activeDataset.hasShipComponents, ensureShipComponentsLoaded, shipComponentBlueprintsEnabled]);

  const option = (list: Array<{ value: string } & LocalizedOption>, value: string) => getOptionText(list.find((entry) => entry.value === value) ?? list[0], lang);
  const activeChips = [
    manufacturerFilter && { key: 'manufacturer', label: `${t('Manufacturer', 'Fabricant', 'Hersteller')} : ${manufacturerFilter}`, clear: () => setManufacturerFilter(null) },
    rarityFilter !== 'all' && { key: 'rarity', label: option(RARITY_OPTIONS, rarityFilter), clear: () => setRarityFilter('all') },
    slotCountFilter !== 'all' && { key: 'slots', label: option(SLOT_COUNT_OPTIONS, slotCountFilter), clear: () => setSlotCountFilter('all') },
    craftTimeFilter !== 'all' && { key: 'time', label: `${t('Craft time', 'Temps de fabrication', 'Fertigungszeit')} : ${option(CRAFT_TIME_OPTIONS, craftTimeFilter)}`, clear: () => setCraftTimeFilter('all') },
    weaponTypeFilter && { key: 'weapon', label: `${t('Weapon', 'Arme', 'Waffe')} : ${weaponTypeFilter}`, clear: () => setWeaponTypeFilter(null) },
    ammoTypeFilter && { key: 'ammo', label: `${t('Ammo', 'Munition', 'Munition')} : ${ammoTypeFilter}`, clear: () => setAmmoTypeFilter(null) },
    ammoFlavorFilter && { key: 'flavor', label: `${t('Ammo family', 'Famille de munition', 'Munitionsfamilie')} : ${ammoFlavorFilter}`, clear: () => setAmmoFlavorFilter(null) },
    armorTypeFilter && { key: 'armor', label: `${t('Armor', 'Armure', 'Rüstung')} : ${armorTypeFilter}`, clear: () => setArmorTypeFilter(null) },
    armorSlotFilter && { key: 'armor-slot', label: `${t('Armor slot', 'Emplacement d’armure', 'Rüstungsplatz')} : ${armorSlotFilter}`, clear: () => setArmorSlotFilter(null) },
    shipComponentFiltersEnabled && shipComponentFamilyFilter && { key: 'family', label: getShipComponentFamilyLabel(shipComponentFamilyFilter, lang), clear: () => setShipComponentFamilyFilter(null) },
    shipComponentFiltersEnabled && shipComponentProfileFilter && { key: 'profile', label: shipComponentProfiles.find((entry) => entry.value === shipComponentProfileFilter)?.label ?? humanizeToken(shipComponentProfileFilter), clear: () => setShipComponentProfileFilter(null) },
    shipComponentFiltersEnabled && shipComponentSizeFilter && { key: 'size', label: `S${shipComponentSizeFilter}`, clear: () => setShipComponentSizeFilter(null) },
    shipComponentFiltersEnabled && shipComponentGradeFilter && { key: 'grade', label: `Grade ${shipComponentGradeFilter}`, clear: () => setShipComponentGradeFilter(null) },
    materialFilter && { key: 'material', label: `${t('Material', 'Matériau', 'Material')} : ${materialFilter}`, clear: () => setMaterialFilter(null) },
    legalityFilter !== 'all' && { key: 'legality', label: legalityFilter === 'lawful' ? t('Lawful', 'Légal', 'Legal') : t('Unlawful', 'Illégal', 'Illegal'), clear: () => setLegalityFilter('all') },
    locationFilter && { key: 'location', label: `${t('Location', 'Lieu', 'Ort')} : ${locationFilter}`, clear: () => setLocationFilter(null) },
    acquisitionEmployerFilter && { key: 'employer', label: `${t('Employer', 'Employeur', 'Auftraggeber')} : ${acquisitionEmployerFilter}`, clear: () => setAcquisitionEmployerFilter(null) },
    acquisitionScaleFilter && { key: 'scale', label: `${t('Scale', 'Portée', 'Reichweite')} : ${acquisitionScaleFilter}`, clear: () => setAcquisitionScaleFilter(null) },
    acquisitionStandingFilter !== 'all' && { key: 'standing', label: `${t('Reputation', 'Réputation', 'Ruf')} : ${getStandingLabel(acquisitionStandingFilter, lang)}`, clear: () => setAcquisitionStandingFilter('all') },
  ].filter((chip): chip is { key: string; label: string; clear: () => void } => Boolean(chip));
  const filterCount = activeChips.length;
  const clearPanelFilters = () => { for (const chip of activeChips) chip.clear(); };

  /* ─────────────────────────────────────────────────────────── render ── */
  return (
    <Box
      component="section"
      aria-label={t('Blueprint library', 'Bibliothèque de blueprints', 'Blueprint-Bibliothek')}
      sx={{ display: 'flex', flexDirection: 'column', gap: 1.25, pt: 0.5 }}
    >
      {requiresMissionRewards && !missionRewardsLoading && !missionRewards && !activeDataset.hasMissionRewards && (
        <DatasetTooOldNotice
          variant="caption"
          action={librarySegment === 'obtainable'
            ? { label: t('Show all blueprints', 'Afficher tous les blueprints', 'Alle Blueprints anzeigen'), onClick: () => setLibrarySegment('all') }
            : undefined}
        />
      )}

      <div className="bp-toolbar">
        <AppTextField
          type="search"
          placeholder={t('Name, manufacturer, material…', 'Nom, fabricant, matériau…', 'Name, Hersteller, Material…')}
          value={searchQuery}
          onValueChange={setSearchQuery}
          ariaLabel={t('Search blueprints', 'Rechercher des blueprints', 'Blueprints durchsuchen')}
          fieldSx={{ flex: '1 1 280px', minWidth: 0 }}
          sx={{ minHeight: 38 }}
        />
        <AppToggleGroup
          value={librarySegment}
          options={SEGMENTS.map((segment) => ({
            value: segment.value,
            label: (
              <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                {getOptionText(segment, lang)}
                {segment.value === 'inventory' && inventoryIds.length > 0 && (
                  <Box component="span" sx={{ opacity: 0.7, fontVariantNumeric: 'tabular-nums' }}>{inventoryIds.length}</Box>
                )}
              </Box>
            ),
          }))}
          onValueChange={(value) => setLibrarySegment(value)}
          ariaLabel={t('Library filter', 'Filtre de bibliothèque', 'Bibliotheksfilter')}
          sx={{ flexShrink: 0 }}
          partSx={{ button: { fontSize: '0.8125rem', px: { xs: 1, sm: 1.5 }, minHeight: 38 } }}
        />
        {showSyncButton && <SyncBlueprintsButton onSuccess={() => setLibrarySegment('inventory')} />}
        <AppButton
          variant="secondary"
          ariaPressed={sheetOpen}
          ariaLabel={filterCount
            ? t(`Filters, ${filterCount} active`, `Filtres, ${filterCount} actif${filterCount > 1 ? 's' : ''}`, `Filter, ${filterCount} aktiv`)
            : t('Filters', 'Filtres', 'Filter')}
          startIcon={<TuneIcon sx={{ fontSize: 16 }} />}
          onClick={() => setSheetOpen(true)}
          sx={{ minHeight: 38, flexShrink: 0, borderColor: filterCount ? 'primary.main' : undefined }}
        >
          {t('Filters', 'Filtres', 'Filter')}
          {filterCount > 0 && <span className="bp-filter-count" aria-hidden="true">{filterCount}</span>}
        </AppButton>
      </div>

      <nav className="bp-categories" aria-label={t('Category filter', 'Filtre de catégorie', 'Kategoriefilter')}>
        {CATEGORY_FILTERS.map(({ value, ...entry }) => (
          <button key={value} type="button" aria-pressed={categoryFilter === value} onClick={() => setCategoryFilter(value)}>
            {value === 'all' ? t('All categories', 'Toutes les catégories', 'Alle Kategorien') : getOptionText(entry, lang)}
          </button>
        ))}
      </nav>

      {filterCount > 0 && (
        <div className="bp-active-filters" aria-label={t('Active filters', 'Filtres actifs', 'Aktive Filter')} role="group">
          {activeChips.map((chip) => (
            <AppChip
              key={chip.key}
              label={chip.label}
              size="sm"
              tone="primary"
              onRemove={chip.clear}
              removeLabel={t(`Remove filter ${chip.label}`, `Retirer le filtre ${chip.label}`, `Filter ${chip.label} entfernen`)}
            />
          ))}
          <AppButton variant="ghost" size="sm" startIcon={<FilterListOffOutlinedIcon sx={{ fontSize: 14 }} />} onClick={clearPanelFilters}>
            {t('Clear all', 'Tout effacer', 'Alle löschen')}
          </AppButton>
        </div>
      )}

      <FilterSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        title={t('Filters', 'Filtres', 'Filter')}
        closeLabel={t('Close filters', 'Fermer les filtres', 'Filter schließen')}
        clearLabel={t('Clear all', 'Tout effacer', 'Alle löschen')}
        showLabel={t('Show results', 'Afficher les résultats', 'Ergebnisse anzeigen')}
        canClear={filterCount > 0}
        onClear={clearPanelFilters}
        groups={[
          {
            key: 'item',
            title: t('Item', 'Objet', 'Objekt'),
            children: (
              <>
                <AppSelect label={t('Manufacturer', 'Fabricant', 'Hersteller')} value={manufacturerFilter} options={manufacturers.map((value) => ({ label: value, value }))} onValueChange={setManufacturerFilter} clearable filterable placeholder={t('Any manufacturer', 'Tous les fabricants', 'Alle Hersteller')} />
                <AppSelect label={t('Rarity', 'Rareté', 'Seltenheit')} value={rarityFilter} options={RARITY_OPTIONS.map((entry) => ({ value: entry.value, label: getOptionText(entry, lang) }))} onValueChange={(value) => { if (value) setRarityFilter(value); }} />
                <AppSelect label={t('Slots', 'Emplacements', 'Slots')} value={slotCountFilter} options={SLOT_COUNT_OPTIONS.map((entry) => ({ value: entry.value, label: getOptionText(entry, lang) }))} onValueChange={(value) => { if (value) setSlotCountFilter(value); }} />
                <AppSelect label={t('Craft time', 'Temps de fabrication', 'Fertigungszeit')} value={craftTimeFilter} options={CRAFT_TIME_OPTIONS.map((entry) => ({ value: entry.value, label: getOptionText(entry, lang) }))} onValueChange={(value) => { if (value) setCraftTimeFilter(value); }} />
                {weaponTypes.length > 0 && <AppSelect label={t('Weapon type', 'Type d’arme', 'Waffentyp')} value={weaponTypeFilter} options={weaponTypes.map((value) => ({ label: value, value }))} onValueChange={setWeaponTypeFilter} clearable filterable placeholder={t('Any type', 'Tous les types', 'Alle Typen')} />}
                {ammoTypes.length > 0 && <AppSelect label={t('Ammo type', 'Type de munition', 'Munitionstyp')} value={ammoTypeFilter} options={ammoTypes.map((value) => ({ label: value, value }))} onValueChange={setAmmoTypeFilter} clearable filterable placeholder={t('Any type', 'Tous les types', 'Alle Typen')} />}
                {ammoFlavors.length > 0 && <AppSelect label={t('Ammo family', 'Famille de munition', 'Munitionsfamilie')} value={ammoFlavorFilter} options={ammoFlavors.map((value) => ({ label: value, value }))} onValueChange={setAmmoFlavorFilter} clearable filterable placeholder={t('Any family', 'Toutes les familles', 'Alle Familien')} />}
                {armorTypes.length > 0 && <AppSelect label={t('Armor type', 'Type d’armure', 'Rüstungstyp')} value={armorTypeFilter} options={armorTypes.map((value) => ({ label: value, value }))} onValueChange={setArmorTypeFilter} clearable filterable placeholder={t('Any type', 'Tous les types', 'Alle Typen')} />}
                {armorSlots.length > 0 && <AppSelect label={t('Armor slot', 'Emplacement d’armure', 'Rüstungsplatz')} value={armorSlotFilter} options={armorSlots.map((value) => ({ label: value, value }))} onValueChange={setArmorSlotFilter} clearable filterable placeholder={t('Any slot', 'Tous les emplacements', 'Alle Plätze')} />}
                {shipComponentFiltersEnabled && <AppSelect label={t('Component family', 'Famille de composant', 'Komponentenfamilie')} value={shipComponentFamilyFilter} options={shipComponentFamilies.map((value) => ({ label: getShipComponentFamilyLabel(value, lang), value }))} onValueChange={setShipComponentFamilyFilter} clearable filterable />}
                {shipComponentFiltersEnabled && <AppSelect label={t('Component profile', 'Profil de composant', 'Komponentenprofil')} value={shipComponentProfileFilter} options={shipComponentProfiles.map((entry) => ({ label: entry.label, value: entry.value }))} onValueChange={(value) => setShipComponentProfileFilter(value ?? null)} clearable filterable />}
                {shipComponentFiltersEnabled && <AppSelect label={t('Component size', 'Taille de composant', 'Komponentengröße')} value={shipComponentSizeFilter} options={shipComponentSizes.map((value) => ({ label: `S${value}`, value }))} onValueChange={setShipComponentSizeFilter} clearable filterable />}
                {shipComponentFiltersEnabled && <AppSelect label={t('Component grade', 'Grade de composant', 'Komponentengrad')} value={shipComponentGradeFilter} options={shipComponentGrades.map((value) => ({ label: `Grade ${value}`, value }))} onValueChange={setShipComponentGradeFilter} clearable filterable />}
              </>
            ),
          },
          {
            key: 'materials',
            title: t('Materials', 'Matériaux', 'Materialien'),
            children: (
              <AppSelect label={t('Required material', 'Matériau requis', 'Benötigtes Material')} value={materialFilter} options={materials.map((value) => ({ label: value, value }))} onValueChange={setMaterialFilter} clearable filterable placeholder={t('Any material', 'Tous les matériaux', 'Alle Materialien')} />
            ),
          },
          {
            key: 'missions',
            title: t('Missions', 'Missions', 'Missionen'),
            children: (
              <>
                <Box sx={{ display: 'grid', gap: 0.5 }}>
                  <Typography component="span" sx={{ color: 'text.secondary', fontSize: TEXT_LABEL }}>{t('Legality', 'Légalité', 'Legalität')}</Typography>
                  <AppToggleGroup
                    value={legalityFilter}
                    options={[
                      { value: 'all', label: t('All', 'Toutes', 'Alle') },
                      { value: 'lawful', label: t('Lawful', 'Légal', 'Legal') },
                      { value: 'unlawful', label: t('Unlawful', 'Illégal', 'Illegal') },
                    ]}
                    onValueChange={(value) => setLegalityFilter(value)}
                    ariaLabel={t('Legality filter', 'Filtre de légalité', 'Legalitätsfilter')}
                    sx={{ width: '100%' }}
                    partSx={{ root: { width: '100%' }, button: { flex: 1, minHeight: 36 } }}
                  />
                </Box>
                <AppSelect label={t('Mission location', 'Lieu de mission', 'Missionsort')} value={locationFilter} options={locations.map((value) => ({ label: value, value }))} onValueChange={setLocationFilter} clearable filterable placeholder={t('Any location', 'Tous les lieux', 'Alle Orte')} />
                <AppSelect label={t('Mission employer', 'Employeur de mission', 'Missionsauftraggeber')} value={acquisitionEmployerFilter} options={acquisitionEmployers.map((value) => ({ label: value, value }))} onValueChange={setAcquisitionEmployerFilter} clearable filterable placeholder={t('Any employer', 'Tous les employeurs', 'Alle Auftraggeber')} />
                <AppSelect label={t('Acquisition scale', 'Portée d’obtention', 'Erwerbsreichweite')} value={acquisitionScaleFilter} options={acquisitionScales.map((value) => ({ label: value, value }))} onValueChange={setAcquisitionScaleFilter} clearable filterable placeholder={t('Any scale', 'Toutes les portées', 'Alle Reichweiten')} />
                <AppSelect label={t('Required reputation', 'Réputation requise', 'Benötigter Ruf')} value={acquisitionStandingFilter} options={STANDING_OPTIONS.map((entry) => ({ value: entry.value, label: getOptionText(entry, lang) }))} onValueChange={(value) => { if (value) setAcquisitionStandingFilter(value); }} />
              </>
            ),
          },
        ]}
      />
    </Box>
  );
}
