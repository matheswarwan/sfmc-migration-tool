import {
  Journey,
  JourneyMigrationPlan,
  FlowTypeRecommendation,
  FlowComponent,
  MigrationStep,
  DataModelNote,
  AmpscriptMigrationNote,
} from '../types';

// ─── Flow Type Mapping ────────────────────────────────────────────────────────

function recommendFlowType(journey: Journey): FlowTypeRecommendation {
  const entry = journey.entrySourceType.toLowerCase();
  const types = journey.activityTypes.map(t => t.toLowerCase());
  const hasComplex = journey.ssjsDetected || types.some(t => /sms|push|custom/i.test(t));

  if (/api|event|contactevent|apievent/i.test(entry)) {
    return {
      type: 'Record-Triggered Flow',
      sfmcEquivalent: 'API Entry Event',
      reason: 'API-triggered journeys map to Record-Triggered Flows fired when a Salesforce record is created or updated (e.g., a Contact with a specific field value).',
      automationCategory: hasComplex ? 'complex' : 'moderate',
    };
  }

  if (/schedule|date|datebase|fireonce/i.test(entry)) {
    return {
      type: 'Scheduled Flow',
      sfmcEquivalent: 'Scheduled DE Entry',
      reason: 'Schedule-based journeys with a Data Extension entry source map to Scheduled Flows that run on a recurring cadence against a Salesforce Object or Data Cloud segment.',
      automationCategory: hasComplex ? 'complex' : 'moderate',
    };
  }

  if (/segment|dataextension|list/i.test(entry)) {
    return {
      type: 'Scheduled Flow (Data Cloud Segment)',
      sfmcEquivalent: 'Data Extension / Segment Entry',
      reason: 'Segment-based entries map to Scheduled Flows driven by a Data Cloud Activation or Segment membership, processed against Contact/Individual records.',
      automationCategory: hasComplex ? 'complex' : 'moderate',
    };
  }

  if (/form|cloudpage|landing/i.test(entry)) {
    return {
      type: 'Screen Flow + Record-Triggered Flow',
      sfmcEquivalent: 'CloudPages Form Submission',
      reason: 'Form-based entries require a Screen Flow embedded in an Experience Cloud site or LWC form, which on submission triggers a Record-Triggered Flow.',
      automationCategory: 'complex',
    };
  }

  if (/salesforce|sfdc|crm/i.test(entry)) {
    return {
      type: 'Record-Triggered Flow',
      sfmcEquivalent: 'Salesforce Data Entry',
      reason: 'CRM-based entries already use Salesforce records as the trigger object — a Record-Triggered Flow on the same object is the direct equivalent.',
      automationCategory: hasComplex ? 'complex' : 'simple',
    };
  }

  // Default
  return {
    type: 'Record-Triggered Flow',
    sfmcEquivalent: journey.entrySourceType || 'Unknown Entry',
    reason: 'Defaulting to Record-Triggered Flow as the most common MCNext automation pattern. Review entry source carefully before implementing.',
    automationCategory: hasComplex ? 'complex' : 'moderate',
  };
}

// ─── Activity → Flow Component Mapping ───────────────────────────────────────

const ACTIVITY_MAP: Array<{
  pattern: RegExp;
  sfmcElement: string;
  mcNextElement: string;
  elementType: FlowComponent['elementType'];
  notes: string;
  isSupported: boolean;
}> = [
  {
    pattern: /email/i,
    sfmcElement: 'Send Email Activity',
    mcNextElement: 'Send Email Action (Marketing Cloud for Salesforce)',
    elementType: 'action',
    notes: 'Emails must be recreated in MCNext Content Builder. AMPscript personalization maps to merge fields; complex logic may need rebuild.',
    isSupported: true,
  },
  {
    pattern: /wait|delay/i,
    sfmcElement: 'Wait Activity',
    mcNextElement: 'Scheduled Paths (Wait element on Flow)',
    elementType: 'wait',
    notes: 'Time-based waits map directly to Scheduled Paths in Flows. Duration-based waits use "Wait for a period of time"; date-based waits use "Wait until a specific date/time".',
    isSupported: true,
  },
  {
    pattern: /decision|split|random/i,
    sfmcElement: 'Decision / Random Split',
    mcNextElement: 'Decision Element',
    elementType: 'logic',
    notes: 'Decision splits map to Flow Decision elements with outcome branches. Random splits require a Formula resource with MOD() logic to simulate percentage routing.',
    isSupported: true,
  },
  {
    pattern: /engagement|open|click/i,
    sfmcElement: 'Engagement Split',
    mcNextElement: 'Decision Element (on Email Engagement data)',
    elementType: 'logic',
    notes: 'Engagement-based splits require reading email open/click data from Data Cloud or Messaging Insights. Map to a Decision that checks a related engagement record.',
    isSupported: true,
  },
  {
    pattern: /update.?contact|update.?record|sfdc.?activity/i,
    sfmcElement: 'Salesforce Activity / Update Contact',
    mcNextElement: 'Update Records Action',
    elementType: 'action',
    notes: 'Record updates map directly to Flow "Update Records" actions. Identify the Salesforce object and field being updated.',
    isSupported: true,
  },
  {
    pattern: /sms|text.?message/i,
    sfmcElement: 'SMS Activity',
    mcNextElement: 'Send SMS Action (requires MC Advanced)',
    elementType: 'action',
    notes: 'SMS requires MC Advanced edition and a configured SMS channel. Not available in MC Growth.',
    isSupported: false,
  },
  {
    pattern: /push|mobile.?push/i,
    sfmcElement: 'Push Notification Activity',
    mcNextElement: 'Mobile Push Action (requires MC Advanced)',
    elementType: 'action',
    notes: 'Mobile Push requires MC Advanced and the Mobile App SDK configured. Verify MCNext edition before building.',
    isSupported: false,
  },
  {
    pattern: /goal|exit/i,
    sfmcElement: 'Goal / Exit Criteria',
    mcNextElement: 'Decision Element (exit gate) + Flow Pause',
    elementType: 'logic',
    notes: 'Journey goals have no direct equivalent. Model as a Decision element that checks if the goal condition is met before proceeding. Flow Pause can hold records until a date condition.',
    isSupported: true,
  },
  {
    pattern: /custom|webhook/i,
    sfmcElement: 'Custom Activity',
    mcNextElement: 'Invocable Apex Action or HTTP Callout Action',
    elementType: 'action',
    notes: 'Custom activities must be rebuilt as Apex Invocable Actions or Flow HTTP Callout actions (available in Winter \'24+). Requires Apex development for complex integrations.',
    isSupported: false,
  },
  {
    pattern: /join|meeting/i,
    sfmcElement: 'Join Activity',
    mcNextElement: 'Merge Paths (Flow element)',
    elementType: 'logic',
    notes: 'Join activities (merging parallel branches) use the "Merge Paths" element available in Flow Builder.',
    isSupported: true,
  },
];

function mapActivitiesToComponents(journey: Journey): FlowComponent[] {
  const components: FlowComponent[] = [];
  let order = 1;

  // Always add entry trigger as first component
  components.push({
    order: order++,
    sfmcElement: `Entry Source: ${journey.entrySourceType}`,
    mcNextElement: resolveEntryComponent(journey.entrySourceType),
    elementType: 'trigger',
    notes: 'The journey entry source must be re-expressed as a Flow trigger. Define the Salesforce object and trigger conditions.',
    isSupported: true,
  });

  // Map each activity type
  const seen = new Set<string>();
  for (const actType of journey.activityTypes) {
    const match = ACTIVITY_MAP.find(m => m.pattern.test(actType));
    const key = match?.sfmcElement ?? actType;
    if (seen.has(key)) continue;
    seen.add(key);

    if (match) {
      components.push({ order: order++, ...match });
    } else {
      components.push({
        order: order++,
        sfmcElement: actType,
        mcNextElement: 'Review Required — no standard mapping',
        elementType: 'action',
        notes: `"${actType}" has no direct MCNext equivalent. Evaluate whether an Apex Action or external service is needed.`,
        isSupported: false,
      });
    }
  }

  return components;
}

function resolveEntryComponent(entryType: string): string {
  if (/api|event/i.test(entryType)) return 'Flow Trigger: Record Created/Updated (on the record that fires the API event)';
  if (/schedule|date/i.test(entryType)) return 'Flow Start: Schedule — specify object, schedule frequency, filter criteria';
  if (/segment|list|dataextension/i.test(entryType)) return 'Flow Start: Schedule — filter by Data Cloud Segment membership';
  if (/form|cloudpage/i.test(entryType)) return 'Screen Flow: Form submission → triggers child Record-Triggered Flow';
  if (/salesforce|crm/i.test(entryType)) return 'Flow Trigger: Record Created/Updated on the CRM object';
  return 'Flow Trigger: Record Created/Updated — confirm the triggering object';
}

// ─── Migration Steps ──────────────────────────────────────────────────────────

function buildMigrationSteps(journey: Journey, flowType: FlowTypeRecommendation): MigrationStep[] {
  const steps: MigrationStep[] = [];
  let n = 1;

  // ── Prepare ──
  steps.push({
    phase: 'prepare',
    stepNumber: n++,
    title: 'Export and document the existing journey',
    detail: `In Journey Builder, open "${journey.name}" and export the journey JSON (Actions → Export). Document: entry source, all activity types (${journey.activityTypes.join(', ') || 'none listed'}), wait durations, split conditions, and any goal criteria.`,
    sfmcPath: 'Journey Builder → Select Journey → Actions → Export',
  });

  steps.push({
    phase: 'prepare',
    stepNumber: n++,
    title: 'Audit email content and AMPscript',
    detail: journey.ampscriptDetected
      ? 'AMPscript was detected in this journey\'s emails. List every AMPscript function used (LOOKUP, HTTPGET, loops, etc.). Each will need a MCNext equivalent — see AMPscript Notes below. For complex scripts, involve a Flow/Apex developer.'
      : 'No AMPscript detected. Email content can be rebuilt in MCNext Content Builder using standard merge fields.',
    sfmcPath: 'Journey Builder → Email Activity → Edit → View Content',
  });

  steps.push({
    phase: 'prepare',
    stepNumber: n++,
    title: 'Identify all Data Extensions referenced',
    detail: 'List every Data Extension used as entry source, in email personalisation, or in decision splits. Each DE will need to map to a Salesforce Object or Data Cloud Data Model Object (DMO). Note field names for mapping.',
    sfmcPath: 'Journey Builder → Journey Properties → Entry Source → View DE',
  });

  // ── Data ──
  steps.push({
    phase: 'data',
    stepNumber: n++,
    title: 'Map entry Data Extension to a Salesforce Object or DMO',
    detail: flowType.type.includes('Scheduled')
      ? 'The entry DE maps to a Data Cloud Segment or a Salesforce Object. Create a Data Cloud Data Stream (if ingesting from external source) or use an existing Salesforce Object as the scheduled flow\'s start object. Ensure the object has an email field.'
      : 'Identify the Salesforce Object that will serve as the Flow trigger record (Contact, Lead, or custom object). Confirm field parity with the SFMC entry DE — add missing fields as custom fields on the object.',
    mcNextPath: 'Data Cloud → Data Model → Data Model Objects / Setup → Object Manager',
  });

  if (journey.activityTypes.some(t => /decision|split/i.test(t))) {
    steps.push({
      phase: 'data',
      stepNumber: n++,
      title: 'Define Decision split data sources',
      detail: 'For each decision split in the journey, identify what data field drives the condition. Ensure that field exists on the Salesforce Object or is available as a formula field. Engagement-based splits (email opens/clicks) require querying Data Cloud engagement records.',
      mcNextPath: 'Setup → Object Manager → [Your Object] → Fields & Relationships',
    });
  }

  // ── Build ──
  steps.push({
    phase: 'build',
    stepNumber: n++,
    title: `Create a new ${flowType.type} in Flow Builder`,
    detail: `In Salesforce Setup, navigate to Flows → New Flow → select "${flowType.type}". ${
      flowType.type.includes('Record-Triggered')
        ? 'Choose the triggering object, set trigger to "A record is created or updated", and configure entry conditions.'
        : flowType.type.includes('Scheduled')
        ? 'Set the schedule frequency, start date, and the Salesforce Object to process. Add filter conditions to scope the records.'
        : 'Configure the flow start conditions per the flow type.'
    }`,
    mcNextPath: 'Setup → Flows → New Flow',
  });

  steps.push({
    phase: 'build',
    stepNumber: n++,
    title: 'Add Flow elements for each journey activity',
    detail: `Recreate the journey path in Flow Builder. For each activity:\n${
      journey.activityTypes.slice(0, 6).map((t, i) => {
        const match = ACTIVITY_MAP.find(m => m.pattern.test(t));
        return `  ${i + 1}. ${t} → ${match?.mcNextElement ?? 'Review required'}`;
      }).join('\n')
    }\nConnect elements in the same order as the journey canvas.`,
    mcNextPath: 'Setup → Flows → [Your Flow] → Flow Builder Canvas',
  });

  if (journey.activityTypes.some(t => /wait|delay/i.test(t))) {
    steps.push({
      phase: 'build',
      stepNumber: n++,
      title: 'Configure Wait / Scheduled Path elements',
      detail: 'For each Wait activity: open the Scheduled Paths section on the preceding element, add a path with the time offset (e.g., "1 Day After Record Created"). For date-relative waits, use "Wait until a specific date/time" and reference a date field on the record.',
      mcNextPath: 'Flow Builder → Add Element → Scheduled Paths',
    });
  }

  if (journey.activityTypes.some(t => /decision|split/i.test(t))) {
    steps.push({
      phase: 'build',
      stepNumber: n++,
      title: 'Build Decision elements for splits',
      detail: 'Add a Decision element for each split. Configure outcomes with conditions that match the SFMC split rules. For engagement splits, add a Get Records action first to fetch the related email engagement record, then evaluate in the Decision element.',
      mcNextPath: 'Flow Builder → Add Element → Decision',
    });
  }

  // ── Content ──
  steps.push({
    phase: 'content',
    stepNumber: n++,
    title: 'Rebuild email content in MCNext Content Builder',
    detail: journey.ampscriptDetected
      ? 'Recreate email templates in MCNext Content Builder. Replace AMPscript merge fields with {{merge_field}} syntax. For LOOKUP functions, use the Flow to pre-fetch the data and pass it as a Flow variable to the email template. Complex AMPscript (loops, HTTP calls) must be handled in Flow before the Send Email action.'
      : 'Recreate email templates in MCNext Content Builder. Use the standard merge field syntax {{Contact.FirstName}} for personalization. Link templates to the Send Email actions in the Flow.',
    mcNextPath: 'Marketing Cloud Next → Content → New Email',
  });

  // ── Test ──
  steps.push({
    phase: 'test',
    stepNumber: n++,
    title: 'Test the Flow in debug mode',
    detail: 'In Flow Builder, click Debug and run the flow against a test Contact/Lead record. Verify each path executes as expected. For scheduled flows, use the "Run Now" option in a sandbox to test immediately rather than waiting for the schedule.',
    mcNextPath: 'Setup → Flows → [Your Flow] → Debug',
  });

  steps.push({
    phase: 'test',
    stepNumber: n++,
    title: 'Send test emails and validate personalisation',
    detail: 'Use MCNext Send Preview to send test emails to a seed list. Confirm all merge fields resolve correctly. Validate that dynamic content segments display the right variant for each test profile.',
    mcNextPath: 'Marketing Cloud Next → Content → [Email] → Preview & Test',
  });

  // ── Cutover ──
  steps.push({
    phase: 'cutover',
    stepNumber: n++,
    title: 'Pause the SFMC journey and activate the Flow',
    detail: `Before activating the MCNext Flow, pause (do not stop) the SFMC journey "${journey.name}" to prevent duplicate sends. Activate the Flow in Salesforce. Monitor the first 24 hours using Flow execution logs.`,
    sfmcPath: 'Journey Builder → Journey → Pause Journey',
    mcNextPath: 'Setup → Flows → [Your Flow] → Activate',
  });

  steps.push({
    phase: 'cutover',
    stepNumber: n++,
    title: 'Monitor and decommission',
    detail: 'After 2–4 weeks of stable operation, stop the SFMC journey permanently. Archive the SFMC journey for reference. Remove the SFMC Connected App credentials used for this migration assessment.',
    sfmcPath: 'Journey Builder → Journey → Stop Journey',
  });

  return steps;
}

// ─── Data Model Notes ─────────────────────────────────────────────────────────

function buildDataModelNotes(journey: Journey): DataModelNote[] {
  const notes: DataModelNote[] = [];

  notes.push({
    sfmcElement: 'Entry Data Extension',
    mcNextEquivalent: journey.entrySourceType.toLowerCase().includes('schedule')
      ? 'Salesforce Object (scheduled as start object) or Data Cloud Segment'
      : 'Salesforce Object (Contact, Lead, or Custom)',
    fieldMappingNotes: 'Map each field in the entry DE to a field on the Salesforce Object. Text fields → Text; Email → Email; Date → Date/DateTime. Custom or lookup fields may need custom Salesforce fields.',
    actionRequired: 'map',
  });

  if (journey.activityTypes.some(t => /decision|split/i.test(t))) {
    notes.push({
      sfmcElement: 'Decision Split Data Sources',
      mcNextEquivalent: 'Fields on the triggering Salesforce Object or related objects',
      fieldMappingNotes: 'Conditions that reference DE fields must resolve to Salesforce Object fields or formula fields. Cross-object conditions (e.g., checking a related Account field) use Flow "Get Records" to fetch the related record first.',
      actionRequired: 'map',
    });
  }

  if (journey.ampscriptDetected) {
    notes.push({
      sfmcElement: 'AMPscript LOOKUP / data references',
      mcNextEquivalent: 'Flow "Get Records" action → Flow variables → email merge fields',
      fieldMappingNotes: 'Any DE referenced in LOOKUP() or LOOKUPROWS() calls must exist as a related Salesforce Object. Pre-fetch the data in a Flow "Get Records" step before the Send Email action, then pass the values as flow variables into the email template.',
      actionRequired: 'rebuild',
    });
  }

  if (journey.activityTypes.some(t => /update.?contact|sfdc/i.test(t))) {
    notes.push({
      sfmcElement: 'Salesforce Activity Write-Back',
      mcNextEquivalent: 'Flow "Update Records" or "Create Records" action',
      fieldMappingNotes: 'Any field updates written back to Salesforce by the journey map directly to Flow Update Records actions. Confirm field API names match between SFMC configuration and Salesforce Object schema.',
      actionRequired: 'verify',
    });
  }

  notes.push({
    sfmcElement: 'Suppression / Exclusion Logic',
    mcNextEquivalent: 'Flow entry conditions or Decision element at journey start',
    fieldMappingNotes: 'SFMC send exclusions and suppression list checks must be re-expressed as Flow entry criteria (e.g., "Contact.HasOptedOutOfEmail = false") or as early Decision elements that exit suppressed contacts.',
    actionRequired: 'rebuild',
  });

  return notes;
}

// ─── AMPscript Migration Notes ────────────────────────────────────────────────

function buildAmpscriptNotes(journey: Journey): AmpscriptMigrationNote[] {
  if (!journey.ampscriptDetected) return [];

  const notes: AmpscriptMigrationNote[] = [
    {
      pattern: '%%=Field_Name=%% (simple merge field)',
      mcNextApproach: 'Replace with {{Contact.Field_Name}} or a Flow variable passed to the email template. MCNext email templates use Handlebars-style merge syntax.',
      complexity: 'simple',
      example: '%%=FirstName=%% → {{Contact.FirstName}}',
    },
    {
      pattern: 'LOOKUP(DE, field, value)',
      mcNextApproach: 'Add a "Get Records" Flow element before the Send Email action. Store the result in a Flow variable and reference it in the email template as {{variables.variable_name}}.',
      complexity: 'moderate',
      example: 'LOOKUP("Products", "ProductName", ProductID) → Flow: Get Records from Product__c where Id = {!productId}',
    },
    {
      pattern: 'CONCAT() / string functions',
      mcNextApproach: 'Use Formula resources in Flow or formula fields on the Salesforce Object. Most string operations have direct Formula equivalents.',
      complexity: 'simple',
      example: 'CONCAT(FirstName, " ", LastName) → Flow Formula: {!firstName} & " " & {!lastName}',
    },
  ];

  if (journey.activityTypes.some(t => /httpget|httppost/i.test(t)) || journey.ampscriptDetected) {
    notes.push({
      pattern: 'HTTPGET() / HTTPPOST() (API calls)',
      mcNextApproach: 'Replace with a Flow "HTTP Callout" action (Salesforce Winter \'24+) or an Apex Invocable Action. The API call must happen in a Flow element before the Send Email action, with results stored in Flow variables.',
      complexity: 'complex',
      example: 'HTTPGET("https://api.example.com/data?id=" & @contactId) → Flow: HTTP Callout Action → Store response → Pass to email template',
    });
  }

  notes.push({
    pattern: 'FOR / NEXT loops (iteration)',
    mcNextApproach: 'Use a Flow Loop element over a Collection variable (Record Collection). Populate the collection using "Get Records", loop through it, and build an output string or collection using Assignment elements.',
    complexity: 'complex',
    example: 'FOR @i = 1 TO RowCount(@rows) NEXT → Flow: Get Records → Loop → Assignment to build collection',
  });

  notes.push({
    pattern: 'IIF() / conditional logic',
    mcNextApproach: 'Simple IIF maps to a Flow Formula resource or a Decision element. Nested IIF chains should be flattened into a Decision element with multiple outcome branches.',
    complexity: 'simple',
    example: 'IIF(Score > 80, "High", "Low") → Flow Formula: IF({!score} > 80, "High", "Low")',
  });

  return notes;
}

// ─── Main Advisor ─────────────────────────────────────────────────────────────

export class JourneyMigrationAdvisor {
  generatePlan(journey: Journey): JourneyMigrationPlan {
    const flowType = recommendFlowType(journey);
    const flowComponents = mapActivitiesToComponents(journey);
    const migrationSteps = buildMigrationSteps(journey, flowType);
    const dataModelNotes = buildDataModelNotes(journey);
    const ampscriptNotes = buildAmpscriptNotes(journey);

    const warnings: string[] = [];

    if (journey.ssjsDetected) {
      warnings.push('SSJS detected — Server-Side JavaScript has no equivalent in MCNext. Any SSJS blocks must be fully rewritten as Flow actions or Apex code before migration.');
    }

    const unsupported = flowComponents.filter(c => !c.isSupported);
    if (unsupported.length > 0) {
      warnings.push(`${unsupported.length} activity type(s) have limited or no MCNext support: ${unsupported.map(c => c.sfmcElement).join(', ')}. Verify MCNext edition and feature availability before building.`);
    }

    if (journey.activityTypes.some(t => /sms|push/i.test(t))) {
      warnings.push('SMS and/or Push activities require MC Advanced edition. Confirm the target MCNext edition before scoping.');
    }

    if (journey.activityCount > 10) {
      warnings.push(`This journey has ${journey.activityCount} activities — consider breaking it into multiple smaller Flows for maintainability in MCNext.`);
    }

    return { recommendedFlowType: flowType, flowComponents, migrationSteps, dataModelNotes, ampscriptNotes, warnings };
  }
}
