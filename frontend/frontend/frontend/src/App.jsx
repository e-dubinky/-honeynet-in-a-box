import { useEffect, useMemo, useRef, useState } from "react";
import { API_CONFIG } from "./config";
import { COMPANIES, DEMO_SCRIPT_STEPS, INITIAL_MOCK_BLACKLIST, INITIAL_MOCK_EVENTS, WEEKLY_DAYS } from "./mockData";

const RISK_LABELS = { LOW: "נמוך", MEDIUM: "בינוני", HIGH: "גבוה", CRITICAL: "קריטי" };

function normalizeEvent(raw, fallbackCompanyId = "bank-demo") {
  return {
    company_id: raw.company_id || fallbackCompanyId,
    ip: raw.ip || raw.attacker_ip || "0.0.0.0",
    country: raw.country || raw.source_country || "לא ידוע",
    day: raw.day || WEEKLY_DAYS[new Date(raw.timestamp || Date.now()).getDay()],
    command: raw.command || "",
    timestamp: raw.timestamp || new Date().toISOString(),
    risk: (raw.risk || raw.risk_level || "MEDIUM").toUpperCase(),
    explanation: raw.explanation || raw.ai_explanation || "זוהתה גישה לשכבת ההטעיה.",
    hardening_tip: raw.hardening_tip || "בדקו הרשאות גישה לנכס והוסיפו ניטור.",
    source: raw.source || "local",
    target_asset: raw.target_asset || "decoy_shell",
  };
}

export default function App() {
  const [selectedCompanyId, setSelectedCompanyId] = useState(COMPANIES[0].id);
  const [activeCompany, setActiveCompany] = useState(null);
  const [events, setEvents] = useState(INITIAL_MOCK_EVENTS);
  const [blacklist, setBlacklist] = useState(INITIAL_MOCK_BLACKLIST);
  const [wsStatus, setWsStatus] = useState("MOCK");
  const [toast, setToast] = useState("");
  const [simRunning, setSimRunning] = useState(false);
  const wsRef = useRef(null);
  const timersRef = useRef([]);

  const showToast = (msg) => { setToast(msg); setTimeout(() => setToast(""), 3200); };

  useEffect(() => {
    let mounted = true;
    const loadInitial = async () => {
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
            if (["HIGH", "CRITICAL"].includes(ev.risk)) {
              setBlacklist((prev) => prev.some((b) => b.ip === ev.ip) ? prev : [...prev, { ip: ev.ip, blocked_at: new Date().toISOString(), reason: `${ev.risk} command detected`, blocked_by: "auto" }]);
            }
          } catch {}
        };
        ws.onclose = () => { if (!mounted) return; setWsStatus("MOCK"); setTimeout(connectWs, 4000); };
        ws.onerror = () => ws.close();
      } catch { if (mounted) setWsStatus("MOCK"); }
    };
    loadInitial(); connectWs();
    return () => { mounted = false; wsRef.current?.close(); timersRef.current.forEach(clearTimeout); };
  }, []);

  const blacklistSet = useMemo(() => new Set(blacklist.map((b) => b.ip)), [blacklist]);
  const companyEvents = useMemo(() => !activeCompany ? [] : events.filter((e) => (e.company_id || "bank-demo") === activeCompany.id), [events, activeCompany]);
  const latestEvent = companyEvents[companyEvents.length - 1] || null;

  const weeklyCounts = useMemo(() => {
    const counts = Object.fromEntries(WEEKLY_DAYS.map((d) => [d, 0]));
    for (const ev of companyEvents) counts[ev.day || WEEKLY_DAYS[new Date(ev.timestamp).getDay()]] += 1;
    return { counts, max: Math.max(1, ...Object.values(counts)) };
  }, [companyEvents]);

  const regionsSummary = useMemo(() => {
    const map = new Map();
    for (const ev of companyEvents) map.set(ev.country, (map.get(ev.country) || 0) + 1);
    const total = Math.max(1, companyEvents.length);
    return Array.from(map.entries()).map(([country, count]) => ({ country, count, pct: Math.round((count / total) * 100) })).sort((a, b) => b.count - a.count);
  }, [companyEvents]);

  const attackersSummary = useMemo(() => {
    const map = new Map();
    for (const ev of companyEvents) {
      const cur = map.get(ev.ip) || { ip: ev.ip, country: ev.country, attempts: 0, risk: ev.risk };
      cur.attempts += 1; cur.risk = ev.risk; map.set(ev.ip, cur);
    }
    return Array.from(map.values());
  }, [companyEvents]);

  const handleRunDemoScenario = () => {
    if (!activeCompany || simRunning) return;
    setSimRunning(true); showToast("מפעיל תרחיש תקיפה חי (3 שלבים)...");
    DEMO_SCRIPT_STEPS.forEach((step, idx) => {
      timersRef.current.push(setTimeout(() => {
        const newEv = normalizeEvent({ ...step, timestamp: new Date().toISOString() }, activeCompany.id);
        setEvents((prev) => [...prev, newEv]);
        if (idx >= 1) setBlacklist((prev) => prev.some((b) => b.ip === newEv.ip) ? prev : [...prev, { ip: newEv.ip, blocked_at: new Date().toISOString(), reason: `${newEv.risk} command detected`, blocked_by: "auto" }]);
        if (idx === DEMO_SCRIPT_STEPS.length - 1) { setSimRunning(false); showToast("תרחיש ההדגמה הושלם!"); }
      }, idx * 2000));
    });
  };

  const handleToggleBlock = async (ip) => {
    const isBlocked = blacklistSet.has(ip);
    setBlacklist((prev) => isBlocked ? prev.filter((b) => b.ip !== ip) : [...prev, { ip, blocked_at: new Date().toISOString(), reason: "Manual override", blocked_by: "manual" }]);
    try { await fetch(`${API_CONFIG.baseUrl}${isBlocked ? API_CONFIG.endpoints.unblockIp(ip) : API_CONFIG.endpoints.blockIp(ip)}`, { method: "POST" }); } catch {}
    showToast(isBlocked ? `שוחררה חסימה עבור ${ip}` : `נחסם ${ip}`);
  };

  const handleResetDemo = async () => {
    setEvents((prev) => prev.filter((e) => e.company_id !== activeCompany.id));
    setBlacklist((prev) => prev.filter((b) => !companyEvents.some((e) => e.ip === b.ip)));
    try { await fetch(`${API_CONFIG.baseUrl}${API_CONFIG.endpoints.resetDemo}`, { method: "POST" }); } catch {}
    showToast("נתוני הדמו אופסו");
  };

  const downloadFile = (content, filename, type) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = filename; a.click();
  };

  const exportCsv = () => {
    const headers = ["timestamp", "ip", "country", "command", "risk", "source", "explanation"];
    const rows = companyEvents.map((e) => headers.map((h) => `"${String(e[h] ?? "").replaceAll('"', '""')}"`).join(","));
    downloadFile([headers.join(","), ...rows].join("\n"), `${activeCompany.id}-report.csv`, "text/csv;charset=utf-8;");
  };

  const exportJson = () => downloadFile(JSON.stringify({ company: activeCompany.name, events: companyEvents }, null, 2), `${activeCompany.id}-report.json`, "application/json");

  if (!activeCompany) {
    return (
      <div className="login-page"><div className="login-card">
        <span className="zero-fp">Zero False Positives</span><h1>SafePlay — HoneyNet-in-a-Box</h1>
        <p className="subtitle">כניסת מנהל אבטחה (Admin) לדאשבורד החברה</p>
        <form className="login-form" onSubmit={(e) => { e.preventDefault(); setActiveCompany(COMPANIES.find((c) => c.id === selectedCompanyId) || COMPANIES[0]); }}>
          <label>בחר חברה<select value={selectedCompanyId} onChange={(e) => setSelectedCompanyId(e.target.value)}>{COMPANIES.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.adminEmail}</option>)}</select></label>
          <label>סיסמת Admin (דמו)<input type="password" defaultValue="••••••••" /></label>
          <button type="submit" className="btn btn-primary">היכנס לדאשבורד ה-SOC</button>
        </form>
      </div></div>
    );
  }

  return (
    <div className="soc-shell">
      <header className="soc-header">
        <div>
          <div className="brand-row"><h1>SafePlay SOC — {activeCompany.name}</h1><span className="zero-fp">Zero False Positives</span></div>
          <p className="subtitle">מחובר כ-{activeCompany.adminEmail} ({activeCompany.role})</p>
        </div>
        <div className="actions">
          <span className={`badge status-${wsStatus.toLowerCase()}`}>{wsStatus === "CONNECTED" ? "LIVE WS" : "MOCK MODE"}</span>
          <button className="btn btn-demo" onClick={handleRunDemoScenario} disabled={simRunning}>{simRunning ? "מריץ דמו..." : "הפעל תרחיש דמו (3 שלבים)"}</button>
          <button className="btn" onClick={exportCsv}>CSV</button><button className="btn" onClick={exportJson}>JSON</button><button className="btn" onClick={() => window.print()}>PDF</button>
          <button className="btn btn-danger" onClick={handleResetDemo}>Reset Demo</button><button className="btn" onClick={() => setActiveCompany(null)}>החלף חברה</button>
        </div>
      </header>
      {toast && <div className="toast">{toast}</div>}
      <section className="kpis">
        <div className="card kpi"><span>תקיפות השבוע</span><strong className="accent-cyan">{companyEvents.length}</strong></div>
        <div className="card kpi"><span>תוקפים ייחודיים</span><strong>{attackersSummary.length}</strong></div>
        <div className="card kpi"><span>IPs חסומים</span><strong className="accent-red">{attackersSummary.filter((a) => blacklistSet.has(a.ip)).length}</strong></div>
        <div className="card kpi"><span>התראות שווא</span><strong className="accent-green">0</strong></div>
      </section>
      <section className="card dual-path">
        <div className="path-box blocked"><strong className="accent-red">שרת אמיתי (/real-server)</strong><div className="subtitle">{latestEvent && blacklistSet.has(latestEvent.ip) ? "403 BLOCKED" : "מוגן על ידי Blacklist"}</div></div>
        <div className="path-center" dir="ltr">{latestEvent ? latestEvent.ip : "WAITING"}<br />←── | ──→</div>
        <div className="path-box decoy"><strong className="accent-cyan">שכבת דמה (SSH :2222)</strong><div className="subtitle">DECOY ACTIVE</div></div>
      </section>
      <main className="grid">
        <section className="card">
          <div className="card-head"><h2>טרמינל חי</h2><span className="tag-decoy">LIVE CAPTURE</span></div>
          <div className="terminal" dir="ltr">{companyEvents.map((ev, i) => <div key={`${ev.timestamp}-${i}`} className="term-line"><div className="term-meta">[{new Date(ev.timestamp).toLocaleTimeString("he-IL")}] {ev.ip} ({ev.country}) · {ev.source}</div><div className="term-cmd">ubuntu@prod-db-server:~$ {ev.command}</div><div className="term-resp">→ risk: {ev.risk} | real-server: {blacklistSet.has(ev.ip) ? "403 BLOCKED" : "OPEN"}</div></div>)}</div>
        </section>
        <section className="card ai-card">
          <div className="card-head"><h2>תובנות AI וחיזוק</h2>{latestEvent && <span className={`risk risk-${latestEvent.risk.toLowerCase()}`}>{RISK_LABELS[latestEvent.risk]}</span>}</div>
          {latestEvent ? <><div className="ai-row"><span>תוקף אחרון:</span><strong dir="ltr">{latestEvent.ip}</strong></div><div className="ai-row"><span>מקור:</span><strong>{latestEvent.source === "gemini" ? "Gemini AI" : "Local Fallback"}</strong></div><p className="ai-text">{latestEvent.explanation}</p><div className="hardening-box"><strong>מה לחזק:</strong> {latestEvent.hardening_tip}</div></> : <p className="muted">אין אירועים.</p>}
        </section>
        <section className="card"><div className="card-head"><h2>תקיפות בשבוע</h2></div><div className="bar-chart">{WEEKLY_DAYS.map((d) => { const c = weeklyCounts.counts[d] || 0; return <div key={d} className="bar-col"><span className="muted">{c}</span><div className="bar-fill" style={{ height: `${Math.round((c / weeklyCounts.max) * 100)}%` }} /><span>{d}</span></div>; })}</div></section>
        <section className="card"><div className="card-head"><h2>אזורים בעולם</h2></div>{regionsSummary.map((r) => <div key={r.country} className="region-row"><span style={{ minWidth: 70 }}>{r.country}</span><div className="region-bar-bg"><div className="region-bar-fill" style={{ width: `${r.pct}%` }} /></div><strong>{r.count}</strong></div>)}</section>
        <section className="card full-width"><div className="card-head"><h2>תוקפים ו-Manual Override</h2></div><div className="table-wrap"><table><thead><tr><th>IP</th><th>אזור</th><th>ניסיונות</th><th>סיכון</th><th>שרת אמיתי</th><th>דמה</th><th>פעולה</th></tr></thead><tbody>{attackersSummary.map((row) => { const blocked = blacklistSet.has(row.ip); return <tr key={row.ip}><td dir="ltr">{row.ip}</td><td>{row.country}</td><td>{row.attempts}</td><td><span className={`risk risk-${row.risk.toLowerCase()}`}>{RISK_LABELS[row.risk]}</span></td><td><span className={blocked ? "tag-blocked" : "tag-open"}>{blocked ? "403 Blocked" : "Allowed"}</span></td><td><span className="tag-decoy">Decoy Active</span></td><td><button className="btn btn-sm" onClick={() => handleToggleBlock(row.ip)}>{blocked ? "שחרר חסימה" : "חסום IP"}</button></td></tr>; })}</tbody></table></div></section>
      </main>
    </div>
  );
}
