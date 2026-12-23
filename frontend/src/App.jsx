import { useEffect, useMemo, useRef, useState } from "react";
import { API_CONFIG } from "./config";
import {
  COMPANIES,
  DEMO_SCRIPT_STEPS,
  INITIAL_MOCK_BLACKLIST,
  INITIAL_MOCK_EVENTS,
  SIMULATED_POOL,
  WEEKLY_DAYS,
} from "./mockData";

function normalizeEvent(raw, fallbackCompanyId = "oakridge-school") {
  const cmd = raw.command || "";
  const tactic =
    raw.tactic ||
    (/wget|curl|sh\b|dropper|payload/i.test(cmd)
      ? "Execution"
      : /credit|passwd|shadow|select/i.test(cmd)
      ? "Collection"
      : "Reconnaissance");
  return {
    company_id: raw.company_id || fallbackCompanyId,
    ip: raw.ip || raw.attacker_ip || "0.0.0.0",
    country: raw.country || raw.source_country || "Unknown",
    day: raw.day || WEEKLY_DAYS[new Date(raw.timestamp || Date.now()).getDay()],
    command: cmd,
    timestamp: raw.timestamp || new Date().toISOString(),
    risk: (raw.risk || raw.risk_level || "LOW").toUpperCase(),
    explanation: raw.explanation || raw.ai_explanation || "Interaction captured inside decoy layer.",
    hardening_tip: raw.hardening_tip || "Review IAM scope and enforce egress filtering.",
    source: raw.source || "local",
    target_asset: raw.target_asset || "decoy_shell",
    tactic,
  };
}

export default function App() {
  const [selectedCompanyId, setSelectedCompanyId] = useState(COMPANIES[0].id);
  const [activeCompany, setActiveCompany] = useState(null);
  const [apiToken, setApiToken] = useState(() => sessionStorage.getItem("soc_api_token") || "");
  const [nav, setNav] = useState("overview");
  const [events, setEvents] = useState(INITIAL_MOCK_EVENTS);
  const [blacklist, setBlacklist] = useState(INITIAL_MOCK_BLACKLIST);
  const [selectedEventIdx, setSelectedEventIdx] = useState(null);
  const [search, setSearch] = useState("");
  const [riskFilter, setRiskFilter] = useState("ALL");
  const [apiStatus, setApiStatus] = useState("MOCK");
  const [toast, setToast] = useState("");
  const [simRunning, setSimRunning] = useState(false);
  const simCursorRef = useRef(0);
  const timersRef = useRef([]);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3200);
  };

  const getAuthHeaders = (tokenOverride) => {
    const token = tokenOverride !== undefined ? tokenOverride : apiToken;
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const syncStatus = async (tokenOverride) => {
    try {
      const res = await fetch(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.status}`, {
        headers: getAuthHeaders(tokenOverride),
      });
      if (!res.ok) {
        setApiStatus(res.status === 401 || res.status === 403 ? "AUTH" : "MOCK");
        return false;
      }
      const data = await res.json();

      if (Array.isArray(data.events)) {
        const backendEvents = data.events.map((e) => normalizeEvent(e));
        setEvents((prev) => {
          const localSims = prev.filter((e) => e.source === "sim");
          const existingKeys = new Set(
            backendEvents.map((e) => `${e.timestamp}-${e.ip}-${e.command}`)
          );
          const uniqueSims = localSims.filter(
            (e) => !existingKeys.has(`${e.timestamp}-${e.ip}-${e.command}`)
          );
          return [...backendEvents, ...uniqueSims];
        });
      }

      if (Array.isArray(data.blacklist)) {
        const normalized = data.blacklist.map((b) =>
          typeof b === "string"
            ? { ip: b, blocked_at: new Date().toISOString(), reason: "Blocked", blocked_by: "manual" }
            : b
        );
        setBlacklist((prev) => {
          const merged = new Map(prev.map((b) => [b.ip, b]));
          for (const item of normalized) merged.set(item.ip, item);
          return Array.from(merged.values());
        });
      }

      setApiStatus("LIVE");
      return true;
    } catch {
      setApiStatus("MOCK");
      return false;
    }
  };

  // Polling-only sync (WebSocket removed)
  useEffect(() => {
    let mounted = true;
    syncStatus();
    const pollTimer = setInterval(() => {
      if (mounted) syncStatus();
    }, 3000);
    return () => {
      mounted = false;
      clearInterval(pollTimer);
      timersRef.current.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiToken]);

  const blacklistMap = useMemo(() => new Map(blacklist.map((b) => [b.ip, b])), [blacklist]);
  const companyEvents = useMemo(() => {
    if (!activeCompany) return [];
    const q = search.trim().toLowerCase();
    return events.filter(
      (e) =>
        (e.company_id || "bank-demo") === activeCompany.id &&
        (riskFilter === "ALL" || e.risk === riskFilter) &&
        (!q || [e.ip, e.command, e.country, e.tactic].some((v) => v.toLowerCase().includes(q)))
    );
  }, [events, activeCompany, search, riskFilter]);

  const inspectedEvent =
    (selectedEventIdx !== null && companyEvents[selectedEventIdx]) ||
    companyEvents[companyEvents.length - 1] ||
    null;

  const weeklyStats = useMemo(() => {
    const counts = Object.fromEntries(WEEKLY_DAYS.map((d) => [d, 0]));
    for (const ev of companyEvents) counts[ev.day] = (counts[ev.day] || 0) + 1;
    return { counts, max: Math.max(1, ...Object.values(counts)) };
  }, [companyEvents]);

  const geoStats = useMemo(() => {
    const map = new Map();
    for (const ev of companyEvents) map.set(ev.country, (map.get(ev.country) || 0) + 1);
    const total = Math.max(1, companyEvents.length);
    return Array.from(map.entries())
      .map(([country, count]) => ({ country, count, pct: Math.round((count / total) * 100) }))
      .sort((a, b) => b.count - a.count);
  }, [companyEvents]);

  const attackers = useMemo(() => {
    const map = new Map();
    for (const ev of companyEvents) {
      const cur = map.get(ev.ip) || {
        ip: ev.ip,
        country: ev.country,
        attempts: 0,
        risk: ev.risk,
        tactic: ev.tactic,
      };
      cur.attempts += 1;
      cur.risk = ev.risk;
      cur.tactic = ev.tactic;
      map.set(ev.ip, cur);
    }
    return Array.from(map.values());
  }, [companyEvents]);

  const simulateSingleCommand = () => {
    if (!activeCompany) return;
    const tpl = SIMULATED_POOL[simCursorRef.current % SIMULATED_POOL.length];
    simCursorRef.current += 1;
    const ev = normalizeEvent(
      { ...tpl, source: "sim", timestamp: new Date().toISOString() },
      activeCompany.id
    );
    setEvents((prev) => [...prev, ev]);
    if (["HIGH", "CRITICAL"].includes(ev.risk)) {
      setBlacklist((prev) =>
        prev.some((b) => b.ip === ev.ip)
          ? prev
          : [
              ...prev,
              {
                ip: ev.ip,
                blocked_at: new Date().toISOString(),
                reason: `${ev.risk} simulated probe`,
                blocked_by: "auto",
              },
            ]
      );
    }
    notify(`Captured ${ev.risk} probe from ${ev.ip}`);
  };

  const runDemoScenario = () => {
    if (!activeCompany || simRunning) return;
    setSimRunning(true);
    notify("Running 3-step HoneyNet scenario...");
    DEMO_SCRIPT_STEPS.forEach((step, idx) =>
      timersRef.current.push(
        setTimeout(() => {
          const ev = normalizeEvent(
            { ...step, source: "sim", timestamp: new Date().toISOString() },
            activeCompany.id
          );
          setEvents((prev) => [...prev, ev]);
          if (idx >= 1) {
            setBlacklist((prev) =>
              prev.some((b) => b.ip === ev.ip)
                ? prev
                : [
                    ...prev,
                    {
                      ip: ev.ip,
                      blocked_at: new Date().toISOString(),
                      reason: `${ev.risk} auto-containment`,
                      blocked_by: "auto",
                    },
                  ]
            );
          }
          if (idx === DEMO_SCRIPT_STEPS.length - 1) {
            setSimRunning(false);
            notify("Scenario complete.");
          }
        }, idx * 2000)
      )
    );
  };

  const toggleBlockIp = async (ip) => {
    const isBlocked = blacklistMap.has(ip);
    const endpoint = isBlocked
      ? API_CONFIG.endpoints.unblockIp(ip)
      : API_CONFIG.endpoints.blockIp(ip);

    try {
      const res = await fetch(`${API_CONFIG.baseUrl}${endpoint}`, {
        method: "POST",
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        notify(`Action failed (${res.status}): check SOC_API_TOKEN`);
        return;
      }
      if (isBlocked) {
        setBlacklist((prev) => prev.filter((b) => b.ip !== ip));
      }
      await syncStatus();
      notify(isBlocked ? `Unblocked ${ip} (synced)` : `Blocked ${ip} (synced)`);
    } catch {
      notify(`Backend unreachable while updating ${ip}`);
    }
  };

  const resetAllDemoData = async () => {
    const confirmed = window.confirm(
      "Reset all demo data? This clears ALL events and blacklist entries globally (not just for this tenant)."
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.resetDemo}`, {
        method: "POST",
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        notify(`Reset failed (${res.status}): check SOC_API_TOKEN`);
        return;
      }
      setEvents([]);
      setBlacklist([]);
      setSelectedEventIdx(null);
      await syncStatus();
      notify("All demo data cleared (synced)");
    } catch {
      notify("Backend unreachable during reset");
    }
  };

  const download = (body, filename, mime) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([body], { type: mime }));
    a.download = filename;
    a.click();
  };

  const exportCsv = () => {
    const cols = ["timestamp", "ip", "country", "tactic", "command", "risk", "source", "explanation"];
    download(
      [
        cols.join(","),
        ...companyEvents.map((e) =>
          cols.map((c) => `"${String(e[c] ?? "").replaceAll('"', '""')}"`).join(",")
        ),
      ].join("\n"),
      `${activeCompany.id}-soc-report.csv`,
      "text/csv;charset=utf-8;"
    );
  };

  const exportJson = () =>
    download(
      JSON.stringify(
        {
          tenant: activeCompany.name,
          exported_at: new Date().toISOString(),
          events: companyEvents,
          blacklist,
        },
        null,
        2
      ),
      `${activeCompany.id}-soc-report.json`,
      "application/json"
    );

  if (!activeCompany) {
    return (
      <div className="auth-wrap">
        <div className="auth-card">
          <span className="pill pill-amber">Demo-Only Login</span>
          <h1>SafePlay SOC Portal</h1>
          <p className="muted">
            Demo-mode tenant selector. Backend mutations require a valid <code>SOC_API_TOKEN</code>.
          </p>
          <form
            className="auth-form"
            onSubmit={(e) => {
              e.preventDefault();
              sessionStorage.setItem("soc_api_token", apiToken.trim());
              setActiveCompany(COMPANIES.find((c) => c.id === selectedCompanyId) || COMPANIES[0]);
              syncStatus(apiToken.trim());
            }}
          >
            <label>
              Organization Tenant
              <select
                value={selectedCompanyId}
                onChange={(e) => setSelectedCompanyId(e.target.value)}
              >
                {COMPANIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.adminEmail})
                  </option>
                ))}
              </select>
            </label>
            <label>
              SOC API Token (Bearer)
              <input
                type="password"
                placeholder="Enter SOC_API_TOKEN from backend .env"
                value={apiToken}
                onChange={(e) => setApiToken(e.target.value)}
              />
            </label>
            <button type="submit" className="btn btn-primary">
              Enter Demo Dashboard
            </button>
          </form>
        </div>
      </div>
    );
  }

  const blockedCount = attackers.filter((a) => blacklistMap.has(a.ip)).length;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-title">SAFEPLAY SOC</span>
          <span className="brand-sub">HoneyNet-in-a-Box</span>
        </div>
        <nav className="nav-list">
          {[
            ["overview", "Overview", companyEvents.length],
            ["terminal", "Live Terminal", null],
            ["blacklist", "Blacklist & Override", blacklist.length],
            ["reports", "Threat Reports", null],
          ].map(([id, label, count]) => (
            <button
              key={id}
              className={`nav-btn ${nav === id ? "active" : ""}`}
              onClick={() => setNav(id)}
            >
              <span>{label}</span>
              {count !== null && <span className="pill pill-cyan">{count}</span>}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div>
            <strong>{activeCompany.name}</strong>
          </div>
          <div>{activeCompany.adminEmail}</div>
          <div className="muted" style={{ fontSize: "0.72rem", marginTop: 6 }}>
            Only HIGH / CRITICAL commands trigger auto-blocking.
          </div>
          <button
            className="btn btn-sm"
            style={{ marginTop: 8 }}
            onClick={() => setActiveCompany(null)}
          >
            Switch Tenant
          </button>
        </div>
      </aside>
      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <span className={`pill ${apiStatus === "LIVE" ? "pill-green" : "pill-amber"}`}>
              {apiStatus === "LIVE"
                ? "POLLING LIVE"
                : apiStatus === "AUTH"
                ? "AUTH REQUIRED"
                : "MOCK STREAM"}
            </span>
            <input
              className="search-input"
              placeholder="Filter IP, command, tactic..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="filter-select"
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value)}
            >
              <option value="ALL">All Risks</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
            </select>
          </div>
          <div className="topbar-actions">
            <button className="btn btn-sm" onClick={simulateSingleCommand}>
              + Sim Event
            </button>
            <button
              className="btn btn-sm btn-accent"
              onClick={runDemoScenario}
              disabled={simRunning}
            >
              {simRunning ? "Running..." : "Run Demo Scenario"}
            </button>
            <button className="btn btn-sm btn-danger" onClick={resetAllDemoData}>
              Reset all demo data
            </button>
          </div>
        </header>
        <main className="content">
          {toast && <div className="toast">{toast}</div>}
          <section className="kpi-grid">
            <div className="card">
              <div className="kpi-label">Weekly Attacks</div>
              <div className="kpi-val">{companyEvents.length}</div>
            </div>
            <div className="card">
              <div className="kpi-label">Unique Attackers</div>
              <div className="kpi-val">{attackers.length}</div>
            </div>
            <div className="card">
              <div className="kpi-label">Blocked IPs</div>
              <div className="kpi-val" style={{ color: "var(--red)" }}>
                {blockedCount}
              </div>
            </div>
            <div className="card">
              <div className="kpi-label">False Positives</div>
              <div className="kpi-val" style={{ color: "var(--green)" }}>
                0
              </div>
            </div>
          </section>
          {(nav === "overview" || nav === "terminal") && (
            <>
              <section className="card dual-grid">
                <div className="lane lane-block">
                  <strong style={{ color: "#fca5a5" }}>REAL SERVER (/real-server)</strong>
                  <div className="muted" style={{ fontSize: "0.8rem", marginTop: 4 }}>
                    {inspectedEvent && blacklistMap.has(inspectedEvent.ip)
                      ? "403 FORBIDDEN — Contained"
                      : "Protected by policy"}
                  </div>
                </div>
                <div className="lane-bridge mono">
                  {inspectedEvent ? inspectedEvent.ip : "IDLE"}
                  <br />
                  403 &lt;-- | --&gt; DECOY
                </div>
                <div className="lane lane-decoy">
                  <strong style={{ color: "#67e8f9" }}>DECOY LAYER (SSH :2222)</strong>
                  <div className="muted" style={{ fontSize: "0.8rem", marginTop: 4 }}>
                    ACTIVE — Capturing telemetry
                  </div>
                </div>
              </section>
              <section className="split-grid">
                <div className="card">
                  <div className="card-title-row">
                    <h2>Live Decoy Terminal</h2>
                    <span className="pill pill-cyan">POLLING</span>
                  </div>
                  <div className="terminal">
                    {companyEvents.map((ev, i) => (
                      <div
                        key={`${ev.timestamp}-${i}`}
                        className={`term-row ${inspectedEvent === ev ? "selected" : ""}`}
                        onClick={() => setSelectedEventIdx(i)}
                      >
                        <div className="term-meta">
                          [{new Date(ev.timestamp).toLocaleTimeString("en-US")}] {ev.ip} ·{" "}
                          {ev.country} · {ev.tactic}
                        </div>
                        <div className="term-cmd">root@prod-db-decoy:~# {ev.command}</div>
                        <div className="term-out">
                          risk={ev.risk} · source={ev.source} · real=
                          {blacklistMap.has(ev.ip) ? "403 BLOCKED" : "MONITORED"}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="card">
                  <div className="card-title-row">
                    <h2>Threat Inspector &amp; Hardening</h2>
                    {inspectedEvent && (
                      <span className={`pill risk-${inspectedEvent.risk.toLowerCase()}`}>
                        {inspectedEvent.risk}
                      </span>
                    )}
                  </div>
                  {inspectedEvent ? (
                    <>
                      <div className="inspector-kv">
                        <span>Source IP</span>
                        <strong className="mono">{inspectedEvent.ip}</strong>
                        <span>Origin</span>
                        <strong>{inspectedEvent.country}</strong>
                        <span>Tactic</span>
                        <strong>{inspectedEvent.tactic}</strong>
                        <span>Analyzer</span>
                        <strong>{inspectedEvent.source}</strong>
                      </div>
                      <p style={{ fontSize: "0.86rem", lineHeight: 1.5, margin: "0 0 12px" }}>
                        {inspectedEvent.explanation}
                      </p>
                      <div className="playbook-box">
                        <strong>Recommended Hardening:</strong> {inspectedEvent.hardening_tip}
                      </div>
                      <button
                        onClick={() => toggleBlockIp(inspectedEvent.ip)}
                        style={{
                          marginTop: 14,
                          width: "100%",
                          padding: "12px 18px",
                          fontSize: 15,
                          fontWeight: 700,
                          letterSpacing: "0.02em",
                          color: "#ffffff",
                          background: blacklistMap.has(inspectedEvent.ip) ? "#059669" : "#dc2626",
                          border: blacklistMap.has(inspectedEvent.ip)
                            ? "2px solid #34d399"
                            : "2px solid #f87171",
                          borderRadius: 10,
                          cursor: "pointer",
                          boxShadow: blacklistMap.has(inspectedEvent.ip)
                            ? "0 0 18px rgba(16,185,129,0.45)"
                            : "0 0 18px rgba(239,68,68,0.5)",
                          transition: "transform 0.1s ease, filter 0.15s ease",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.filter = "brightness(1.12)";
                          e.currentTarget.style.transform = "translateY(-1px)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.filter = "none";
                          e.currentTarget.style.transform = "none";
                        }}
                      >
                        {blacklistMap.has(inspectedEvent.ip)
                          ? `RELEASE / UNBLOCK ${inspectedEvent.ip}`
                          : `BLOCK IP ${inspectedEvent.ip} NOW`}
                      </button>
                    </>
                  ) : (
                    <p className="muted">No events match the filter.</p>
                  )}
                </div>
              </section>
            </>
          )}
          {nav === "overview" && (
            <>
              <section className="split-grid">
                <div className="card">
                  <div className="card-title-row">
                    <h3>Weekly Attack Volume</h3>
                  </div>
                  <div className="bars">
                    {WEEKLY_DAYS.map((day) => {
                      const c = weeklyStats.counts[day] || 0;
                      return (
                        <div key={day} className="bar-wrap">
                          <span className="muted" style={{ fontSize: "0.75rem" }}>
                            {c}
                          </span>
                          <div
                            className="bar-fill"
                            style={{ height: `${Math.round((c / weeklyStats.max) * 100)}%` }}
                          />
                          <span style={{ fontSize: "0.75rem" }}>{day}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="card">
                  <div className="card-title-row">
                    <h3>Global Attack Origins</h3>
                  </div>
                  {geoStats.map((g) => (
                    <div key={g.country} className="geo-row">
                      <span style={{ width: 96 }}>{g.country}</span>
                      <div className="geo-track">
                        <div className="geo-fill" style={{ width: `${g.pct}%` }} />
                      </div>
                      <strong className="mono">{g.count}</strong>
                    </div>
                  ))}
                </div>
              </section>
              <section className="card">
                <div className="card-title-row">
                  <h3>Attackers &amp; Manual Override</h3>
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Source IP</th>
                        <th>Region</th>
                        <th>Tactic</th>
                        <th>Hits</th>
                        <th>Risk</th>
                        <th>Real Server</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {attackers.map((a) => {
                        const blocked = blacklistMap.has(a.ip);
                        const bEntry = blacklistMap.get(a.ip);
                        return (
                          <tr key={a.ip}>
                            <td className="mono">{a.ip}</td>
                            <td>{a.country}</td>
                            <td>{a.tactic}</td>
                            <td className="mono">{a.attempts}</td>
                            <td>
                              <span className={`pill risk-${a.risk.toLowerCase()}`}>{a.risk}</span>
                            </td>
                            <td>
                              <span className={`pill ${blocked ? "pill-red" : "pill-amber"}`}>
                                {blocked ? `403 (${bEntry?.blocked_by || "manual"})` : "Monitored"}
                              </span>
                            </td>
                            <td>
                              <button className="btn btn-sm" onClick={() => toggleBlockIp(a.ip)}>
                                {blocked ? "Unblock IP" : "Block IP"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
          {nav === "blacklist" && (
            <section className="card">
              <div className="card-title-row">
                <h3>Blacklist Audit Log</h3>
                <span className="muted" style={{ fontSize: "0.78rem" }}>
                  Auto-block applies only to HIGH / CRITICAL commands
                </span>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>IP Address</th>
                      <th>Source (auto/manual)</th>
                      <th>Reason</th>
                      <th>Blocked At</th>
                      <th>Override</th>
                    </tr>
                  </thead>
                  <tbody>
                    {blacklist.map((b) => (
                      <tr key={b.ip}>
                        <td className="mono">{b.ip}</td>
                        <td>
                          <span className={`pill ${b.blocked_by === "auto" ? "pill-red" : "pill-amber"}`}>
                            {b.blocked_by || "manual"}
                          </span>
                        </td>
                        <td>{b.reason}</td>
                        <td className="mono">{new Date(b.blocked_at).toLocaleString("en-US")}</td>
                        <td>
                          <button className="btn btn-sm" onClick={() => toggleBlockIp(b.ip)}>
                            Release
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {nav === "reports" && (
            <section className="card">
              <div className="card-title-row">
                <h3>Executive &amp; Compliance Exports</h3>
              </div>
              <p className="muted">Export tenant telemetry for incident reviews or PDF printing.</p>
              <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                <button className="btn btn-primary" onClick={exportCsv}>
                  Export CSV
                </button>
                <button className="btn" onClick={exportJson}>
                  Export JSON
                </button>
                <button className="btn" onClick={() => window.print()}>
                  Print / Save PDF
                </button>
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}