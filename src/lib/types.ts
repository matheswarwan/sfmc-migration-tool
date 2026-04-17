// ─── Core Credentials ────────────────────────────────────────────────────────

export interface SFMCCredentials {
  clientId: string;
  clientSecret: string;
  authBaseUri: string;
  restBaseUri: string;
  soapBaseUri?: string;
}

export interface SFMCToken {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope: string;
  soap_instance_url?: string;
  rest_instance_url?: string;
}

// ─── Asset Types ──────────────────────────────────────────────────────────────

export interface Journey {
  id: string;
  name: string;
  status: string;
  version: number;
  entrySourceType: string;
  activityCount: number;
  activityTypes: string[];
  ampscriptDetected: boolean;
  ssjsDetected: boolean;
  createdDate?: string;
  modifiedDate?: string;
}

export interface Automation {
  id: string;
  name: string;
  status: string;
  scheduleType: string;
  activityTypes: string[];
  sqlPresent: boolean;
  ssjsPresent: boolean;
  dataExtractPresent: boolean;
  fileTransferPresent: boolean;
  scheduleCount: number;
}

export interface DataExtension {
  id: string;
  name: string;
  customerKey: string;
  fieldCount: number;
  rowCount: number;
  isSendable: boolean;
  hasRetentionPolicy: boolean;
  retentionPeriodDays?: number;
  dataTypes: string[];
  hasLookupRelationships: boolean;
  isComplianceSensitive: boolean;
}

export interface ContentAsset {
  id: string;
  name: string;
  assetType: string;
  isClassicContent: boolean;
  ampscriptComplexity: AmpscriptComplexity;
  ssjsDetected: boolean;
  ssjsComplexity: number;
}

export interface AmpscriptComplexity {
  detected: boolean;
  hasApiCalls: boolean;
  hasLoops: boolean;
  hasComplexConditionals: boolean;
  hasLookups: boolean;
  score: number;
}

export interface TriggeredSend {
  id: string;
  name: string;
  customerKey: string;
  status: string;
  emailName: string;
}

export interface SuppressionList {
  id: string;
  name: string;
  type: string;
}

export interface SendClassification {
  id: string;
  name: string;
  customerKey: string;
  senderProfile?: string;
  deliveryProfile?: string;
}

// ─── Scoring ──────────────────────────────────────────────────────────────────

export type ComplexityBucket = 'lift-and-shift' | 'moderate-refactor' | 'significant-rebuild';
export type GapFlag = 'green' | 'yellow' | 'red';

export interface AssetScore {
  assetId: string;
  assetName: string;
  assetType: 'journey' | 'automation' | 'data-extension' | 'content' | 'triggered-send' | 'suppression' | 'send-classification';
  dimensionScores: Record<string, number>;
  overallScore: number;
  bucket: ComplexityBucket;
  gapFlags: GapFlag[];
  gapDetails: GapDetail[];
  estimatedHours: { min: number; max: number };
  journeyMigrationPlan?: JourneyMigrationPlan;
}

// ─── Journey Migration Plan ───────────────────────────────────────────────────

export interface JourneyMigrationPlan {
  recommendedFlowType: FlowTypeRecommendation;
  flowComponents: FlowComponent[];
  migrationSteps: MigrationStep[];
  dataModelNotes: DataModelNote[];
  ampscriptNotes: AmpscriptMigrationNote[];
  warnings: string[];
}

export interface FlowTypeRecommendation {
  type: string;
  reason: string;
  sfmcEquivalent: string;
  automationCategory: 'simple' | 'moderate' | 'complex';
}

export interface FlowComponent {
  order: number;
  sfmcElement: string;
  mcNextElement: string;
  elementType: 'trigger' | 'action' | 'logic' | 'wait' | 'data';
  notes: string;
  isSupported: boolean;
}

export interface MigrationStep {
  phase: 'prepare' | 'data' | 'build' | 'content' | 'test' | 'cutover';
  stepNumber: number;
  title: string;
  detail: string;
  sfmcPath?: string;
  mcNextPath?: string;
}

export interface DataModelNote {
  sfmcElement: string;
  mcNextEquivalent: string;
  fieldMappingNotes: string;
  actionRequired: 'create' | 'map' | 'verify' | 'rebuild';
}

export interface AmpscriptMigrationNote {
  pattern: string;
  mcNextApproach: string;
  complexity: 'simple' | 'moderate' | 'complex';
  example?: string;
}

export interface GapDetail {
  feature: string;
  mcNextStatus: string;
  flag: GapFlag;
  description: string;
}

export interface OrgReport {
  scanId: string;
  scannedAt: string;
  orgName?: string;
  assetScores: AssetScore[];
  summary: OrgSummary;
  phaseRecommendation: PhaseRecommendation;
  sowParagraph: string;
}

export interface OrgSummary {
  totalAssets: number;
  overallScore: number;
  bucketBreakdown: {
    liftAndShift: number;
    moderateRefactor: number;
    significantRebuild: number;
  };
  bucketPercentages: {
    liftAndShift: number;
    moderateRefactor: number;
    significantRebuild: number;
  };
  topRiskFlags: GapDetail[];
  totalEstimatedHours: { min: number; max: number };
}

export interface PhaseRecommendation {
  phases: MigrationPhase[];
  totalDuration: string;
}

export interface MigrationPhase {
  number: number;
  name: string;
  description: string;
  assets: string[];
  tShirtSize: 'S' | 'M' | 'L' | 'XL';
  estimatedHours: { min: number; max: number };
}

// ─── Scan State ───────────────────────────────────────────────────────────────

export type ScanStatus = 'idle' | 'running' | 'complete' | 'error';

export interface ScanState {
  scanId: string;
  status: ScanStatus;
  progress: ScanProgress;
  selectedCollectors: CollectorKey[];
  error?: string;
  report?: OrgReport;
  credentials?: SFMCCredentials;
}

export interface ScanProgress {
  journeys: CollectorProgress;
  automations: CollectorProgress;
  dataExtensions: CollectorProgress;
  content: CollectorProgress;
  triggeredSends: CollectorProgress;
  suppressionLists: CollectorProgress;
  sendClassifications: CollectorProgress;
}

export interface CollectorProgress {
  status: 'pending' | 'running' | 'complete' | 'error' | 'skipped';
  count: number;
  fetched?: number;  // pages/items fetched so far (for live progress)
  total?: number;    // total known (from API count field)
  message?: string;
}

export type CollectorKey = 'journeys' | 'automations' | 'dataExtensions' | 'content' | 'triggeredSends' | 'suppressionLists' | 'sendClassifications';

// ─── Inventory ────────────────────────────────────────────────────────────────

export interface OrgInventory {
  journeys: Journey[];
  automations: Automation[];
  dataExtensions: DataExtension[];
  contentAssets: ContentAsset[];
  triggeredSends: TriggeredSend[];
  suppressionLists: SuppressionList[];
  sendClassifications: SendClassification[];
}
