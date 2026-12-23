import { afterEach, expect, it, vi } from 'vitest';
import { plannerKey, saveRank } from '../../services/reputationStore';
import { fireEvent, renderWithProviders, screen } from '../../test/render';
import type { MissionIntelligenceData } from '../../types/missionIntelligence';
import type { MissionOperation } from '../../types/missionOperations';
import { MissionProgressionPanel } from './MissionProgressionPanel';
import { OperationPage } from './OperationPage';
import { OperationUnlockPanel } from './OperationUnlockPanel';

vi.hoisted(() => vi.resetModules());
vi.mock('../../hooks/useMissionSnapshot', () => ({
  MISSION_REFERENCE_BUILD: '123',
  useMissionSnapshot: () => ({ data }),
}));
vi.mock('../../store/CraftContext', () => ({
  useCraft: () => ({ activeDataset: { channel: 'live', buildNumber: '123' }, blueprints: [] }),
}));

const buildNumber = '123';
const trackId = 'faction:scope';
const key = plannerKey(buildNumber, trackId);
const data: MissionIntelligenceData = {
  schemaVersion: 1, build: { buildNumber, label: 'test', version: '1', channel: 'live' }, summary: {},
  tracks: [{
    id: trackId, factionGuid: 'faction', factionName: 'Faction', scopeGuid: 'scope', scopeName: 'Standing',
    initialReputation: 0, reputationCeiling: 100, standings: [{ id: 'rank', name: 'Rank', minReputation: 10, gated: false }],
  }],
  missions: [{
    id: 'mission', title: 'Patrol', description: null, debugName: 'test', employer: null, sourceFile: '', templateFile: null,
    reputationRewards: [{ trackId, success: 5, failure: null, abandon: null, outcomeAmounts: [], evidence: [] }],
    systems: [], requirements: [], prerequisites: [], completionTags: [], requiredCompletionTags: [], excludedCompletionTags: [],
    onceOnly: false, cooldownSeconds: 0, notForRelease: false, workInProgress: false, plannerBlockers: [], evidence: [],
  }],
};
const operation: MissionOperation = {
  id: 'test', title: 'Operation', subtitle: '', systems: [], kind: 'operation', groupGuidance: '', summary: '',
  availability: { kind: 'conditional', liveStatus: 'unknown' }, requirements: [], caveats: [], contracts: [], sources: [],
  steps: [{ id: 'first', title: 'First step', description: '', optional: false, dependsOn: [], evidence: [] }],
  accessGoals: [{ title: 'Access', factionReputationGuid: 'faction', scopeGuid: 'scope', targetReputation: 10, note: '' }],
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

it('uses the rank saved in Reputation in both mission planners without changing the default strategy', () => {
  saveRank('rank', 10, { buildNumber, intelTrackId: trackId });
  renderWithProviders(<>
    <OperationUnlockPanel operation={operation} buildNumber={buildNumber} />
    <MissionProgressionPanel />
  </>);
  expect(screen.getByText('Reputation requirement met')).toBeInTheDocument();
  expect(screen.getByRole('spinbutton', { name: 'Current reputation points' })).toHaveValue(10);
  expect(screen.getByRole('button', { name: 'Fewest missions' })).toHaveAttribute('aria-pressed', 'true');
});

it('lets the next edit repair unreadable route data and keeps the planner preferences on later edits', () => {
  localStorage.setItem(key, '{');
  renderWithProviders(<OperationUnlockPanel operation={operation} buildNumber={buildNumber} />);
  const field = screen.getByRole('spinbutton', { name: 'Current points' });
  fireEvent.change(field, { target: { value: '5' } });
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ current: '5' });
  localStorage.setItem(key, JSON.stringify({ current: '5', mode: 'time', duration: '8' }));
  fireEvent.change(field, { target: { value: '6' } });
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ current: '6', mode: 'time', duration: '8' });
});

it('warns when a completed operation could not be saved and clears the warning after a successful undo', () => {
  renderWithProviders(<OperationPage operation={operation} operations={[operation]} buildNumber={buildNumber} />);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw new DOMException('Storage full', 'QuotaExceededError');
  });
  fireEvent.click(screen.getByRole('button', { name: 'Complete step' }));
  expect(screen.getByText('Operation complete')).toBeInTheDocument();
  expect(screen.queryByText(/Your progress is saved/)).not.toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent(/could not save/i);
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(localStorage.getItem('itemfab:operation:123:test')).toBe('[]');
});
