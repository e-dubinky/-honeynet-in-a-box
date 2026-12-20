import { useEffect, useMemo, useRef, useState } from "react";
import { API_CONFIG } from "./config";
import { COMPANIES, DEMO_SCRIPT_STEPS, INITIAL_MOCK_BLACKLIST, INITIAL_MOCK_EVENTS, SIMULATED_POOL, WEEKLY_DAYS } from "./mockData";

function normalizeEvent(raw, fallbackCompanyId = "bank-demo") {
  const cmd = raw.command || "";
  const tactic = raw.tactic || (/wget|curl|sh\b|dropper|payload/i.test(cmd) ? "Execution" : /credit|passwd|shadow|select/i.test(cmd) ? "Collection" : "Reconnaissance");
  return {
    company_id: raw.company_id || fallbackCompanyId,
    ip: raw.ip || raw.attacker_ip || "0.0.0.0",
    country: raw.country || raw.source_country || "Unknown",
    day: raw.day || WEEKLY_DAYS[new Date(raw.timestamp || Date.now()).getDay()],
    command: cmd,
    timestamp: raw.timestamp || new Date().toISOString(),
    risk: (raw.risk || raw.risk_level || "MEDIUM").toUpperCase(),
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
  const [nav, setNav] = useState("overview");
  const [events, setEvents] = useState(INITIAL_MOCK_EVENTS);
  const [blacklist, setBlacklist] = useState(INITIAL_MOCK_BLACKLIST);
  const [selectedEventIdx, setSelectedEventIdx] = useState(null);
  const [search, setSearch] = useState("");
  const [riskFilter, setRiskFilter] = useState("ALL");
  const [wsStatus, setWsStatus] = useState("MOCK");
  const [toast, setToast] = useState("");
  const [simRunning, setSimRunning] = useState(false);
  const simCursorRef = useRef(0);
  const wsRef = useRef(null);
  const timersRef = useRef([]);

  const notify = (msg) => { setToast(msg); setTimeout(() => setToast(""), 3200); };

  useEffect(() => {
    let mounted = true;
    const loadStatus = async () => {
      try {
        const res = await fetch(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.status}`);
        if (!res.ok) return;
        const data = await res.json();
        if (mounted && Array.isArray(data.events) && data.events.length) setEvents(data.events.map((e) => normalizeEvent(e)));
        if (mounted && Array.isArray(data.blacklist)) setBlacklist(data.blacklist);
      } catch {}
    };
    const connectWs = () => {
      try {
        const ws = new WebSocket(API_CONFIG.wsUrl);
        wsRef.current = ws;
        ws.onopen = () => mounted && setWsStatus("CONNECTED");
        ws.onmessage = (msg) => {
          try {
            const payload = JSON.parse(msg.data);
            if (payload.type === "RESET") { setEvents([]); setBlacklist([]); return; }
            const ev = normalizeEvent(payload.event || payload);
            setEvents((prev) => [...prev, ev]);
            if (["HIGH", "CRITICAL"].includes(ev.risk)) setBlacklist((prev) => prev.some((b) => b.ip === ev.ip) ? prev : [...prev, { ip: ev.ip, blocked_at: new Date().toISOString(), reason: `${ev.risk} command detected`, blocked_by: "auto" }]);
          } catch {}
        };
        ws.onclose = () => { if (!mounted) return; setWsStatus("MOCK"); setTimeout(connectWs, 4000); };
        ws.onerror = () => ws.close();
      } catch { if (mounted) setWsStatus("MOCK"); }
    };
    loadStatus(); connectWs();
    return () => { mounted = false; wsRef.current?.close(); timersRef.current.forEach(clearTimeout); };
  }, []);

  const blacklistMap = useMemo(() => new Map(blacklist.map((b) => [b.ip, b])), [blacklist]);
  const companyEvents = useMemo(() => {
    if (!activeCompany) return [];
    const q = search.trim().toLowerCase();
    return events.filter((e) => (e.company_id || "bank-demo") === activeCompany.id && (riskFilter === "ALL" || e.risk === riskFilter) && (!q || [e.ip, e.command, e.country, e.tactic].some((v) => v.toLowerCase().includes(q))));
  }, [events, activeCompany, search, riskFilter]);

  const inspectedEvent = (selectedEventIdx !== null && companyEvents[selectedEventIdx]) || companyEvents[companyEvents.length - 1] || null;
  const weeklyStats = useMemo(() => {
    const counts = Object.fromEntries(WEEKLY_DAYS.map((d) => [d, 0]));
    for (const ev of companyEvents) counts[ev.day] = (counts[ev.day] || 0) + 1;
    return { counts, max: Math.max(1, ...Object.values(counts)) };
  }, [companyEvents]);

  const geoStats = useMemo(() => {
    const map = new Map();
    for (const ev of companyEvents) map.set(ev.country, (map.get(ev.country) || 0) + 1);
    const total = Math.max(1, companyEvents.length);
    return Array.from(map.entries()).map(([country, count]) => ({ country, count, pct: Math.round((count / total) * 100) })).sort((a, b) => b.count - a.count);
  }, [companyEvents]);

  const attackers = useMemo(() => {
    const map = new Map();
    for (const ev of companyEvents) {
      const cur = map.get(ev.ip) || { ip: ev.ip, country: ev.country, attempts: 0, risk: ev.risk, tactic: ev.tactic };
      cur.attempts += 1; cur.risk = ev.risk; cur.tactic = ev.tactic; map.set(ev.ip, cur);
    }
    return Array.from(map.values());
  }, [companyEvents]);

  const simulateSingleCommand = () => {
    if (!activeCompany) return;
    const tpl = SIMULATED_POOL[simCursorRef.current % SIMULATED_POOL.length];
    simCursorRef.current += 1;
    const ev = normalizeEvent({ ...tpl, timestamp: new Date().toISOString() }, activeCompany.id);
    setEvents((prev) => [...prev, ev]);
    if (["HIGH", "CRITICAL"].includes(ev.risk)) setBlacklist((prev) => prev.some((b) => b.ip === ev.ip) ? prev : [...prev, { ip: ev.ip, blocked_at: new Date().toISOString(), reason: `${ev.risk} simulated probe`, blocked_by: "auto" }]);
    notify(`Captured ${ev.risk} probe from ${ev.ip}`);
  };

  const runDemoScenario = () => {
    if (!activeCompany || simRunning) return;
    setSimRunning(true); notify("Running 3-step HoneyNet scenario...");
    DEMO_SCRIPT_STEPS.forEach((step, idx) => timersRef.current.push(setTimeout(() => {
      const ev = normalizeEvent({ ...step, timestamp: new Date().toISOString() }, activeCompany.id);
      setEvents((prev) => [...prev, ev]);
      if (idx >= 1) setBlacklist((prev) => prev.some((b) => b.ip === ev.ip) ? prev : [...prev, { ip: ev.ip, blocked_at: new Date().toISOString(), reason: `${ev.risk} auto-containment`, blocked_by: "auto" }]);
      if (idx === DEMO_SCRIPT_STEPS.length - 1) { setSimRunning(false); notify("Scenario complete."); }
    }, idx * 2000)));
  };

  const toggleBlockIp = async (ip) => {
    const isBlocked = blacklistMap.has(ip);
    setBlacklist((prev) => isBlocked ? prev.filter((b) => b.ip !== ip) : [...prev, { ip, blocked_at: new Date().toISOString(), reason: "Manual SOC override", blocked_by: "manual" }]);
    try { await fetch(`${API_CONFIG.baseUrl}${isBlocked ? API_CONFIG.endpoints.unblockIp(ip) : API_CONFIG.endpoints.blockIp(ip)}`, { method: "POST" }); } catch {}
    notify(isBlocked ? `Unblocked ${ip}` : `Blocked ${ip}`);
  };

  const resetTenantDemo = async () => {
    setEvents((prev) => prev.filter((e) => e.company_id !== activeCompany.id));
    setBlacklist((prev) => prev.filter((b) => !companyEvents.some((e) => e.ip === b.ip)));
    setSelectedEventIdx(null);
    try { await fetch(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.resetDemo}`, { method: "POST" }); } catch {}
    notify(`Reset telemetry for ${activeCompany.name}`);
  };

  const download = (body, filename, mime) => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([body], { type: mime })); a.download = filename; a.click(); };
  const exportCsv = () => {
    const cols = ["timestamp", "ip", "country", "tactic", "command", "risk", "source", "explanation"];
    download([cols.join(","), ...companyEvents.map((e) => cols.map((c) => `"${String(e[c] ?? "").replaceAll('"', '""')}"`).join(","))].join("\n"), `${activeCompany.id}-soc-report.csv`, "text/csv;charset=utf-8;");
  };
  const exportJson = () => download(JSON.stringify({ tenant: activeCompany.name, exported_at: new Date().toISOString(), events: companyEvents, blacklist }, null, 2), `${activeCompany.id}-soc-report.json`, "application/json");

  if (!activeCompany) {
    return (
      <div className="auth-wrap"><div className="auth-card">
        <span className="pill pill-green">Zero False Positives</span><h1>SafePlay SOC Portal</h1><p className="muted">Multi-tenant HoneyNet-in-a-Box administration</p>
        <form className="auth-form" onSubmit={(e) => { e.preventDefault(); setActiveCompany(COMPANIES.find((c) => c.id === selectedCompanyId) || COMPANIES[0]); }}>
          <label>Organization Tenant<select value={selectedCompanyId} onChange={(e) => setSelectedCompanyId(e.target.value)}>{COMPANIES.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.adminEmail})</option>)}</select></label>
          <label>Admin Password<input type="password" defaultValue="••••••••••••" /></label>
          <button type="submit" className="btn btn-primary">Sign In to SOC</button>
        </form>
      </div></div>
    );
  }

  const blockedCount = attackers.filter((a) => blacklistMap.has(a.ip)).length;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-title">SAFEPLAY SOC</span><span className="brand-sub">HoneyNet-in-a-Box</span></div>
        <nav className="nav-list">
          {[["overview", "Overview", companyEvents.length], ["terminal", "Live Terminal", null], ["blacklist", "Blacklist & Override", blacklist.length], ["reports", "Threat Reports", null]].map(([id, label, count]) => (
            <button key={id} className={`nav-btn ${nav === id ? "active" : ""}`} onClick={() => setNav(id)}><span>{label}</span>{count !== null && <span className="pill pill-cyan">{count}</span>}</button>
          ))}
        </nav>
        <div className="sidebar-footer"><div><strong>{activeCompany.name}</strong></div><div>{activeCompany.adminEmail}</div><button className="btn btn-sm" style={{ marginTop: 8 }} onClick={() => setActiveCompany(null)}>Switch Tenant</button></div>
      </aside>
      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <span className={`pill ${wsStatus === "CONNECTED" ? "pill-green" : "pill-amber"}`}>{wsStatus === "CONNECTED" ? "LIVE WS" : "MOCK STREAM"}</span>
            <input className="search-input" placeholder="Filter IP, command, tactic..." value={search} onChange={(e) => setSearch(e.target.value)} />
            <select className="filter-select" value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)}><option value="ALL">All Risks</option><option value="CRITICAL">CRITICAL</option><option value="HIGH">HIGH</option><option value="MEDIUM">MEDIUM</option><option value="LOW">LOW</option></select>
          </div>
          <div className="topbar-actions">
            <button className="btn btn-sm" onClick={simulateSingleCommand}>+ Sim Event</button>
            <button className="btn btn-sm btn-accent" onClick={runDemoScenario} disabled={simRunning}>{simRunning ? "Running..." : "Run Demo Scenario"}</button>
            <button className="btn btn-sm btn-danger" onClick={resetTenantDemo}>Reset</button>
          </div>
        </header>
        <main className="content">
          {toast && <div className="toast">{toast}</div>}
          <section className="kpi-grid">
            <div className="card"><div className="kpi-label">Weekly Attacks</div><div className="kpi-val">{companyEvents.length}</div></div>
            <div className="card"><div className="kpi-label">Unique Attackers</div><div className="kpi-val">{attackers.length}</div></div>
            <div className="card"><div className="kpi-label">Blocked IPs</div><div className="kpi-val" style={{ color: "var(--red)" }}>{blockedCount}</div></div>
            <div className="card"><div className="kpi-label">False Positives</div><div className="kpi-val" style={{ color: "var(--green)" }}>0</div></div>
          </section>
          {(nav === "overview" || nav === "terminal") && (
            <>
              <section className="card dual-grid">
                <div className="lane lane-block"><strong style={{ color: "#fca5a5" }}>REAL SERVER (/real-server)</strong><div className="muted" style={{ fontSize: "0.8rem", marginTop: 4 }}>{inspectedEvent && blacklistMap.has(inspectedEvent.ip) ? "403 FORBIDDEN — Contained" : "Protected by policy"}</div></div>
                <div className="lane-bridge mono">{inspectedEvent ? inspectedEvent.ip : "IDLE"}<br />403 &lt;-- | --&gt; DECOY</div>
                <div className="lane lane-decoy"><strong style={{ color: "#67e8f9" }}>DECOY LAYER (SSH :2222)</strong><div className="muted" style={{ fontSize: "0.8rem", marginTop: 4 }}>ACTIVE — Capturing telemetry</div></div>
              </section>
              <section className="split-grid">
                <div className="card"><div className="card-title-row"><h2>Live Decoy Terminal</h2><span className="pill pill-cyan">STREAM</span></div><div className="terminal">{companyEvents.map((ev, i) => <div key={`${ev.timestamp}-${i}`} className={`term-row ${inspectedEvent === ev ? "selected" : ""}`} onClick={() => setSelectedEventIdx(i)}><div className="term-meta">[{new Date(ev.timestamp).toLocaleTimeString("en-US")}] {ev.ip} · {ev.country} · {ev.tactic}</div><div className="term-cmd">root@prod-db-decoy:~# {ev.command}</div><div className="term-out">risk={ev.risk} · source={ev.source} · real={blacklistMap.has(ev.ip) ? "403 BLOCKED" : "MONITORED"}</div></div>)}</div></div>
                <div className="card"><div className="card-title-row"><h2>Threat Inspector &amp; Hardening</h2>{inspectedEvent && <span className={`pill risk-${inspectedEvent.risk.toLowerCase()}`}>{inspectedEvent.risk}</span>}</div>{inspectedEvent ? <><div className="inspector-kv"><span>Source IP</span><strong className="mono">{inspectedEvent.ip}</strong><span>Origin</span><strong>{inspectedEvent.country}</strong><span>Tactic</span><strong>{inspectedEvent.tactic}</strong><span>Analyzer</span><strong>{inspectedEvent.source}</strong></div><p style={{ fontSize: "0.86rem", lineHeight: 1.5, margin: "0 0 12px" }}>{inspectedEvent.explanation}</p><div className="playbook-box"><strong>Recommended Hardening:</strong> {inspectedEvent.hardening_tip}</div></> : <p className="muted">No events match the filter.</p>}</div>
              </section>
            </>
          )}
          {nav === "overview" && (
            <>
              <section className="split-grid">
                <div className="card"><div className="card-title-row"><h3>Weekly Attack Volume</h3></div><div className="bars">{WEEKLY_DAYS.map((day) => { const c = weeklyStats.counts[day] || 0; return <div key={day} className="bar-wrap"><span className="muted" style={{ fontSize: "0.75rem" }}>{c}</span><div className="bar-fill" style={{ height: `${Math.round((c / weeklyStats.max) * 100)}%` }} /><span style={{ fontSize: "0.75rem" }}>{day}</span></div>; })}</div></div>
                <div className="card"><div className="card-title-row"><h3>Global Attack Origins</h3></div>{geoStats.map((g) => <div key={g.country} className="geo-row"><span style={{ width: 96 }}>{g.country}</span><div className="geo-track"><div className="geo-fill" style={{ width: `${g.pct}%` }} /></div><strong className="mono">{g.count}</strong></div>)}</div>
              </section>
              <section className="card"><div className="card-title-row"><h3>Attackers &amp; Manual Override</h3></div><div className="table-wrap"><table><thead><tr><th>Source IP</th><th>Region</th><th>Tactic</th><th>Hits</th><th>Risk</th><th>Real Server</th><th>Action</th></tr></thead><tbody>{attackers.map((a) => { const blocked = blacklistMap.has(a.ip); return <tr key={a.ip}><td className="mono">{a.ip}</td><td>{a.country}</td><td>{a.tactic}</td><td className="mono">{a.attempts}</td><td><span className={`pill risk-${a.risk.toLowerCase()}`}>{a.risk}</span></td><td><span className={`pill ${blocked ? "pill-red" : "pill-amber"}`}>{blocked ? "403 Blocked" : "Monitored"}</span></td><td><button className="btn btn-sm" onClick={() => toggleBlockIp(a.ip)}>{blocked ? "Unblock IP" : "Block IP"}</button></td></tr>; })}</tbody></table></div></section>
            </>
          )}
          {nav === "blacklist" && <section className="card"><div className="card-title-row"><h3>Blacklist Audit Log</h3></div><div className="table-wrap"><table><thead><tr><th>IP Address</th><th>Enforcement</th><th>Reason</th><th>Blocked At</th><th>Override</th></tr></thead><tbody>{blacklist.map((b) => <tr key={b.ip}><td className="mono">{b.ip}</td><td><span className="pill pill-red">{b.blocked_by}</span></td><td>{b.reason}</td><td className="mono">{new Date(b.blocked_at).toLocaleString("en-US")}</td><td><button className="btn btn-sm" onClick={() => toggleBlockIp(b.ip)}>Release</button></td></tr>)}</tbody></table></div></section>}
          {nav === "reports" && <section className="card"><div className="card-title-row"><h3>Executive &amp; Compliance Exports</h3></div><p className="muted">Export tenant telemetry for incident reviews or PDF printing.</p><div style={{ display: "flex", gap: 10, marginTop: 12 }}><button className="btn btn-primary" onClick={exportCsv}>Export CSV</button><button className="btn" onClick={exportJson}>Export JSON</button><button className="btn" onClick={() => window.print()}>Print / Save PDF</button></div></section>}
        </main>
      </div>
    </div>
  );
}
