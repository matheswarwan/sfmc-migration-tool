import {
  Journey, Automation, DataExtension, ContentAsset,
  TriggeredSend, SuppressionList, SendClassification,
  AssetScore, ComplexityBucket, GapDetail, OrgInventory, OrgReport, OrgSummary, PhaseRecommendation
} from '../types';
import { GapAnalyzer } from './GapAnalyzer';
import { JourneyMigrationAdvisor } from './JourneyMigrationAdvisor';
import { v4 as uuidv4 } from 'uuid';

// ─── Effort Estimates by Bucket (hours) ──────────────────────────────────────

const EFFORT_RANGES: Record<ComplexityBucket, { min: number; max: number }> = {
  'lift-and-shift': { min: 2, max: 8 },
  'moderate-refactor': { min: 8, max: 24 },
  'significant-rebuild': { min: 24, max: 80 },
};

export class ScoringEngine {
  private gapAnalyzer = new GapAnalyzer();
  private migrationAdvisor = new JourneyMigrationAdvisor();

  // ─── Journey Scoring ───────────────────────────────────────────────────────

  scoreJourney(j: Journey): AssetScore {
    const entryScore = this.scoreEntry(j.entrySourceType);
    const activityCountScore = j.activityCount <= 3 ? 1 : j.activityCount <= 10 ? 3 : 5;
    const activityTypeScore = this.scoreJourneyActivityTypes(j.activityTypes);
    const ampscriptScore = j.ampscriptDetected ? (j.ssjsDetected ? 5 : 3) : 1;

    const overall = weighted([
      [entryScore, 0.2],
      [activityCountScore, 0.2],
      [activityTypeScore, 0.3],
      [ampscriptScore, 0.3],
    ]);

    const gaps = this.gapAnalyzer.analyzeJourneyGaps(j.ampscriptDetected, j.ssjsDetected, j.activityTypes);
    const journeyMigrationPlan = this.migrationAdvisor.generatePlan(j);

    const score = buildScore('journey', j.id, j.name, {
      'Entry Source': entryScore,
      'Activity Count': activityCountScore,
      'Activity Types': activityTypeScore,
      'AMPscript/SSJS': ampscriptScore,
    }, overall, gaps);

    return { ...score, journeyMigrationPlan };
  }

  private scoreEntry(type: string): number {
    if (/api|event/i.test(type)) return 1;
    if (/schedule|date/i.test(type)) return 3;
    return 5;
  }

  private scoreJourneyActivityTypes(types: string[]): number {
    if (types.some(t => /sms|push|custom|ssjs/i.test(t))) return 5;
    if (types.some(t => /split|decision|wait/i.test(t))) return 3;
    return 1;
  }

  // ─── Automation Scoring ────────────────────────────────────────────────────

  scoreAutomation(a: Automation): AssetScore {
    const activityTypeScore = this.scoreAutomationActivityTypes(a);
    const scheduleScore = a.scheduleCount > 2 ? 5 : a.scheduleType === 'Manual' ? 1 : 3;
    const sqlScore = this.scoreSql(a);

    const overall = weighted([
      [activityTypeScore, 0.4],
      [scheduleScore, 0.2],
      [sqlScore, 0.4],
    ]);

    const gaps = this.gapAnalyzer.analyzeAutomationGaps(a);

    return buildScore('automation', a.id, a.name, {
      'Activity Types': activityTypeScore,
      'Schedule Complexity': scheduleScore,
      'SQL Complexity': sqlScore,
    }, overall, gaps);
  }

  private scoreAutomationActivityTypes(a: Automation): number {
    if (a.ssjsPresent || (a.dataExtractPresent && a.fileTransferPresent)) return 5;
    if (a.sqlPresent) return 3;
    return 1;
  }

  private scoreSql(a: Automation): number {
    if (!a.sqlPresent) return 1;
    // Without inspecting actual SQL text here, default SQL to moderate
    return 3;
  }

  // ─── Data Extension Scoring ────────────────────────────────────────────────

  scoreDataExtension(de: DataExtension): AssetScore {
    const fieldScore = de.fieldCount < 10 ? 1 : de.fieldCount <= 50 ? 3 : 5;
    const dataTypeScore = de.hasLookupRelationships ? 5 : de.dataTypes.length > 3 ? 3 : 1;
    const rowScore = de.rowCount < 10_000 ? 1 : de.rowCount <= 1_000_000 ? 3 : 5;
    const sendableScore = de.isSendable ? 3 : 1;
    const retentionScore = de.isComplianceSensitive ? 5 : de.hasRetentionPolicy ? 3 : 1;

    const overall = weighted([
      [fieldScore, 0.2],
      [dataTypeScore, 0.2],
      [rowScore, 0.2],
      [sendableScore, 0.2],
      [retentionScore, 0.2],
    ]);

    const gaps = this.gapAnalyzer.analyzeDataExtensionGaps(de);

    return buildScore('data-extension', de.id, de.name, {
      'Field Count': fieldScore,
      'Data Type Mix': dataTypeScore,
      'Row Count': rowScore,
      'Sendable': sendableScore,
      'Retention Policy': retentionScore,
    }, overall, gaps);
  }

  // ─── Content Scoring ───────────────────────────────────────────────────────

  scoreContent(c: ContentAsset): AssetScore {
    const classicScore = c.isClassicContent ? 5 : 1;
    const ampScore = c.ampscriptComplexity.score || 1;
    const ssjsScore = c.ssjsComplexity || 1;

    const overall = weighted([
      [classicScore, 0.3],
      [ampScore, 0.4],
      [ssjsScore, 0.3],
    ]);

    const gaps = this.gapAnalyzer.analyzeContentGaps(c.isClassicContent, c.ampscriptComplexity.score, c.ssjsDetected);

    return buildScore('content', c.id, c.name, {
      'Classic Content': classicScore,
      'AMPscript Complexity': ampScore,
      'SSJS Complexity': ssjsScore,
    }, overall, gaps);
  }

  // ─── Simple Asset Scoring ──────────────────────────────────────────────────

  scoreTriggeredSend(ts: TriggeredSend): AssetScore {
    const gaps = this.gapAnalyzer.analyzeTriggeredSendGaps();
    return buildScore('triggered-send', ts.id, ts.name, { 'Migration Effort': 3 }, 3, gaps);
  }

  scoreSuppression(s: SuppressionList): AssetScore {
    const gaps = this.gapAnalyzer.analyzeSuppressionGaps();
    return buildScore('suppression', s.id, s.name, { 'Migration Effort': 2 }, 2, gaps);
  }

  scoreSendClassification(sc: SendClassification): AssetScore {
    const gaps = this.gapAnalyzer.analyzeSendClassificationGaps();
    return buildScore('send-classification', sc.id, sc.name, { 'Migration Effort': 3 }, 3, gaps);
  }

  // ─── Org-Level Scoring ─────────────────────────────────────────────────────

  scoreOrg(inventory: OrgInventory): OrgReport {
    const scores: AssetScore[] = [
      ...inventory.journeys.map(j => this.scoreJourney(j)),
      ...inventory.automations.map(a => this.scoreAutomation(a)),
      ...inventory.dataExtensions.map(de => this.scoreDataExtension(de)),
      ...inventory.contentAssets.map(c => this.scoreContent(c)),
      ...inventory.triggeredSends.map(ts => this.scoreTriggeredSend(ts)),
      ...inventory.suppressionLists.map(s => this.scoreSuppression(s)),
      ...inventory.sendClassifications.map(sc => this.scoreSendClassification(sc)),
    ];

    const summary = this.buildSummary(scores);
    const phaseRecommendation = this.buildPhaseRecommendation(scores);
    const sowParagraph = this.generateSowParagraph(summary, phaseRecommendation);

    return {
      scanId: uuidv4(),
      scannedAt: new Date().toISOString(),
      assetScores: scores,
      summary,
      phaseRecommendation,
      sowParagraph,
    };
  }

  private buildSummary(scores: AssetScore[]): OrgSummary {
    if (scores.length === 0) {
      return {
        totalAssets: 0,
        overallScore: 0,
        bucketBreakdown: { liftAndShift: 0, moderateRefactor: 0, significantRebuild: 0 },
        bucketPercentages: { liftAndShift: 0, moderateRefactor: 0, significantRebuild: 0 },
        topRiskFlags: [],
        totalEstimatedHours: { min: 0, max: 0 },
      };
    }

    const overallScore = scores.reduce((sum, s) => sum + s.overallScore, 0) / scores.length;
    const ls = scores.filter(s => s.bucket === 'lift-and-shift').length;
    const mr = scores.filter(s => s.bucket === 'moderate-refactor').length;
    const sr = scores.filter(s => s.bucket === 'significant-rebuild').length;
    const total = scores.length;

    const allGaps = scores.flatMap(s => s.gapDetails);
    const topRiskFlags = this.gapAnalyzer.getTopRiskFlags(allGaps);

    const totalMin = scores.reduce((sum, s) => sum + s.estimatedHours.min, 0);
    const totalMax = scores.reduce((sum, s) => sum + s.estimatedHours.max, 0);

    return {
      totalAssets: total,
      overallScore: Math.round(overallScore * 10) / 10,
      bucketBreakdown: { liftAndShift: ls, moderateRefactor: mr, significantRebuild: sr },
      bucketPercentages: {
        liftAndShift: Math.round((ls / total) * 100),
        moderateRefactor: Math.round((mr / total) * 100),
        significantRebuild: Math.round((sr / total) * 100),
      },
      topRiskFlags,
      totalEstimatedHours: { min: totalMin, max: totalMax },
    };
  }

  private buildPhaseRecommendation(scores: AssetScore[]): PhaseRecommendation {
    const ls = scores.filter(s => s.bucket === 'lift-and-shift');
    const mr = scores.filter(s => s.bucket === 'moderate-refactor');
    const sr = scores.filter(s => s.bucket === 'significant-rebuild');

    const phases = [];

    if (ls.length > 0) {
      const h = ls.reduce((sum, s) => ({ min: sum.min + s.estimatedHours.min, max: sum.max + s.estimatedHours.max }), { min: 0, max: 0 });
      phases.push({
        number: 1,
        name: 'Foundation Migration',
        description: 'Migrate lift-and-shift assets with minimal refactoring.',
        assets: ls.map(s => s.assetName).slice(0, 5),
        tShirtSize: (h.max < 40 ? 'S' : h.max < 100 ? 'M' : 'L') as 'S' | 'M' | 'L' | 'XL',
        estimatedHours: h,
      });
    }

    if (mr.length > 0) {
      const h = mr.reduce((sum, s) => ({ min: sum.min + s.estimatedHours.min, max: sum.max + s.estimatedHours.max }), { min: 0, max: 0 });
      phases.push({
        number: 2,
        name: 'Moderate Refactor',
        description: 'Refactor assets requiring moderate redesign for MCNext.',
        assets: mr.map(s => s.assetName).slice(0, 5),
        tShirtSize: (h.max < 80 ? 'M' : h.max < 200 ? 'L' : 'XL') as 'S' | 'M' | 'L' | 'XL',
        estimatedHours: h,
      });
    }

    if (sr.length > 0) {
      const h = sr.reduce((sum, s) => ({ min: sum.min + s.estimatedHours.min, max: sum.max + s.estimatedHours.max }), { min: 0, max: 0 });
      phases.push({
        number: 3,
        name: 'Full Rebuild',
        description: 'Rebuild complex assets from scratch in MCNext architecture.',
        assets: sr.map(s => s.assetName).slice(0, 5),
        tShirtSize: 'XL' as 'XL',
        estimatedHours: h,
      });
    }

    const totalWeeks = Math.ceil(phases.reduce((sum, p) => sum + p.estimatedHours.max, 0) / 40);

    return {
      phases,
      totalDuration: `${totalWeeks}–${totalWeeks + 4} weeks`,
    };
  }

  private generateSowParagraph(summary: OrgSummary, phases: PhaseRecommendation): string {
    return `Based on our automated assessment of ${summary.totalAssets} SFMC assets, this org presents a migration complexity score of ${summary.overallScore}/5. ` +
      `${summary.bucketPercentages.liftAndShift}% of assets are suitable for lift-and-shift migration, ` +
      `${summary.bucketPercentages.moderateRefactor}% require moderate refactoring, and ` +
      `${summary.bucketPercentages.significantRebuild}% require significant rebuild in Marketing Cloud Next. ` +
      `We estimate ${summary.totalEstimatedHours.min}–${summary.totalEstimatedHours.max} hours of migration effort, ` +
      `delivered across ${phases.phases.length} phase${phases.phases.length !== 1 ? 's' : ''} over approximately ${phases.totalDuration}. ` +
      `Key risk areas include: ${summary.topRiskFlags.slice(0, 3).map(f => f.feature).join(', ')}.`;
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function weighted(pairs: [number, number][]): number {
  return pairs.reduce((sum, [score, weight]) => sum + score * weight, 0);
}

function bucket(score: number): ComplexityBucket {
  if (score <= 2) return 'lift-and-shift';
  if (score <= 3) return 'moderate-refactor';
  return 'significant-rebuild';
}

function buildScore(
  type: AssetScore['assetType'],
  id: string,
  name: string,
  dimensions: Record<string, number>,
  overall: number,
  gapDetails: GapDetail[]
): AssetScore {
  const b = bucket(overall);
  const gapFlags = gapDetails.map(g => g.flag);
  return {
    assetId: id,
    assetName: name,
    assetType: type,
    dimensionScores: dimensions,
    overallScore: Math.round(overall * 10) / 10,
    bucket: b,
    gapFlags,
    gapDetails,
    estimatedHours: EFFORT_RANGES[b],
  };
}
