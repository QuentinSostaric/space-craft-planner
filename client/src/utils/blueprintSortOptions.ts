import type { BlueprintSort, LocalizedString } from '../types';
import { ls } from './crafting';

/** Orders offered by the blueprint library. */
export const BLUEPRINT_SORT_OPTIONS: Array<{ value: BlueprintSort; label: LocalizedString }> = [
  { value: 'newest-desc', label: ls('Newest first', 'Plus récents', 'Neueste zuerst') },
  { value: 'name-asc', label: ls('Name', 'Nom', 'Name') },
  { value: 'manufacturer-asc', label: ls('Manufacturer', 'Fabricant', 'Hersteller') },
  { value: 'craft-time-asc', label: ls('Craft time: fast', 'Craft: rapide', 'Fertigungszeit: schnell') },
  { value: 'craft-time-desc', label: ls('Craft time: long', 'Craft: long', 'Fertigungszeit: lang') },
  { value: 'slot-count-desc', label: ls('Slot count', 'Nombre de slots', 'Slot-Anzahl') },
  { value: 'rarity-desc', label: ls('Rarity', 'Rareté', 'Seltenheit') },
  { value: 'acquisition-desc', label: ls('Acquisition ease', "Facilité d'obtention", 'Erwerbsleichtigkeit') },
  { value: 'damage-desc', label: ls('Damage', 'Dégâts', 'Schaden') },
  { value: 'range-desc', label: ls('Range', 'Portée', 'Reichweite') },
  { value: 'rate-of-fire-desc', label: ls('Rate of fire', 'Cadence', 'Feuerrate') },
  { value: 'magazine-desc', label: ls('Magazine', 'Chargeur', 'Magazin') },
  { value: 'kinetic-desc', label: ls('Kinetic resist.', 'Résist. cinétique', 'Kinet. Resist.') },
  { value: 'energy-desc', label: ls('Energy resist.', 'Résist. énergie', 'Energie-Resist.') },
  { value: 'temp-max-desc', label: ls('Temp max', 'Temp max', 'Temp. Max') },
];
