import type {
  AcquisitionContract,
  AcquisitionFaction,
  AcquisitionStanding,
  MissionContract,
  MissionReputationScope,
  MissionStandingTier,
} from '../../types';
import { contractTopStanding } from '../../utils/crafting';

export interface LaneTier {
  tier: MissionStandingTier;
  /** Contracts that can reward the selected blueprint, unlocked at this tier. */
  targetContracts: AcquisitionContract[];
  /** Full reward pools for targets with an unambiguous counterpart in the faction catalogue. */
  targetMissionContracts: Map<AcquisitionContract, MissionContract>;
  /** Other contracts in the same scope unlocked at this tier. */
  grindContracts: MissionContract[];
}

export interface Lane {
  faction: AcquisitionFaction;
  factionGroupId: string | null;
  scope: MissionReputationScope | null;
  scopeKey: string;
  tiers: LaneTier[];
  maxNeededReputation: number;
  bestChance: number;
  loading: boolean;
}

function isRealTier(tier: MissionStandingTier): boolean {
  const name = tier.displayName?.trim();
  return !!name && !name.includes('PLACEHOLDER') && (tier.minReputation ?? -1) >= 0;
}

function missionContractTopStanding(contract: MissionContract) {
  return (contract.minimumRequiredStandings ?? []).reduce<AcquisitionStanding | null>(
    (top, gate) => !top || (gate.minReputation ?? 0) > (top.minReputation ?? 0) ? gate : top,
    null,
  );
}

function resolveScope(standing: AcquisitionStanding | null, scopes: MissionReputationScope[]) {
  if (!standing) return null;
  const { scopeGuid, scopeName, scopeKey } = standing;
  const scope = scopeGuid
    ? scopes.find(s => s.guid === scopeGuid)
    : scopes.find(s => s.scopeName && (s.scopeName === scopeKey || s.scopeName === scopeName));
  // The graph can carry a requirement even when the detailed ladder is missing.
  return scope ?? { guid: scopeGuid, scopeName: scopeKey ?? scopeName, displayName: scopeName };
}

function scopeId(scope: MissionReputationScope | null) {
  return scope?.guid ?? scope?.scopeName ?? null;
}

/** Split a faction's offers by reputation scope, keeping unranked offers accessible. */
export function buildLanes(
  faction: AcquisitionFaction,
  scopes: MissionReputationScope[],
  factionGroupId: string | null,
  factionContracts: MissionContract[] | undefined,
): Lane[] {
  const groups = new Map<string | null, { scope: MissionReputationScope | null; targets: AcquisitionContract[] }>();
  const byName = new Map<string, MissionContract[]>();
  for (const contract of factionContracts ?? []) {
    const name = contract.contractDebugName?.trim();
    if (!name) continue;
    const records = byName.get(name) ?? [];
    records.push(contract);
    byName.set(name, records);
  }

  const targetRecords = new Map<AcquisitionContract, MissionContract>();
  const excluded = new Set<MissionContract>();
  for (const target of faction.contracts ?? []) {
    const scope = resolveScope(contractTopStanding(target), scopes);
    const id = scopeId(scope);
    const group = groups.get(id) ?? { scope, targets: [] };
    group.targets.push(target);
    groups.set(id, group);

    // Files can reuse a debug name. Ambiguous legacy records must neither
    // supply a possibly unrelated reward pool nor appear as grind options.
    const candidates = byName.get(target.contractDebugName?.trim()) ?? [];
    const file = target.contractFile?.trim();
    let matches = file ? candidates.filter(c => c.contractFile?.trim() === file) : candidates;
    // Some reward pools share a file and a name across several handlers.
    const handler = target.handlerDebugName?.trim();
    if (handler && matches.some(c => c.handlerDebugName)) {
      matches = matches.filter(c => c.handlerDebugName?.trim() === handler);
    }
    if (matches.length === 1) targetRecords.set(target, matches[0]);
    for (const record of candidates) {
      if (!file || !record.contractFile || record.contractFile.trim() === file) excluded.add(record);
    }
  }

  const grind = (factionContracts ?? []).filter(c => !excluded.has(c)).map(contract => {
    const top = missionContractTopStanding(contract);
    const id = scopeId(resolveScope(top, scopes)) ?? scopeId(contract.reputationScope);
    return { contract, id, top };
  });

  return [...groups].map(([id, { scope, targets }]) => {
    const maxNeededReputation = Math.max(0, ...targets.map(c => contractTopStanding(c)?.minReputation ?? 0));
    const tiers = new Map<number, LaneTier>();
    function addTier(tier: MissionStandingTier) {
      const rep = tier.minReputation ?? 0;
      const existing = tiers.get(rep);
      if (existing) return existing;
      const entry: LaneTier = { tier, targetContracts: [], targetMissionContracts: new Map(), grindContracts: [] };
      tiers.set(rep, entry);
      return entry;
    }

    // Missing ranks must not round a contract down to an earlier unlock.
    function tierFor(top: AcquisitionStanding | null) {
      return addTier({
        displayName: top?.standingName ?? null,
        minReputation: Math.max(0, top?.minReputation ?? 0),
      });
    }

    for (const tier of scope?.standings ?? []) {
      if (isRealTier(tier) && (tier.minReputation ?? 0) <= maxNeededReputation) addTier(tier);
    }
    for (const target of targets) {
      const tier = tierFor(contractTopStanding(target));
      tier.targetContracts.push(target);
      const record = targetRecords.get(target);
      if (record) tier.targetMissionContracts.set(target, record);
    }
    for (const { contract, id: grindId, top } of grind) {
      if (!scope || (grindId && grindId !== id) || (top?.minReputation ?? 0) > maxNeededReputation) continue;
      tierFor(top).grindContracts.push(contract);
    }
    tierFor(null);

    return {
      faction,
      factionGroupId,
      scope,
      scopeKey: `${factionGroupId ?? faction.contractorDisplayName ?? 'faction'}|${id ?? 'scope'}`,
      tiers: [...tiers.values()].sort((a, b) => (a.tier.minReputation ?? 0) - (b.tier.minReputation ?? 0)),
      maxNeededReputation,
      bestChance: Math.max(0, ...targets.map(c => c.maxChance ?? c.blueprintDropChance ?? 0)),
      loading: !!factionGroupId && !factionContracts,
    };
  });
}
