// Source SVGs from CIG's StarDeck collection. See stardeck/LICENSE.md.
import objective from './stardeck/hmd_recenter__icon_common_starmap_target_lock.svg?inline';
import map from './stardeck/v_starmap__MobiGlas-App-Mini-Icon-Starmap.svg?inline';
import cargo from './stardeck/v_jettison_volatile_cargo__icon_common_3D_cargo_boxes.svg?inline';
import mining from './stardeck/v_set_mining_mode__mining.svg?inline';
import customize from './stardeck/v_mining_use_permanent_modifier__icon_common_customize.svg?inline';
import navigate from './stardeck/v_starmap__icon_common_starmap_navigate.svg?inline';
import reset from './stardeck/v_salvage_reset_gimbal__icon_common_reset.svg?inline';
import here from './stardeck/location__PU_mobiapp_icon_current_location.svg?inline';

const icons = { objective, map, cargo, mining, customize, navigate, reset, here };
export type StarDeckGlyph = keyof typeof icons;

// Keep the native paths and match the text color, including disabled controls.
// The adjacent label supplies the accessible name, even without masks.
export function StarDeckIcon({ name, size = 16 }: { name: StarDeckGlyph; size?: number }) {
  const mask = `url("${icons[name]}") center / contain no-repeat`;
  return <span className="stardeck-icon" data-icon={name} aria-hidden="true" style={{
    display: 'inline-block', width: size, height: size, flexShrink: 0, verticalAlign: 'middle',
    backgroundColor: 'currentColor', WebkitMask: mask, mask,
  }} />;
}

export function StarDeckLabel({ icon, children }: { icon: StarDeckGlyph; children: string }) {
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, verticalAlign: 'middle' }}>
    <StarDeckIcon name={icon} />
    {children}
  </span>;
}
