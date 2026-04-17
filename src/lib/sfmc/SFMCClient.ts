import axios, { AxiosInstance, AxiosError } from 'axios';
import { SFMCCredentials, SFMCToken } from '../types';

const MAX_RETRIES = 3;
const RETRY_DELAY_BASE = 1000; // ms

export type PaginationProgress = (fetched: number, total: number) => void;

export class SFMCClient {
  private credentials: SFMCCredentials;
  private token: string | null = null;
  private tokenExpiry: number = 0;
  private http: AxiosInstance;

  constructor(credentials: SFMCCredentials) {
    this.credentials = credentials;
    this.http = axios.create({ timeout: 60000 });
  }

  // ─── Auth ───────────────────────────────────────────────────────────────────

  async authenticate(): Promise<string> {
    if (this.token && Date.now() < this.tokenExpiry - 60_000) {
      return this.token;
    }

    // Normalise: strip any path from authBaseUri so /v2/token always appended cleanly
    const base = this.credentials.authBaseUri.replace(/\/v2\/token.*$/, '').replace(/\/$/, '');
    const url = `${base}/v2/token`;

    const payload = {
      grant_type: 'client_credentials',
      client_id: this.credentials.clientId,
      client_secret: this.credentials.clientSecret,
    };

    const res = await this.http.post<SFMCToken>(url, payload, {
      headers: { 'Content-Type': 'application/json' },
    });

    this.token = res.data.access_token;
    this.tokenExpiry = Date.now() + res.data.expires_in * 1000;

    // Use instance URLs from token response if provided (more reliable)
    if (res.data.rest_instance_url && !this.credentials.restBaseUri) {
      this.credentials = { ...this.credentials, restBaseUri: res.data.rest_instance_url };
    }

    return this.token;
  }

  async validateConnection(): Promise<{ valid: boolean; orgName?: string }> {
    try {
      const token = await this.authenticate();
      const res = await this.http.get(
        `${this.credentials.restBaseUri}/platform/v1/accounts`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const accounts = res.data?.items ?? res.data ?? [];
      const name = Array.isArray(accounts) && accounts[0] ? accounts[0].name : undefined;
      return { valid: true, orgName: name };
    } catch {
      // Try userinfo fallback
      try {
        const token = await this.authenticate();
        const base = this.credentials.authBaseUri.replace(/\/v2\/token.*$/, '').replace(/\/$/, '');
        const res = await this.http.get(`${base}/v2/userinfo`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        return { valid: true, orgName: res.data?.organization?.name };
      } catch {
        return { valid: false };
      }
    }
  }

  // ─── REST Helper ─────────────────────────────────────────────────────────────

  async restGet<T>(path: string, params?: Record<string, unknown>): Promise<T> {
    const token = await this.authenticate();
    return this.withRetry(async () => {
      const res = await this.http.get<T>(
        `${this.credentials.restBaseUri}${path}`,
        { headers: { Authorization: `Bearer ${token}` }, params }
      );
      return res.data;
    });
  }

  async restGetPaginated<T>(
    path: string,
    itemsKey: string = 'items',
    pageSize: number = 200,
    onProgress?: PaginationProgress
  ): Promise<T[]> {
    const results: T[] = [];
    let page = 1;
    let hasMore = true;
    let knownTotal = 0;

    while (hasMore) {
      const data = await this.restGet<Record<string, unknown>>(path, {
        $page: page,
        $pagesize: pageSize,
      });

      const items = (data[itemsKey] ?? data['definitions'] ?? []) as T[];
      results.push(...items);

      const countField = (data['count'] as number) ?? (data['totalCount'] as number) ?? 0;
      if (countField > knownTotal) knownTotal = countField;

      onProgress?.(results.length, knownTotal || results.length);

      hasMore = results.length < knownTotal && items.length === pageSize;
      page++;
    }

    return results;
  }

  // ─── SOAP Helper ─────────────────────────────────────────────────────────────

  private getSoapEndpoint(): string {
    if (this.credentials.soapBaseUri) return this.credentials.soapBaseUri;
    // Derive from subdomain: https://SUB.rest.marketingcloudapis.com → https://SUB.soap.marketingcloudapis.com/Service.asmx
    const match = this.credentials.restBaseUri.match(/https?:\/\/([^.]+)\.rest\.marketingcloudapis\.com/i);
    if (match) return `https://${match[1]}.soap.marketingcloudapis.com/Service.asmx`;
    // Fallback: replace .rest. with .soap. and append Service.asmx
    return this.credentials.restBaseUri
      .replace(/\.rest\./i, '.soap.')
      .replace(/\/?$/, '/Service.asmx');
  }

  async soapRetrieve(objectType: string, properties: string[], filter?: string): Promise<unknown[]> {
    const token = await this.authenticate();
    const soapEndpoint = this.getSoapEndpoint();

    const filterBlock = filter
      ? `<Filter xsi:type="SimpleFilterPart">
           <Property>${filter.split('=')[0].trim()}</Property>
           <SimpleOperator>equals</SimpleOperator>
           <Value>${filter.split('=')[1].trim()}</Value>
         </Filter>`
      : '';

    const soapBody = `<?xml version="1.0" encoding="UTF-8"?>
<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"
            xmlns:a="http://schemas.xmlsoap.org/ws/2004/08/addressing"
            xmlns:u="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">
  <s:Header>
    <a:Action s:mustUnderstand="1">Retrieve</a:Action>
    <fueloauth xmlns="http://exacttarget.com">${token}</fueloauth>
  </s:Header>
  <s:Body>
    <RetrieveRequestMsg xmlns="http://exacttarget.com/wsdl/partnerAPI">
      <RetrieveRequest>
        <ObjectType>${objectType}</ObjectType>
        ${properties.map(p => `<Properties>${p}</Properties>`).join('\n        ')}
        ${filterBlock}
      </RetrieveRequest>
    </RetrieveRequestMsg>
  </s:Body>
</s:Envelope>`;

    const response = await this.withRetry(async () => {
      const res = await this.http.post(soapEndpoint, soapBody, {
        headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: 'Retrieve' },
      });
      return res.data as string;
    });

    return this.parseSoapResults(response as string);
  }

  private parseSoapResults(xml: string): unknown[] {
    const results: Record<string, string>[] = [];
    const resultRegex = /<Results[^>]*>([\s\S]*?)<\/Results>/g;
    let match;
    while ((match = resultRegex.exec(xml)) !== null) {
      const block = match[1];
      const obj: Record<string, string> = {};
      const propRegex = /<(\w+)>([^<]*)<\/\1>/g;
      let propMatch;
      while ((propMatch = propRegex.exec(block)) !== null) {
        obj[propMatch[1]] = propMatch[2];
      }
      results.push(obj);
    }
    return results;
  }

  // ─── Retry Logic ─────────────────────────────────────────────────────────────

  private async withRetry<T>(fn: () => Promise<T>, attempt = 0): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      const axiosErr = err as AxiosError;
      const status = axiosErr.response?.status;

      if (status === 429 && attempt < MAX_RETRIES) {
        const retryAfter = parseInt((axiosErr.response?.headers?.['retry-after'] as string) ?? '5');
        await sleep((retryAfter * 1000) || RETRY_DELAY_BASE * Math.pow(2, attempt));
        return this.withRetry(fn, attempt + 1);
      }

      if (status && status >= 500 && attempt < MAX_RETRIES) {
        await sleep(RETRY_DELAY_BASE * Math.pow(2, attempt));
        return this.withRetry(fn, attempt + 1);
      }

      throw err;
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
