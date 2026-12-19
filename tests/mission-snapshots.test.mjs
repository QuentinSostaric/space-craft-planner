import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { matchesMissionReference, MISSION_REFERENCE_BUILD } from '../client/src/data/missionReference.ts';
import { OPERATION_TEXT_DE } from '../client/src/components/missions/operationTextDe.ts';

async function load(kind) {
  const url = new URL(`../client/public/data/mission-${kind}-${MISSION_REFERENCE_BUILD}.json`, import.meta.url);
  return JSON.parse(await readFile(url, 'utf8'));
}

test('the mission directory and operation guides use one LIVE extraction', async () => {
  const [intel, guides] = await Promise.all([load('intelligence'), load('operations')]);
  assert.deepEqual(intel.build, guides.build);
  assert.ok(matchesMissionReference(intel.build));
  assert.ok(!matchesMissionReference({ ...intel.build, channel: 'ptu' }));
  assert.ok(!matchesMissionReference({ ...intel.build, buildNumber: '0' }));
  assert.ok(!matchesMissionReference({ ...intel.build, version: '0.0' }));
  assert.ok(!matchesMissionReference({ ...intel.build, label: 'live-other-build' }));
  assert.equal(intel.schemaVersion, 1);
  assert.equal(guides.schemaVersion, 1);
  assert.equal(intel.missions.length, intel.summary.missionCount);
  assert.equal(intel.tracks.length, intel.summary.trackCount);
  assert.equal(guides.operations.length, guides.summary.operationCount);
  assert.equal(guides.operations.flatMap(op => op.contracts).length, guides.summary.contractCount);
  assert.equal(guides.operations.flatMap(op => op.steps).length, guides.summary.stepCount);
});

test('operation contracts and reputation thresholds resolve in the published mission directory', async () => {
  const [intel, guides] = await Promise.all([load('intelligence'), load('operations')]);
  const missions = new Map(intel.missions.map(m => [m.id, m]));
  const tracks = new Map(intel.tracks.map(t => [t.id, t]));
  assert.equal(missions.size, intel.missions.length);
  assert.equal(tracks.size, intel.tracks.length);
  for (const mission of intel.missions) {
    for (const reward of mission.reputationRewards) assert.ok(tracks.has(reward.trackId), mission.id);
  }
  for (const operation of guides.operations) {
    for (const contract of operation.contracts) {
      const mission = missions.get(contract.id);
      assert.ok(mission, contract.id);
      assert.ok(!mission.notForRelease && !mission.workInProgress, contract.id);
    }
    for (const goal of operation.accessGoals ?? []) {
      const track = tracks.get(`${goal.factionReputationGuid}:${goal.scopeGuid}`);
      assert.ok(track?.standings.some(s => s.minReputation === goal.targetReputation), operation.id);
      if (goal.completionTag) {
        assert.ok(intel.missions.some(m => m.completionTags.includes(goal.completionTag)), operation.id);
      }
    }
  }
});

test('guide edits keep German text for every translated objective and requirement', async () => {
  const guides = await load('operations');
  for (const op of guides.operations) {
    const texts = [
      op.subtitle, op.groupGuidance, op.summary, ...op.caveats,
      ...op.steps.flatMap(step => [step.title, step.description]),
      ...op.requirements.map(entry => entry.text),
      ...(op.accessGoals ?? []).flatMap(goal => [goal.title, goal.note]),
    ];
    for (const text of texts) {
      if (text?.en) assert.ok(text.de || OPERATION_TEXT_DE[text.en], text.en);
    }
  }
});
