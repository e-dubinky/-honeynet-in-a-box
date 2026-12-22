# NovaCredit · HoneyNet-in-a-Box

Local demonstration of authorized access to synthetic cardholder records. Run it independently of the SOC console. Flask serves the interface and JSON API on the same origin. SQLite keeps data local. No external scripts, fonts, financial APIs or build step are needed.

## Team quick start

Use Python 3.11 or newer. Get the shared demo password from the team privately. Each teammate runs setup once on their own computer. You can keep your existing database. Stop any running NovaCredit server with **Ctrl+C** first.

### 1. Update and start

Open a terminal in the HoneyNet repository root. Use the block for your computer. If Git reports a conflict or local changes, stop and resolve that before continuing.

**macOS — Terminal**

```sh
git switch main
git pull --ff-only origin main
cd novacredit
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python app.py --setup-demo
```

**Windows — PowerShell**

```powershell
git switch main
git pull --ff-only origin main
cd novacredit
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app.py --setup-demo
```

These commands also work with an existing virtual environment. No activation script or manual file editing is needed. If you previously set NOVA_DB, keep it pointed at the same file.

### 2. Log in

Enter the same shared password twice when prompted. Typing is invisible. Setup saves it privately on this computer and starts NovaCredit. Leave the terminal open.

- Open http://127.0.0.1:5088/#login on this computer.
- Enter `team@nova.test` and the shared password.
- Stop the server with **Ctrl+C** when finished.

### Next time

From the `novacredit` directory, start with `.venv/bin/python app.py` (macOS) or `.\.venv\Scripts\python.exe app.py` (Windows). If the team changes the password, each teammate should stop the server and run the same command with `--setup-demo` again. Passwords do not travel through Git.

### If login fails

1. Check the database path printed at startup. The default is `nova.sqlite3` in your working directory. Start with `app.py` so initialization runs.
2. Check for an old password in browser autofill. After six failed attempts in one minute, wait a full minute before retrying. Changing the password does not clear the limit.
3. If setup says the variable is already set, use the normal start command to use that value. To use interactive setup instead, run `unset NOVA_DEMO_PASSWORD` on macOS or `Remove-Item Env:NOVA_DEMO_PASSWORD` in PowerShell, then run setup again.
4. If you lost the shared password, get it privately from the team and repeat setup. Do not delete the database.

### Security and standalone recovery

Use a unique, single-line demo password of 12–150 characters. The setup command writes `novacredit/.env` with access restricted to the current user. The file contains the plaintext secret. Never share it, force-add it to Git or put the password on the command line. Only NOVA_DEMO_PASSWORD is read from this file. A process environment value takes priority. Other NovaCredit options come from the process environment.

On startup a changed shared password updates the operator's hash, revokes that operator's sessions and records a local audit event. Unchanged passwords leave sessions intact. Shared logins do not distinguish teammates in the audit log.

Without shared configuration, first launch uses NOVA_PASSWORD or prints a random local password once. Existing databases keep their saved hash. For standalone recovery, stop the server and run the normal start command with `--reset-password`, then start normally. To leave shared mode first, unset the environment variable and move the private `.env` file to a secure location outside the repository. Removing configuration alone does not revert the last password.

Keep this simulation on a trusted workstation. Do not expose the loopback HTTP server through a tunnel or bind it to the LAN. Never enter real customer data.

## Architecture and configuration

Flask serves the local HTML shell, CSS, Geist font, graphics and vanilla JavaScript. Browser hash routes render the public pages and the operator workspace. Same-origin JSON requests use the session cookie. The server enforces operator authorization on each protected API call and opens a SQLite connection per request. No Node build or frontend server is needed. The public product illustrations are examples. Dashboard totals and counts come from the API. The chart aggregates UTC calendar dates. The full period covers every returned day. Shorter ranges use the latest 7 or 14 daily buckets. Customer search waits 300 ms after typing. Enter submits immediately. Audit filtering searches paginated events in the browser.

No environment variables are required for the app.

| Variable | Default | Use |
| --- | --- | --- |
| NOVA_DB | nova.sqlite3 in the working directory | Use a private local path outside version control. An empty file initializes a new demo. |
| NOVA_DEMO_PASSWORD | Unset | Shared password for both new and existing installations. Overrides NOVA_PASSWORD. |
| NOVA_PASSWORD | Generated on first run | Initial operator password, 12–150 characters. It does not rotate an existing password. |
| NOVA_SOC | Off | Only 1 enables loopback event forwarding. |

## SQLite schema

| Object | Fields and relationships |
| --- | --- |
| users | id, unique email, password hash, role |
| sessions | token digest, user_id referencing users, expiry in Unix seconds |
| customers | id, name, unique national_id, dob, phone, unique email, address, joined |
| accounts | number, unique customer referencing customers, status, credit_limit |
| cards | id, account referencing accounts, product, masked last four, expiry |
| transactions | id, card referencing cards, merchant, amount, posted. Indexed by card and time. |
| audit | id, time, optional actor referencing users, action, target, ip |
| portfolio view | Joins customers, accounts, cards and purchases. Computes available credit per card. |

The demo seeds exactly one card per account. The API uses the account status for both. It supports no separate card status. Adding multiple cards would require revisiting dashboard counts and the portfolio view.

## Presentation walkthrough

1. Explore the three fictional products and enter the staff workspace.
2. Review the 30-day snapshot. Search for Avery or filter by account status. Select a name to open the profile.
3. Change an active account to Frozen and verify the dashboard count. Restore its original status after the demo.
4. Open Audit log to see the lookup and status events. Refresh the page to see events from other sessions. Sign out and revisit a protected view to demonstrate access denial.

The first run generates 160 customers, one account and card per customer, and 2,053 purchases in integer USD cents. Available credit equals the limit minus recorded purchases. The account status governs its card. Dates are relative to initialization. No full card numbers, CVVs or payment tokens exist. Names are combinations of fictional fixtures and may coincidentally match a person. IDs use TEST-ID and DEMO-AC prefixes, phone numbers use an invalid area code, and emails end in .test.

## Monitoring

SQLite audit records include UTC time, operator when known, source IP, action and optional customer key. Search terms, passwords, cookies and profile contents are omitted. Audit reads do not generate recursive events. Login throttling begins after six failed attempts per IP in one minute.

Forwarding is off by default. To opt in, start the team's local event receiver and launch with `NOVA_SOC=1 python app.py`. This follows the Python honeypot's POST contract at http://127.0.0.1:8000/event using attacker_ip, timestamp, event_type (COMMAND), command (NovaCredit plus action), and target_asset. The field attacker_ip identifies the local client even for authorized events. Treat these as demo activity. Check the receiver's blocking and external analysis settings first. Local commits precede forwarding. Delivery is best effort with a 400 ms timeout and no retry.

### Local integration check

The receiver in `backend/main.py` at commit `81cfa8b` accepts POST /event and returns HTTP 201. NovaCredit sends events only. It does not consume the HoneyNet blocklist or a WebSocket feed.

1. From the repository root in a separate terminal, use the receiver team's environment or create a temporary Python 3.11+ virtual environment. Install the receiver dependencies there. The commands below use a POSIX shell.

   ```sh
   python3 -m venv /tmp/novacredit-receiver-venv
   source /tmp/novacredit-receiver-venv/bin/activate
   python -m pip install fastapi uvicorn python-dotenv
   MONGO_URI='' PYTHON_DOTENV_DISABLED=1 python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
   ```

2. Stop any standalone NovaCredit instance. From the activated NovaCredit environment in `novacredit/`, run `NOVA_SOC=1 python app.py`. In PowerShell, set `$env:NOVA_SOC='1'` before running `python app.py`. For the receiver, set `$env:PYTHON_DOTENV_DISABLED='1'` and remove any MONGO_URI from that terminal's environment before starting Uvicorn.
3. Sign in, search for Avery, open a customer and sign out. Compare the events at http://127.0.0.1:8000/status with the NovaCredit audit log. Expect commands prefixed with NovaCredit and no new blocked IPs from these actions.
4. Stop both servers with Ctrl+C. Clear NOVA_SOC or use a fresh terminal to resume standalone operation. Receiver memory clears at shutdown. The SQLite audit log persists. No external database or AI service is needed.

### Two receiver limitations for the SOC team

- **Risk classification.** The receiver applies generic shell rules to NovaCredit commands. In the tested flow, even authorized actions appeared as MEDIUM risk. Use the NovaCredit command prefix to distinguish demo traffic during triage. This rating alone is not evidence of an intrusion.
- **Customer correlation.** The receiver accepts `target_asset` but omits it from the stored event and GET /status. Match the command, timestamp and source IP to the local audit log for the synthetic customer key. Do not embed profile data in the command.

## JSON API

All routes except login require an operator session. Send JSON, the X-Nova header set to 1 and a matching Origin on writes. The browser handles the HttpOnly SameSite=Strict cookie. Sessions expire after one hour and are revoked on logout. Responses use no-store. Errors contain an error string. Typical statuses include 400 for invalid input, 401 for missing or expired sessions, 403 for forbidden access, 404 for unknown keys and 429 for throttling.

| Method | Path | Request and result |
| --- | --- | --- |
| POST | /api/login | email and password strings. Sets a fresh session cookie. |
| POST | /api/logout | Empty object. Revokes the current session. |
| GET | /api/dashboard | stats, daily volume and purchase counts, seven recent transactions |
| GET | /api/customers | Optional q (up to 80 characters in name, ID or email), status and page. Returns items and total. |
| GET | /api/customers/NC-1001 | Replace NC-1001 with the customer key. Returns customer, account and card fields plus transactions newest first. |
| PATCH | /api/customers/NC-1001 | Send {"status":"Frozen"}. Allowed values are Active, Frozen and Pending. |
| GET | /api/audit | Optional page. Returns items newest first and total. |

Pages are one-based with ten items each. All monetary values in JSON are cents. Timestamps use UTC. The browser presents transaction times in local time.

## Verification

From `novacredit/`, run `.venv/bin/python -m unittest -v` on macOS or `.\.venv\Scripts\python.exe -m unittest -v` on Windows. Tests create isolated temporary databases and simulate an offline receiver. For optional browser tests, install Node.js and Google Chrome. Run `npm install --no-save --package-lock=false playwright axe-core` in a disposable checkout of the component. Set NOVA_AXE to the absolute path of `node_modules/axe-core/axe.min.js` to enable accessibility checks. Start the demo, provide NOVA_PASS through the environment and run `node browser-test.cjs`. NOVA_PREVIEW selects a screenshot directory. NOVA_EXTENDED=1 adds tablet and laptop checks. NOVA_URL selects a loopback test server with a trailing slash. Only set NOVA_TEST_COPY=1 against a disposable test database, since it exercises a status change and restoration. This test creates audit events in the running demo and signs out at the end.
