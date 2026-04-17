import { NextRequest, NextResponse } from 'next/server';
import { getState } from '@/lib/scanStore';
import { OrgReport } from '@/lib/types';

export async function POST(req: NextRequest) {
  let body: { scanId: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const state = getState(body.scanId);
  if (!state || state.status !== 'complete' || !state.report) {
    return NextResponse.json({ error: 'Report not ready' }, { status: 409 });
  }

  const report = state.report;
  const html = buildReportHtml(report);

  return new NextResponse(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `inline; filename="migration-report-${report.scanId.slice(0, 8)}.html"`,
    },
  });
}

function buildReportHtml(report: OrgReport): string {
  const { summary, assetScores, phaseRecommendation, sowParagraph, scannedAt } = report;

  const flagIcon = (flag: string) =>
    flag === 'red' ? '🔴' : flag === 'yellow' ? '🟡' : '🟢';

  const bucketLabel = (bucket: string) => ({
    'lift-and-shift': 'Lift & Shift',
    'moderate-refactor': 'Moderate Refactor',
    'significant-rebuild': 'Significant Rebuild',
  }[bucket] ?? bucket);

  const assetRows = assetScores.map(a => `
    <tr>
      <td>${escHtml(a.assetName)}</td>
      <td>${a.assetType}</td>
      <td style="text-align:center;font-weight:bold">${a.overallScore}</td>
      <td>${bucketLabel(a.bucket)}</td>
      <td>${a.gapDetails.map(g => `${flagIcon(g.flag)} ${escHtml(g.feature)}`).join('<br>')}</td>
      <td>${a.estimatedHours.min}–${a.estimatedHours.max}h</td>
    </tr>
  `).join('');

  const phaseRows = phaseRecommendation.phases.map(p => `
    <tr>
      <td>Phase ${p.number}</td>
      <td>${escHtml(p.name)}</td>
      <td>${escHtml(p.description)}</td>
      <td>${p.tShirtSize}</td>
      <td>${p.estimatedHours.min}–${p.estimatedHours.max}h</td>
    </tr>
  `).join('');

  const riskRows = summary.topRiskFlags.map(g => `
    <tr>
      <td>${flagIcon(g.flag)}</td>
      <td>${escHtml(g.feature)}</td>
      <td>${escHtml(g.mcNextStatus)}</td>
      <td>${escHtml(g.description)}</td>
    </tr>
  `).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>SFMC Migration Assessment Report</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Segoe UI', sans-serif; color: #1a1a2e; background: #f8f9fa; padding: 40px; }
    h1 { font-size: 2rem; color: #0f3460; margin-bottom: 4px; }
    .meta { color: #666; font-size: 0.85rem; margin-bottom: 32px; }
    h2 { font-size: 1.25rem; color: #0f3460; margin: 32px 0 12px; border-bottom: 2px solid #e94560; padding-bottom: 6px; }
    .summary-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin: 20px 0; }
    .card { background: white; border-radius: 8px; padding: 20px; box-shadow: 0 2px 8px rgba(0,0,0,0.08); text-align: center; }
    .card .val { font-size: 2rem; font-weight: 700; color: #e94560; }
    .card .lbl { font-size: 0.8rem; color: #666; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; background: white; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.06); }
    th { background: #0f3460; color: white; padding: 12px 16px; text-align: left; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; }
    td { padding: 10px 16px; border-bottom: 1px solid #f0f0f0; font-size: 0.88rem; vertical-align: top; }
    tr:last-child td { border-bottom: none; }
    tr:hover td { background: #f8f9ff; }
    .sow { background: white; border-left: 4px solid #e94560; padding: 20px 24px; border-radius: 0 8px 8px 0; font-size: 0.95rem; line-height: 1.7; color: #333; }
    @media print { body { background: white; padding: 20px; } .card { box-shadow: none; border: 1px solid #ddd; } }
  </style>
</head>
<body>
  <h1>SFMC → Marketing Cloud Next Migration Assessment</h1>
  <p class="meta">Generated: ${new Date(scannedAt).toLocaleString()} · Report ID: ${report.scanId}</p>

  <h2>Executive Summary</h2>
  <div class="summary-grid">
    <div class="card"><div class="val">${summary.overallScore}</div><div class="lbl">Overall Score (1–5)</div></div>
    <div class="card"><div class="val">${summary.totalAssets}</div><div class="lbl">Total Assets Scanned</div></div>
    <div class="card"><div class="val">${summary.bucketPercentages.liftAndShift}%</div><div class="lbl">Lift & Shift</div></div>
    <div class="card"><div class="val">${summary.totalEstimatedHours.min}–${summary.totalEstimatedHours.max}h</div><div class="lbl">Estimated Effort</div></div>
  </div>

  <h2>Top Risk Flags</h2>
  <table>
    <thead><tr><th>Flag</th><th>Feature</th><th>MCNext Status</th><th>Recommendation</th></tr></thead>
    <tbody>${riskRows}</tbody>
  </table>

  <h2>Asset-by-Asset Breakdown</h2>
  <table>
    <thead><tr><th>Asset Name</th><th>Type</th><th>Score</th><th>Bucket</th><th>Gap Flags</th><th>Est. Hours</th></tr></thead>
    <tbody>${assetRows}</tbody>
  </table>

  <h2>Migration Phases</h2>
  <table>
    <thead><tr><th>Phase</th><th>Name</th><th>Description</th><th>Size</th><th>Est. Hours</th></tr></thead>
    <tbody>${phaseRows}</tbody>
  </table>
  <p style="margin-top:8px;color:#666;font-size:0.8rem">Total duration estimate: ${phaseRecommendation.totalDuration}</p>

  <h2>SOW Scope Paragraph</h2>
  <div class="sow">${escHtml(sowParagraph)}</div>
</body>
</html>`;
}

function escHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
