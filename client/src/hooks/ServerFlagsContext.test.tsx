import { act, render, screen, waitFor } from '@testing-library/react';
import { useContext, useLayoutEffect } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ServerFlagsContext, ServerFlagsProvider } from './ServerFlagsContext';

const auth = vi.hoisted(() => ({ user: null as { id: string } | null }));
const fetchFlags = vi.hoisted(() => vi.fn());
vi.mock('../auth/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../services/featureFlagsService', () => ({ fetchServerFlags: fetchFlags }));

beforeEach(() => {
  auth.user = null;
  fetchFlags.mockReset();
});

it('never commits a previous player’s flags during an identity change or after logout', async () => {
  const commits: Array<boolean | undefined> = [];
  function Probe() {
    const flags = useContext(ServerFlagsContext);
    useLayoutEffect(() => { commits.push(flags.preview); });
    return <span>{flags.preview ? 'early access' : 'default'}</span>;
  }
  const app = () => <ServerFlagsProvider><Probe /></ServerFlagsProvider>;
  auth.user = { id: 'alice' };
  let finish!: (flags: Record<string, boolean>) => void;
  fetchFlags.mockResolvedValueOnce({ preview: true })
    .mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const view = render(app());
  await screen.findByText('early access');
  commits.length = 0;
  auth.user = { id: 'bob' };
  view.rerender(app());
  expect(commits).not.toContain(true);
  expect(screen.getByText('default')).toBeInTheDocument();
  auth.user = null;
  view.rerender(app());
  await act(async () => finish({ preview: true }));
  expect(commits).not.toContain(true);
  expect(fetchFlags).toHaveBeenCalledTimes(2);
});

it('does not request user-specific flags until the session is known', async () => {
  fetchFlags.mockResolvedValue({});
  const app = () => <ServerFlagsProvider>home</ServerFlagsProvider>;
  const view = render(app());
  expect(fetchFlags).not.toHaveBeenCalled();
  auth.user = { id: 'alice' };
  view.rerender(app());
  await waitFor(() => expect(fetchFlags).toHaveBeenCalledOnce());
});
