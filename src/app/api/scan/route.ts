import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';
import {
  SFMCCredentials, Journey, Automation, DataExtension,
  ContentAsset, TriggeredSend, SuppressionList, SendClassification, CollectorKey
} from '@/lib/types';
import { createScan, updateProgress, updateCollectorFetched, completeWithReport, failScan } from '@/lib/scanStore';
import { SFMCClient } from '@/lib/sfmc/SFMCClient';
import { JourneyCollector } from '@/lib/sfmc/collectors/JourneyCollector';
import { AutomationCollector } from '@/lib/sfmc/collectors/AutomationCollector';
import { DataExtensionCollector } from '@/lib/sfmc/collectors/DataExtensionCollector';
import { ContentCollector } from '@/lib/sfmc/collectors/ContentCollector';
import { TriggeredSendCollector } from '@/lib/sfmc/collectors/TriggeredSendCollector';
import { SuppressionCollector } from '@/lib/sfmc/collectors/SuppressionCollector';
import { ScoringEngine } from '@/lib/scoring/ScoringEngine';

const ALL_COLLECTORS: CollectorKey[] = [
  'journeys', 'automations', 'dataExtensions', 'content',
  'triggeredSends', 'suppressionLists', 'sendClassifications',
];

interface ScanRequest extends SFMCCredentials {
  selectedCollectors?: CollectorKey[];
}

function friendlyError(err: unknown): string {
  const e = err as { response?: { status?: number }; message?: string };
  const status = e?.response?.status;
  if (status === 401 || status === 403) return `Permission denied (${status}) — check Connected App scopes`;
  if (status === 404) return `Endpoint not found (404) — verify REST/SOAP base URI`;
  if (status === 429) return 'Rate limited — too many requests';
  if (status && status >= 500) return `SFMC server error (${status}) — try again`;
  return e?.message ?? String(err);
}

export async function POST(req: NextRequest) {
  let body: ScanRequest;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const { clientId, clientSecret, authBaseUri, restBaseUri } = body;
  if (!clientId || !clientSecret || !authBaseUri || !restBaseUri) {
    return NextResponse.json({ error: 'Missing credentials' }, { status: 400 });
  }

  const selectedCollectors: CollectorKey[] = body.selectedCollectors ?? ALL_COLLECTORS;

  const scanId = uuidv4();
  createScan(scanId, { clientId, clientSecret, authBaseUri, restBaseUri }, selectedCollectors);

  runScan(scanId, { clientId, clientSecret, authBaseUri, restBaseUri }, selectedCollectors).catch(err => {
    failScan(scanId, friendlyError(err));
  });

  return NextResponse.json({ scanId });
}

async function runScan(scanId: string, credentials: SFMCCredentials, selected: CollectorKey[]) {
  const client = new SFMCClient(credentials);
  const engine = new ScoringEngine();
  const has = (key: CollectorKey) => selected.includes(key);

  let journeys: Journey[] = [];
  if (has('journeys')) {
    updateProgress(scanId, { journeys: { status: 'running', count: 0 } });
    try {
      journeys = await new JourneyCollector(client).collect();
      updateProgress(scanId, { journeys: { status: 'complete', count: journeys.length } });
    } catch (e) {
      updateProgress(scanId, { journeys: { status: 'error', count: 0, message: friendlyError(e) } });
    }
  }

  let automations: Automation[] = [];
  if (has('automations')) {
    updateProgress(scanId, { automations: { status: 'running', count: 0 } });
    try {
      automations = await new AutomationCollector(client).collect();
      updateProgress(scanId, { automations: { status: 'complete', count: automations.length } });
    } catch (e) {
      updateProgress(scanId, { automations: { status: 'error', count: 0, message: friendlyError(e) } });
    }
  }

  let dataExtensions: DataExtension[] = [];
  if (has('dataExtensions')) {
    updateProgress(scanId, { dataExtensions: { status: 'running', count: 0 } });
    try {
      dataExtensions = await new DataExtensionCollector(client).collect();
      updateProgress(scanId, { dataExtensions: { status: 'complete', count: dataExtensions.length } });
    } catch (e) {
      updateProgress(scanId, { dataExtensions: { status: 'error', count: 0, message: friendlyError(e) } });
    }
  }

  let contentAssets: ContentAsset[] = [];
  if (has('content')) {
    updateProgress(scanId, { content: { status: 'running', count: 0 } });
    try {
      contentAssets = await new ContentCollector(client).collect((fetched, total) => {
        updateCollectorFetched(scanId, 'content', fetched, total);
      });
      updateProgress(scanId, { content: { status: 'complete', count: contentAssets.length } });
    } catch (e) {
      updateProgress(scanId, { content: { status: 'error', count: 0, message: friendlyError(e) } });
    }
  }

  let triggeredSends: TriggeredSend[] = [];
  if (has('triggeredSends')) {
    updateProgress(scanId, { triggeredSends: { status: 'running', count: 0 } });
    try {
      triggeredSends = await new TriggeredSendCollector(client).collect();
      updateProgress(scanId, { triggeredSends: { status: 'complete', count: triggeredSends.length } });
    } catch (e) {
      updateProgress(scanId, { triggeredSends: { status: 'error', count: 0, message: friendlyError(e) } });
    }
  }

  let suppressionLists: SuppressionList[] = [];
  let sendClassifications: SendClassification[] = [];
  if (has('suppressionLists') || has('sendClassifications')) {
    if (has('suppressionLists')) updateProgress(scanId, { suppressionLists: { status: 'running', count: 0 } });
    if (has('sendClassifications')) updateProgress(scanId, { sendClassifications: { status: 'running', count: 0 } });
    try {
      const suppCollector = new SuppressionCollector(client);
      if (has('suppressionLists')) {
        suppressionLists = await suppCollector.collectSuppressionLists();
        updateProgress(scanId, { suppressionLists: { status: 'complete', count: suppressionLists.length } });
      }
      if (has('sendClassifications')) {
        sendClassifications = await suppCollector.collectSendClassifications();
        updateProgress(scanId, { sendClassifications: { status: 'complete', count: sendClassifications.length } });
      }
    } catch (e) {
      const msg = friendlyError(e);
      if (has('suppressionLists')) updateProgress(scanId, { suppressionLists: { status: 'error', count: 0, message: msg } });
      if (has('sendClassifications')) updateProgress(scanId, { sendClassifications: { status: 'error', count: 0, message: msg } });
    }
  }

  const report = engine.scoreOrg({
    journeys, automations, dataExtensions,
    contentAssets, triggeredSends, suppressionLists, sendClassifications,
  });

  completeWithReport(scanId, report);
}
