"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CollectorKey } from "@/lib/types";

// ─── Endpoint Parser ──────────────────────────────────────────────────────────

function parseEndpoint(input: string): { authBaseUri: string; restBaseUri: string } | null {
  const trimmed = input.trim().replace(/\/+$/, "");
  if (!trimmed) return null;

  let subdomain = "";

  if (trimmed.includes("marketingcloudapis.com")) {
    const match = trimmed.match(/([a-z0-9]+)\.(auth|rest|soap)\.marketingcloudapis\.com/i);
    if (match) subdomain = match[1];
  } else if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    const match = trimmed.match(/https?:\/\/([a-z0-9]+)\./i);
    if (match) subdomain = match[1];
  } else if (/^[a-z0-9]+$/i.test(trimmed)) {
    subdomain = trimmed;
  }

  if (!subdomain) return null;
  return {
    authBaseUri: `https://${subdomain}.auth.marketingcloudapis.com`,
    restBaseUri: `https://${subdomain}.rest.marketingcloudapis.com`,
  };
}

// ─── Collector config ─────────────────────────────────────────────────────────

const COLLECTORS: { key: CollectorKey; label: string; desc: string; icon: string }[] = [
  { key: "journeys",           label: "Journeys",             desc: "Journey Builder",       icon: "⟳" },
  { key: "automations",        label: "Automations",          desc: "Automation Studio",     icon: "⚡" },
  { key: "dataExtensions",     label: "Data Extensions",      desc: "SOAP · field & schema", icon: "⊞" },
  { key: "content",            label: "Content Assets",       desc: "Emails & pages",        icon: "◈" },
  { key: "triggeredSends",     label: "Triggered Sends",      desc: "SOAP · TSD records",    icon: "→" },
  { key: "suppressionLists",   label: "Suppression Lists",    desc: "SOAP · global suppr.",  icon: "⊖" },
  { key: "sendClassifications",label: "Send Classifications", desc: "SOAP · SC records",     icon: "≡" },
];

// ─── Component ────────────────────────────────────────────────────────────────

export default function ConnectPage() {
  const router = useRouter();
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [endpointInput, setEndpointInput] = useState("");
  const [selected, setSelected] = useState<Set<CollectorKey>>(
    new Set(COLLECTORS.map(c => c.key))
  );

  const [status, setStatus] = useState<"idle" | "connecting" | "scanning" | "error">("idle");
  const [error, setError] = useState<string>("");
  const [orgName, setOrgName] = useState<string>("");

  const parsed = parseEndpoint(endpointInput);
  const isLoading = status === "connecting" || status === "scanning";

  const toggleCollector = (key: CollectorKey) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(key)) { next.delete(key); } else { next.add(key); }
      return next;
    });
  };

  const toggleAll = () => {
    setSelected(prev =>
      prev.size === COLLECTORS.length ? new Set() : new Set(COLLECTORS.map(c => c.key))
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");

    if (!parsed) {
      setError("Could not parse the endpoint — paste a full URL or just your subdomain");
      return;
    }
    if (selected.size === 0) {
      setError("Select at least one asset type to scan");
      return;
    }

    setStatus("connecting");
    const payload = {
      clientId,
      clientSecret,
      authBaseUri: parsed.authBaseUri,
      restBaseUri: parsed.restBaseUri,
      selectedCollectors: [...selected],
    };

    try {
      const connRes = await fetch("/api/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const connData = await connRes.json();
      if (!connRes.ok) {
        setError(connData.error ?? "Connection failed");
        setStatus("error");
        return;
      }
      setOrgName(connData.orgName ?? "");
    } catch {
      setError("Network error during connection test");
      setStatus("error");
      return;
    }

    setStatus("scanning");
    try {
      const scanRes = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const scanData = await scanRes.json();
      if (!scanRes.ok) {
        setError(scanData.error ?? "Failed to start scan");
        setStatus("error");
        return;
      }
      router.push(`/scan?scanId=${scanData.scanId}`);
    } catch {
      setError("Network error starting scan");
      setStatus("error");
    }
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "var(--bg)" }}>
      <style>{`
        @keyframes spin-slow { to { transform: rotate(360deg); } }
        @keyframes fade-in-up { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes glow-pulse { 0%,100% { box-shadow: 0 0 6px var(--accent); } 50% { box-shadow: 0 0 24px var(--accent), 0 0 48px rgba(245,158,11,0.2); } }
        @keyframes grid-drift { 0%,100% { transform: translate(0,0); } 50% { transform: translate(-10px,-10px); } }
        @keyframes resolved-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }
        .field-input:focus { border-color: var(--accent) !important; outline: none; }
        .submit-btn:hover:not(:disabled) { background: #fbbf24 !important; transform: translateY(-1px); }
        .collector-chip { transition: all 0.15s; }
        .collector-chip:hover { border-color: var(--accent) !important; }
      `}</style>

      {/* Background */}
      <div style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 0, backgroundImage: `linear-gradient(var(--border) 1px, transparent 1px), linear-gradient(90deg, var(--border) 1px, transparent 1px)`, backgroundSize: "48px 48px", opacity: 0.4, animation: "grid-drift 20s ease infinite" }} />
      <div style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 0, background: "radial-gradient(ellipse 60% 60% at 50% 40%, rgba(245,158,11,0.06) 0%, transparent 70%)" }} />

      {/* Header */}
      <header style={{ position: "relative", zIndex: 10, borderBottom: "1px solid var(--border)", padding: "18px 40px", display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(8,11,20,0.8)", backdropFilter: "blur(12px)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <div style={{ width: "30px", height: "30px", border: "1.5px solid var(--accent)", borderRadius: "5px", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M1 7L7 1L13 7L7 13L1 7Z" stroke="var(--accent)" strokeWidth="1.5"/>
              <circle cx="7" cy="7" r="2" fill="var(--accent)"/>
            </svg>
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: "0.85rem", letterSpacing: "0.1em", textTransform: "uppercase" }}>MCN Assessor</div>
            <div style={{ fontSize: "0.62rem", color: "var(--text-muted)", fontFamily: "var(--font-mono)", marginTop: "1px" }}>v1.0 · SFMC → Marketing Cloud Next</div>
          </div>
        </div>
        <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.62rem", color: "var(--text-dim)", letterSpacing: "0.08em" }}>SECURE · LOCAL · CONSULTANT-GRADE</div>
      </header>

      {/* Main */}
      <main style={{ flex: 1, display: "flex", position: "relative", zIndex: 10 }}>

        {/* Left panel */}
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "flex-end", padding: "60px 60px 60px 40px", borderRight: "1px solid var(--border)" }}>
          <div style={{ maxWidth: "440px", animation: "fade-in-up 0.6s ease forwards" }}>
            <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem", color: "var(--accent)", letterSpacing: "0.2em", textTransform: "uppercase", marginBottom: "20px", display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ display: "inline-block", width: "24px", height: "1px", background: "var(--accent)" }}/>
              Step 01 of 03
            </div>
            <h1 style={{ fontSize: "clamp(2rem, 4vw, 3rem)", fontWeight: 800, lineHeight: 1.05, letterSpacing: "-0.03em", marginBottom: "20px" }}>
              Connect your<br /><span style={{ color: "var(--accent)" }}>SFMC org</span>
            </h1>
            <p style={{ color: "var(--text-muted)", fontSize: "0.88rem", lineHeight: 1.7, marginBottom: "36px" }}>
              Enter your Connected App credentials and choose which asset types to inventory.
              Only selected collectors will run — skip anything irrelevant to your engagement.
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {[
                ["Journeys & Automations", "Entry sources, activity types, SQL presence"],
                ["Data Extensions", "Field counts, row volumes, sendable flags"],
                ["Content & AMPscript", "Complexity scoring, SSJS detection"],
                ["Gap Analysis", "MCNext feature parity flags per asset"],
              ].map(([title, desc]) => (
                <div key={title} style={{ display: "flex", gap: "12px" }}>
                  <div style={{ width: "6px", height: "6px", borderRadius: "50%", background: "var(--accent)", marginTop: "7px", flexShrink: 0 }} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: "0.85rem", marginBottom: "2px" }}>{title}</div>
                    <div style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>{desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right panel */}
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "flex-start", padding: "40px 40px 40px 60px", overflowY: "auto" }}>
          <div style={{ width: "100%", maxWidth: "420px", animation: "fade-in-up 0.6s ease 0.1s both" }}>

            <form onSubmit={handleSubmit}>

              {/* ── Credentials ── */}
              <div style={{ marginBottom: "6px", fontFamily: "var(--font-mono)", fontSize: "0.6rem", color: "var(--text-dim)", letterSpacing: "0.12em", textTransform: "uppercase" }}>
                Credentials
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginBottom: "24px" }}>

                <div>
                  <label style={{ display: "block", fontFamily: "var(--font-mono)", fontSize: "0.6rem", letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--text-muted)", marginBottom: "6px" }}>Client ID</label>
                  <input className="field-input" type="text" placeholder="xxxxxxxxxxxxxxxxxx" value={clientId} onChange={e => setClientId(e.target.value)} required disabled={isLoading}
                    style={{ width: "100%", background: "var(--bg-3)", border: "1px solid var(--border)", borderRadius: "6px", padding: "10px 14px", color: "var(--text)", fontFamily: "var(--font-mono)", fontSize: "0.78rem", transition: "border-color 0.2s", opacity: isLoading ? 0.6 : 1 }} />
                </div>

                <div>
                  <label style={{ display: "block", fontFamily: "var(--font-mono)", fontSize: "0.6rem", letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--text-muted)", marginBottom: "6px" }}>Client Secret</label>
                  <input className="field-input" type="password" placeholder="••••••••••••••••••••" value={clientSecret} onChange={e => setClientSecret(e.target.value)} required disabled={isLoading}
                    style={{ width: "100%", background: "var(--bg-3)", border: "1px solid var(--border)", borderRadius: "6px", padding: "10px 14px", color: "var(--text)", fontFamily: "var(--font-mono)", fontSize: "0.78rem", transition: "border-color 0.2s", opacity: isLoading ? 0.6 : 1 }} />
                </div>

                <div>
                  <label style={{ display: "block", fontFamily: "var(--font-mono)", fontSize: "0.6rem", letterSpacing: "0.15em", textTransform: "uppercase", color: "var(--text-muted)", marginBottom: "6px" }}>SFMC Endpoint</label>
                  <input className="field-input" type="text" placeholder="subdomain  or  full auth URL" value={endpointInput} onChange={e => setEndpointInput(e.target.value)} required disabled={isLoading}
                    style={{ width: "100%", background: "var(--bg-3)", border: `1px solid ${endpointInput && !parsed ? "rgba(239,68,68,0.5)" : "var(--border)"}`, borderRadius: parsed ? "6px 6px 0 0" : "6px", padding: "10px 14px", color: "var(--text)", fontFamily: "var(--font-mono)", fontSize: "0.78rem", transition: "border-color 0.2s", opacity: isLoading ? 0.6 : 1 }} />

                  {parsed && (
                    <div style={{ background: "var(--bg-2)", border: "1px solid var(--border)", borderTop: "none", borderRadius: "0 0 6px 6px", padding: "8px 14px", animation: "resolved-in 0.2s ease forwards" }}>
                      <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.55rem", color: "var(--text-dim)", letterSpacing: "0.1em", marginBottom: "4px" }}>RESOLVED</div>
                      {[{ label: "Auth", value: parsed.authBaseUri }, { label: "REST", value: parsed.restBaseUri }].map(r => (
                        <div key={r.label} style={{ display: "flex", gap: "8px", marginBottom: "2px" }}>
                          <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.58rem", color: "var(--accent)", minWidth: "28px" }}>{r.label}</span>
                          <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem", color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.value}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {endpointInput && !parsed && (
                    <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.65rem", color: "var(--red)", marginTop: "5px" }}>⚠ Could not parse — try the full URL or bare subdomain</div>
                  )}
                </div>
              </div>

              {/* ── Scan Scope ── */}
              <div style={{ marginBottom: "10px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.6rem", color: "var(--text-dim)", letterSpacing: "0.12em", textTransform: "uppercase" }}>
                  Scan Scope <span style={{ color: "var(--text-muted)" }}>({selected.size}/{COLLECTORS.length})</span>
                </div>
                <button type="button" onClick={toggleAll} disabled={isLoading}
                  style={{ fontFamily: "var(--font-mono)", fontSize: "0.6rem", color: "var(--accent)", background: "none", border: "none", cursor: "pointer", letterSpacing: "0.08em", padding: "2px 0" }}>
                  {selected.size === COLLECTORS.length ? "Deselect all" : "Select all"}
                </button>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px", marginBottom: "20px" }}>
                {COLLECTORS.map(c => {
                  const on = selected.has(c.key);
                  return (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => !isLoading && toggleCollector(c.key)}
                      disabled={isLoading}
                      className="collector-chip"
                      style={{
                        padding: "9px 10px",
                        borderRadius: "6px",
                        border: `1px solid ${on ? "var(--accent)" : "var(--border)"}`,
                        background: on ? "var(--accent-dim)" : "var(--bg-3)",
                        cursor: isLoading ? "not-allowed" : "pointer",
                        textAlign: "left",
                        opacity: isLoading ? 0.5 : 1,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "2px" }}>
                        <span style={{ fontSize: "11px", color: on ? "var(--accent)" : "var(--text-dim)" }}>{c.icon}</span>
                        <span style={{ fontWeight: 600, fontSize: "0.75rem", color: on ? "var(--accent)" : "var(--text-muted)" }}>{c.label}</span>
                      </div>
                      <div style={{ fontFamily: "var(--font-mono)", fontSize: "0.58rem", color: "var(--text-dim)", paddingLeft: "17px" }}>{c.desc}</div>
                    </button>
                  );
                })}
              </div>

              {/* Error */}
              {error && (
                <div style={{ background: "var(--red-dim)", border: "1px solid rgba(239,68,68,0.4)", borderRadius: "6px", padding: "10px 14px", marginBottom: "14px", fontFamily: "var(--font-mono)", fontSize: "0.75rem", color: "var(--red)" }}>
                  ⚠ {error}
                </div>
              )}

              {isLoading && orgName && (
                <div style={{ background: "var(--green-dim)", border: "1px solid rgba(16,185,129,0.4)", borderRadius: "6px", padding: "9px 14px", marginBottom: "14px", fontFamily: "var(--font-mono)", fontSize: "0.75rem", color: "var(--green)" }}>
                  ✓ Connected: {orgName} — launching scan…
                </div>
              )}

              {/* Submit */}
              <button type="submit" disabled={isLoading || (!!endpointInput && !parsed) || selected.size === 0} className="submit-btn"
                style={{ width: "100%", padding: "13px", background: isLoading ? "transparent" : "var(--accent)", border: "2px solid var(--accent)", borderRadius: "6px", color: isLoading ? "var(--accent)" : "#000", fontFamily: "var(--font-syne, sans-serif)", fontWeight: 700, fontSize: "0.85rem", letterSpacing: "0.08em", textTransform: "uppercase", cursor: (isLoading || selected.size === 0) ? "not-allowed" : "pointer", transition: "all 0.2s", display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", animation: isLoading ? "glow-pulse 2s ease infinite" : "none", opacity: selected.size === 0 ? 0.4 : 1 }}>
                {isLoading && <span style={{ width: "14px", height: "14px", border: "2px solid var(--accent)", borderTopColor: "transparent", borderRadius: "50%", display: "inline-block", animation: "spin-slow 0.8s linear infinite" }} />}
                {status === "idle" && `Connect & Scan ${selected.size} type${selected.size !== 1 ? "s" : ""}`}
                {status === "connecting" && "Validating credentials…"}
                {status === "scanning" && "Launching scan…"}
                {status === "error" && "Retry Connection"}
              </button>
            </form>

            <div style={{ marginTop: "16px", padding: "12px 14px", borderRadius: "6px", background: "var(--bg-2)", border: "1px solid var(--border)", fontFamily: "var(--font-mono)", fontSize: "0.62rem", color: "var(--text-muted)", lineHeight: 1.6 }}>
              🔒 Server-side only · Never stored · Cleared after scan
            </div>

          </div>
        </div>
      </main>
    </div>
  );
}
