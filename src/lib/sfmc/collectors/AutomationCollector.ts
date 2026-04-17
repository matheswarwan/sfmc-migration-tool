import { SFMCClient } from '../SFMCClient';
import { Automation } from '../../types';
import { detectSSJS } from './JourneyCollector';

interface RawAutomation {
  id: string;
  name: string;
  status?: number;
  statusId?: number;
  activities?: RawAutoActivity[][];
  schedule?: RawSchedule;
  schedules?: RawSchedule[];
}

interface RawAutoActivity {
  activityType?: { name?: string };
  name?: string;
  objectTypeId?: number;
  queryDefinition?: { queryText?: string };
  script?: { script?: string };
}

interface RawSchedule {
  scheduleMode?: string;
  scheduledTime?: string;
}

const ACTIVITY_TYPE_MAP: Record<number, string> = {
  1: 'Email Send',
  2: 'Data Extract',
  40: 'SQL Query',
  53: 'Filter',
  56: 'Script',
  60: 'File Transfer',
  72: 'Verification',
  300: 'Measure',
};

export class AutomationCollector {
  constructor(private client: SFMCClient) {}

  async collect(): Promise<Automation[]> {
    const raw = await this.client.restGetPaginated<RawAutomation>(
      '/automation/v1/automations',
      'items',
      100
    );

    return raw.map(a => {
      const flatActivities = (a.activities ?? []).flat();
      const activityTypes = flatActivities.map(act => {
        if (act.activityType?.name) return act.activityType.name;
        if (act.objectTypeId && ACTIVITY_TYPE_MAP[act.objectTypeId]) {
          return ACTIVITY_TYPE_MAP[act.objectTypeId];
        }
        return 'Unknown';
      });

      const allSQL = flatActivities
        .filter(act => act.queryDefinition?.queryText)
        .map(act => act.queryDefinition!.queryText!)
        .join('\n');

      const allScript = flatActivities
        .filter(act => act.script?.script)
        .map(act => act.script!.script!)
        .join('\n');

      const schedules = a.schedules ?? (a.schedule ? [a.schedule] : []);

      return {
        id: a.id,
        name: a.name,
        status: String(a.status ?? a.statusId ?? 0),
        scheduleType: schedules[0]?.scheduleMode ?? 'Manual',
        activityTypes: [...new Set(activityTypes)],
        sqlPresent: /\bSQL\s*Query\b/i.test(activityTypes.join(' ')) || allSQL.length > 0,
        ssjsPresent: detectSSJS(allScript),
        dataExtractPresent: activityTypes.some(t => /data.?extract/i.test(t)),
        fileTransferPresent: activityTypes.some(t => /file.?transfer/i.test(t)),
        scheduleCount: schedules.length,
      };
    });
  }
}
