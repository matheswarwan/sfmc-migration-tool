import { GapDetail, GapFlag } from '../types';

// Static gap map — update quarterly as MCNext evolves
export const GAP_MAP: Array<{
  feature: string;
  mcNextStatus: string;
  flag: GapFlag;
  description: string;
}> = [
  {
    feature: 'Automation Studio SQL Query Activity',
    mcNextStatus: 'No equivalent — Data Cloud replaces with Calculated Insights',
    flag: 'red',
    description: 'All SQL queries must be rebuilt as Data Cloud Calculated Insights or Flows.',
  },
  {
    feature: 'SSJS Script Activities',
    mcNextStatus: 'No equivalent in MCNext',
    flag: 'red',
    description: 'Server-Side JavaScript has no equivalent. Logic must be rebuilt in Flow or Apex.',
  },
  {
    feature: 'Classic Content (non-Content Builder)',
    mcNextStatus: 'No equivalent — must rebuild in Content Builder',
    flag: 'red',
    description: 'Classic email content must be fully rebuilt in MCNext Content Builder.',
  },
  {
    feature: 'AMPscript in Journey Emails',
    mcNextStatus: 'Partially supported via merge fields — complex scripts need rebuild',
    flag: 'yellow',
    description: 'Basic AMPscript merge fields map to MCNext personalization. Complex logic (loops, API calls) requires rebuild.',
  },
  {
    feature: 'Triggered Sends',
    mcNextStatus: 'Replaced by Flow entry events',
    flag: 'yellow',
    description: 'Triggered Sends must be migrated to Salesforce Flow entry events. Moderate refactor required.',
  },
  {
    feature: 'Send Classifications',
    mcNextStatus: 'Different model in MCNext',
    flag: 'yellow',
    description: 'Send Classifications have a different configuration model. Requires remapping during migration.',
  },
  {
    feature: 'Suppression Lists',
    mcNextStatus: 'Supported via Data Cloud segments',
    flag: 'yellow',
    description: 'Suppression logic must be re-expressed as Data Cloud exclusion segments.',
  },
  {
    feature: 'Journey Builder Wait Activities',
    mcNextStatus: 'Supported via Flow waits',
    flag: 'green',
    description: 'Wait activities map directly to Flow wait elements. Lift-and-shift.',
  },
  {
    feature: 'Data Extensions (complex)',
    mcNextStatus: 'Must map to DMOs — high variability',
    flag: 'yellow',
    description: 'DEs must be mapped to Data Cloud Data Model Objects. Complexity varies by DE structure.',
  },
  {
    feature: 'Automation Studio File Transfer',
    mcNextStatus: 'No direct equivalent — use MuleSoft or custom integration',
    flag: 'red',
    description: 'File Transfer activities require a custom integration solution in MCNext.',
  },
  {
    feature: 'Automation Studio Data Extract',
    mcNextStatus: 'Partial — limited export capabilities in MCNext',
    flag: 'yellow',
    description: 'Data Extract activities have limited support. Requires evaluation of Data Cloud export options.',
  },
];

export class GapAnalyzer {
  analyzeJourneyGaps(hasAmpscript: boolean, hasSsjs: boolean, activityTypes: string[]): GapDetail[] {
    const gaps: GapDetail[] = [];

    if (hasSsjs) {
      gaps.push(this.findGap('SSJS Script Activities')!);
    }

    if (hasAmpscript) {
      gaps.push(this.findGap('AMPscript in Journey Emails')!);
    }

    if (activityTypes.some(t => /sms|push|custom/i.test(t))) {
      gaps.push({
        feature: 'SMS/Push/Custom Activities',
        mcNextStatus: 'Limited support in MCNext — evaluate per-channel',
        flag: 'yellow',
        description: 'Non-email channels have varying support in MCNext. Requires per-channel assessment.',
      });
    }

    return gaps.filter(Boolean);
  }

  analyzeAutomationGaps(automation: {
    sqlPresent: boolean;
    ssjsPresent: boolean;
    dataExtractPresent: boolean;
    fileTransferPresent: boolean;
  }): GapDetail[] {
    const gaps: GapDetail[] = [];
    if (automation.sqlPresent) gaps.push(this.findGap('Automation Studio SQL Query Activity')!);
    if (automation.ssjsPresent) gaps.push(this.findGap('SSJS Script Activities')!);
    if (automation.fileTransferPresent) gaps.push(this.findGap('Automation Studio File Transfer')!);
    if (automation.dataExtractPresent) gaps.push(this.findGap('Automation Studio Data Extract')!);
    return gaps.filter(Boolean);
  }

  analyzeDataExtensionGaps(de: { fieldCount: number; hasLookupRelationships: boolean; isComplianceSensitive: boolean }): GapDetail[] {
    const gaps: GapDetail[] = [];
    if (de.fieldCount > 20 || de.hasLookupRelationships) {
      gaps.push(this.findGap('Data Extensions (complex)')!);
    }
    if (de.isComplianceSensitive) {
      gaps.push({
        feature: 'Compliance-Sensitive Retention',
        mcNextStatus: 'Requires Data Cloud governance configuration',
        flag: 'yellow',
        description: 'Compliance-sensitive retention policies must be reconfigured in Data Cloud.',
      });
    }
    return gaps.filter(Boolean);
  }

  analyzeContentGaps(isClassic: boolean, ampscriptScore: number, hasSsjs: boolean): GapDetail[] {
    const gaps: GapDetail[] = [];
    if (isClassic) gaps.push(this.findGap('Classic Content (non-Content Builder)')!);
    if (ampscriptScore > 0) gaps.push(this.findGap('AMPscript in Journey Emails')!);
    if (hasSsjs) gaps.push(this.findGap('SSJS Script Activities')!);
    return gaps.filter(Boolean);
  }

  analyzeTriggeredSendGaps(): GapDetail[] {
    return [this.findGap('Triggered Sends')!].filter(Boolean);
  }

  analyzeSuppressionGaps(): GapDetail[] {
    return [this.findGap('Suppression Lists')!].filter(Boolean);
  }

  analyzeSendClassificationGaps(): GapDetail[] {
    return [this.findGap('Send Classifications')!].filter(Boolean);
  }

  private findGap(feature: string): GapDetail | undefined {
    return GAP_MAP.find(g => g.feature === feature);
  }

  getTopRiskFlags(allGaps: GapDetail[], count = 5): GapDetail[] {
    const deduped = new Map<string, GapDetail>();
    for (const gap of allGaps) {
      if (!deduped.has(gap.feature)) deduped.set(gap.feature, gap);
    }

    const sorted = [...deduped.values()].sort((a, b) => {
      const order = { red: 0, yellow: 1, green: 2 };
      return order[a.flag] - order[b.flag];
    });

    return sorted.slice(0, count);
  }
}
