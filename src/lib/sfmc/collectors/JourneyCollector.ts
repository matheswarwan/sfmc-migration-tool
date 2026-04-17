import { SFMCClient } from '../SFMCClient';
import { Journey } from '../../types';

interface RawJourney {
  id: string;
  name: string;
  status: string;
  version: number;
  entryMode?: string;
  activities?: RawActivity[];
  triggers?: RawTrigger[];
  defaults?: { email?: string };
}

interface RawActivity {
  type: string;
  configurationArguments?: { emailContent?: { content?: string }; script?: string };
}

interface RawTrigger {
  type: string;
}

export class JourneyCollector {
  constructor(private client: SFMCClient) {}

  async collect(): Promise<Journey[]> {
    const raw = await this.client.restGetPaginated<RawJourney>(
      '/interaction/v1/interactions',
      'items',
      100
    );

    return raw.map(j => {
      const activityTypes = [...new Set((j.activities ?? []).map(a => a.type))];
      const allContent = this.extractAllContent(j);
      const ampscriptDetected = detectAmpscript(allContent);
      const ssjsDetected = detectSSJS(allContent);

      return {
        id: j.id,
        name: j.name,
        status: j.status,
        version: j.version,
        entrySourceType: this.getEntrySourceType(j),
        activityCount: (j.activities ?? []).length,
        activityTypes,
        ampscriptDetected,
        ssjsDetected,
      };
    });
  }

  private getEntrySourceType(j: RawJourney): string {
    if (j.triggers && j.triggers.length > 0) {
      return j.triggers[0].type ?? 'Unknown';
    }
    return j.entryMode ?? 'Unknown';
  }

  private extractAllContent(j: RawJourney): string {
    const parts: string[] = [];
    for (const act of j.activities ?? []) {
      const config = act.configurationArguments;
      if (config?.emailContent?.content) parts.push(config.emailContent.content);
      if (config?.script) parts.push(config.script);
    }
    return parts.join('\n');
  }
}

export function detectAmpscript(content: string): boolean {
  return /%%\[|%%=/.test(content);
}

export function detectSSJS(content: string): boolean {
  return /<script\s+runat\s*=\s*["']?server["']?/i.test(content);
}
