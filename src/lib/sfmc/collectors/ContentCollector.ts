import { SFMCClient, PaginationProgress } from '../SFMCClient';
import { ContentAsset, AmpscriptComplexity } from '../../types';
import { detectSSJS } from './JourneyCollector';

interface RawAsset {
  id: string | number;
  name: string;
  assetType?: { name?: string };
  content?: string;
  views?: { html?: { content?: string }; text?: { content?: string } };
}

export class ContentCollector {
  constructor(private client: SFMCClient) {}

  async collect(onProgress?: PaginationProgress): Promise<ContentAsset[]> {
    const raw = await this.client.restGetPaginated<RawAsset>(
      '/asset/v1/content/assets',
      'items',
      200,
      onProgress
    );

    return raw.map(asset => {
      const content = this.extractContent(asset);
      const assetTypeName = asset.assetType?.name ?? 'unknown';
      const isClassic = this.isClassicContent(assetTypeName);
      const ampscriptComplexity = analyzeAmpscript(content);
      const ssjsDetected = detectSSJS(content);
      const ssjsComplexity = analyzeSsjsComplexity(content);

      return {
        id: String(asset.id),
        name: asset.name,
        assetType: assetTypeName,
        isClassicContent: isClassic,
        ampscriptComplexity,
        ssjsDetected,
        ssjsComplexity,
      };
    });
  }

  private extractContent(asset: RawAsset): string {
    const parts: string[] = [];
    if (asset.content) parts.push(asset.content);
    if (asset.views?.html?.content) parts.push(asset.views.html.content);
    if (asset.views?.text?.content) parts.push(asset.views.text.content);
    return parts.join('\n');
  }

  private isClassicContent(typeName: string): boolean {
    return /classic|email_send|htmlemail/i.test(typeName);
  }
}

// ─── AMPscript Analysis ───────────────────────────────────────────────────────

export function analyzeAmpscript(content: string): AmpscriptComplexity {
  const detected = /%%\[|%%=/.test(content);
  if (!detected) {
    return { detected: false, hasApiCalls: false, hasLoops: false, hasComplexConditionals: false, hasLookups: false, score: 0 };
  }

  const hasApiCalls = /HTTPGET\s*\(|HTTPPOST\s*\(/i.test(content);
  const hasLoops = /\bFOR\b[\s\S]+?\bNEXT\b/i.test(content);
  const hasComplexConditionals = /ISNULL\s*\(|IIF\s*\([\s\S]*?IIF\s*\(/i.test(content);
  const hasLookups = /LOOKUP\s*\(|LOOKUPROWS\s*\(|CONCAT\s*\(/i.test(content);

  let score = 1;
  if (hasLookups) score += 1;
  if (hasApiCalls) score += 2;
  if (hasLoops) score += 2;
  if (hasComplexConditionals) score += 1;
  score = Math.min(score, 5);

  return { detected, hasApiCalls, hasLoops, hasComplexConditionals, hasLookups, score };
}

// ─── SSJS Analysis ───────────────────────────────────────────────────────────

export function analyzeSsjsComplexity(content: string): number {
  if (!/<script\s+runat\s*=\s*["']?server["']?/i.test(content)) return 0;

  let score = 1;
  if (/Platform\.Load\s*\(\s*["']Core/i.test(content)) score += 1;
  if (/HTTP\.Get\s*\(|HTTP\.Post\s*\(/i.test(content)) score += 2;
  if (/DataExtension\.Init\s*\(/i.test(content)) score += 1;
  return Math.min(score, 5);
}
