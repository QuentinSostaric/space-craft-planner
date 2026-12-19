/**
 * Runtime data service.
 * The client reads published datasets from the public game-data API.
 */

import type {
  Blueprint,
  BlueprintMediaAsset,
  BlueprintSort,
  CategoryFilter,
  CraftTimeBucket,
  DatasetBlueprintDetailChunk,
  DatasetBlueprintCatalogPage,
  DatasetChannel,
  DatasetChangelog,
  DatasetMissionRewardsChunk,
  DatasetResourceDataChunk,
  DatasetShipComponentsChunk,
  DatasetSummary,
  FactionContractsChunk,
  GameDataset,
  MaterialSlot,
  MissionContract,
  MissionRewardsData,
  RarityFilter,
  SlotCountFilter,
} from '../types';
import { fetchTauriApiJson, getApiCredentials, getApiUrl } from './apiBaseUrl';

export interface DatasetIndexResponse {
  datasets: DatasetSummary[];
  defaultChannel: DatasetChannel | null;
}

function normalizeSlot(slot: MaterialSlot): MaterialSlot {
  return {
    ...slot,
    modifiers: slot.modifiers ?? [],
  };
}

// Replace only confirmed wiki mismatches. A corrected export takes precedence.
const mediaCorrections: Record<string, { wrongPage: string; slug: string; image: string }> = {
  bp_craft_volt_lmg_energy_01_mag: {
    wrongPage: 'Fresnel_%22Deepwater%22_Energy_LMG', slug: 'fresnel-energy-lmg-battery-165-cap',
    image: '/visuels/fresnel-energy-lmg-battery-165-cap/fresnel-energy-lmg-battery-165-cap-640.avif',
  },
  bp_craft_cds_combat_superheavy_helmet_01_01_01: {
    wrongPage: 'TCS-4_Undersuit_Crusader_Edition', slug: 'bul-h4-helmet',
    image: '/visuels/bul-h4-helmet/bul-h4-helmet-male-640.avif',
  },
  bp_craft_cds_combat_superheavy_helmet_01_03_01: {
    wrongPage: 'Geist_Backpack_Snow_Camo', slug: 'bul-h4-helmet-snow-camo',
    image: '/visuels/bul-h4-helmet/bul-h4-helmet-snow-camo-male-640.avif',
  },
  bp_craft_powr_sasu_s02_radiance_scitem: {
    wrongPage: 'DayBreak', slug: 'radiance',
    image: '/visuels/radiance/radiance-640.avif',
  },
  bp_craft_qdrv_raco_s01_zephyr_scitem: {
    wrongPage: 'Wikelo', slug: 'zephyr',
    image: '/visuels/zephyr/zephyr-640.avif',
  },
  bp_craft_radr_wlop_s02_agrippa: {
    wrongPage: 'Denning', slug: 'agrippa',
    image: '/visuels/agrippa/agrippa-640.avif',
  },
  bp_craft_radr_wlop_s03_capsulo: {
    wrongPage: 'Denning', slug: 'capsulo',
    image: '/visuels/capsulo/capsulo-640.avif',
  },
  bp_craft_mining_laser_thcn_helix_s0: {
    wrongPage: 'Helix_II_Mining_Laser', slug: 's0-helix',
    image: '/visuels/s0-helix/s0-helix-640.avif',
  },
  bp_craft_cargo_shipmining_pod_moleprospector_btgl: {
    wrongPage: 'Freelancer_DUR', slug: 'misc-enhanced-ore-pod',
    image: '/visuels/misc-enhanced-ore-pod/misc-enhanced-ore-pod-640.avif',
  },
};

function normalizeBlueprintMedia({ id, media }: Blueprint) {
  const correction = mediaCorrections[id];
  if (!correction || !media) return media;
  const replaceMismatch = (asset: BlueprintMediaAsset | null) =>
    asset?.sourcePageUrl === 'https://starcitizen.tools/' + correction.wrongPage
      ? {
          imageUrl: 'https://codiga.fr' + correction.image,
          sourcePageUrl: 'https://codiga.fr/en/items/' + correction.slug,
          sourceSite: 'codiga.fr',
        }
      : asset;
  return { ...media, image: replaceMismatch(media.image), primaryVisual: replaceMismatch(media.primaryVisual) };
}

function normalizeBlueprint(
  blueprint: Blueprint,
  detailsLoadedDefault: boolean,
): Blueprint {
  return {
    ...blueprint,
    media: normalizeBlueprintMedia(blueprint),
    slots: (blueprint.slots ?? []).map(normalizeSlot),
    detailsLoaded: blueprint.detailsLoaded ?? detailsLoadedDefault,
  };
}

function normalizeMissionRewards(missionRewards: MissionRewardsData | null | undefined): MissionRewardsData | null {
  if (!missionRewards) {
    return null;
  }

  return {
    summary: missionRewards.summary ?? null,
    conclusions: missionRewards.conclusions ?? null,
    reputationScopesDetailed: (missionRewards.reputationScopesDetailed ?? []).map((scope) => ({
      ...scope,
      standings: scope.standings ?? [],
    })),
    factionGroups: (missionRewards.factionGroups ?? []).map((group) => ({
      ...group,
      reputationScopes: group.reputationScopes ?? [],
      contracts: (group.contracts ?? []).map((contract) => ({
        ...contract,
        minimumRequiredStandings: contract.minimumRequiredStandings ?? [],
        availability: {
          derivedScale: contract.availability?.derivedScale ?? 'unknown',
          localities: contract.availability?.localities ?? [],
          explicitLocations: contract.availability?.explicitLocations ?? [],
          hasHandlerAvailabilityRules: Boolean(contract.availability?.hasHandlerAvailabilityRules),
        },
        rewardedBlueprints: contract.rewardedBlueprints ?? [],
        itemAwards: contract.itemAwards ?? [],
        resourceObjectives: contract.resourceObjectives ?? [],
      })),
    })),
    blueprintAcquisitionGraph: missionRewards.blueprintAcquisitionGraph ?? [],
    resourceObjectiveIndex: missionRewards.resourceObjectiveIndex ?? {},
    missionPayouts: missionRewards.missionPayouts ?? null,
  };
}

function normalizeDataset(dataset: GameDataset): GameDataset {
  return {
    ...dataset,
    hasDismantling: dataset.hasDismantling ?? Boolean(dataset.dismantling),
    hasMissionRewards: dataset.hasMissionRewards ?? Boolean(dataset.missionRewards),
    hasResourceData:
      dataset.hasResourceData ??
      Boolean(dataset.resourceInsights || dataset.materialSources),
    hasShipComponents: dataset.hasShipComponents ?? Boolean(dataset.shipComponents),
    hasChangelog: dataset.hasChangelog ?? Boolean(dataset.changelog),
    blueprints: (dataset.blueprints ?? []).map((blueprint) =>
      normalizeBlueprint(blueprint, false),
    ),
    manufacturers: dataset.manufacturers ?? [],
    resourceInsights: dataset.resourceInsights
      ? dataset.resourceInsights.map((entry) => ({
          ...entry,
          systems: entry.systems ?? [],
          providerTypes: entry.providerTypes ?? [],
          sourceMethods: entry.sourceMethods ?? [],
          missionEmployers: entry.missionEmployers ?? [],
          missionLocations: entry.missionLocations ?? [],
          blueprintCategoryCounts: entry.blueprintCategoryCounts ?? {},
          blueprintIds: entry.blueprintIds ?? [],
        }))
      : null,
    materialSources: dataset.materialSources
      ? {
          ...dataset.materialSources,
          resources: Object.fromEntries(
            Object.entries(dataset.materialSources.resources ?? {}).map(([resourceId, entry]) => [
              resourceId,
              {
                ...entry,
                sourceMethods: entry?.sourceMethods ?? [],
                providers: entry?.providers ?? [],
              },
            ]),
          ),
          providers: dataset.materialSources.providers ?? [],
          summary: dataset.materialSources.summary
            ? {
                ...dataset.materialSources.summary,
                providerTypes: dataset.materialSources.summary.providerTypes ?? {},
                sourceMethods: dataset.materialSources.summary.sourceMethods ?? {},
                systems: dataset.materialSources.summary.systems ?? [],
              }
            : undefined,
        }
      : null,
    missionRewards: normalizeMissionRewards(dataset.missionRewards ?? null),
    shipComponents: dataset.shipComponents
      ? {
          ...dataset.shipComponents,
          entries: dataset.shipComponents.entries ?? [],
        }
      : null,
  };
}

function normalizeResourceData(
  payload: DatasetResourceDataChunk | null | undefined,
): DatasetResourceDataChunk | null {
  if (!payload) {
    return null;
  }

  return {
    datasetId: payload.datasetId,
    resourceInsights: payload.resourceInsights
      ? payload.resourceInsights.map((entry) => ({
          ...entry,
          systems: entry.systems ?? [],
          providerTypes: entry.providerTypes ?? [],
          sourceMethods: entry.sourceMethods ?? [],
          missionEmployers: entry.missionEmployers ?? [],
          missionLocations: entry.missionLocations ?? [],
          blueprintCategoryCounts: entry.blueprintCategoryCounts ?? {},
          blueprintIds: entry.blueprintIds ?? [],
        }))
      : null,
    materialSources: payload.materialSources
      ? {
          ...payload.materialSources,
          resources: Object.fromEntries(
            Object.entries(payload.materialSources.resources ?? {}).map(([resourceId, entry]) => [
              resourceId,
              {
                ...entry,
                sourceMethods: entry?.sourceMethods ?? [],
                providers: entry?.providers ?? [],
              },
            ]),
          ),
          providers: payload.materialSources.providers ?? [],
          summary: payload.materialSources.summary
            ? {
                ...payload.materialSources.summary,
                providerTypes: payload.materialSources.summary.providerTypes ?? {},
                sourceMethods: payload.materialSources.summary.sourceMethods ?? {},
                systems: payload.materialSources.summary.systems ?? [],
              }
            : undefined,
        }
      : null,
  };
}

function normalizeShipComponents(
  payload: DatasetShipComponentsChunk | null | undefined,
): DatasetShipComponentsChunk | null {
  if (!payload) {
    return null;
  }

  return {
    datasetId: payload.datasetId,
    shipComponents: payload.shipComponents
      ? {
          ...payload.shipComponents,
          entries: payload.shipComponents.entries ?? [],
        }
      : null,
  };
}

function normalizeChangelog(
  payload: { datasetId: string; changelog: DatasetChangelog | null } | null | undefined,
): { datasetId: string; changelog: DatasetChangelog | null } | null {
  if (!payload) {
    return null;
  }

  return {
    datasetId: payload.datasetId,
    changelog: payload.changelog ?? null,
  };
}

function normalizeBlueprintDetail(
  payload: DatasetBlueprintDetailChunk | null | undefined,
): DatasetBlueprintDetailChunk | null {
  if (!payload) {
    return null;
  }

  return {
    datasetId: payload.datasetId,
    blueprint: payload.blueprint ? normalizeBlueprint(payload.blueprint, true) : null,
  };
}

function normalizeBlueprintCatalogPage(
  payload: DatasetBlueprintCatalogPage | null | undefined,
): DatasetBlueprintCatalogPage | null {
  if (!payload) {
    return null;
  }

  return {
    datasetId: payload.datasetId ?? null,
    total: payload.total ?? 0,
    limit: payload.limit ?? 0,
    cursor: payload.cursor ?? '0',
    nextCursor: payload.nextCursor ?? null,
    blueprints: (payload.blueprints ?? []).map((blueprint) => normalizeBlueprint(blueprint, false)),
  };
}

async function apiFetch<T>(path: string): Promise<T> {
  // A native API failure is authoritative. A browser retry masks its diagnostic
  // (for example a missing dataset) with a WebView CORS/network error.
  const tauriPayload = await fetchTauriApiJson<T>(path);
  if (tauriPayload !== null) return tauriPayload;

  const response = await fetch(getApiUrl(path), { credentials: getApiCredentials() });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error(`Non-JSON response - HTTP ${response.status}`);
  }

  if (!response.ok) {
    const message = (payload as { message?: string })?.message ?? `HTTP ${response.status}`;
    throw new Error(message);
  }

  return payload as T;
}

export async function fetchPublishedDatasetIndex(): Promise<DatasetIndexResponse> {
  return apiFetch<DatasetIndexResponse>('/api/game-data/public');
}

export async function fetchPublishedDataset(channel: DatasetChannel): Promise<GameDataset> {
  const payload = await apiFetch<{ dataset: GameDataset | null }>(`/api/game-data/public/${channel}`);

  if (!payload.dataset) {
    throw new Error(`No published dataset for channel "${channel}".`);
  }

  return normalizeDataset(payload.dataset);
}

export async function fetchPublishedDatasetById(
  datasetId: string,
  channelHint?: DatasetChannel,
): Promise<GameDataset> {
  if (channelHint) {
    try {
      const payload = await apiFetch<{ dataset: GameDataset | null }>(
        `/api/game-data/public/${channelHint}`,
      );
      if (payload.dataset?.datasetId === datasetId) {
        return normalizeDataset(payload.dataset);
      }
    } catch {
      // Fall back to by-id below.
    }
  }

  const payload = await apiFetch<{ dataset: GameDataset | null }>(
    `/api/game-data/public/by-id/${encodeURIComponent(datasetId)}`,
  );
  if (!payload.dataset) {
    throw new Error(`No published dataset for id "${datasetId}".`);
  }
  return normalizeDataset(payload.dataset);
}

export async function fetchPublishedMissionRewards(
  channel: DatasetChannel,
): Promise<DatasetMissionRewardsChunk | null> {
  return normalizeMissionRewardsChunk(
    await apiFetch<DatasetMissionRewardsChunk | null>(
      `/api/game-data/public/${channel}/mission-rewards`,
    ),
  );
}

function normalizeMissionRewardsChunk(
  payload: DatasetMissionRewardsChunk | null | undefined,
): DatasetMissionRewardsChunk | null {
  if (!payload) {
    return null;
  }

  return {
    datasetId: payload.datasetId,
    missionRewards: normalizeMissionRewards(payload.missionRewards ?? null),
  };
}

export async function fetchPublishedMissionRewardsById(
  datasetId: string,
  channelHint?: DatasetChannel,
): Promise<MissionRewardsData | null> {
  if (channelHint) {
    try {
      const latestPayload = await fetchPublishedMissionRewards(channelHint);
      if (latestPayload?.datasetId === datasetId) {
        return latestPayload.missionRewards ?? null;
      }
    } catch {
      // Fall back to by-id below.
    }
  }

  const payload = normalizeMissionRewardsChunk(
    await apiFetch<DatasetMissionRewardsChunk | null>(
      `/api/game-data/public/by-id/${encodeURIComponent(datasetId)}/mission-rewards`,
    ),
  );
  return payload?.missionRewards ?? null;
}

function normalizeFactionContracts(
  payload: FactionContractsChunk | null | undefined,
): FactionContractsChunk | null {
  if (!payload) return null;
  return {
    datasetId: payload.datasetId,
    factionId: payload.factionId,
    contracts: (payload.contracts ?? []).map((contract) => ({
      ...contract,
      minimumRequiredStandings: contract.minimumRequiredStandings ?? [],
      availability: {
        derivedScale: contract.availability?.derivedScale ?? 'unknown',
        localities: contract.availability?.localities ?? [],
        explicitLocations: contract.availability?.explicitLocations ?? [],
        hasHandlerAvailabilityRules: Boolean(contract.availability?.hasHandlerAvailabilityRules),
      },
      rewardedBlueprints: contract.rewardedBlueprints ?? [],
      itemAwards: contract.itemAwards ?? [],
      resourceObjectives: contract.resourceObjectives ?? [],
    })) as MissionContract[],
  };
}

/**
 * Fetches per-faction contracts.
 * Fast-path: channel alias (mutable, up-to-date).
 * Fallback: by-id (immutable, after the slim chunk gave us the datasetId).
 */
export async function fetchFactionContracts(
  datasetId: string,
  factionId: string,
  channelHint?: DatasetChannel,
): Promise<FactionContractsChunk | null> {
  if (channelHint) {
    try {
      const payload = normalizeFactionContracts(
        await apiFetch<FactionContractsChunk | null>(
          `/api/game-data/public/${channelHint}/mission-rewards/factions/${encodeURIComponent(factionId)}`,
        ),
      );
      if (payload?.datasetId === datasetId) {
        return payload;
      }
    } catch {
      // Fall back to by-id below.
    }
  }

  return normalizeFactionContracts(
    await apiFetch<FactionContractsChunk | null>(
      `/api/game-data/public/by-id/${encodeURIComponent(datasetId)}/mission-rewards/factions/${encodeURIComponent(factionId)}`,
    ),
  );
}

export async function fetchPublishedResourceData(
  channel: DatasetChannel,
): Promise<DatasetResourceDataChunk | null> {
  return normalizeResourceData(
    await apiFetch<DatasetResourceDataChunk | null>(
      `/api/game-data/public/${channel}/resource-data`,
    ),
  );
}

export async function fetchPublishedResourceDataById(
  datasetId: string,
  channelHint?: DatasetChannel,
): Promise<DatasetResourceDataChunk | null> {
  if (channelHint) {
    try {
      const latestPayload = await fetchPublishedResourceData(channelHint);
      if (latestPayload?.datasetId === datasetId) {
        return latestPayload;
      }
    } catch {
      // Fall back to by-id below.
    }
  }

  return normalizeResourceData(
    await apiFetch<DatasetResourceDataChunk | null>(
      `/api/game-data/public/by-id/${encodeURIComponent(datasetId)}/resource-data`,
    ),
  );
}

export async function fetchPublishedShipComponents(
  channel: DatasetChannel,
): Promise<DatasetShipComponentsChunk | null> {
  return normalizeShipComponents(
    await apiFetch<DatasetShipComponentsChunk | null>(
      `/api/game-data/public/${channel}/ship-components`,
    ),
  );
}

export async function fetchPublishedShipComponentsById(
  datasetId: string,
  channelHint?: DatasetChannel,
): Promise<DatasetShipComponentsChunk | null> {
  if (channelHint) {
    try {
      const latestPayload = await fetchPublishedShipComponents(channelHint);
      if (latestPayload?.datasetId === datasetId) {
        return latestPayload;
      }
    } catch {
      // Fall back to by-id below.
    }
  }

  return normalizeShipComponents(
    await apiFetch<DatasetShipComponentsChunk | null>(
      `/api/game-data/public/by-id/${encodeURIComponent(datasetId)}/ship-components`,
    ),
  );
}

export async function fetchPublishedChangelog(
  channel: DatasetChannel,
): Promise<{ datasetId: string; changelog: DatasetChangelog | null } | null> {
  return normalizeChangelog(
    await apiFetch<{ datasetId: string; changelog: DatasetChangelog | null } | null>(
      `/api/game-data/public/${channel}/changelog`,
    ),
  );
}

export async function fetchPublishedChangelogById(
  datasetId: string,
  channelHint?: DatasetChannel,
): Promise<DatasetChangelog | null> {
  if (channelHint) {
    try {
      const latestPayload = await fetchPublishedChangelog(channelHint);
      if (latestPayload?.datasetId === datasetId) {
        return latestPayload.changelog ?? null;
      }
    } catch {
      // Fall back to by-id below.
    }
  }

  const payload = normalizeChangelog(
    await apiFetch<{ datasetId: string; changelog: DatasetChangelog | null } | null>(
      `/api/game-data/public/by-id/${encodeURIComponent(datasetId)}/changelog`,
    ),
  );
  return payload?.changelog ?? null;
}

export async function fetchPublishedBlueprintDetailById(
  datasetId: string,
  blueprintId: string,
): Promise<Blueprint | null> {
  const payload = normalizeBlueprintDetail(
    await apiFetch<DatasetBlueprintDetailChunk | null>(
      `/api/game-data/public/by-id/${encodeURIComponent(datasetId)}/blueprints/${encodeURIComponent(blueprintId)}`,
    ),
  );

  return payload?.blueprint ?? null;
}

export interface BlueprintCatalogQuery {
  category?: CategoryFilter;
  manufacturer?: string | null;
  rarity?: RarityFilter;
  material?: string | null;
  slotCount?: SlotCountFilter;
  craftTime?: CraftTimeBucket;
  weaponType?: string | null;
  ammoType?: string | null;
  ammoFlavor?: string | null;
  armorType?: string | null;
  armorSlot?: string | null;
  search?: string | null;
  sort?: BlueprintSort;
  cursor?: string | null;
  limit?: number;
}

function appendCatalogSearchParams(params: URLSearchParams, query: BlueprintCatalogQuery = {}) {
  const entries: Array<[string, string | number | null | undefined]> = [
    ['category', query.category],
    ['manufacturer', query.manufacturer],
    ['rarity', query.rarity],
    ['material', query.material],
    ['slotCount', query.slotCount],
    ['craftTime', query.craftTime],
    ['weaponType', query.weaponType],
    ['ammoType', query.ammoType],
    ['ammoFlavor', query.ammoFlavor],
    ['armorType', query.armorType],
    ['armorSlot', query.armorSlot],
    ['search', query.search],
    ['sort', query.sort],
    ['cursor', query.cursor],
    ['limit', query.limit],
  ];

  for (const [key, value] of entries) {
    const normalized = String(value ?? '').trim();
    if (!normalized || normalized === 'all') {
      continue;
    }
    params.set(key, normalized);
  }
}

export async function fetchPublishedBlueprintCatalogPageById(
  datasetId: string,
  query: BlueprintCatalogQuery = {},
  channelHint?: DatasetChannel,
): Promise<DatasetBlueprintCatalogPage | null> {
  if (channelHint) {
    try {
      const params = new URLSearchParams();
      appendCatalogSearchParams(params, query);
      const suffix = params.toString() ? `?${params.toString()}` : '';
      const latestPayload = normalizeBlueprintCatalogPage(
        await apiFetch<DatasetBlueprintCatalogPage | null>(
          `/api/game-data/public/${channelHint}/blueprints${suffix}`,
        ),
      );
      if (latestPayload?.datasetId === datasetId) {
        return latestPayload;
      }
    } catch {
      // Fall back to by-id below.
    }
  }

  const params = new URLSearchParams();
  appendCatalogSearchParams(params, query);
  const suffix = params.toString() ? `?${params.toString()}` : '';
  return normalizeBlueprintCatalogPage(
    await apiFetch<DatasetBlueprintCatalogPage | null>(
      `/api/game-data/public/by-id/${encodeURIComponent(datasetId)}/blueprints${suffix}`,
    ),
  );
}
