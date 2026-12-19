import { afterEach, beforeEach, expect, it, vi } from 'vitest';
let fetchPublishedDatasetIndex: typeof import('./gameDataService').fetchPublishedDatasetIndex;
let fetchPublishedMissionRewards: typeof import('./gameDataService').fetchPublishedMissionRewards;
const mocks = vi.hoisted(() => ({ native: vi.fn() }));
vi.mock('./apiBaseUrl', () => ({ fetchTauriApiJson: mocks.native, getApiUrl: (path: string) => path, getApiCredentials: () => 'same-origin' }));
beforeEach(async () => {
  vi.resetModules();
  mocks.native.mockReset();
  ({ fetchPublishedDatasetIndex, fetchPublishedMissionRewards } = await import('./gameDataService'));
});
afterEach(() => vi.unstubAllGlobals());
it('preserves native API failures without an unauthenticated browser retry', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  mocks.native.mockRejectedValue('HTTP 404: No published dataset for channel "ptu".');
  await expect(fetchPublishedDatasetIndex()).rejects.toBe('HTTP 404: No published dataset for channel "ptu".');
  expect(fetch).not.toHaveBeenCalled();
});
it('still uses browser fetch outside Tauri', async () => {
  mocks.native.mockResolvedValue(null);
  const payload = { datasets: [], defaultChannel: null };
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => payload });
  vi.stubGlobal('fetch', fetch);
  await expect(fetchPublishedDatasetIndex()).resolves.toEqual(payload);
  expect(fetch).toHaveBeenCalledOnce();
});

it('preserves published payouts and resource faction lookup when normalizing mission data', async () => {
  const missionPayouts = {
    missionCount: 1,
    minRewardUec: 15000,
    maxRewardUec: 15000,
    medianRewardUec: 15000,
    categories: ['Delivery'],
    missions: [{ id: 'supply-run', title: 'Supply run', rewardUec: 15000 }],
  };
  const resourceObjectiveIndex = { titanium: ['hurston-dynamics'] };
  mocks.native.mockResolvedValue({
    datasetId: 'live-test',
    missionRewards: { missionPayouts, resourceObjectiveIndex },
  });

  const payload = await fetchPublishedMissionRewards('live');
  expect(payload?.missionRewards?.missionPayouts).toEqual(missionPayouts);
  expect(payload?.missionRewards?.resourceObjectiveIndex).toEqual(resourceObjectiveIndex);
  expect(payload?.missionRewards?.factionGroups).toEqual([]);
});

it('keeps older mission datasets usable when optional mission data is absent', async () => {
  mocks.native.mockResolvedValue({ datasetId: 'legacy', missionRewards: {} });
  const payload = await fetchPublishedMissionRewards('live');
  expect(payload?.missionRewards?.missionPayouts).toBeNull();
  expect(payload?.missionRewards?.resourceObjectiveIndex).toEqual({});
});

it.each([
  ['bp_craft_volt_lmg_energy_01_mag', 'Fresnel_%22Deepwater%22_Energy_LMG', 'fresnel-energy-lmg-battery-165-cap'],
  ['bp_craft_cds_combat_superheavy_helmet_01_01_01', 'TCS-4_Undersuit_Crusader_Edition', 'bul-h4-helmet'],
  ['bp_craft_cds_combat_superheavy_helmet_01_03_01', 'Geist_Backpack_Snow_Camo', 'bul-h4-helmet-snow-camo'],
  ['bp_craft_powr_sasu_s02_radiance_scitem', 'DayBreak', 'radiance'],
  ['bp_craft_qdrv_raco_s01_zephyr_scitem', 'Wikelo', 'zephyr'],
  ['bp_craft_radr_wlop_s02_agrippa', 'Denning', 'agrippa'],
  ['bp_craft_radr_wlop_s03_capsulo', 'Denning', 'capsulo'],
  ['bp_craft_mining_laser_thcn_helix_s0', 'Helix_II_Mining_Laser', 's0-helix'],
  ['bp_craft_cargo_shipmining_pod_moleprospector_btgl', 'Freelancer_DUR', 'misc-enhanced-ore-pod'],
])('corrects the catalog and detail visuals for %s', async (id, page, slug) => {
  const { fetchPublishedBlueprintDetailById, fetchPublishedDataset } = await import('./gameDataService');
  const wrong = { imageUrl: '/wrong.webp', sourceSite: 'starcitizen.tools', sourcePageUrl: 'https://starcitizen.tools/' + page };
  const logo = { imageUrl: '/logo.svg', sourceSite: null, sourcePageUrl: null };
  const blueprint = { id, media: { image: wrong, primaryVisual: wrong, manufacturerLogo: logo } };
  mocks.native.mockResolvedValueOnce({ dataset: { blueprints: [blueprint] } }).mockResolvedValueOnce({ blueprint });
  const catalog = await fetchPublishedDataset('live');
  const detail = await fetchPublishedBlueprintDetailById('live-test', id);
  for (const item of [catalog.blueprints[0], detail]) {
    expect(item?.media?.image?.sourcePageUrl).toBe('https://codiga.fr/en/items/' + slug);
    expect(item?.media?.image?.imageUrl).toContain('/' + slug + '-');
    expect(item?.media?.primaryVisual).toEqual(item?.media?.image);
    expect(item?.media?.manufacturerLogo).toEqual(logo);
  }
});

it('preserves a corrected pod image and other blueprints', async () => {
  const { fetchPublishedBlueprintDetailById } = await import('./gameDataService');
  const image = { imageUrl: '/pod.webp', sourceSite: 'starcitizen.tools', sourcePageUrl: 'https://starcitizen.tools/MISC_Enhanced_Ore_Pod' };
  const media = { image, primaryVisual: image, manufacturerLogo: null };
  const id = 'bp_craft_cargo_shipmining_pod_moleprospector_btgl';
  mocks.native.mockResolvedValue({ datasetId: 'live-test', blueprint: { id, media } });
  expect((await fetchPublishedBlueprintDetailById('live-test', id))?.media).toEqual(media);
  const otherMedia = { ...media, image: { ...image, sourcePageUrl: 'https://starcitizen.tools/Freelancer_DUR' } };
  mocks.native.mockResolvedValue({ datasetId: 'live-test', blueprint: { id: 'other', media: otherMedia } });
  expect((await fetchPublishedBlueprintDetailById('live-test', 'other'))?.media).toEqual(otherMedia);
});
