(function () { const s = document.createElement('script'); s.src = '/clear.js'; document.head.appendChild(s); })();
const APP = { data: null, sid: null, wk: null, weekKey: 'weeks', render: function () {} };
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = ws => new Date(ws + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const getPw = () => sessionStorage.getItem('hifPw') || '';

document.head.insertAdjacentHTML('beforeend', `<style>
  *{box-sizing:border-box}
  [hidden]{display:none!important}
  body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#f1f5f9;color:#0f172a;padding-bottom:40px}
  .top{background:linear-gradient(135deg,#312e81,#4f46e5 55%,#06b6d4);color:#fff;padding:14px 16px 0;border-radius:0 0 22px 22px}
  .topline{max-width:820px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;padding-bottom:10px}
  .topline .back{color:#e0e7ff;text-decoration:none;font-size:.9rem}
  .top nav{max-width:820px;margin:0 auto;display:flex;flex-wrap:wrap;gap:6px;padding-bottom:14px}
  .top nav a{color:#e0e7ff;text-decoration:none;font-size:.86rem;padding:7px 12px;border-radius:999px;background:rgba(255,255,255,.15)}
  .top nav a.on{background:#fff;color:#312e81;font-weight:700}
  .wrap{max-width:820px;margin:0 auto;padding:14px 16px}
  .bar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px}
  .bar select{flex:1;min-width:200px}
  select,input[type=text],input[type=password],input[type=date]{font:inherit;font-size:.95rem;padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;background:#fff;color:#0f172a;max-width:100%}
  .card select{width:100%;margin-top:6px}
  button{font:inherit;font-size:.9rem;border:0;border-radius:10px;padding:8px 13px;background:#e2e8f0;color:#0f172a;cursor:pointer;margin:3px 4px 3px 0}
  button.primary{background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#fff;font-weight:800;font-size:1rem;padding:13px 20px;border-radius:12px;box-shadow:0 4px 14px rgba(79,70,229,.35);letter-spacing:.01em}
  button.primary:hover{filter:brightness(1.08)}
  button.primary:active{transform:translateY(1px)}
  button.danger{background:#fee2e2;color:#991b1b}
  button.x{background:transparent;color:#64748b;padding:0 4px;font-size:1.05rem;margin:0}
  .actions{display:flex;flex-wrap:wrap;gap:4px;margin:10px 0}
  h3{font-size:.75rem;font-weight:800;color:#4f46e5;text-transform:uppercase;letter-spacing:.08em;margin:22px 4px 8px}
  .card{background:#fff;border-radius:14px;padding:14px;margin:10px 0;box-shadow:0 1px 3px rgba(15,23,42,.06)}
  .tname{font-weight:650;margin-bottom:8px}
  .sub,.desc{font-size:.82rem;color:#64748b}
  .chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:4px}
  .chip{display:inline-flex;align-items:center;gap:6px;background:#eef2ff;color:#3730a3;border-radius:999px;padding:5px 10px;font-size:.9rem}
  .fx{font-size:.82rem;color:#334155;display:inline-flex;align-items:center;gap:3px}
  .empty{color:#94a3b8;font-style:italic;font-size:.9rem}
  .note{background:#fff7ed;color:#9a3412;border-radius:10px;padding:10px 12px;font-size:.9rem}
  .panel{background:#fff;border-radius:14px;padding:6px 12px;box-shadow:0 1px 3px rgba(15,23,42,.06)}
  .chkrow{display:flex;align-items:center;gap:10px;padding:9px 2px;border-bottom:1px solid #e2e8f0}
  .line{background:#fff;border-radius:12px;padding:10px 12px;margin:6px 0;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .line .n{flex:1;min-width:140px}
  .menu{display:grid;gap:10px}
  .tile{background:#fff;border-radius:14px;padding:16px;text-decoration:none;color:#0f172a;box-shadow:0 1px 3px rgba(15,23,42,.06)}
  .tile b{display:block;color:#312e81;margin-bottom:4px}
  .tile span{font-size:.88rem;color:#64748b}
  .ov{position:fixed;inset:0;background:rgba(15,23,42,.5);display:flex;align-items:center;justify-content:center;padding:16px;z-index:50}
  .ovbox{background:#fff;border-radius:16px;padding:22px;width:100%;max-width:360px}
  .ovbox label{display:block;font-size:.8rem;font-weight:700;color:#4f46e5;text-transform:uppercase;letter-spacing:.06em;margin:10px 0 4px}
  .ovbox input,.ovbox select{width:100%}
  .ovbox .row{display:flex;gap:8px;margin-top:14px}
  .ovbox .row button{flex:1;margin:0}
  .err{color:#b91c1c;font-size:.9rem;min-height:1.2em}
</style>`);

async function api(action, data = {}) {
  const r = await fetch('/api/admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: getPw(), action, ...data })
  });
  const text = await r.text();
  let j = {};
  try { j = JSON.parse(text); } catch (e) {}
  if (!r.ok) {
    if (r.status === 401) sessionStorage.removeItem('hifPw');
    throw new Error(j.error || `(${r.status}) ${text.slice(0, 150)}`);
  }
  return j;
}

function showLogin(onOK) {
  document.body.insertAdjacentHTML('afterbegin', `<div class="ov" id="ov"><div class="ovbox">
    <h2 style="margin:0 0 12px;color:#312e81;font-size:1.2rem">Admin login</h2>
    <input id="lpw" type="password" inputmode="numeric" placeholder="Password">
    <button class="primary" id="lgo">Enter</button>
    <p class="err" id="lmsg"></p>
  </div></div>`);
  const go = async () => {
    sessionStorage.setItem('hifPw', $('lpw').value);
    try {
      const d = await api('getAdmin');
      $('ov').remove();
      onOK(d);
    } catch (e) {
      sessionStorage.removeItem('hifPw');
      $('lmsg').textContent = e.message;
    }
  };
  $('lgo').onclick = go;
  $('lpw').onkeydown = e => { if (e.key === 'Enter') go(); };
  $('lpw').focus();
}

function ensureLogin(onOK) {
  if (!getPw()) return showLogin(onOK);
  api('getAdmin').then(onOK).catch(() => {
    sessionStorage.removeItem('hifPw');
    showLogin(onOK);
  });
}

function header(active) {
  const links = [
    ['admin.html', 'Home'],
    ['admin-task.html', 'By task'],
    ['admin-person.html', 'By person'],
    ['admin-people.html', 'People & team'],
    ['admin-tasks.html', 'Services & events'],
    ['admin-attendance.html', 'Attendance'],
    ['admin-newcomers.html', 'Newcomers']
  ];
  return `<div class="top">
    <div class="topline"><strong>HIF Roster · Admin</strong><a class="back" href="/">Roster ↗</a></div>
    <nav>${links.map(([h, t]) => `<a href="${h}" class="${h === active ? 'on' : ''}">${t}</a>`).join('')}</nav>
  </div>`;
}

function isEventSvc(s) {
  return !!s && (s.kind === 'church' || s.kind === 'public');
}

function svcById(id) {
  return (APP.data.services || []).find(s => s.id === id);
}

// Label for the service list. Events show their type and date.
function svcLabel(s) {
  if (s.kind === 'church') return `${s.name} · Church event · ${fmt(s.date)}`;
  if (s.kind === 'public') return `${s.name} · Public event · ${fmt(s.date)}`;
  return s.name;
}

// The dates the page works with. A one-time event has just its own date.
function weekList() {
  const s = svcById(APP.sid);
  if (isEventSvc(s)) {
    const today = APP.data.today;
    const status = s.date > today ? 'future' : s.date === today ? 'current' : 'past';
    return [{ weekStart: s.date, status }];
  }
  return APP.data[APP.weekKey] || APP.data.weeks;
}

// Remember the service or event the admin is working on, so it stays selected after a reload.
function rememberFocus() {
  try {
    localStorage.setItem('hifFocus', JSON.stringify({ sid: APP.sid, wk: APP.wk }));
  } catch (e) {}
}

function bar() {
  const d = APP.data;
  if (!APP.sid) {
    try {
      const saved = JSON.parse(localStorage.getItem('hifFocus') || 'null');
      if (saved && saved.sid && d.services.some(s => s.id === saved.sid)) {
        APP.sid = saved.sid;
        if (saved.wk) APP.wk = saved.wk;
      }
    } catch (e) {}
  }
  if (!d.services.some(s => s.id === APP.sid)) APP.sid = d.services[0] ? d.services[0].id : null;
  const weeks = weekList();
  if (!weeks.some(w => w.weekStart === APP.wk)) {
    const first = weeks.find(w => w.status === 'future') || weeks[0];
    APP.wk = first ? first.weekStart : null;
  }
  const svcOptions = d.services.map(s => `<option value="${esc(s.id)}">${esc(svcLabel(s))}</option>`).join('');
  $('bar').innerHTML = `
    <select id="sSel">${svcOptions}</select>
    <select id="wSel">${weeks.map(w => `<option value="${w.weekStart}">${fmt(w.weekStart)} · ${w.status === 'future' ? 'Upcoming' : w.status === 'current' ? 'This week' : 'Past'}</option>`).join('')}</select>`;
  $('sSel').value = APP.sid || '';
  $('wSel').value = APP.wk || '';
  $('sSel').onchange = () => { APP.sid = $('sSel').value; APP.wk = null; rememberFocus(); bar(); APP.render(); };
  $('wSel').onchange = () => { APP.wk = $('wSel').value; APP.render(); };
}

function boot(active, render) {
  APP.render = render;
  $('hdr').innerHTML = header(active);
  ensureLogin(d => {
    APP.data = d;
    bar();
    $('app').hidden = false;
    render();
  });
}

async function refresh() {
  APP.data = await api('getAdmin');
  bar();
  APP.render();
}

async function act(action, data) {
  try {
    await api(action, data);
    await refresh();
  } catch (e) {
    alert(e.message);
  }
}

// True while the selected date can still be changed.
// Editing is always allowed, for every date, list, and schedule.
function isFuture() {
  return true;
}

function nameOf(id) {
  const p = APP.data.people.find(x => x.id === id) || (APP.data.publicPeople || []).find(x => x.id === id);
  return p ? p.name : '?';
}

function teamIds() {
  const on = new Set(APP.data.team.filter(t => t.serviceId === APP.sid && t.on).map(t => t.personId));
  return APP.data.people
    .filter(p => on.has(p.id) && !p.hidden)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(p => p.id);
}

function actionsHtml() {
  if (!isFuture()) return '<div class="note">This date has passed, so it is read-only.</div>';
  return `<div class="actions">
    <button class="primary" data-act="random">Random assign</button>
    <button data-act="clear">Clear unfixed</button>
    <button class="danger" data-act="reset">Reset this date</button>
  </div>`;
}

async function doRandom() {
  if (!confirm('Randomly assign people to every unfixed spot for this date? Fixed names stay as they are.')) return;
  try {
    const r = await api('randomAssign', { serviceId: APP.sid, weekStart: APP.wk });
    alert(r.unfilled ? r.unfilled + ' spot(s) could not be filled. Not enough available people.' : 'Random assignment done.');
    await refresh();
  } catch (e) {
    alert(e.message);
  }
}

async function doClear() {
  if (!confirm('Clear every unfixed name for this date? Fixed names stay.')) return;
  act('clearUnfixed', { serviceId: APP.sid, weekStart: APP.wk });
}

async function doReset() {
  if (!confirm('Remove ALL names for this date, including fixed ones?')) return;
  act('resetWeek', { serviceId: APP.sid, weekStart: APP.wk });
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const a = b.dataset.act;
  if (a === 'random') return doRandom();
  if (a === 'clear') return doClear();
  if (a === 'reset') return doReset();
  if (a === 'remove') {
    act('removeFromTask', { serviceId: APP.sid, weekStart: APP.wk, taskId: b.dataset.task, personId: b.dataset.person });
  }
});

document.addEventListener('change', e => {
  const el = e.target;
  const a = el.dataset.act;
  if (a === 'fix') {
    act('setFixed', { serviceId: APP.sid, weekStart: APP.wk, taskId: el.dataset.task, personId: el.dataset.person, fixed: el.checked });
  } else if (a === 'addToTask' && el.value) {
    act('addToTask', { serviceId: APP.sid, weekStart: APP.wk, taskId: el.dataset.task, personId: el.value });
  } else if (a === 'addToPerson' && el.value) {
    act('addToTask', { serviceId: APP.sid, weekStart: APP.wk, taskId: el.value, personId: el.dataset.person });
  }
});

// Dialog to create a one-time event: name, type (church or public), and date.
function eventDialog() {
  const today = APP.data.today;
  document.body.insertAdjacentHTML('beforeend', `<div class="ov" id="evOv"><div class="ovbox">
    <h2 style="margin:0 0 6px;color:#312e81;font-size:1.15rem">New one-time event</h2>
    <label for="evName">Event name</label>
    <input id="evName" type="text" placeholder="e.g. New Year Crossover Service" autocomplete="off">
    <label for="evKind">Type</label>
    <select id="evKind">
      <option value="church">Church event (members)</option>
      <option value="public">Public event (open to the public)</option>
    </select>
    <label for="evDate">Date</label>
    <input id="evDate" type="date" min="${today}" value="${today}">
    <p class="err" id="evMsg"></p>
    <div class="row">
      <button id="evCancel">Cancel</button>
      <button class="primary" id="evSave">Create event</button>
    </div>
  </div></div>`);
  $('evCancel').onclick = () => $('evOv').remove();
  $('evSave').onclick = async () => {
    const name = $('evName').value.trim();
    const kind = $('evKind').value;
    const date = $('evDate').value;
    if (!name) { $('evMsg').textContent = 'Please type the event name.'; return; }
    if (!date) { $('evMsg').textContent = 'Please choose a date.'; return; }
    try {
      await api('addEvent', { name, kind, date });
      $('evOv').remove();
      APP.sid = null;
      await refresh();
      const created = (APP.data.services || []).find(s => s.name === name && s.date === date);
      if (created) { APP.sid = created.id; APP.wk = created.date; bar(); APP.render(); }
    } catch (e) {
      $('evMsg').textContent = e.message;
    }
  };
  $('evName').focus();
}
