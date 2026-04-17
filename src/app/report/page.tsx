"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  OrgReport, AssetScore, GapDetail, MigrationPhase,
  JourneyMigrationPlan, FlowComponent, MigrationStep, DataModelNote, AmpscriptMigrationNote
} from "@/lib/types";

// ─── Constants ────────────────────────────────────────────────────────────────

const FLAG_COLORS: Record<string, string> = { red: "var(--red)", yellow: "var(--accent)", green: "var(--green)" };
const FLAG_BG: Record<string, string> = { red: "var(--red-dim)", yellow: "var(--accent-dim)", green: "var(--green-dim)" };
const FLAG_ICON: Record<string, string> = { red: "🔴", yellow: "🟡", green: "🟢" };
const BUCKET_LABEL: Record<string, string> = { "lift-and-shift": "Lift & Shift", "moderate-refactor": "Moderate Refactor", "significant-rebuild": "Significant Rebuild" };
const BUCKET_COLOR: Record<string, string> = { "lift-and-shift": "var(--green)", "moderate-refactor": "var(--accent)", "significant-rebuild": "var(--red)" };
const SIZE_COLOR: Record<string, string> = { S: "var(--green)", M: "var(--accent)", L: "#f97316", XL: "var(--red)" };

const PHASE_COLORS: Record<MigrationStep["phase"], { bg: string; border: string; label: string }> = {
  prepare: { bg: "rgba(59,130,246,0.08)", border: "rgba(59,130,246,0.3)", label: "Prepare" },
  data:    { bg: "rgba(245,158,11,0.08)", border: "rgba(245,158,11,0.3)", label: "Data" },
  build:   { bg: "rgba(139,92,246,0.08)", border: "rgba(139,92,246,0.3)", label: "Build" },
  content: { bg: "rgba(16,185,129,0.08)", border: "rgba(16,185,129,0.3)", label: "Content" },
  test:    { bg: "rgba(236,72,153,0.08)", border: "rgba(236,72,153,0.3)", label: "Test" },
  cutover: { bg: "rgba(239,68,68,0.08)",  border: "rgba(239,68,68,0.3)",  label: "Cutover" },
};

const ELEMENT_TYPE_COLOR: Record<FlowComponent["elementType"], string> = {
  trigger: "var(--accent)", action: "var(--green)", logic: "#8b5cf6", wait: "#3b82f6", data: "#ec4899",
};

// ─── Shared UI Primitives ─────────────────────────────────────────────────────

function ScoreBar({ score }: { score: number }) {
  const color = score <= 2 ? "var(--green)" : score <= 3 ? "var(--accent)" : "var(--red)";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
      <div style={{ flex: 1, height: "4px", background: "var(--border)", borderRadius: "2px", overflow: "hidden" }}>
        <div style={{ width: `${(score / 5) * 100}%`, height: "100%", background: color, borderRadius: "2px" }} />
      </div>
      <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem", color, fontWeight: 700, minWidth: "24px" }}>{score}</span>
    </div>
  );
}

function SummaryCard({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div style={{ background: "var(--bg-2)", border: "1px solid var(--border)", borderRadius: "8px", padding: "20px 22px" }}>
      <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.6rem", letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--text-muted)", marginBottom: "10px" }}>{label}</div>
      <div style={{ fontSize: "2.2rem", fontWeight: 800, color: color ?? "var(--text)", letterSpacing: "-0.03em", lineHeight: 1 }}>{value}</div>
      {sub && <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "6px" }}>{sub}</div>}
    </div>
  );
}

function SectionTitle({ number, title }: { number: string; title: string }) {
  return (
    <div style={{ marginBottom: "20px", display: "flex", alignItems: "center", gap: "16px" }}>
      <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.62rem", color: "var(--accent)", letterSpacing: "0.15em", textTransform: "uppercase", minWidth: "fit-content" }}>{number}</div>
      <div style={{ flex: 1, height: "1px", background: "var(--border)" }} />
      <h2 style={{ fontSize: "1.1rem", fontWeight: 700, letterSpacing: "-0.01em", minWidth: "fit-content" }}>{title}</h2>
    </div>
  );
}

function RiskFlag({ gap }: { gap: GapDetail }) {
  return (
    <div style={{ padding: "16px 18px", borderRadius: "6px", background: FLAG_BG[gap.flag], border: `1px solid ${FLAG_COLORS[gap.flag]}40` }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: "12px" }}>
        <span style={{ fontSize: "14px", marginTop: "1px" }}>{FLAG_ICON[gap.flag]}</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, fontSize: "0.85rem", color: FLAG_COLORS[gap.flag], marginBottom: "4px" }}>{gap.feature}</div>
          <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", lineHeight: 1.5, marginBottom: "6px" }}>{gap.description}</div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem", color: "var(--text-dim)", padding: "4px 8px", background: "rgba(0,0,0,0.3)", borderRadius: "4px", display: "inline-block" }}>{gap.mcNextStatus}</div>
        </div>
      </div>
    </div>
  );
}

function PhaseCard({ phase }: { phase: MigrationPhase }) {
  return (
    <div style={{ background: "var(--bg-2)", border: "1px solid var(--border)", borderRadius: "8px", padding: "22px 24px", borderTop: `3px solid ${SIZE_COLOR[phase.tShirtSize]}` }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: "12px" }}>
        <div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.6rem", color: "var(--text-dim)", letterSpacing: "0.1em", marginBottom: "4px" }}>PHASE {phase.number}</div>
          <div style={{ fontWeight: 700, fontSize: "1rem" }}>{phase.name}</div>
        </div>
        <div style={{ fontFamily: "var(--font-mono)", fontWeight: 700, fontSize: "1.4rem", color: SIZE_COLOR[phase.tShirtSize] }}>{phase.tShirtSize}</div>
      </div>
      <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", lineHeight: 1.6, marginBottom: "14px" }}>{phase.description}</p>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem", color: SIZE_COLOR[phase.tShirtSize] }}>{phase.estimatedHours.min}–{phase.estimatedHours.max} hours</div>
        {phase.assets.length > 0 && <div style={{ fontSize: "0.7rem", color: "var(--text-dim)" }}>e.g. {phase.assets.slice(0, 2).join(", ")}{phase.assets.length > 2 ? ` +${phase.assets.length - 2} more` : ""}</div>}
      </div>
    </div>
  );
}

// ─── Asset Table ──────────────────────────────────────────────────────────────

function AssetTable({ assets }: { assets: AssetScore[] }) {
  const [sortBy, setSortBy] = useState<"score" | "name" | "bucket">("score");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [filter, setFilter] = useState("all");

  const sorted = [...assets]
    .filter(a => filter === "all" || a.assetType === filter)
    .sort((a, b) => {
      let cmp = 0;
      if (sortBy === "score") cmp = a.overallScore - b.overallScore;
      else if (sortBy === "name") cmp = a.assetName.localeCompare(b.assetName);
      else cmp = a.bucket.localeCompare(b.bucket);
      return sortDir === "desc" ? -cmp : cmp;
    });

  const toggle = (col: typeof sortBy) => { if (sortBy === col) setSortDir(d => d === "asc" ? "desc" : "asc"); else { setSortBy(col); setSortDir("desc"); } };
  const types = [...new Set(assets.map(a => a.assetType))];

  return (
    <div>
      <div style={{ display: "flex", gap: "8px", marginBottom: "16px", flexWrap: "wrap" }}>
        {["all", ...types].map(type => (
          <button key={type} onClick={() => setFilter(type)} style={{ padding: "5px 12px", borderRadius: "4px", border: `1px solid ${filter === type ? "var(--accent)" : "var(--border)"}`, background: filter === type ? "var(--accent-dim)" : "transparent", color: filter === type ? "var(--accent)" : "var(--text-muted)", fontFamily: "var(--font-mono)", fontSize: "0.65rem", letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer" }}>{type}</button>
        ))}
      </div>
      <div style={{ overflowX: "auto", borderRadius: "8px", border: "1px solid var(--border)" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--border)" }}>
              {[{ key: "name" as const, label: "Asset Name" }, { key: null, label: "Type" }, { key: "score" as const, label: "Score" }, { key: "bucket" as const, label: "Bucket" }, { key: null, label: "Gap Flags" }, { key: null, label: "Est. Hours" }].map((col, i) => (
                <th key={i} onClick={() => col.key && toggle(col.key)} style={{ padding: "11px 16px", background: "var(--bg-3)", textAlign: "left", fontFamily: "var(--font-mono)", fontSize: "0.6rem", letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--text-muted)", cursor: col.key ? "pointer" : "default", whiteSpace: "nowrap" }}>
                  {col.label}{col.key && sortBy === col.key && <span style={{ marginLeft: "4px", color: "var(--accent)" }}>{sortDir === "desc" ? "↓" : "↑"}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((asset, i) => (
              <tr key={asset.assetId} style={{ borderBottom: i < sorted.length - 1 ? "1px solid var(--border)" : "none" }}
                onMouseEnter={e => (e.currentTarget.style.background = "var(--bg-3)")}
                onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
                <td style={{ padding: "12px 16px", maxWidth: "220px" }}><div style={{ fontWeight: 600, fontSize: "0.82rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{asset.assetName}</div></td>
                <td style={{ padding: "12px 16px" }}><span style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem", padding: "3px 8px", borderRadius: "3px", background: "var(--bg-3)", border: "1px solid var(--border)", color: "var(--text-muted)", whiteSpace: "nowrap" }}>{asset.assetType}</span></td>
                <td style={{ padding: "12px 16px", minWidth: "140px" }}><ScoreBar score={asset.overallScore} /></td>
                <td style={{ padding: "12px 16px" }}><span style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem", padding: "3px 10px", borderRadius: "3px", background: `${BUCKET_COLOR[asset.bucket]}15`, color: BUCKET_COLOR[asset.bucket], border: `1px solid ${BUCKET_COLOR[asset.bucket]}40`, whiteSpace: "nowrap" }}>{BUCKET_LABEL[asset.bucket]}</span></td>
                <td style={{ padding: "12px 16px" }}><div style={{ display: "flex", gap: "4px" }}>{asset.gapDetails.length === 0 ? <span style={{ color: "var(--text-dim)", fontSize: "0.75rem" }}>—</span> : asset.gapDetails.slice(0, 3).map((g, gi) => <span key={gi} title={g.feature} style={{ fontSize: "12px" }}>{FLAG_ICON[g.flag]}</span>)}{asset.gapDetails.length > 3 && <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.62rem", color: "var(--text-dim)" }}>+{asset.gapDetails.length - 3}</span>}</div></td>
                <td style={{ padding: "12px 16px", fontFamily: "var(--font-mono)", fontSize: "0.72rem", color: "var(--text-muted)", whiteSpace: "nowrap" }}>{asset.estimatedHours.min}–{asset.estimatedHours.max}h</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Journey Migration Plan UI ────────────────────────────────────────────────

function FlowTypeCard({ rec }: { rec: JourneyMigrationPlan["recommendedFlowType"] }) {
  const complexityColor = { simple: "var(--green)", moderate: "var(--accent)", complex: "var(--red)" }[rec.automationCategory];
  return (
    <div style={{ background: "var(--bg-2)", border: "1px solid var(--border)", borderRadius: "8px", padding: "20px 22px", borderLeft: "3px solid var(--accent)" }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "12px", marginBottom: "12px" }}>
        <div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.58rem", color: "var(--text-dim)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: "4px" }}>Recommended MCNext Flow Type</div>
          <div style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--accent)" }}>{rec.type}</div>
        </div>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.62rem", padding: "4px 10px", borderRadius: "4px", background: `${complexityColor}15`, color: complexityColor, border: `1px solid ${complexityColor}40`, whiteSpace: "nowrap", flexShrink: 0 }}>
          {rec.automationCategory}
        </span>
      </div>
      <div style={{ fontSize: "0.8rem", color: "var(--text-muted)", lineHeight: 1.65, marginBottom: "10px" }}>{rec.reason}</div>
      <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem", color: "var(--text-dim)" }}>
        SFMC equivalent: <span style={{ color: "var(--text-muted)" }}>{rec.sfmcEquivalent}</span>
      </div>
    </div>
  );
}

function FlowComponentsTable({ components }: { components: FlowComponent[] }) {
  return (
    <div style={{ overflowX: "auto", borderRadius: "8px", border: "1px solid var(--border)" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ borderBottom: "1px solid var(--border)" }}>
            {["#", "SFMC Element", "MCNext Flow Element", "Type", "Notes", "Supported"].map((h, i) => (
              <th key={i} style={{ padding: "10px 14px", background: "var(--bg-3)", textAlign: "left", fontFamily: "var(--font-mono)", fontSize: "0.58rem", letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--text-muted)", whiteSpace: "nowrap" }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {components.map((c, i) => (
            <tr key={i} style={{ borderBottom: i < components.length - 1 ? "1px solid var(--border)" : "none" }}
              onMouseEnter={e => (e.currentTarget.style.background = "var(--bg-3)")}
              onMouseLeave={e => (e.currentTarget.style.background = "transparent")}>
              <td style={{ padding: "10px 14px", fontFamily: "var(--font-mono)", fontSize: "0.68rem", color: "var(--text-dim)", verticalAlign: "top" }}>{c.order}</td>
              <td style={{ padding: "10px 14px", fontSize: "0.8rem", color: "var(--text-muted)", verticalAlign: "top", maxWidth: "160px" }}>{c.sfmcElement}</td>
              <td style={{ padding: "10px 14px", fontWeight: 600, fontSize: "0.8rem", verticalAlign: "top", maxWidth: "180px" }}>{c.mcNextElement}</td>
              <td style={{ padding: "10px 14px", verticalAlign: "top" }}>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.6rem", padding: "2px 8px", borderRadius: "3px", background: `${ELEMENT_TYPE_COLOR[c.elementType]}15`, color: ELEMENT_TYPE_COLOR[c.elementType], border: `1px solid ${ELEMENT_TYPE_COLOR[c.elementType]}30`, whiteSpace: "nowrap" }}>{c.elementType}</span>
              </td>
              <td style={{ padding: "10px 14px", fontSize: "0.75rem", color: "var(--text-muted)", lineHeight: 1.5, verticalAlign: "top", maxWidth: "240px" }}>{c.notes}</td>
              <td style={{ padding: "10px 14px", textAlign: "center", verticalAlign: "top" }}>
                <span style={{ fontSize: "14px" }}>{c.isSupported ? "✓" : "⚠"}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MigrationStepsList({ steps }: { steps: MigrationStep[] }) {
  const phases = ["prepare", "data", "build", "content", "test", "cutover"] as const;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
      {phases.map(phase => {
        const phaseSteps = steps.filter(s => s.phase === phase);
        if (phaseSteps.length === 0) return null;
        const ph = PHASE_COLORS[phase];
        return (
          <div key={phase}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px" }}>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.6rem", letterSpacing: "0.12em", textTransform: "uppercase", padding: "3px 10px", borderRadius: "3px", background: ph.bg, border: `1px solid ${ph.border}`, color: ph.border.replace("0.3)", "0.9)") }}>{ph.label}</span>
              <div style={{ flex: 1, height: "1px", background: "var(--border)" }} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {phaseSteps.map(step => (
                <div key={step.stepNumber} style={{ display: "flex", gap: "14px", padding: "14px 16px", borderRadius: "6px", background: "var(--bg-2)", border: "1px solid var(--border)" }}>
                  <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem", color: "var(--accent)", fontWeight: 700, minWidth: "24px", paddingTop: "1px" }}>{step.stepNumber}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: "0.84rem", marginBottom: "6px" }}>{step.title}</div>
                    <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", lineHeight: 1.65, whiteSpace: "pre-line" }}>{step.detail}</div>
                    {(step.sfmcPath || step.mcNextPath) && (
                      <div style={{ marginTop: "8px", display: "flex", gap: "12px", flexWrap: "wrap" }}>
                        {step.sfmcPath && <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.6rem", color: "var(--text-dim)", padding: "3px 8px", background: "rgba(0,0,0,0.3)", borderRadius: "3px" }}>SFMC: {step.sfmcPath}</div>}
                        {step.mcNextPath && <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.6rem", color: "var(--blue)", padding: "3px 8px", background: "rgba(59,130,246,0.08)", borderRadius: "3px" }}>MCNext: {step.mcNextPath}</div>}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function DataModelTable({ notes }: { notes: DataModelNote[] }) {
  const actionColor = { create: "var(--green)", map: "var(--accent)", verify: "var(--blue)", rebuild: "var(--red)" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
      {notes.map((note, i) => (
        <div key={i} style={{ padding: "14px 16px", borderRadius: "6px", background: "var(--bg-2)", border: "1px solid var(--border)", display: "flex", gap: "16px", alignItems: "flex-start" }}>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.6rem", padding: "3px 8px", borderRadius: "3px", background: `${actionColor[note.actionRequired]}15`, color: actionColor[note.actionRequired], border: `1px solid ${actionColor[note.actionRequired]}40`, whiteSpace: "nowrap", marginTop: "2px", flexShrink: 0 }}>{note.actionRequired}</span>
          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", gap: "10px", alignItems: "center", marginBottom: "6px", flexWrap: "wrap" }}>
              <span style={{ fontWeight: 600, fontSize: "0.82rem" }}>{note.sfmcElement}</span>
              <span style={{ color: "var(--text-dim)", fontSize: "0.75rem" }}>→</span>
              <span style={{ fontSize: "0.82rem", color: "var(--accent)" }}>{note.mcNextEquivalent}</span>
            </div>
            <div style={{ fontSize: "0.76rem", color: "var(--text-muted)", lineHeight: 1.6 }}>{note.fieldMappingNotes}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function AmpscriptTable({ notes }: { notes: AmpscriptMigrationNote[] }) {
  const complexityColor = { simple: "var(--green)", moderate: "var(--accent)", complex: "var(--red)" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
      {notes.map((note, i) => (
        <div key={i} style={{ padding: "14px 16px", borderRadius: "6px", background: "var(--bg-2)", border: "1px solid var(--border)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px" }}>
            <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem", background: "rgba(0,0,0,0.4)", padding: "3px 8px", borderRadius: "3px", color: "var(--text)", flex: 1 }}>{note.pattern}</code>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.6rem", padding: "2px 8px", borderRadius: "3px", background: `${complexityColor[note.complexity]}15`, color: complexityColor[note.complexity], border: `1px solid ${complexityColor[note.complexity]}40`, whiteSpace: "nowrap" }}>{note.complexity}</span>
          </div>
          <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", lineHeight: 1.6, marginBottom: note.example ? "8px" : 0 }}>{note.mcNextApproach}</div>
          {note.example && <code style={{ fontFamily: "var(--font-mono)", fontSize: "0.68rem", color: "var(--green)", display: "block", background: "rgba(0,0,0,0.3)", padding: "6px 10px", borderRadius: "4px" }}>{note.example}</code>}
        </div>
      ))}
    </div>
  );
}

function JourneyPlanCard({ asset }: { asset: AssetScore }) {
  const [open, setOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<"components" | "steps" | "data" | "ampscript">("components");
  const plan = asset.journeyMigrationPlan!;

  return (
    <div style={{ border: "1px solid var(--border)", borderRadius: "8px", overflow: "hidden" }}>
      {/* Header — always visible */}
      <button
        onClick={() => setOpen(o => !o)}
        style={{ width: "100%", padding: "16px 20px", background: open ? "var(--bg-3)" : "var(--bg-2)", border: "none", borderBottom: open ? "1px solid var(--border)" : "none", cursor: "pointer", display: "flex", alignItems: "center", gap: "16px", textAlign: "left" }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "4px", flexWrap: "wrap" }}>
            <span style={{ fontWeight: 700, fontSize: "0.9rem" }}>{asset.assetName}</span>
            <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.62rem", padding: "2px 8px", borderRadius: "3px", background: `${BUCKET_COLOR[asset.bucket]}15`, color: BUCKET_COLOR[asset.bucket], border: `1px solid ${BUCKET_COLOR[asset.bucket]}40` }}>{BUCKET_LABEL[asset.bucket]}</span>
            {plan.warnings.length > 0 && <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.6rem", padding: "2px 8px", borderRadius: "3px", background: "var(--red-dim)", color: "var(--red)", border: "1px solid rgba(239,68,68,0.3)" }}>⚠ {plan.warnings.length} warning{plan.warnings.length > 1 ? "s" : ""}</span>}
          </div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.68rem", color: "var(--accent)" }}>{plan.recommendedFlowType.type}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "16px", flexShrink: 0 }}>
          <ScoreBar score={asset.overallScore} />
          <span style={{ color: "var(--text-muted)", fontSize: "1rem", transition: "transform 0.2s", transform: open ? "rotate(180deg)" : "none" }}>▾</span>
        </div>
      </button>

      {/* Expanded content */}
      {open && (
        <div style={{ padding: "24px" }}>

          {/* Warnings */}
          {plan.warnings.length > 0 && (
            <div style={{ marginBottom: "20px", display: "flex", flexDirection: "column", gap: "6px" }}>
              {plan.warnings.map((w, i) => (
                <div key={i} style={{ padding: "10px 14px", borderRadius: "6px", background: "var(--red-dim)", border: "1px solid rgba(239,68,68,0.3)", fontSize: "0.78rem", color: "var(--red)", lineHeight: 1.5 }}>⚠ {w}</div>
              ))}
            </div>
          )}

          {/* Flow type card */}
          <div style={{ marginBottom: "20px" }}>
            <FlowTypeCard rec={plan.recommendedFlowType} />
          </div>

          {/* Section tabs */}
          <div style={{ display: "flex", borderBottom: "1px solid var(--border)", marginBottom: "20px", gap: "0" }}>
            {([
              { key: "components", label: "Flow Components" },
              { key: "steps",      label: `Migration Steps (${plan.migrationSteps.length})` },
              { key: "data",       label: "Data Model" },
              ...(plan.ampscriptNotes.length > 0 ? [{ key: "ampscript", label: "AMPscript Guide" }] : []),
            ] as const).map(s => (
              <button key={s.key} onClick={() => setActiveSection(s.key as typeof activeSection)}
                style={{ padding: "8px 18px", background: "transparent", border: "none", borderBottom: `2px solid ${activeSection === s.key ? "var(--accent)" : "transparent"}`, color: activeSection === s.key ? "var(--accent)" : "var(--text-muted)", fontFamily: "var(--font-mono)", fontSize: "0.65rem", letterSpacing: "0.08em", textTransform: "uppercase", cursor: "pointer", marginBottom: "-1px" }}>
                {s.label}
              </button>
            ))}
          </div>

          {activeSection === "components" && <FlowComponentsTable components={plan.flowComponents} />}
          {activeSection === "steps" && <MigrationStepsList steps={plan.migrationSteps} />}
          {activeSection === "data" && <DataModelTable notes={plan.dataModelNotes} />}
          {activeSection === "ampscript" && plan.ampscriptNotes.length > 0 && <AmpscriptTable notes={plan.ampscriptNotes} />}
        </div>
      )}
    </div>
  );
}

function JourneysTab({ assetScores }: { assetScores: AssetScore[] }) {
  const journeys = assetScores.filter(a => a.assetType === "journey" && a.journeyMigrationPlan);
  if (journeys.length === 0) {
    return <div style={{ color: "var(--text-muted)", fontSize: "0.85rem", padding: "40px 0" }}>No journeys were scanned, or Journey Builder returned no results.</div>;
  }
  return (
    <div>
      <div style={{ marginBottom: "20px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
        <div style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
          {journeys.length} journey{journeys.length !== 1 ? "s" : ""} · click a row to expand the full migration plan
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          {(["lift-and-shift", "moderate-refactor", "significant-rebuild"] as const).map(b => {
            const count = journeys.filter(j => j.bucket === b).length;
            return count > 0 ? (
              <span key={b} style={{ fontFamily: "var(--font-mono)", fontSize: "0.62rem", padding: "3px 10px", borderRadius: "4px", background: `${BUCKET_COLOR[b]}15`, color: BUCKET_COLOR[b], border: `1px solid ${BUCKET_COLOR[b]}40` }}>
                {count} {BUCKET_LABEL[b]}
              </span>
            ) : null;
          })}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        {journeys
          .sort((a, b) => b.overallScore - a.overallScore)
          .map(j => <JourneyPlanCard key={j.assetId} asset={j} />)}
      </div>
    </div>
  );
}

// ─── Main Report View ─────────────────────────────────────────────────────────

function ReportView({ scanId }: { scanId: string }) {
  const [report, setReport] = useState<OrgReport | null>(null);
  const [error, setError] = useState<string>("");
  const [exporting, setExporting] = useState(false);
  const [activeTab, setActiveTab] = useState<"overview" | "journeys" | "assets" | "phases">("overview");

  useEffect(() => {
    fetch(`/api/report?scanId=${scanId}`)
      .then(r => r.json())
      .then(data => { if (data.error) setError(data.error); else setReport(data); })
      .catch(() => setError("Failed to load report"));
  }, [scanId]);

  const exportJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `migration-report-${report.scanId.slice(0, 8)}.json`; a.click();
    URL.revokeObjectURL(url);
  };

  const exportHtml = async () => {
    if (!report) return;
    setExporting(true);
    try {
      const res = await fetch("/api/export/pdf", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scanId }) });
      const html = await res.text();
      const blob = new Blob([html], { type: "text/html" });
      window.open(URL.createObjectURL(blob), "_blank");
    } catch { /* ignore */ } finally { setExporting(false); }
  };

  if (error) return <div style={{ padding: "60px", color: "var(--red)", fontFamily: "var(--font-mono)" }}>⚠ {error}</div>;
  if (!report) return <div style={{ padding: "60px", color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>Loading report…</div>;

  const { summary, assetScores, phaseRecommendation, sowParagraph, scannedAt } = report;
  const journeyCount = assetScores.filter(a => a.assetType === "journey").length;

  const TABS = [
    { key: "overview",  label: "Risk Flags" },
    { key: "journeys",  label: `Journeys${journeyCount > 0 ? ` (${journeyCount})` : ""}` },
    { key: "assets",    label: "All Assets" },
    { key: "phases",    label: "Migration Plan" },
  ] as const;

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)" }}>
      <style>{`
        @keyframes fade-in-up { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
        .tab-btn:hover { color: var(--text) !important; }
        .export-btn:hover { background: var(--accent) !important; color: #000 !important; }
      `}</style>

      {/* Sticky header */}
      <header style={{ borderBottom: "1px solid var(--border)", padding: "18px 40px", display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(8,11,20,0.95)", backdropFilter: "blur(12px)", position: "sticky", top: 0, zIndex: 100 }}>
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div style={{ width: "30px", height: "30px", border: "1.5px solid var(--accent)", borderRadius: "5px", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M1 7L7 1L13 7L7 13L1 7Z" stroke="var(--accent)" strokeWidth="1.5"/><circle cx="7" cy="7" r="2" fill="var(--accent)"/></svg>
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: "0.85rem", letterSpacing: "0.1em", textTransform: "uppercase" }}>MCN Assessor</div>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.6rem", color: "var(--text-muted)", marginTop: "1px" }}>{new Date(scannedAt).toLocaleString()} · {summary.totalAssets} assets</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          <button onClick={exportJson} className="export-btn" style={{ padding: "8px 16px", borderRadius: "5px", border: "1px solid var(--border)", background: "transparent", color: "var(--text-muted)", fontFamily: "var(--font-mono)", fontSize: "0.7rem", cursor: "pointer", transition: "all 0.15s" }}>↓ JSON</button>
          <button onClick={exportHtml} disabled={exporting} className="export-btn" style={{ padding: "8px 16px", borderRadius: "5px", border: "1px solid var(--accent)", background: "var(--accent-dim)", color: "var(--accent)", fontFamily: "var(--font-mono)", fontSize: "0.7rem", cursor: "pointer", transition: "all 0.15s" }}>{exporting ? "…" : "↗ Export Report"}</button>
        </div>
      </header>

      <div style={{ maxWidth: "1200px", margin: "0 auto", padding: "48px 40px" }}>

        {/* Title */}
        <div style={{ marginBottom: "48px", animation: "fade-in-up 0.5s ease forwards" }}>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem", color: "var(--accent)", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: "12px", display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ display: "inline-block", width: "24px", height: "1px", background: "var(--accent)" }}/>Step 03 of 03
          </div>
          <h1 style={{ fontSize: "clamp(1.8rem, 3vw, 2.8rem)", fontWeight: 800, letterSpacing: "-0.03em", marginBottom: "12px" }}>Migration Assessment Report</h1>
          <p style={{ fontSize: "0.88rem", color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>Report ID: {report.scanId.slice(0, 8).toUpperCase()}</p>
        </div>

        {/* Summary cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "16px", marginBottom: "48px", animation: "fade-in-up 0.5s ease 0.1s both" }}>
          <SummaryCard label="Overall Score" value={`${summary.overallScore}/5`} sub={summary.overallScore <= 2 ? "Low complexity" : summary.overallScore <= 3 ? "Moderate" : "High complexity"} color={summary.overallScore <= 2 ? "var(--green)" : summary.overallScore <= 3 ? "var(--accent)" : "var(--red)"} />
          <SummaryCard label="Total Assets" value={String(summary.totalAssets)} sub="Scanned & scored" />
          <SummaryCard label="Lift & Shift" value={`${summary.bucketPercentages.liftAndShift}%`} sub={`${summary.bucketBreakdown.liftAndShift} assets`} color="var(--green)" />
          <SummaryCard label="Significant Rebuild" value={`${summary.bucketPercentages.significantRebuild}%`} sub={`${summary.bucketBreakdown.significantRebuild} assets`} color="var(--red)" />
          <SummaryCard label="Est. Total Effort" value={`${summary.totalEstimatedHours.min}h`} sub={`Up to ${summary.totalEstimatedHours.max}h`} color="var(--accent)" />
        </div>

        {/* Distribution bar */}
        <div style={{ marginBottom: "48px", animation: "fade-in-up 0.5s ease 0.15s both" }}>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.6rem", color: "var(--text-muted)", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: "10px" }}>Complexity Distribution</div>
          <div style={{ display: "flex", height: "28px", borderRadius: "4px", overflow: "hidden", border: "1px solid var(--border)" }}>
            {(["liftAndShift", "moderateRefactor", "significantRebuild"] as const).map((key, i) => {
              const pct = summary.bucketPercentages[key];
              const colors = ["var(--green)", "var(--accent)", "var(--red)"];
              const textColors = ["#000", "#000", "#fff"];
              return pct > 0 ? (
                <div key={key} style={{ width: `${pct}%`, background: colors[i], display: "flex", alignItems: "center", justifyContent: "center" }}>
                  {pct > 10 && <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.6rem", color: textColors[i], fontWeight: 700 }}>{pct}%</span>}
                </div>
              ) : null;
            })}
          </div>
          <div style={{ display: "flex", gap: "20px", marginTop: "8px" }}>
            {[{ label: "Lift & Shift", color: "var(--green)" }, { label: "Moderate Refactor", color: "var(--accent)" }, { label: "Significant Rebuild", color: "var(--red)" }].map(l => (
              <div key={l.label} style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <div style={{ width: "8px", height: "8px", borderRadius: "50%", background: l.color }} />
                <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem", color: "var(--text-muted)" }}>{l.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Tabs */}
        <div style={{ borderBottom: "1px solid var(--border)", marginBottom: "32px", display: "flex" }}>
          {TABS.map(tab => (
            <button key={tab.key} onClick={() => setActiveTab(tab.key)} className="tab-btn"
              style={{ padding: "10px 24px", background: "transparent", border: "none", borderBottom: `2px solid ${activeTab === tab.key ? "var(--accent)" : "transparent"}`, color: activeTab === tab.key ? "var(--accent)" : "var(--text-muted)", fontFamily: "var(--font-mono)", fontSize: "0.7rem", letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer", transition: "all 0.2s", marginBottom: "-1px" }}>
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        {activeTab === "overview" && (
          <div style={{ animation: "fade-in-up 0.4s ease forwards" }}>
            <SectionTitle number="01" title="Top Risk Flags" />
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "48px" }}>
              {summary.topRiskFlags.length === 0
                ? <div style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>No significant risk flags detected.</div>
                : summary.topRiskFlags.map((gap, i) => <RiskFlag key={i} gap={gap} />)}
            </div>
            <SectionTitle number="02" title="SOW Scope Paragraph" />
            <div style={{ padding: "24px 28px", borderRadius: "8px", background: "var(--bg-2)", border: "1px solid var(--border)", borderLeft: "3px solid var(--accent)", fontSize: "0.88rem", lineHeight: 1.8, color: "var(--text)", fontStyle: "italic", marginBottom: "16px" }}>{sowParagraph}</div>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button onClick={() => navigator.clipboard.writeText(sowParagraph)} style={{ padding: "8px 16px", borderRadius: "4px", border: "1px solid var(--border)", background: "transparent", color: "var(--text-muted)", fontFamily: "var(--font-mono)", fontSize: "0.65rem", cursor: "pointer" }}>Copy to clipboard</button>
            </div>
          </div>
        )}

        {activeTab === "journeys" && (
          <div style={{ animation: "fade-in-up 0.4s ease forwards" }}>
            <SectionTitle number="03" title="Journey Migration Plans" />
            <JourneysTab assetScores={assetScores} />
          </div>
        )}

        {activeTab === "assets" && (
          <div style={{ animation: "fade-in-up 0.4s ease forwards" }}>
            <SectionTitle number="04" title="Asset-by-Asset Breakdown" />
            {assetScores.length === 0 ? <div style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>No assets found.</div> : <AssetTable assets={assetScores} />}
          </div>
        )}

        {activeTab === "phases" && (
          <div style={{ animation: "fade-in-up 0.4s ease forwards" }}>
            <SectionTitle number="05" title="Recommended Migration Phases" />
            <div style={{ marginBottom: "16px", fontSize: "0.82rem", color: "var(--text-muted)" }}>Estimated total duration: <strong style={{ color: "var(--text)" }}>{phaseRecommendation.totalDuration}</strong></div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "16px" }}>
              {phaseRecommendation.phases.map(phase => <PhaseCard key={phase.number} phase={phase} />)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ReportPageInner() {
  const searchParams = useSearchParams();
  const scanId = searchParams.get("scanId");
  if (!scanId) return <div style={{ padding: "40px", color: "var(--red)", fontFamily: "var(--font-mono)" }}>Missing scan ID</div>;
  return <ReportView scanId={scanId} />;
}

export default function ReportPage() {
  return (
    <Suspense fallback={<div style={{ padding: "40px", color: "var(--text-muted)" }}>Loading…</div>}>
      <ReportPageInner />
    </Suspense>
  );
}
