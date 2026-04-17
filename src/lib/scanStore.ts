/**
 * In-memory scan store. Credentials and tokens are NEVER persisted to disk.
 * This module holds scan state for the duration of the server process only.
 */
import { ScanState, ScanProgress, SFMCCredentials, CollectorKey, CollectorProgress } from './types';

const store = new Map<string, ScanState>();

const ALL_COLLECTORS: CollectorKey[] = [
  'journeys', 'automations', 'dataExtensions', 'content',
  'triggeredSends', 'suppressionLists', 'sendClassifications',
];

function buildProgress(selectedCollectors: CollectorKey[]): ScanProgress {
  const make = (key: CollectorKey): CollectorProgress =>
    selectedCollectors.includes(key)
      ? { status: 'pending', count: 0 }
      : { status: 'skipped', count: 0 };

  return {
    journeys: make('journeys'),
    automations: make('automations'),
    dataExtensions: make('dataExtensions'),
    content: make('content'),
    triggeredSends: make('triggeredSends'),
    suppressionLists: make('suppressionLists'),
    sendClassifications: make('sendClassifications'),
  };
}

export function createScan(
  scanId: string,
  credentials: SFMCCredentials,
  selectedCollectors: CollectorKey[] = ALL_COLLECTORS
): void {
  store.set(scanId, {
    scanId,
    status: 'running',
    progress: buildProgress(selectedCollectors),
    selectedCollectors,
    credentials,
  });
}

export function getState(scanId: string): ScanState | undefined {
  return store.get(scanId);
}

export function updateProgress(scanId: string, update: Partial<ScanProgress>): void {
  const state = store.get(scanId);
  if (!state) return;
  state.progress = { ...state.progress, ...update };
}

export function updateCollectorFetched(scanId: string, key: CollectorKey, fetched: number, total: number): void {
  const state = store.get(scanId);
  if (!state) return;
  state.progress[key] = { ...state.progress[key], fetched, total };
}

export function completeWithReport(scanId: string, report: ScanState['report']): void {
  const state = store.get(scanId);
  if (!state) return;
  state.status = 'complete';
  state.report = report;
  state.credentials = undefined;
}

export function failScan(scanId: string, error: string): void {
  const state = store.get(scanId);
  if (!state) return;
  state.status = 'error';
  state.error = error;
  state.credentials = undefined;
}

export function deleteScan(scanId: string): void {
  store.delete(scanId);
}
