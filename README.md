# honeynet-in-a-box
# 🛡️ HoneyNet-in-a-Box (SafePlay Hackathon)

An active defense system powered by **Deception Technology** for real-time intrusion detection, attacker containment, and AI-driven behavioral analysis — with **Zero False Positives**.

---

## 🎯 Problem & Solution
Security teams are overwhelmed by thousands of false positives and often detect breaches only after damage is done. **HoneyNet-in-a-Box** deploys decoy assets (**Honeypots**) that no legitimate user has any reason to access. Any interaction with a decoy is therefore 100% malicious, analyzed in real time using the **Gemini API**, and contained automatically or manually via a cross-platform (**macOS** and **Windows**) application-level block — with no Root/Admin privileges or heavy virtual machines required.

---

## 🏗️ System Architecture & Components

- **`honeypot/`** — Simulated SSH server in Python (`paramiko`) listening on port `2222`, providing a fake shell and filesystem, checking the IP blocklist before accepting connections, streaming events to the backend, and immediately disconnecting blocked sessions.
- **`backend/`** — `FastAPI` service managing `WebSockets`, an application-level IP blacklist (with automatic blocking on `CRITICAL` risk), command analysis in Hebrew via the **Gemini API** with a local fallback dictionary (if response time exceeds 2 seconds), and a `/reset` endpoint for demo runs. Optional bonus: a decoy web login sensor at `/admin-login`.
- **`frontend/`** — Live Dark Mode SOC dashboard displaying status metrics, a live attacker terminal stream, AI explanations and risk badges, manual IP block/unblock controls, and a `Reset Demo` button.
- **`demo/`** — Automated attack script for the live stage demo, cross-platform/network test notes (macOS & Windows), and pitch deck materials.

---

## 📁 Repository Structure

```text
honeynet-in-a-box/
├── honeypot/       # Simulated SSH server and fake shell
├── backend/        # FastAPI server, WebSockets, block engine, and Gemini API integration
├── frontend/       # Live SOC dashboard (Dark Mode)
├── demo/           # Demo attack script, test notes, and pitch deck
├── TASKS.md        # Team task breakdown and Git workflow
└── README.md       # Project overview and API contract
