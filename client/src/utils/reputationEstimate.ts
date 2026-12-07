import type { MissionIntelligenceData } from '../types/missionIntelligence';
import type { MissionContract } from '../types';
import { isReleased, minimumOn, successGain, type ReputationOrganization, type ReputationTrack } from './reputationModel';

/**
 * Reputation is not written to Game.log. The desktop app reads contract notifications
 * ("Contract Accepted: <title>", "Contract Complete: <title>") and this module turns them
 * into a per-track estimate:
 * - an accepted or completed contract was offered, so the player had at least its minimum rank;
 * - a completed contract adds its success gain, capped at the track ceiling.
 * A title that several contracts share with different effects is ambiguous and not counted.
 */

export type ContractLogKind = 'accepted' | 'complete';

export interface ContractLogEvent {
  at: string | null;
  kind: ContractLogKind;
  title: string;
}

interface Effect {
  gain: number | null;
  min: number | null;
}

interface Candidate {
  pattern: RegExp;
  literal: string;
  specificity: number;
  label: string;
  effects: Map<string, Effect>;
}

export interface ResolvedEvent extends ContractLogEvent {
  status: 'matched' | 'ambiguous' | 'unknown';
  label: string | null;
  effects: Map<string, Effect>;
}

function normalizeTitle(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Template placeholders (`…`, `<TargetName>`, `~mission(Location)`) match any text. */
export function titlePattern(template: string): { pattern: RegExp; literal: string; specificity: number } | null {
  const marked = normalizeTitle(template)
    .replace(/~mission\([^)]*\)/g, '\u0000')
    .replace(/<[^>]+>/g, '\u0000')
    .replace(/…|\.\.\./g, '\u0000');
  const parts = marked.split('\u0000');
  const literal = parts.reduce((longest, part) => (part.trim().length > longest.length ? part.trim() : longest), '');
  const specificity = parts.join('').replace(/\s/g, '').length;
  if (specificity < 4) return null;
  const source = parts.map(escapeRegExp).join('.+?');
  return { pattern: new RegExp(`^${source}$`, 'i'), literal, specificity };
}

export interface TitleIndex {
  candidates: Candidate[];
}

function trackKeyByIntelId(organizations: ReputationOrganization[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const organization of organizations) for (const track of organization.tracks) if (track.intelTrackId) map.set(track.intelTrackId, track.key);
  return map;
}

/** Built once per data set: research missions (gains and minimums), plus dataset contracts the research does not describe (minimums only). */
export function buildTitleIndex(intel: MissionIntelligenceData | null, organizations: ReputationOrganization[], contractsByOrganization: Record<string, MissionContract[]> = {}): TitleIndex {
  const keys = trackKeyByIntelId(organizations);
  const byPattern = new Map<string, Candidate[]>();
  const add = (template: string, label: string, effects: Map<string, Effect>) => {
    if (!effects.size) return;
    const compiled = titlePattern(template);
    if (!compiled) return;
    const list = byPattern.get(compiled.pattern.source) ?? [];
    list.push({ ...compiled, label, effects });
    byPattern.set(compiled.pattern.source, list);
  };
  const researched = new Set<string>();
  for (const mission of intel?.missions ?? []) {
    if (!isReleased(mission)) continue;
    researched.add(mission.debugName);
    const effects = new Map<string, Effect>();
    const trackIds = new Set([...mission.reputationRewards.map((reward) => reward.trackId), ...mission.requirements.map((requirement) => requirement.trackId)]);
    for (const trackId of trackIds) {
      const key = keys.get(trackId);
      if (!key) continue;
      effects.set(key, { gain: successGain(mission, trackId), min: minimumOn(mission, trackId) });
    }
    add(mission.title, mission.title, effects);
  }
  for (const organization of organizations) {
    for (const contract of contractsByOrganization[organization.id] ?? []) {
      if (contract.contractDebugName && researched.has(contract.contractDebugName)) continue;
      const effects = new Map<string, Effect>();
      for (const standing of contract.minimumRequiredStandings) {
        const track = organization.tracks.find((candidate) => candidate.scopeGuid === standing.scopeGuid);
        if (track) effects.set(track.key, { gain: null, min: standing.minReputation });
      }
      const template = contract.title?.template ?? contract.title?.displayText;
      if (template) add(template, contract.title?.displayText ?? template, effects);
    }
  }
  return { candidates: [...byPattern.values()].flat() };
}

function sameEffects(left: Map<string, Effect>, right: Map<string, Effect>): boolean {
  if (left.size !== right.size) return false;
  for (const [key, effect] of left) {
    const other = right.get(key);
    if (!other || other.gain !== effect.gain) return false;
  }
  return true;
}

export function resolveEvent(event: ContractLogEvent, index: TitleIndex): ResolvedEvent {
  const title = normalizeTitle(event.title);
  const matches = index.candidates.filter((candidate) => (!candidate.literal || title.includes(candidate.literal)) && candidate.pattern.test(title));
  if (!matches.length) return { ...event, status: 'unknown', label: null, effects: new Map() };
  // The most literal template wins: "… Needed for Direct … Shipment" beats "… Needed for … Shipment".
  const best = Math.max(...matches.map((candidate) => candidate.specificity));
  const top = matches.filter((candidate) => candidate.specificity === best);
  if (!top.every((candidate) => sameEffects(candidate.effects, top[0].effects))) {
    return { ...event, status: 'ambiguous', label: null, effects: new Map() };
  }
  const effects = new Map<string, Effect>();
  for (const [key, effect] of top[0].effects) {
    const mins = top.map((candidate) => candidate.effects.get(key)?.min).filter((min): min is number => typeof min === 'number');
    effects.set(key, { gain: effect.gain, min: mins.length === top.length ? Math.min(...mins) : null });
  }
  return { ...event, status: 'matched', label: top[0].label, effects };
}

export function resolveEvents(events: ContractLogEvent[], index: TitleIndex): ResolvedEvent[] {
  const cache = new Map<string, ResolvedEvent>();
  return events.map((event) => {
    const key = normalizeTitle(event.title);
    const cached = cache.get(key);
    if (cached) return { ...event, status: cached.status, label: cached.label, effects: cached.effects };
    const resolved = resolveEvent(event, index);
    cache.set(key, resolved);
    return resolved;
  });
}

export type Provenance = 'entered' | 'detected' | 'estimated' | 'none';

export interface SavedRank {
  value: number;
  at: string;
}

export interface TrackContribution {
  at: string | null;
  title: string;
  kind: 'floor' | 'gain';
  delta: number;
}

export interface TrackEstimate {
  value: number | null;
  provenance: Provenance;
  saved: SavedRank | null;
  contributions: TrackContribution[];
  ambiguous: number;
}

function time(value: string | null): number {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Saved value first; log events dated after it add to it. Without a saved value, the track's initial value is the start. */
export function estimateTrack(track: ReputationTrack, events: ResolvedEvent[], saved: SavedRank | null): TrackEstimate {
  const since = saved ? time(saved.at) : -Infinity;
  let value = saved?.value ?? track.initial;
  const contributions: TrackContribution[] = [];
  let ambiguous = 0;
  const ordered = [...events].sort((a, b) => time(a.at) - time(b.at));
  for (const event of ordered) {
    if (saved && (!event.at || time(event.at) <= since)) continue;
    if (event.status === 'ambiguous') { ambiguous += 1; continue; }
    const effect = event.effects.get(track.key);
    if (!effect) continue;
    if (effect.min !== null && value < effect.min) {
      contributions.push({ at: event.at, title: event.label ?? event.title, kind: 'floor', delta: effect.min - value });
      value = effect.min;
    }
    if (event.kind === 'complete' && effect.gain !== null && effect.gain !== 0) {
      const next = track.ceiling !== null ? Math.min(track.ceiling, value + effect.gain) : value + effect.gain;
      contributions.push({ at: event.at, title: event.label ?? event.title, kind: 'gain', delta: next - value });
      value = next;
    }
  }
  const provenance: Provenance = saved ? (contributions.length ? 'estimated' : 'entered') : (contributions.length ? 'detected' : 'none');
  return { value: provenance === 'none' ? null : value, provenance, saved, contributions, ambiguous };
}
