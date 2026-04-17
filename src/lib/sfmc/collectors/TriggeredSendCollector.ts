import { SFMCClient } from '../SFMCClient';
import { TriggeredSend } from '../../types';

interface RawTSD {
  ObjectID?: string;
  CustomerKey?: string;
  Name?: string;
  TriggeredSendStatus?: string;
  Email?: { Name?: string };
}

export class TriggeredSendCollector {
  constructor(private client: SFMCClient) {}

  async collect(): Promise<TriggeredSend[]> {
    const raw = await this.client.soapRetrieve(
      'TriggeredSendDefinition',
      ['ObjectID', 'CustomerKey', 'Name', 'TriggeredSendStatus', 'Email.Name']
    ) as RawTSD[];

    return raw.map(tsd => ({
      id: tsd.ObjectID ?? tsd.CustomerKey ?? '',
      name: tsd.Name ?? 'Unknown',
      customerKey: tsd.CustomerKey ?? '',
      status: tsd.TriggeredSendStatus ?? 'Unknown',
      emailName: (tsd.Email as unknown as Record<string,string>)?.Name ?? tsd['Email.Name' as keyof RawTSD] as string ?? '',
    }));
  }
}
