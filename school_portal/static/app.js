const root = document.querySelector('#root');
const notice = document.querySelector('#notice');

const paths = {
  shield: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  users: 'M15 21v-2a6 6 0 0 0-12 0v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M17 4q6 3 0 7m1 4q4 1 4 6',
  book: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20',
  calendar: 'M3 5h18v16H3zM3 10h18M7 3v4m10-4v4',
  logout: 'M10 4H4v16h6m-1-8h13m-5-5 5 5-5 5',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 7a4 4 0 1 1 0 8 4 4 0 0 1 0-8'
};

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const icon = name => `<svg aria-hidden="true" class="icon" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`;
const mark = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 1 9l11 6 9-4.91V17h2V9L12 3zm0 13L4 11.63V16c0 2.76 3.58 5 8 5s8-2.24 8-5v-4.37L12 16z"/></svg>`;
const logo = `<a class="logo" href="#home">${mark}Oakridge School</a>`;
const disclosure = `<small class="simulation">${icon('shield')} HoneyNet-in-a-Box · Protected Portal</small>`;

let portalData = { students: [], teachers: [], schedule: [] };
let toastTimer;

function toast(msg) {
  notice.textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (notice.textContent = ''), 3500);
}

function renderHome() {
  root.innerHTML = `
    <div class="sky">
      <header class="wrap">
        ${logo}
        <nav>
          <a href="#home">Home</a>
          <a href="#login" class="btn glass">${icon('lock')} Staff & Parents Login</a>
        </nav>
      </header>
      <section class="hero wrap">
        <div class="pitch">
          <h1>A safe school day<br>for <em>Grades 1–8</em></h1>
          <p>Everything parents and teachers need in one place: class schedules, student & parent contacts, daily attendance, school trips, and important updates.</p>
          <div class="actions">
            <a class="btn" href="#login">Open School Portal ${icon('arrow')}</a>
          </div>
        </div>
        <div class="stage-card">
          <h3>Upcoming Trips & Events</h3>
          <div class="mini-row"><span>Parent-Teacher Evening</span><strong>Jan 12 · 17:30</strong></div>
          <div class="mini-row"><span>Annual Trip (Grades 4–8)</span><strong>Jan 19 · 08:00</strong></div>
          <div class="mini-row"><span>Winter Sports Day</span><strong>Jan 28 · 09:00</strong></div>
          <div class="mini-row"><span>Emergency Office Line</span><strong>08-912-3456</strong></div>
        </div>
      </section>
      <div class="benefits wrap">
        <span>${icon('shield')} Child Privacy & Safety</span>
        <span>${icon('users')} Parent Contacts</span>
        <span>${icon('book')} Homeroom Teachers</span>
        <span>${icon('calendar')} Trips & Class Schedule</span>
      </div>
    </div>
  `;
}

function renderLogin() {
  root.innerHTML = `
    <section class="signin">
      <div class="login-side">
        ${logo}
        <form id="loginForm">
          <h1>Demo-Only Login</h1>
          <p class="sub">Enter your staff credentials to access Grades 1–8 records.</p>
          <div class="field">${icon('user')}<input id="username" name="username" type="text" placeholder="Username" required autocomplete="username" /></div>
          <div class="field">${icon('lock')}<input id="password" name="password" type="password" placeholder="Password" required autocomplete="current-password" /></div>
          <p role="alert" id="loginError"></p>
          <button type="submit" class="btn">Sign In</button>
        </form>
        ${disclosure}
      </div>
      <div class="immersive">
        <div class="immersive-box">
          <h2>Protected School Network</h2>
          <p>Authorized staff gain access to live student, parent, and homeroom records. Suspicious or unauthorized access attempts are monitored and redirected transparently.</p>
        </div>
      </div>
    </section>
  `;

  document.getElementById('loginForm').onsubmit = async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('loginError');
    errEl.textContent = '';

    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value;

    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });

    if (!res.ok) {
      errEl.textContent = 'Invalid username or password.';
      return;
    }

    const data = await res.json();
    localStorage.setItem('portal_token', data.token);
    location.hash = 'students';
  };
}

async function fetchPortalData() {
  const token = localStorage.getItem('portal_token') || '';
  const res = await fetch('/api/portal-data', {
    headers: { Authorization: `Bearer ${token}` },
  });
  portalData = await res.json();
}

function tableHtml(section) {
  if (section === 'students') {
    return `
      <h3>Students & Parent Contacts (Grades 1–8)</h3>
      <div class="scroll">
        <table>
          <thead><tr><th>ID</th><th>Student Name</th><th>Grade</th><th>Parent Name</th><th>Parent Phone</th><th>Address</th></tr></thead>
          <tbody>
            ${portalData.students.map(s => `
              <tr>
                <td>${escapeHtml(s.id)}</td>
                <td><strong>${escapeHtml(s.name)}</strong></td>
                <td><span class="badge">${escapeHtml(s.grade)}</span></td>
                <td>${escapeHtml(s.parent_name)}</td>
                <td>${escapeHtml(s.parent_phone)}</td>
                <td>${escapeHtml(s.address)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }
  if (section === 'teachers') {
    return `
      <h3>Homeroom Teachers & Staff</h3>
      <div class="scroll">
        <table>
          <thead><tr><th>ID</th><th>Name</th><th>Role / Subject</th><th>Phone</th><th>Room</th></tr></thead>
          <tbody>
            ${portalData.teachers.map(t => `
              <tr>
                <td>${escapeHtml(t.id)}</td>
                <td><strong>${escapeHtml(t.name)}</strong></td>
                <td><span class="badge">${escapeHtml(t.subject)}</span></td>
                <td>${escapeHtml(t.phone)}</td>
                <td>${escapeHtml(t.room)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }
  return `
    <h3>Weekly Class Schedule</h3>
    <div class="scroll">
      <table>
        <thead><tr><th>Day</th><th>Hour</th><th>Subject</th><th>Teacher</th><th>Room</th></tr></thead>
        <tbody>
          ${portalData.schedule.map(c => `
            <tr>
              <td>${escapeHtml(c.day)}</td>
              <td>${escapeHtml(c.hour)}</td>
              <td><strong>${escapeHtml(c.subject)}</strong></td>
              <td>${escapeHtml(c.teacher)}</td>
              <td>${escapeHtml(c.room)}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

async function renderWorkspace(section) {
  await fetchPortalData();
  const titles = {
    students: ['Students & Parents', 'Directory of enrolled pupils (Grades 1–8) and guardian contacts'],
    teachers: ['Teachers & Staff', 'Homeroom teachers, subjects, and classroom assignments'],
    schedule: ['Weekly Schedule', 'Active class timetable across Grades 1–8'],
  };
  const [title, sub] = titles[section] || titles.students;

  root.innerHTML = `
    <div class="workspace">
      <aside>
        ${logo}
        <nav class="links">
          <a href="#students" ${section === 'students' ? 'aria-current="page"' : ''}>${icon('users')} Students</a>
          <a href="#teachers" ${section === 'teachers' ? 'aria-current="page"' : ''}>${icon('book')} Teachers</a>
          <a href="#schedule" ${section === 'schedule' ? 'aria-current="page"' : ''}>${icon('calendar')} Schedule</a>
        </nav>
        ${disclosure}
        <button id="logoutBtn">${icon('logout')} Sign out</button>
      </aside>
      <div class="content">
        <div class="heading">
          <div>
            <h1>${title}</h1>
            <small>${sub}</small>
          </div>
        </div>
        <div class="metrics">
          <section class="panel"><small>Enrolled Students</small><strong>${portalData.students.length}</strong></section>
          <section class="panel"><small>Attendance Today</small><strong>96%</strong></section>
          <section class="panel"><small>Scheduled Classes</small><strong>${portalData.schedule.length}</strong></section>
        </div>
        <section class="panel records">
          ${tableHtml(section)}
        </section>
      </div>
    </div>
  `;

  document.getElementById('logoutBtn').onclick = () => {
    localStorage.removeItem('portal_token');
    toast('Signed out');
    location.hash = 'home';
  };
}

function render() {
  const hash = (location.hash || '#home').slice(1);
  if (hash === 'login') return renderLogin();
  if (['students', 'teachers', 'schedule'].includes(hash)) return renderWorkspace(hash);
  renderHome();
}

window.onhashchange = render;
render();