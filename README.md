# MCN Assessor — SFMC → Marketing Cloud Next Migration Assessment Tool

A Next.js web application that connects to your Salesforce Marketing Cloud org, inventories all major asset types, and produces a detailed migration complexity assessment for Marketing Cloud Next (MCNext).

![MCN Assessor](https://img.shields.io/badge/Next.js-16.x-black?style=flat-square&logo=next.js) ![TypeScript](https://img.shields.io/badge/TypeScript-5.x-blue?style=flat-square&logo=typescript) ![License](https://img.shields.io/badge/license-MIT-green?style=flat-square)

---

## What It Does

1. **Connect** — Enter your SFMC endpoint (full URL, base URI, or bare subdomain) + Connected App credentials
2. **Scan** — Select which asset types to inventory; the tool fetches them via SFMC REST & SOAP APIs
3. **Report** — Review per-asset complexity scores, gap analysis, phased migration plan, and SOW-ready paragraph

### Asset Types Covered

| Asset | API Used |
|---|---|
| Journey Builder journeys | REST |
| Automation Studio automations | REST |
| Data Extensions | SOAP |
| Content Assets (emails, templates) | REST (paginated) |
| Triggered Sends | SOAP |
| Suppression Lists | SOAP |
| Send Classifications | SOAP |

---

## Scoring Model

Each asset is scored **1–5** across weighted dimensions and bucketed:

| Bucket | Score | Effort Estimate |
|---|---|---|
| 🟢 Lift & Shift | ≤ 2.0 | 2–8 hrs |
| 🟡 Moderate Refactor | ≤ 3.0 | 8–24 hrs |
| 🔴 Significant Rebuild | > 3.0 | 24–80 hrs |

---

## Journey Migration Plans

For each journey, the report includes:

- **Recommended Salesforce Flow type** (Scheduled/Record-Triggered/Platform Event/etc.) with rationale
- **Flow component mapping** — every SFMC activity mapped to its MCNext equivalent
- **Step-by-step migration guide** across 6 phases: Prepare → Data → Build → Content → Test → Cutover
- **Data model notes** — DEs → Data Cloud Objects mapping with field mapping guidance
- **AMPscript migration guide** — common patterns rewritten for MCNext with examples

---

## Getting Started

### Prerequisites

- Node.js 18+ (tested on 21.x with Apple Silicon)
- An SFMC Connected App with the following OAuth scopes:
  - `journeys_read`, `automation_read`, `data_extensions_read`
  - `documents_and_images_read`, `email_read`, `list_and_subscribers_read`
  - `tracking_events_read`, `web_publish`

### Installation

```bash
git clone https://github.com/matheswarwan/sfmc-migration-tool.git
cd sfmc-migration-tool
npm install
```

**Apple Silicon (M1/M2/M3) — extra step:**
```bash
npm install lightningcss-darwin-arm64
```

### Running Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Production Build

```bash
npm run build
npm start
```

---

## Usage

### Step 1 — Connect

Enter your SFMC endpoint in any of these formats:
```
mclh5l9mytm5mlgmrclc7cbjkyv8
mclh5l9mytm5mlgmrclc7cbjkyv8.auth.marketingcloudapis.com
https://mclh5l9mytm5mlgmrclc7cbjkyv8.auth.marketingcloudapis.com/v2/token
```

Fill in your Connected App **Client ID** and **Client Secret**, then select which asset types to scan.

### Step 2 — Scan

Watch real-time progress for each collector. Content Assets show a paginated progress bar (X/Y items fetched).

### Step 3 — Report

Navigate across four tabs:

| Tab | Contents |
|---|---|
| **Risk Flags** | Top-level gap analysis — red/yellow/green feature flags |
| **Journeys** | Per-journey migration plans with collapsible detail panels |
| **All Assets** | Full asset table filterable by type and bucket |
| **Migration Plan** | Phased plan with t-shirt sizes and timeline estimate |

Use **Export JSON** to download the full report or **Copy SOW Paragraph** for a ready-to-paste statement of work summary.

---

## Project Structure

```
src/
├── app/
│   ├── page.tsx               # Connect form (Step 1)
│   ├── scan/page.tsx          # Scan progress (Step 2)
│   ├── report/page.tsx        # Report dashboard (Step 3)
│   └── api/
│       ├── connect/route.ts   # OAuth token validation
│       ├── scan/route.ts      # Fire-and-forget scan orchestrator
│       ├── scan/status/       # Polling endpoint
│       ├── report/route.ts    # Report retrieval
│       └── export/pdf/        # PDF export (stub)
├── lib/
│   ├── types.ts               # All shared TypeScript interfaces
│   ├── scanStore.ts           # In-memory scan state (Map<scanId, ScanState>)
│   ├── sfmc/
│   │   ├── SFMCClient.ts      # REST + SOAP client with OAuth
│   │   └── collectors/        # One collector per asset type
│   └── scoring/
│       ├── ScoringEngine.ts   # Weighted scoring + org-level aggregation
│       ├── GapAnalyzer.ts     # SFMC → MCNext gap flag map
│       └── JourneyMigrationAdvisor.ts  # Journey → Flow migration plans
└── docs/
    ├── Design.md              # Original design specification
    ├── claude-work.md         # Implementation notes
    ├── deployment-instructions.md
    └── user-instructions.md
```

---

## Architecture Notes

- **In-memory scan store**: Scans run as fire-and-forget async tasks; clients poll `/api/scan/status` every 1.2s. Not suitable for multi-instance deployments without replacing `scanStore.ts` with Redis or a database.
- **SOAP without node-soap**: Raw XML envelope construction + regex-based response parsing — no node-soap dependency.
- **Endpoint parsing**: `parseEndpoint()` handles full URL, base URI, or bare subdomain, automatically constructing auth/REST/SOAP URLs.

---

## Known Limitations

- **Automation Studio 403**: Requires `automation_read` scope on the Connected App. Some orgs restrict this.
- **SOAP APIs**: TriggeredSends, SuppressionLists, and SendClassifications use SFMC SOAP API v7; complex nested objects may not parse perfectly.
- **No persistence**: Reports exist only in memory; restarting the server loses all scan data.
- **Content Assets**: Large orgs with thousands of content assets can take several minutes to scan.

---

## Contributing

PRs welcome. Please open an issue first for significant changes.

---

## License

MIT
