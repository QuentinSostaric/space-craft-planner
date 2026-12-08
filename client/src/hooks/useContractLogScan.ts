import { invoke } from '@tauri-apps/api/core';
import { useCallback, useState } from 'react';
import { isTauriRuntime } from '../services/apiBaseUrl';
import { rememberContractEvents } from '../services/reputationStore';
import type { ContractLogEvent } from '../utils/reputationEstimate';
import { useScLogOptional } from './ScLogSyncContext';

/** One-shot read of contract notifications in Game.log and its backups (desktop app only). */
export function useContractLogScan() {
  const scLog = useScLogOptional();
  const available = isTauriRuntime();
  const livePath = scLog?.sync.installPaths?.live ?? null;
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastAdded, setLastAdded] = useState<number | null>(null);

  const scan = useCallback(async () => {
    if (!available || !livePath) return;
    setScanning(true);
    setError(null);
    try {
      const events = await invoke<ContractLogEvent[]>('scan_contracts_from_logs', { channelPath: livePath });
      setLastAdded(rememberContractEvents(events, new Date().toISOString()));
    } catch (scanError) {
      setError(scanError instanceof Error ? scanError.message : String(scanError));
    } finally {
      setScanning(false);
    }
  }, [available, livePath]);

  return { available, ready: available && Boolean(livePath), watching: Boolean(scLog?.watcher.running), scanning, error, lastAdded, scan };
}
