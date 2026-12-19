// Both research files are generated from the same immutable LIVE extraction.
export const MISSION_REFERENCE_BUILD = '13468618';
export const MISSION_REFERENCE_VERSION = '5.0.205.33738';
export const MISSION_REFERENCE_DATE = '2026-12-18';
export const MISSION_REFERENCE_ALPHA = MISSION_REFERENCE_VERSION.split('.').slice(0, 2).join('.');

export function matchesMissionReference(build: { channel?: string; version?: string; buildNumber?: string | number; label?: string } | null | undefined) {
  return build?.channel === 'live' && String(build.buildNumber) === MISSION_REFERENCE_BUILD
    && build.version === MISSION_REFERENCE_VERSION
    && build.label === `live-${MISSION_REFERENCE_VERSION}-${MISSION_REFERENCE_BUILD}`;
}
