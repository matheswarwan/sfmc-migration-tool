import { SFMCClient } from '../SFMCClient';
import { DataExtension } from '../../types';

interface RawDE {
  ObjectID?: string;
  CustomerKey?: string;
  Name?: string;
  IsSendable?: string;
  DataRetentionPeriodLength?: string;
  DataRetentionPeriodUnitOfMeasure?: string;
  RowBasedRetention?: string;
  DeleteAtEndOfRetentionPeriod?: string;
}

interface RawDEField {
  Name?: string;
  FieldType?: string;
  DataExtension?: { CustomerKey?: string };
  [key: string]: unknown;
}

export class DataExtensionCollector {
  constructor(private client: SFMCClient) {}

  async collect(): Promise<DataExtension[]> {
    const rawDEs = await this.client.soapRetrieve(
      'DataExtension',
      ['ObjectID', 'CustomerKey', 'Name', 'IsSendable',
       'DataRetentionPeriodLength', 'DataRetentionPeriodUnitOfMeasure',
       'RowBasedRetention', 'DeleteAtEndOfRetentionPeriod']
    ) as RawDE[];

    // Fetch fields for all DEs (may be slow for large orgs — batched by SOAP)
    const rawFields = await this.client.soapRetrieve(
      'DataExtensionField',
      ['Name', 'FieldType', 'DataExtension.CustomerKey']
    ) as RawDEField[];

    // Group fields by DE customer key
    const fieldsByDE: Record<string, RawDEField[]> = {};
    for (const field of rawFields) {
      const rawKey = field['DataExtension.CustomerKey'];
      const nestedKey = (field.DataExtension as Record<string,string> | undefined)?.CustomerKey;
      const key = (typeof rawKey === 'string' ? rawKey : '') || (nestedKey ?? '');
      if (key) {
        if (!fieldsByDE[key]) fieldsByDE[key] = [];
        fieldsByDE[key].push(field);
      }
    }

    return rawDEs.map(de => {
      const key = de.CustomerKey ?? '';
      const fields = fieldsByDE[key] ?? [];
      const dataTypes = [...new Set(fields.map(f => f.FieldType ?? 'Text'))];
      const hasLookup = dataTypes.some(t => /lookup|decimal|date|boolean/i.test(t));
      const hasRetention = !!(de.DataRetentionPeriodLength && de.DataRetentionPeriodLength !== '0');
      const isCompliance = !!(de.DeleteAtEndOfRetentionPeriod === 'true' || de.RowBasedRetention === 'true');

      return {
        id: de.ObjectID ?? key,
        name: de.Name ?? 'Unknown',
        customerKey: key,
        fieldCount: fields.length,
        rowCount: 0, // Row count requires a separate Stats call — approximated
        isSendable: de.IsSendable === 'true',
        hasRetentionPolicy: hasRetention,
        retentionPeriodDays: hasRetention ? parseInt(de.DataRetentionPeriodLength ?? '0') : undefined,
        dataTypes,
        hasLookupRelationships: hasLookup,
        isComplianceSensitive: isCompliance,
      };
    });
  }
}
