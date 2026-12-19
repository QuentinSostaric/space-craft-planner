import type { ItemCategory } from '../../types';
import type { GameIconName } from './GameIcon';

export const CATEGORY_ICON: Record<ItemCategory, GameIconName> = {
  'fps-weapon':    'weapons',
  'fps-magazine':  'ammos',
  'fps-attachment': 'mounts',
  'fps-tool': 'utilities',
  'fps-consumable': 'utilities',
  'mining-gadget': 'mining-gadget',
  'mining-module': 'mining-gadget',
  'mining-pod': 'utilities',
  'mission-item': 'utilities',
  'fps-armor':     'armor',
  'fps-helmet':    'armor',
  'fps-undersuit': 'utilities',
  'fps-backpack':  'utilities',
  powerplant:      'power-plants',
  cooler:          'coolers',
  'shield-generator': 'shields',
  'quantum-drive': 'engines',
  radar:           'radars',
  'fuel-nozzle':   'utilities',
  'ship-weapon':   'weapons',
  'mining-laser':  'mining-lasers',
  'salvage-head':  'salvage',
  'tractor-beam':  'tractor-beams',
};
