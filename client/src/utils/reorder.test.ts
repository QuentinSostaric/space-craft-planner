import { describe, expect, it } from 'vitest';
import { synchronizeOrderedIds } from './reorder';

describe('synchronizeOrderedIds', () => {
  it('keeps saved order, removes stale entries and appends new ids in their original order', () => {
    const saved = ['b', 'gone', 'a'];
    const ids = ['c', 'a', 'd', 'b'];
    const result = synchronizeOrderedIds(saved, ids);
    expect(result).toEqual(['b', 'a', 'c', 'd']);
    expect(synchronizeOrderedIds(result, ids)).toEqual(result);
    expect(saved).toEqual(['b', 'gone', 'a']);
    expect(ids).toEqual(['c', 'a', 'd', 'b']);
  });

  it('never counts a craft twice when storage contains a duplicate', () => {
    expect(synchronizeOrderedIds(['b', 'a', 'b'], ['a', 'b', 'c', 'c'])).toEqual(['b', 'a', 'c']);
    expect(synchronizeOrderedIds(['b', 'a'], [])).toEqual([]);
  });
});
