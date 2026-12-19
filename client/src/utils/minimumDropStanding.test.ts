import { expect, it } from 'vitest';
import type { AcquisitionGraphEntry } from '../types';
import { minimumDropStanding } from './crafting';

const contractor = { standingName: 'Contractor', minReputation: 750 };
const head = { standingName: 'Head Contractor', minReputation: 10250 };
function routes(...groups: (typeof contractor)[][]) {
  return {
    standings: [head, contractor],
    factions: groups.map(minimumRequiredStandings => ({ contracts: [{ minimumRequiredStandings }] })),
  } as AcquisitionGraphEntry;
}

it('shows Contractor for Lorica even when Head Contractor also awards it', () => {
  expect(minimumDropStanding(routes([head], [contractor]))).toEqual(contractor);
});
it('keeps the highest gate within a single contract', () => {
  expect(minimumDropStanding(routes([contractor, head]))).toEqual(head);
});
it('allows a route without a standing requirement', () => {
  expect(minimumDropStanding(routes([head], []))).toBeNull();
});
