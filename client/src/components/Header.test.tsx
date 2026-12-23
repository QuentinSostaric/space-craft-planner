import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nScope } from '../i18n/I18nContext';
import { CraftProvider, useCraft } from '../store/CraftContext';
import { act, renderHook, renderWithProviders, screen, waitFor } from '../test/render';
import { Header } from './Header';

vi.hoisted(() => vi.resetModules());
const api = vi.hoisted(() => ({ fetchPublishedDatasetIndex: vi.fn(), fetchPublishedDatasetById: vi.fn() }));
vi.mock('../hooks/gameDataApi', () => api);
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ user: null, account: null }) }));
vi.mock('../hooks/ScLogSyncContext', () => ({ useScLog: () => ({ watcher: {}, sync: {} }) }));

const datasets = [
  { datasetId: 'live', channel: 'live', version: '4.10.0', buildNumber: '100' },
  { datasetId: 'older', channel: 'ptu', version: '4.11.0', buildNumber: '101' },
  { datasetId: 'latest', channel: 'ptu', version: '4.11.1', buildNumber: '102' },
];

beforeEach(() => {
  vi.clearAllMocks();
  api.fetchPublishedDatasetIndex.mockResolvedValue({ datasets });
  api.fetchPublishedDatasetById.mockImplementation(async (id: string) => ({
    ...datasets.find((dataset) => dataset.datasetId === id), blueprints: [], resources: [],
  }));
});

describe('published dataset selection', () => {
  it('switches from LIVE to the latest published PTU exactly once, even from an older entry', async () => {
    const user = userEvent.setup();
    renderWithProviders(<CraftProvider><Header /></CraftProvider>);

    await user.click(await screen.findByRole('button', { name: 'Game data: LIVE 4.10.0' }));
    await user.click(await screen.findByText('PTU 4.11.0'));
    expect(await screen.findByRole('button', { name: 'Game data: PTU 4.11.1' })).toBeVisible();
    expect(api.fetchPublishedDatasetIndex).toHaveBeenCalledOnce();
    expect(api.fetchPublishedDatasetById.mock.calls).toEqual([['live', 'live'], ['latest', 'ptu']]);
  });

  it('reports index failures during selection and allows another attempt', async () => {
    api.fetchPublishedDatasetIndex.mockResolvedValueOnce({ datasets: [] })
      .mockRejectedValueOnce(new Error('Channel index unavailable'))
      .mockRejectedValueOnce(new Error('Dataset index unavailable'));
    const { result } = renderHook(useCraft, {
      wrapper: ({ children }) => <I18nScope lang="en"><CraftProvider>{children}</CraftProvider></I18nScope>,
    });
    await waitFor(() => expect(result.current.datasetLoading).toBe(false));

    await act(() => result.current.setActiveDatasetChannel('ptu'));
    expect(result.current.datasetError).toBe('Channel index unavailable');
    expect(result.current.datasetLoading).toBe(false);
    await act(() => result.current.setActiveDatasetId('older'));
    expect(result.current.datasetError).toBe('Dataset index unavailable');
    expect(result.current.datasetLoading).toBe(false);
    expect(api.fetchPublishedDatasetById).not.toHaveBeenCalled();

    await act(() => result.current.setActiveDatasetChannel('ptu'));
    expect(result.current.activeDataset.datasetId).toBe('latest');
    expect(result.current.datasetError).toBeNull();
    expect(result.current.datasetLoading).toBe(false);

    await act(() => result.current.setActiveDatasetId('older'));
    expect(api.fetchPublishedDatasetById).toHaveBeenCalledOnce();
    await act(() => result.current.setActiveDatasetId('unpublished'));
    expect(result.current.datasetError).toBe('Unknown dataset "unpublished".');
    expect(result.current.activeDataset.datasetId).toBe('latest');
    expect(api.fetchPublishedDatasetById).toHaveBeenCalledOnce();
  });
});
