import { SFMCClient } from '../SFMCClient';
import { SuppressionList, SendClassification } from '../../types';

interface RawSuppression {
  ObjectID?: string;
  Name?: string;
  Category?: string;
}

interface RawSendClassification {
  ObjectID?: string;
  CustomerKey?: string;
  Name?: string;
  SenderProfile?: { Name?: string };
  DeliveryProfile?: { Name?: string };
}

export class SuppressionCollector {
  constructor(private client: SFMCClient) {}

  async collectSuppressionLists(): Promise<SuppressionList[]> {
    const raw = await this.client.soapRetrieve(
      'SuppressionListDefinition',
      ['ObjectID', 'Name', 'Category']
    ) as RawSuppression[];

    return raw.map(s => ({
      id: s.ObjectID ?? '',
      name: s.Name ?? 'Unknown',
      type: s.Category ?? 'Global',
    }));
  }

  async collectSendClassifications(): Promise<SendClassification[]> {
    const raw = await this.client.soapRetrieve(
      'SendClassification',
      ['ObjectID', 'CustomerKey', 'Name', 'SenderProfile.Name', 'DeliveryProfile.Name']
    ) as RawSendClassification[];

    return raw.map(sc => ({
      id: sc.ObjectID ?? sc.CustomerKey ?? '',
      name: sc.Name ?? 'Unknown',
      customerKey: sc.CustomerKey ?? '',
      senderProfile: (sc.SenderProfile as unknown as Record<string,string>)?.Name ?? '',
      deliveryProfile: (sc.DeliveryProfile as unknown as Record<string,string>)?.Name ?? '',
    }));
  }
}
