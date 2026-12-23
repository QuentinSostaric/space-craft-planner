import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MISSION_REFERENCE_BUILD, MISSION_REFERENCE_VERSION } from '../../data/missionReference';
import { fireEvent, renderWithProviders, screen, within } from '../../test/render';
import type { MissionIntelligenceData, MissionIntelligenceMission } from '../../types/missionIntelligence';
import type { MissionOperation, MissionOperationsData } from '../../types/missionOperations';
import { MissionProgressionPanel } from './MissionProgressionPanel';
import { MissionOperationsPanel } from './MissionOperationsPanel';
import { MissionWorkspace } from './MissionWorkspace';
import { WorkspaceToolbar } from '../WorkspaceToolbar';

const snapshots = vi.hoisted(() => ({ intelligence: null as unknown, operations: null as unknown }));
const { catalogue } = vi.hoisted(() => ({ catalogue: [] as { id: string; name: string; category: string }[] }));

vi.mock('../../hooks/useMissionSnapshot', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../hooks/useMissionSnapshot')>(),
  useMissionSnapshot: (kind: 'intelligence' | 'operations') => ({
    data: snapshots[kind], loading: false, error: false, retry: vi.fn(),
  }),
}));
vi.mock('../../store/CraftContext', () => ({
  useCraft: () => ({ activeDataset: { buildNumber: MISSION_REFERENCE_BUILD, channel: 'live' }, blueprints: catalogue }),
}));

const trackId = 'test-faction:test-scope';
function mission(id: string, title: string, gain: number): MissionIntelligenceMission {
  return {
    id, title, description: '', debugName: id, employer: 'Test Faction',
    sourceFile: 'test.xml', templateFile: null, systems: ['Stanton'],
    reputationRewards: [{ trackId, success: gain, failure: -1, abandon: -2, outcomeAmounts: [], evidence: [] }],
    requirements: [], prerequisites: [], completionTags: [], requiredCompletionTags: [], excludedCompletionTags: [],
    onceOnly: false, cooldownSeconds: 0, notForRelease: false, workInProgress: false, plannerBlockers: [], evidence: [],
    generationRefresh: { respawnTime: 0, respawnTimeVariation: 0 },
  };
}

function intelligence(): MissionIntelligenceData {
  return {
    schemaVersion: 1,
    build: { label: 'test', version: MISSION_REFERENCE_VERSION, buildNumber: MISSION_REFERENCE_BUILD, channel: 'live' },
    summary: {},
    tracks: [{
      id: trackId, factionGuid: 'test-faction', factionName: 'Test Faction',
      scopeGuid: 'test-scope', scopeName: 'Standing', initialReputation: 0, reputationCeiling: 100,
      standings: [{ id: 'neutral', name: 'Neutral', minReputation: 0, gated: false }, { id: 'goal', name: 'Contractor', minReputation: 10, gated: false }],
    }],
    missions: [mission('quick', 'Quick patrol', 6), mission('complete', 'Complete patrol', 10)],
  };
}

function operation(id: string, title: string): MissionOperation {
  return {
    id, title, subtitle: 'Test operation', systems: ['Stanton'], kind: 'operation',
    groupGuidance: 'Bring a crew.', summary: 'Complete the objectives.',
    availability: { kind: 'conditional', liveStatus: 'unknown' },
    requirements: [], caveats: [], contracts: [], sources: [],
    steps: [
      { id: 'switches', title: 'Activate switches', description: 'Activate the control switches.', optional: false, dependsOn: [], evidence: [] },
      { id: 'laser', title: 'Activate laser', description: 'Use the laser controls.', optional: false, dependsOn: ['switches'], evidence: [] },
    ],
  };
}

function operations(buildNumber: string = MISSION_REFERENCE_BUILD): MissionOperationsData {
  return {
    schemaVersion: 1, build: { label: 'test', version: MISSION_REFERENCE_VERSION, buildNumber, channel: 'live' },
    summary: { operationCount: 2, contractCount: 0, stepCount: 4 },
    operations: [operation('one', 'Operation One'), operation('two', 'Operation Two')],
  };
}

beforeEach(() => {
  catalogue.length = 0;
  snapshots.intelligence = intelligence();
  snapshots.operations = operations();
  window.history.replaceState({}, '', '/missions');
});

describe('mission reputation controls', () => {
  it('shows the reference build and the manifest date in the planner', () => {
    renderWithProviders(<MissionProgressionPanel />);
    expect(screen.getByText('LIVE 5.0 · 13468618')).toBeInTheDocument();
    expect(screen.getByText('5.0 LIVE')).toBeInTheDocument();
    expect(screen.getByText(/Game data · Dec 18, 2026/)).toBeInTheDocument();
  });

  it('invalidates the old route after time edits and computes a different route in count mode', () => {
    renderWithProviders(<MissionProgressionPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Fastest time' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Duration for Quick patrol' }), { target: { value: '4' } });
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Duration for Complete patrol' }), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Calculate my route' }));
    expect(screen.getByText('1 mission')).toBeInTheDocument();
    expect(screen.getAllByText('7 min')).not.toHaveLength(0);

    fireEvent.change(screen.getByRole('spinbutton', { name: 'Duration for Quick patrol' }), { target: { value: '1' } });
    expect(screen.queryByText('Optimal within the selected model')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Calculate my route' }));
    expect(screen.getByText('2 missions')).toBeInTheDocument();
    expect(screen.getAllByText('2 min')).not.toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Fewest missions' }));
    expect(screen.queryByText('Optimal within the selected model')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Calculate my route' }));
    expect(screen.getByText('1 mission')).toBeInTheDocument();
    expect(screen.getAllByText('7 min')).not.toHaveLength(0);
  });

  it('rejects blank and above-ceiling targets instead of silently substituting zero', () => {
    renderWithProviders(<MissionProgressionPanel />);
    const target = screen.getByRole('spinbutton', { name: 'Target reputation points' });
    const calculate = screen.getByRole('button', { name: 'Calculate my route' });
    fireEvent.change(target, { target: { value: '' } });
    expect(calculate).toBeDisabled();
    fireEvent.change(target, { target: { value: '101' } });
    expect(calculate).toBeDisabled();
    fireEvent.change(target, { target: { value: '10' } });
    expect(calculate).toBeEnabled();
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Current reputation points' }), { target: { value: '' } });
    expect(calculate).toBeDisabled();
  });

  it('recognizes operation access points that the player has already reached', () => {
    localStorage.setItem(`itemfab:mission-route:${MISSION_REFERENCE_BUILD}:${trackId}`, JSON.stringify({ current: '20', target: '50' }));
    window.history.replaceState({}, '', `/missions?view=reputation&track=${encodeURIComponent(trackId)}&target=10`);
    renderWithProviders(<MissionProgressionPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Calculate my route' }));
    expect(screen.getByText('The target is already reached.')).toBeInTheDocument();
    expect(screen.getByText('0 missions')).toBeInTheDocument();
  });

  it('does not claim a time route when every completion estimate is missing', () => {
    renderWithProviders(<MissionProgressionPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Fastest time' }));
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Default time per mission (min)' }), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Calculate my route' }));
    expect(screen.getByText('No verified route for this target')).toBeInTheDocument();
    expect(screen.queryByText('Optimal within the selected model')).not.toBeInTheDocument();
  });

  it('defaults to contract count without inventing an ETA and requires waiting estimates for a timed route', () => {
    const data = intelligence();
    // Same raw refresh values as the extracted Highpoint Breaker Station mission.
    for (const mission of data.missions) mission.generationRefresh = { respawnTime: 5, respawnTimeVariation: 2 };
    snapshots.intelligence = data;
    renderWithProviders(<MissionProgressionPanel />);
    expect(screen.getByRole('button', { name: 'Fewest missions' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Calculate my route' }));
    expect(screen.getByText('1 mission')).toBeInTheDocument();
    expect(screen.queryByText('15 min')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fastest time' }));
    fireEvent.click(screen.getByRole('button', { name: 'Calculate my route' }));
    expect(screen.getByText('No verified route for this target')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: /^My times include waiting for mission offers/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Calculate my route' }));
    expect(screen.getByText('1 mission')).toBeInTheDocument();
    expect(screen.getAllByText('15 min')).not.toHaveLength(0);
  });
});

describe('operation guidance', () => {
  it('opens the operation reputation goal while preserving the player’s stored current points', () => {
    const data = operations();
    data.operations[0].accessGoals = [{
      title: 'Unlock the operation', factionReputationGuid: 'test-faction', scopeGuid: 'test-scope',
      targetReputation: 50, note: 'Reach the reputation threshold.',
    }];
    snapshots.operations = data;
    localStorage.setItem(`itemfab:mission-route:${MISSION_REFERENCE_BUILD}:${trackId}`, JSON.stringify({ current: '4', target: '10' }));
    window.history.replaceState({}, '', '/missions?operation=one');
    renderWithProviders(<MissionWorkspace catalog={<div>Contract catalog</div>} />);
    expect(screen.getByText('Test Faction')).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Current points' })).toHaveValue(4);
    fireEvent.click(screen.getByText('Advanced planner'));
    expect(screen.getByRole('spinbutton', { name: 'Target reputation points' })).toHaveValue(50);
    expect(screen.getByRole('spinbutton', { name: 'Current reputation points' })).toHaveValue(4);
    const params = new URLSearchParams(window.location.search);
    expect(params.get('track')).toBe(trackId);
    expect(params.get('operation')).toBe('one');
  });

  it('completes the current step, resumes at the next objective and keeps each operation separate', () => {
    const view = renderWithProviders(<MissionOperationsPanel />);
    expect(screen.getByRole('heading', { name: 'Activate switches' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Complete step' }));
    expect(screen.getByRole('heading', { name: 'Activate laser' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Operation progress' })).toHaveAttribute('aria-valuenow', '1');
    view.rerender(<MissionOperationsPanel operationId="two" />);
    expect(screen.getByRole('heading', { name: 'Activate switches' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Operation progress' })).toHaveAttribute('aria-valuenow', '0');
    view.rerender(<MissionOperationsPanel operationId="one" />);
    expect(screen.getByRole('heading', { name: 'Activate laser' })).toBeInTheDocument();
    view.unmount();
    renderWithProviders(<MissionOperationsPanel />);
    expect(screen.getByRole('heading', { name: 'Activate laser' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Operation progress' })).toHaveAttribute('aria-valuenow', '1');
    fireEvent.click(screen.getByText('Route', { exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByRole('heading', { name: 'Activate switches' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Operation progress' })).toHaveAttribute('aria-valuenow', '0');
  });

  it('shows completion and lets the player undo the last completed step', () => {
    renderWithProviders(<MissionOperationsPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Complete step' }));
    fireEvent.click(screen.getByRole('button', { name: 'Complete step' }));
    expect(screen.getByText('Operation complete', { exact: true })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Operation progress' })).toHaveAttribute('aria-valuenow', '2');
    expect(screen.queryByRole('button', { name: 'Complete step' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByText('Operation complete', { exact: true })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Activate laser' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Operation progress' })).toHaveAttribute('aria-valuenow', '1');
    expect(JSON.parse(localStorage.getItem(`itemfab:operation:${MISSION_REFERENCE_BUILD}:one`) ?? '[]')).toEqual(['switches']);
  });

  it('lets the player inspect the route without changing progress and resumes the first incomplete step after completion', () => {
    renderWithProviders(<MissionOperationsPanel />);
    fireEvent.click(screen.getByText('Route', { exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Activate laser' }));
    expect(screen.getByRole('heading', { name: 'Activate laser' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Operation progress' })).toHaveAttribute('aria-valuenow', '0');

    fireEvent.click(screen.getByRole('button', { name: 'Complete step' }));
    expect(screen.getByRole('heading', { name: 'Activate switches' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Operation progress' })).toHaveAttribute('aria-valuenow', '1');
  });

  it('allows inspecting and reopening a completed objective after the operation is complete', () => {
    renderWithProviders(<MissionOperationsPanel />);
    fireEvent.click(screen.getByRole('button', { name: 'Complete step' }));
    fireEvent.click(screen.getByRole('button', { name: 'Complete step' }));
    expect(screen.getByText('Operation complete', { exact: true })).toBeInTheDocument();

    fireEvent.click(screen.getByText('Route', { exact: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Activate switches' }));
    expect(screen.getByRole('heading', { name: 'Activate switches' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Operation progress' })).toHaveAttribute('aria-valuenow', '2');
    fireEvent.click(screen.getByRole('button', { name: 'Reopen step' }));
    expect(screen.getByRole('button', { name: 'Complete step' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Operation progress' })).toHaveAttribute('aria-valuenow', '1');
    expect(JSON.parse(localStorage.getItem(`itemfab:operation:${MISSION_REFERENCE_BUILD}:one`) ?? '[]')).toEqual(['laser']);
  });

  it('keeps reward groups usable when an extracted blueprint has no resolved name', () => {
    const data = operations();
    data.operations[0].contracts = [{
      id: 'asd-repeat-contract', debugName: 'ASD_Repeat', title: 'Project Hyperion', description: '',
      notForRelease: false, workInProgress: false, recordPath: 'test.xml', templateId: null,
      blueprintRewards: [{
        chance: null, poolId: 'asd-rewards', poolName: 'ASD reward pool',
        blueprints: [{ id: 'unresolved-blueprint', name: null }, { id: 'resolved-blueprint', name: 'Field Repair Tool' }],
      }],
      prerequisites: [],
    }];
    snapshots.operations = data;
    renderWithProviders(<MissionOperationsPanel />);
    expect(screen.getByRole('heading', { name: 'Blueprints to earn' })).toBeInTheDocument();

    const unidentified = screen.getByText('Unidentified blueprint');
    expect(unidentified).toBeVisible();
    expect(unidentified.closest('a')).toBeNull();
    expect(screen.getByRole('link', { name: 'Field Repair Tool' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Complete step' })).toBeEnabled();
  });

  it('shows an armour set as a piece by variant matrix and keeps other rewards as pictures', () => {
    const data = operations();
    data.operations[0].contracts = [{
      id: 'qv-contract', debugName: 'QV', title: 'Breaker run', description: '',
      notForRelease: false, workInProgress: false, recordPath: 'test.xml', templateId: null,
      blueprintRewards: [{
        chance: 0.25, poolId: 'qv-rewards', poolName: 'QV reward pool',
        blueprints: [
          { id: 'mh-d', name: 'Monde Helmet Delta Camo' }, { id: 'mc-d', name: 'Monde Core Delta Camo' },
          { id: 'mh-h', name: 'Monde Helmet Hemlock Camo' }, { id: 'ml-h', name: 'Monde Legs Hemlock Camo' },
          { id: 'r97', name: 'R97 Shotgun' },
        ],
      }],
      prerequisites: [],
    }];
    snapshots.operations = data;
    renderWithProviders(<MissionOperationsPanel />);

    const matrix = screen.getByRole('table', { name: 'Monde' });
    expect(within(matrix).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Piece', 'Delta Camo', 'Hemlock Camo']);
    expect(within(matrix).getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual(['Helmet', 'Core', 'Legs']);
    expect(within(matrix).getByText('Monde Legs Hemlock Camo')).toBeInTheDocument();
    expect(within(matrix).getAllByText('Not in this list')).toHaveLength(2);
    expect(screen.getByText('R97 Shotgun').closest('table')).toBeNull();
  });

  it('names the kind of each reward blueprint and marks colour variants', () => {
    catalogue.splice(0, catalogue.length,
      { id: 'r97', name: 'R97 Shotgun', category: 'fps-weapon' },
      { id: 'r97-n', name: 'R97 Shotgun Nightfall', category: 'fps-weapon' },
      { id: 'r97-m', name: 'R97 Shotgun Magazine', category: 'fps-magazine' });
    const data = operations();
    data.operations[0].contracts = [{
      id: 'qv-contract', debugName: 'QV', title: 'Breaker run', description: '',
      notForRelease: false, workInProgress: false, recordPath: 'test.xml', templateId: null,
      blueprintRewards: [{ chance: 1, poolId: 'pool', poolName: 'Pool', blueprints: [{ id: 'r97', name: 'R97 Shotgun' }, { id: 'r97-n', name: 'R97 Shotgun Nightfall' }, { id: 'r97-m', name: 'R97 Shotgun Magazine' }] }],
      prerequisites: [],
    }];
    snapshots.operations = data;
    renderWithProviders(<MissionOperationsPanel />);

    expect(screen.getByRole('link', { name: /^R97 Shotgun Weapon$/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^R97 Shotgun Nightfall Weapon · variant$/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^R97 Shotgun Magazine Magazine$/ })).toBeInTheDocument();
  });

  it('resolves rewards by id before a conflicting name, with name fallback for older ids', () => {
    catalogue.push(
      { id: 'other', name: 'R97', category: 'fps-magazine' },
      { id: 'rifle', name: 'R97 Shotgun', category: 'fps-weapon' },
      { id: 'magazine', name: 'R97 Magazine', category: 'fps-magazine' },
    );
    const data = operations();
    data.operations[0].contracts = [{
      id: 'contract', debugName: 'QV', title: 'Breaker run', description: '',
      notForRelease: false, workInProgress: false, recordPath: 'test.xml', templateId: null,
      blueprintRewards: [{
        chance: 1, poolId: 'pool', poolName: 'Pool',
        blueprints: [{ id: 'rifle', name: 'R97' }, { id: 'older-id', name: 'R97 Magazine' }],
      }],
      prerequisites: [],
    }];
    snapshots.operations = data;
    renderWithProviders(<MissionOperationsPanel />);
    expect(screen.getByRole('link', { name: 'R97 Weapon' })).toHaveAttribute('href', '/item/r97-shotgun');
    expect(screen.getByRole('link', { name: 'R97 Magazine Magazine' })).toHaveAttribute('href', '/item/r97-magazine');
  });

  it('keeps the active objective usable if the location image fails to load', () => {
    const data = operations();
    data.operations[0] = operation('qv-breaker', 'QV Breaker Stations');
    snapshots.operations = data;
    renderWithProviders(<MissionOperationsPanel />);
    screen.getAllByRole('img').forEach((image) => fireEvent.error(image));

    expect(document.querySelectorAll('.op-shot-fallback').length).toBeGreaterThan(0);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Activate switches' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Complete step' }));
    expect(screen.getByRole('heading', { name: 'Activate laser' })).toBeInTheDocument();
  });

  it('does not reuse old-build or unknown-step completion marks', () => {
    localStorage.setItem(`itemfab:operation:${MISSION_REFERENCE_BUILD}:one`, JSON.stringify(['switches', 'removed-step']));
    const view = renderWithProviders(<MissionOperationsPanel />);
    expect(screen.getByRole('progressbar', { name: 'Operation progress' })).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getByRole('heading', { name: 'Activate laser' })).toBeInTheDocument();
    view.unmount();
    snapshots.operations = operations('next-build');
    renderWithProviders(<MissionOperationsPanel />);
    expect(screen.getByRole('heading', { name: 'Activate switches' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Operation progress' })).toHaveAttribute('aria-valuenow', '0');
  });

  it('groups blueprint rewards by contract list and shows each list chance', () => {
    const data = operations();
    const contract = (id: string, title: string, chance: number, blueprint: string): MissionOperation['contracts'][number] => ({
      id, debugName: id, title, description: '', notForRelease: false, workInProgress: false, recordPath: 'test.xml', templateId: null,
      blueprintRewards: [{ chance, poolId: `${id}-pool`, poolName: `${id} pool`, blueprints: [{ id: `${id}-bp`, name: blueprint }] }],
      prerequisites: [],
    });
    data.operations[0].contracts = [contract('lab-a', 'Lab A', 0.25, 'Rare Rifle'), contract('lab-b', 'Lab B', 1, 'Vault Armor')];
    snapshots.operations = data;
    renderWithProviders(<MissionOperationsPanel />);
    expect(screen.getByText('List chance: 25%')).toBeInTheDocument();
    expect(screen.getByText('List chance: 100%')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Related contracts' })).toBeInTheDocument();
  });

  it('keeps the preparation checklist on this device only when the operation lists requirements', () => {
    const data = operations();
    data.operations[0].requirements = [{ text: 'Bring a mining laser', evidence: [] }];
    snapshots.operations = data;
    renderWithProviders(<MissionOperationsPanel />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Bring a mining laser' }));
    expect(screen.getByText('1 / 1 ready')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(`itemfab:operation-prep:${MISSION_REFERENCE_BUILD}:one`) ?? '[]')).toEqual([0]);
  });

  it('shows operation text in German and links to the next operation', () => {
    localStorage.setItem('sc-craft-lang', JSON.stringify('de'));
    const data = operations();
    data.operations[0].subtitle = 'Restore a station and fire its mining laser.';
    snapshots.operations = data;
    renderWithProviders(<MissionOperationsPanel />);
    expect(screen.getByText('Eine Station wieder in Betrieb nehmen und ihren Bergbaulaser abfeuern.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Schritt abschließen' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Nächste Operation/ })).toHaveAttribute('href', '/missions?operation=two');
    localStorage.removeItem('sc-craft-lang');
  });
});


describe('unified mission navigation', () => {
  it('opens on reputation with operations above it, opens an operation and returns to the same home', () => {
    renderWithProviders(<><WorkspaceToolbar view="missions" /><MissionWorkspace catalog={<div>Quest catalogue</div>} /></>);
    expect(screen.getByRole('heading', { level: 1, name: 'Reputation' })).toBeInTheDocument();
    expect(screen.queryByText('Quest catalogue')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Operations & events' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Open operation: Operation One' }));
    expect(screen.getByRole('heading', { name: 'Operation One' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Unlock this operation' })).toBeInTheDocument();
    const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(trail).getByText('Operation One')).toHaveAttribute('aria-current', 'page');
    fireEvent.click(within(trail).getByRole('link', { name: 'Reputation' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Reputation' })).toBeInTheDocument();
    expect(window.location.pathname + window.location.search).toBe('/missions');
  });

  it('keeps every contract one link away, and a contract detail separate from the operation shelf', () => {
    renderWithProviders(<MissionWorkspace catalog={<div>Quest catalogue</div>} />);
    fireEvent.click(screen.getByRole('link', { name: /All contracts/ }));
    expect(screen.getByText('Quest catalogue')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'All contracts' })).toBeInTheDocument();
    window.history.replaceState({}, '', '/missions/test-contract');
    renderWithProviders(<MissionWorkspace catalog={<div>Contract detail</div>} />);
    expect(screen.getByText('Contract detail')).toBeInTheDocument();
  });

  it('maps the old operations tab URL to the home and reports unknown operation links', () => {
    window.history.replaceState({}, '', '/missions?view=operations');
    const view = renderWithProviders(<MissionWorkspace catalog={<div>Quest catalogue</div>} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Reputation' })).toBeInTheDocument();
    view.unmount();
    renderWithProviders(<MissionOperationsPanel operationId="missing" />);
    expect(screen.getByText('Operation not found')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Operation One' })).not.toBeInTheDocument();
  });
});

describe('reputation pages', () => {
  it('lists organisations without inventing a rank, then saves the rank the player enters', () => {
    renderWithProviders(<MissionWorkspace catalog={<div>Quest catalogue</div>} />);
    const card = screen.getByRole('link', { name: /Test Faction/ });
    expect(card).toHaveTextContent('Not entered');
    fireEvent.click(screen.getByRole('button', { name: 'Enter my ranks' }));
    fireEvent.change(screen.getByRole('combobox', { name: /^Standing/ }), { target: { value: '1' } });
    expect(screen.getByRole('link', { name: /Test Faction/ })).toHaveTextContent('Contractor');
    expect(screen.getByRole('link', { name: /Test Faction/ })).toHaveTextContent('Entered');
    expect(JSON.parse(localStorage.getItem(`itemfab:mission-route:${MISSION_REFERENCE_BUILD}:test-faction:test-scope`) ?? '{}')).toMatchObject({ current: 10 });
  });

  it('estimates a rank from contracts read in Game.log and browses missions rank by rank', () => {
    localStorage.setItem('itemfab:reputation:v1', JSON.stringify({ saved: {}, scannedAt: '2026-12-05T12:00:00Z', events: [
      { at: '2026-12-05T10:00:00Z', kind: 'complete', title: 'Quick patrol' },
      { at: '2026-12-05T11:00:00Z', kind: 'complete', title: 'Quick patrol' },
    ] }));
    window.history.replaceState({}, '', '/missions?organization=test-faction');
    renderWithProviders(<MissionWorkspace catalog={<div>Quest catalogue</div>} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Test Faction' })).toBeInTheDocument();
    expect(screen.getByText('Detected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Contractor/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Your current rank. The missions below are offered to you.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Previous rank' }));
    expect(screen.getByRole('button', { name: /^Neutral/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Neutral: already passed.')).toBeInTheDocument();
    expect(screen.getAllByText('Quick patrol').length).toBeGreaterThan(0);
    expect(window.location.search).toContain('rank=0');
  });
});



it('shares confirmed employer introduction history between operations without adding its reward again', () => {
  const faction = 'a9ab3e4f-30a3-4816-a1dd-4df51fd6678c';
  const tag = '893d5cad-2a8c-4c27-bdbe-98f05603bf5a';
  const track = `${faction}:test-scope`;
  const data = intelligence();
  data.tracks[0] = { ...data.tracks[0], id: track, factionGuid: faction };
  const intro = mission('1850226f-16e3-4160-9172-698e5397ed18', 'Employer introduction', 6);
  intro.completionTags = [tag];
  intro.excludedCompletionTags = [tag];
  const repeat = mission('repeat', 'Patrol', 10);
  repeat.requiredCompletionTags = [tag];
  for (const entry of [intro, repeat]) entry.reputationRewards[0].trackId = track;
  data.missions = [intro, repeat];
  snapshots.intelligence = data;
  const ops = operations();
  for (const entry of ops.operations) entry.accessGoals = [{ title: 'Unlock access', factionReputationGuid: faction, scopeGuid: 'test-scope', targetReputation: 20, completionTag: tag, note: 'Complete the introduction.' }];
  snapshots.operations = ops;
  const view = renderWithProviders(<MissionOperationsPanel operationId="one" />);
  expect(screen.getByText('3 contracts', { exact: true })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('checkbox', { name: /^I have already completed the introduction/ }));
  expect(screen.getByText('2 contracts', { exact: true })).toBeInTheDocument();
  view.rerender(<MissionOperationsPanel operationId="two" />);
  expect(screen.getByRole('checkbox', { name: /^I have already completed the introduction/ })).toBeChecked();
  expect(screen.getByText('2 contracts', { exact: true })).toBeInTheDocument();
});
