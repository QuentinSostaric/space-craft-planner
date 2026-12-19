import type { ItemCategory } from '../types';
import { ls } from './crafting';

/** Singular name of an item category, in the three interface languages. */
export const CATEGORY_LABEL: Record<ItemCategory, ReturnType<typeof ls>> = {
  'fps-attachment': ls('Weapon attachment', 'Accessoire d’arme', 'Waffenzubehör'),
  'fps-tool': ls('Tool', 'Outil', 'Werkzeug'),
  'fps-consumable': ls('Consumable', 'Consommable', 'Verbrauchsgegenstand'),
  'mining-gadget': ls('Mining gadget', 'Gadget de minage', 'Bergbaugerät'),
  'mining-module': ls('Mining module', 'Module de minage', 'Bergbaumodul'),
  'mining-pod': ls('Mining bag', 'Sac de minerai', 'Erzbehälter'),
  'mission-item': ls('Mission item', 'Objet de mission', 'Missionsgegenstand'),
  'fps-weapon': ls('Weapon', 'Arme', 'Waffe'),
  'fps-magazine': ls('Magazine', 'Chargeur', 'Magazin'),
  'fps-armor': ls('Armor', 'Armure', 'Rüstung'),
  'fps-helmet': ls('Helmet', 'Casque', 'Helm'),
  'fps-undersuit': ls('Undersuit', 'Combinaison', 'Unteranzug'),
  'fps-backpack': ls('Backpack', 'Sac à dos', 'Rucksack'),
  powerplant: ls('Power plant', 'Centrale', 'Kraftwerk'),
  cooler: ls('Cooler', 'Refroidisseur', 'Kühler'),
  'shield-generator': ls('Shield', 'Bouclier', 'Schild'),
  'quantum-drive': ls('Quantum', 'Quantique', 'Quantum'),
  radar: ls('Radar', 'Radar', 'Radar'),
  'fuel-nozzle': ls('Fuel nozzle', 'Bec de carburant', 'Tankdüse'),
  'ship-weapon': ls('Ship gun', 'Arme de vaisseau', 'Schiffswaffe'),
  'mining-laser': ls('Mining laser', 'Laser de minage', 'Bergbaulaser'),
  'salvage-head': ls('Salvage head', 'Tête de récupération', 'Bergungskopf'),
  'tractor-beam': ls('Tractor beam', 'Rayon tracteur', 'Traktorstrahl'),
};
