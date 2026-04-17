"use client";

import { useEffect, useState, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ScanState, CollectorProgress } from "@/lib/types";

const COLLECTORS = [
  { key: "journeys",            label: "Journey Builder",      icon: "⟳" },
  { key: "automations",         label: "Automation Studio",    icon: "⚡" },
  { key: "dataExtensions",      label: "Data Extensions",      icon: "⊞" },
  { key: "content",             label: "Content Assets",       icon: "◈" },
  { key: "triggeredSends",      label: "Triggered Sends",      icon: "→" },
  { key: "suppressionLists",    label: "Suppression Lists",    icon: "⊖" },
  { key: "sendClassifications", label: "Send Classifications", icon: "≡" },
] as const;

type CKey = typeof COLLECTORS[number]["key"];

function CollectorRow({ collector, p, index }: {
  collector: typeof COLLECTORS[number];
  p: CollectorProgress;
  index: number;
}) {
  const isSkipped = p.status === "skipped";
  const hasFetchProgress = p.status === "running" && p.total && p.total > 0;
  const fetchPct = hasFetchProgress ? Math.round(((p.fetched ?? 0) / p.total!) * 100) : 0;

  const statusColor = {
    pending: "var(--text-dim)",
    running: "var(--accent)",
    complete: "var(--green)",
    error: "var(--red)",
    skipped: "var(--text-dim)",
  }[p.status];

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        padding: "12px 18px",
        borderRadius: "6px",
        background: p.status === "running" ? "rgba(245,158,11,0.04)"
          : p.status === "error" ? "rgba(239,68,68,0.04)"
          : "var(--bg-2)",
        border: `1px solid ${p.status === "running" ? "rgba(245,158,11,0.2)"
          : p.status === "error" ? "rgba(239,68,68,0.2)"
          : "var(--border)"}`,
        transition: "all 0.3s",
        opacity: isSkipped ? 0.35 : 1,
        animationDelay: `${index * 50}ms`,
        animation: "slide-in 0.35s ease both",
      }}
    >
      {/* Main row */}
      <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
        {/* Status icon */}
        <div style={{ width: "20px", display: "flex", justifyContent: "center", flexShrink: 0 }}>
          {p.status === "running" ? (
            <span style={{ width: "13px", height: "13px", border: "2px solid var(--accent)", borderTopColor: "transparent", borderRadius: "50%", display: "inline-block", animation: "spin-slow 0.8s linear infinite" }} />
          ) : p.status === "complete" ? (
            <span style={{ color: "var(--green)", fontSize: "13px" }}>✓</span>
          ) : p.status === "error" ? (
            <span style={{ color: "var(--red)", fontSize: "13px" }}>✗</span>
          ) : p.status === "skipped" ? (
            <span style={{ color: "var(--text-dim)", fontSize: "11px" }}>—</span>
          ) : (
            <span style={{ width: "5px", height: "5px", borderRadius: "50%", background: "var(--text-dim)", display: "inline-block" }} />
          )}
        </div>

        {/* Collector icon */}
        <span style={{ fontSize: "13px", color: statusColor, flexShrink: 0 }}>{collector.icon}</span>

        {/* Label */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: "0.83rem", fontWeight: 600, color: (p.status === "pending" || isSkipped) ? "var(--text-dim)" : "var(--text)" }}>
            {collector.label}
            {isSkipped && <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.58rem", marginLeft: "8px", color: "var(--text-dim)" }}>SKIPPED</span>}
          </div>
          {p.message && (
            <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.68rem", color: "var(--red)", marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {p.message}
            </div>
          )}
        </div>

        {/* Count / progress */}
        <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.72rem", color: statusColor, fontWeight: 700, whiteSpace: "nowrap", flexShrink: 0 }}>
          {isSkipped ? "" :
           p.status === "pending" ? "—" :
           p.status === "running" && hasFetchProgress ? `${p.fetched ?? 0} / ${p.total}` :
           p.status === "running" ? "…" :
           `${p.count} found`}
        </div>
      </div>

      {/* Fetch progress bar (content assets only) */}
      {hasFetchProgress && (
        <div style={{ marginTop: "8px", marginLeft: "34px" }}>
          <div style={{ height: "2px", background: "var(--border)", borderRadius: "1px", overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${fetchPct}%`, background: "var(--accent)", transition: "width 0.4s ease", boxShadow: "0 0 6px var(--accent)" }} />
          </div>
          <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.58rem", color: "var(--text-dim)", marginTop: "3px" }}>
            {fetchPct}% fetched
          </div>
        </div>
      )}
    </div>
  );
}

function ScanProgress({ scanId }: { scanId: string }) {
  const router = useRouter();
  const [state, setState] = useState<ScanState | null>(null);
  const [elapsed, setElapsed] = useState(0);

  const poll = useCallback(async () => {
    try {
      const res = await fetch(`/api/scan/status?scanId=${scanId}`);
      if (res.ok) {
        const data: ScanState = await res.json();
        setState(data);
        if (data.status === "complete") {
          setTimeout(() => router.push(`/report?scanId=${scanId}`), 800);
        }
      }
    } catch { /* ignore */ }
  }, [scanId, router]);

  useEffect(() => {
    poll();
    const interval = setInterval(poll, 1200);
    return () => clearInterval(interval);
  }, [poll]);

  useEffect(() => {
    const timer = setInterval(() => setElapsed(e => e + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const progress = state?.progress;
  const selected = state?.selectedCollectors ?? COLLECTORS.map(c => c.key);

  const activeCollectors = COLLECTORS.filter(c => selected.includes(c.key as CKey));

  const completedCount = progress
    ? activeCollectors.filter(c => {
        const p = progress[c.key as CKey] as CollectorProgress;
        return p.status === "complete" || p.status === "error";
      }).length
    : 0;

  const totalActive = activeCollectors.length;
  const pct = totalActive > 0 ? Math.round((completedCount / totalActive) * 100) : 0;
  const totalFound = progress
    ? COLLECTORS.reduce((sum, c) => sum + ((progress[c.key as CKey] as CollectorProgress).count ?? 0), 0)
    : 0;

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "var(--bg)" }}>
      <style>{`
        @keyframes fade-in-up { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes spin-slow { to { transform: rotate(360deg); } }
        @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.3; } }
        @keyframes slide-in { from { opacity: 0; transform: translateX(-10px); } to { opacity: 1; transform: translateX(0); } }
      `}</style>

      {/* Header */}
      <header style={{ borderBottom: "1px solid var(--border)", padding: "18px 40px", display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(8,11,20,0.8)", backdropFilter: "blur(12px)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div style={{ width: "30px", height: "30px", border: "1.5px solid var(--accent)", borderRadius: "5px", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M1 7L7 1L13 7L7 13L1 7Z" stroke="var(--accent)" strokeWidth="1.5"/>
              <circle cx="7" cy="7" r="2" fill="var(--accent)"/>
            </svg>
          </div>
          <div style={{ fontWeight: 700, fontSize: "0.85rem", letterSpacing: "0.1em", textTransform: "uppercase" }}>MCN Assessor</div>
        </div>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem", color: "var(--text-muted)" }}>
          {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")} elapsed
        </div>
      </header>

      <main style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: "60px 24px" }}>
        <div style={{ width: "100%", maxWidth: "580px" }}>

          {/* Heading */}
          <div style={{ marginBottom: "32px", animation: "fade-in-up 0.5s ease forwards" }}>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem", color: "var(--accent)", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: "12px", display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ display: "inline-block", width: "24px", height: "1px", background: "var(--accent)" }}/>
              Step 02 of 03
            </div>
            <h1 style={{ fontSize: "2rem", fontWeight: 800, letterSpacing: "-0.03em", marginBottom: "6px" }}>
              {state?.status === "complete"
                ? <><span style={{ color: "var(--green)" }}>✓</span> Scan complete</>
                : state?.status === "error"
                ? <><span style={{ color: "var(--red)" }}>✗</span> Scan error</>
                : <>Scanning<span style={{ animation: "pulse 1s infinite" }}>…</span></>
              }
            </h1>
            <p style={{ color: "var(--text-muted)", fontSize: "0.82rem" }}>
              {totalFound} asset{totalFound !== 1 ? "s" : ""} discovered
              {totalActive > 0 && ` · ${completedCount} of ${totalActive} collector${totalActive !== 1 ? "s" : ""} done`}
            </p>
          </div>

          {/* Overall progress bar */}
          <div style={{ height: "3px", background: "var(--border)", borderRadius: "2px", marginBottom: "24px", overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${pct}%`, background: "linear-gradient(90deg, var(--accent), #fbbf24)", transition: "width 0.5s ease", boxShadow: "0 0 10px var(--accent)" }} />
          </div>

          {/* Collector rows */}
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            {COLLECTORS.map((collector, i) => {
              const p = (progress?.[collector.key as CKey] ?? { status: "pending", count: 0 }) as CollectorProgress;
              return <CollectorRow key={collector.key} collector={collector} p={p} index={i} />;
            })}
          </div>

          {/* Complete */}
          {state?.status === "complete" && (
            <div style={{ marginTop: "20px", padding: "16px 18px", borderRadius: "8px", background: "var(--green-dim)", border: "1px solid rgba(16,185,129,0.3)", display: "flex", alignItems: "center", justifyContent: "space-between", animation: "fade-in-up 0.4s ease forwards" }}>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.78rem", color: "var(--green)" }}>✓ All done · Building report…</div>
              <span style={{ width: "14px", height: "14px", border: "2px solid var(--green)", borderTopColor: "transparent", borderRadius: "50%", display: "inline-block", animation: "spin-slow 0.8s linear infinite" }} />
            </div>
          )}

          {state?.status === "error" && (
            <div style={{ marginTop: "20px", padding: "16px 18px", borderRadius: "8px", background: "var(--red-dim)", border: "1px solid rgba(239,68,68,0.3)" }}>
              <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.78rem", color: "var(--red)" }}>⚠ {state.error}</div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function ScanPageInner() {
  const searchParams = useSearchParams();
  const scanId = searchParams.get("scanId");
  if (!scanId) return <div style={{ padding: "40px", color: "var(--red)", fontFamily: "var(--font-mono)" }}>Missing scan ID</div>;
  return <ScanProgress scanId={scanId} />;
}

export default function ScanPage() {
  return (
    <Suspense fallback={<div style={{ padding: "40px", color: "var(--text-muted)" }}>Loading…</div>}>
      <ScanPageInner />
    </Suspense>
  );
}
