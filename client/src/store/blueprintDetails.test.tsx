import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nScope } from '../i18n/I18nContext';
import { act, renderHook, waitFor } from '../test/render';
import { CraftProvider, useCraft } from './CraftContext';

vi.hoisted(() => vi.resetModules());
const fetchDetail = vi.hoisted(() => vi.fn());
const summary = { id: 'a', name: 'Rifle', detailsLoaded: false, slots: [] };
const live = { channel: 'live', datasetId: 'live', version: '5.0', buildNumber: '100', blueprints: [summary], resources: [] };
const ptu = { ...live, channel: 'ptu', datasetId: 'ptu', version: '5.1', buildNumber: '101' };
vi.mock('../hooks/gameDataApi', () => ({
  fetchPublishedDatasetIndex: async () => ({ datasets: [live, ptu] }),
  fetchPublishedDatasetById: async (id: string) => id === 'live' ? live : ptu,
  fetchPublishedBlueprintDetailById: fetchDetail,
}));
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ account: null }) }));

async function renderRifle() {
  const { result } = renderHook(useCraft, {
    wrapper: ({ children }) => <I18nScope lang="en"><CraftProvider>{children}</CraftProvider></I18nScope>,
  });
  await waitFor(() => expect(result.current.activeBlueprint?.id).toBe('a'));
  return result;
}

describe('shared blueprint detail requests', () => {
  const initialUrl = window.location.href;
  beforeEach(() => {
    fetchDetail.mockReset();
    history.replaceState(null, '', '/item/rifle');
  });

  afterEach(() => {
    history.replaceState(null, '', initialUrl);
  });

  it('keeps the active PTU item when a LIVE detail request finishes late', async () => {
    const result = await renderRifle();
    let finish!: (value: unknown) => void;
    fetchDetail.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const pending = result.current.ensureBlueprintDetailLoaded('a');
    await act(() => result.current.setActiveDatasetChannel('ptu'));
    expect(result.current.activeDataset.datasetId).toBe('ptu');
    await act(async () => {
      finish({ ...summary, name: 'LIVE rifle', detailsLoaded: true });
      await pending;
    });
    expect(result.current.activeBlueprint).toEqual(summary);
    await act(() => result.current.setActiveDatasetChannel('live'));
    expect(result.current.activeBlueprint?.name).toBe('LIVE rifle');
  });

  it('does not cache incomplete or mismatched recipes', async () => {
    const result = await renderRifle();
    fetchDetail.mockResolvedValueOnce(summary).mockResolvedValueOnce({ ...summary, id: 'b', detailsLoaded: true });
    expect(await result.current.ensureBlueprintDetailLoaded('a')).toBe(false);
    expect(await result.current.ensureBlueprintDetailLoaded('a')).toBe(false);
    expect(fetchDetail).toHaveBeenCalledTimes(2);
  });

  it('shares failures and missing results per dataset, then allows a retry', async () => {
    const result = await renderRifle();
    const load = result.current.ensureBlueprintDetailLoaded;
    const offline = new Error('offline');
    fetchDetail.mockRejectedValueOnce(offline).mockResolvedValueOnce(null);
    const requests = [load('a', 'live'), load('a', 'live'), load('a', 'ptu'), load('a', 'ptu')];
    expect(await Promise.allSettled(requests)).toEqual([
      { status: 'rejected', reason: offline }, { status: 'rejected', reason: offline },
      { status: 'fulfilled', value: false }, { status: 'fulfilled', value: false },
    ]);
    expect(fetchDetail.mock.calls).toEqual([['live', 'a'], ['ptu', 'a']]);
    fetchDetail.mockResolvedValueOnce({ id: 'a', detailsLoaded: true });
    await act(async () => { expect(await load('a', 'live')).toBe(true); });
    expect(await load('a', 'live')).toBe(true);
    expect(fetchDetail).toHaveBeenCalledTimes(3);
  });
});
