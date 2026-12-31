const db = require('../lib/sheets');
const W = require('../lib/weeks');

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const TABS = ['People', 'PublicPeople', 'Services', 'Team', 'Tasks', 'Schedule', 'Attendance', 'Submissions', 'Newcomers'];
const attempts = new Map();

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function guard(req, pw) {
  if (!ADMIN_PASSWORD) throw httpError(500, 'The admin password is not set in Vercel yet.');
  const ip = String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  const a = attempts.get(ip) || { n: 0, until: 0 };
  if (Date.now() < a.until) throw httpError(429, 'Too many wrong attempts. Try again in a few minutes.');
  if (String(pw) === ADMIN_PASSWORD) { attempts.delete(ip); return; }
  a.n += 1;
  if (a.n >= 5) { a.until = Date.now() + 10 * 60000; a.n = 0; }
  attempts.set(ip, a);
  throw httpError(401, 'Wrong password.');
}

const clean = s => String(s == null ? '' : s).trim();
const parts = s => String(s || '').split('|').filter(Boolean);
const isEvent = s => !!s && (s.kind === 'church' || s.kind === 'public');
const isPublicEvent = s => !!s && s.kind === 'public';
const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function run(b, d, info) {
  const out = () => ({
    today: info.today,
    people: d.People,
    publicPeople: d.PublicPeople,
    services: d.Services,
    team: d.Team,
    tasks: d.Tasks,
    schedule: d.Schedule,
    attendance: d.Attendance,
    submissions: d.Submissions,
    newcomers: d.Newcomers,
    weeks: info.weeks,
    attWeeks: W.attendanceWeeks(info)
  });
  const needOpen = ws => {
    if (!W.isOpen(ws, info)) throw httpError(400, 'This date is closed. Only the current and upcoming dates can be changed.');
  };
  const svcOf = sid => d.Services.find(s => s.id === sid);
  const addNewPerson = name => {
    const p = { id: db.newId('p'), name, hidden: false };
    d.People.push(p);
    d.Services.filter(s => !isPublicEvent(s)).forEach(s => d.Team.push({ serviceId: s.id, personId: p.id, on: true }));
    return p;
  };
  const addNewPublic = name => {
    const p = { id: db.newId('q'), name, hidden: false };
    d.PublicPeople.push(p);
    return p;
  };
  // Finding a hidden person brings them back, so a name typed again is not lost.
  const findChurch = name => {
    const p = d.People.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (p && p.hidden) {
      p.hidden = false;
      d.Services.filter(s => !isPublicEvent(s)).forEach(s => {
        const t = d.Team.find(x => x.serviceId === s.id && x.personId === p.id);
        if (t) t.on = true; else d.Team.push({ serviceId: s.id, personId: p.id, on: true });
      });
    }
    return p;
  };
  const findPublic = name => {
    const p = d.PublicPeople.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (p && p.hidden) p.hidden = false;
    return p;
  };
  const rowFor = (sid, wk, pid) =>
    d.Attendance.find(a => a.serviceId === sid && a.weekStart === wk && a.personId === pid);
  const setAtt = (sid, wk, pid, source, present) => {
    const r = rowFor(sid, wk, pid);
    if (r) { if (present !== undefined) r.present = present; return; }
    d.Attendance.push({ serviceId: sid, weekStart: wk, personId: pid, source, present: present !== false });
  };
  const ensureNewcomer = (pid, sid, wk) => {
    if (d.Newcomers.some(n => n.personId === pid)) return;
    const p = d.People.find(x => x.id === pid);
    d.Newcomers.push({
      personId: pid,
      name: p ? p.name : '',
      firstWeek: wk,
      firstService: sid,
      followedUp: false,
      notes: '',
      addedAt: new Date().toISOString()
    });
  };

  switch (b.action) {
    case 'getAdmin':
      return out();

    // ---------- Services and events ----------

    case 'addEvent': {
      const name = clean(b.name);
      if (!name) throw httpError(400, 'Event name is required.');
      if (!['church', 'public'].includes(b.kind)) throw httpError(400, 'Choose Church event or Public event.');
      if (!validDate(b.date)) throw httpError(400, 'Choose a date.');
      if (b.date < info.today) throw httpError(400, 'The date has already passed. Choose today or a later date.');
      const s = { id: db.newId('s'), name, kind: b.kind, date: b.date };
      d.Services.push(s);
      if (b.kind === 'church') {
        d.People.forEach(p => d.Team.push({ serviceId: s.id, personId: p.id, on: !p.hidden }));
        await db.write('Team', d.Team);
      }
      await db.write('Services', d.Services);
      return { ok: true };
    }

    case 'addService': {
      const name = clean(b.name);
      if (!name) throw httpError(400, 'Name is required.');
      const s = { id: db.newId('s'), name, kind: 'service', date: '' };
      d.Services.push(s);
      d.People.forEach(p => d.Team.push({ serviceId: s.id, personId: p.id, on: !p.hidden }));
      await db.write('Services', d.Services);
      await db.write('Team', d.Team);
      return { ok: true };
    }

    case 'renameService': {
      const s = d.Services.find(x => x.id === b.id);
      if (!s) throw httpError(404, 'Service not found.');
      s.name = clean(b.name) || s.name;
      await db.write('Services', d.Services);
      return { ok: true };
    }

    case 'deleteService': {
      d.Services = d.Services.filter(s => s.id !== b.id);
      d.Team = d.Team.filter(t => t.serviceId !== b.id);
      d.Tasks = d.Tasks.filter(t => t.serviceId !== b.id);
      d.Schedule = d.Schedule.filter(r => r.serviceId !== b.id);
      // Attendance history is kept. Only pending submissions for this service are removed.
      d.Submissions = d.Submissions.filter(s => s.serviceId !== b.id);
      await db.write('Services', d.Services);
      await db.write('Team', d.Team);
      await db.write('Tasks', d.Tasks);
      await db.write('Schedule', d.Schedule);
      await db.write('Submissions', d.Submissions);
      return { ok: true };
    }

    // ---------- Church people ----------

    case 'addPerson': {
      const name = clean(b.name);
      if (!name) throw httpError(400, 'Name is required.');
      addNewPerson(name);
      await db.write('People', d.People);
      await db.write('Team', d.Team);
      return { ok: true };
    }

    case 'renamePerson': {
      const p = d.People.find(x => x.id === b.id);
      if (!p) throw httpError(404, 'Person not found.');
      const name = clean(b.name);
      if (!name) throw httpError(400, 'Name is required.');
      p.name = name;
      d.Newcomers.forEach(n => { if (n.personId === p.id) n.name = name; });
      await db.write('People', d.People);
      await db.write('Newcomers', d.Newcomers);
      return { ok: true };
    }

    case 'hidePerson': {
      const p = d.People.find(x => x.id === b.id);
      if (!p) throw httpError(404, 'Person not found.');
      p.hidden = true;
      d.Team.forEach(t => { if (t.personId === b.id) t.on = false; });
      d.Schedule = d.Schedule.filter(r => !(r.personId === b.id && W.isOpen(r.weekStart, info)));
      d.Submissions.forEach(s => {
        s.personIds = parts(s.personIds).filter(id => id !== b.id).join('|');
      });
      await db.write('People', d.People);
      await db.write('Team', d.Team);
      await db.write('Schedule', d.Schedule);
      await db.write('Submissions', d.Submissions);
      return { ok: true };
    }

    case 'restorePerson': {
      const p = d.People.find(x => x.id === b.id);
      if (!p) throw httpError(404, 'Person not found.');
      p.hidden = false;
      await db.write('People', d.People);
      return { ok: true };
    }

    case 'setTeam': {
      let t = d.Team.find(x => x.serviceId === b.serviceId && x.personId === b.personId);
      if (!t) {
        t = { serviceId: b.serviceId, personId: b.personId, on: false };
        d.Team.push(t);
      }
      t.on = !!b.on;
      if (!t.on) {
        d.Schedule = d.Schedule.filter(r => !(r.serviceId === b.serviceId && r.personId === b.personId && W.isOpen(r.weekStart, info)));
      }
      await db.write('Team', d.Team);
      await db.write('Schedule', d.Schedule);
      return { ok: true };
    }

    case 'turnOffAll': {
      d.Team.forEach(t => { if (t.serviceId === b.serviceId) t.on = false; });
      d.Schedule = d.Schedule.filter(r => !(r.serviceId === b.serviceId && W.isOpen(r.weekStart, info)));
      await db.write('Team', d.Team);
      await db.write('Schedule', d.Schedule);
      return { ok: true };
    }

    // ---------- Public list (for public events) ----------

    case 'addPublicPerson': {
      const name = clean(b.name);
      if (!name) throw httpError(400, 'Name is required.');
      const existing = findPublic(name);
      if (!existing) addNewPublic(name);
      await db.write('PublicPeople', d.PublicPeople);
      return { ok: true };
    }

    case 'renamePublicPerson': {
      const p = d.PublicPeople.find(x => x.id === b.id);
      if (!p) throw httpError(404, 'Person not found.');
      const name = clean(b.name);
      if (!name) throw httpError(400, 'Name is required.');
      p.name = name;
      await db.write('PublicPeople', d.PublicPeople);
      return { ok: true };
    }

    case 'hidePublicPerson': {
      const p = d.PublicPeople.find(x => x.id === b.id);
      if (!p) throw httpError(404, 'Person not found.');
      p.hidden = true;
      await db.write('PublicPeople', d.PublicPeople);
      return { ok: true };
    }

    case 'restorePublicPerson': {
      const p = d.PublicPeople.find(x => x.id === b.id);
      if (!p) throw httpError(404, 'Person not found.');
      p.hidden = false;
      await db.write('PublicPeople', d.PublicPeople);
      return { ok: true };
    }

    // ---------- Tasks and schedule (weekly services and church events) ----------

    case 'saveTask': {
      const t0 = b.task || {};
      const name = clean(t0.name);
      if (!name) throw httpError(400, 'Task name is required.');
      let t = t0.id ? d.Tasks.find(x => x.id === t0.id) : null;
      if (t0.id && !t) throw httpError(404, 'Task not found.');
      if (!t) {
        if (!svcOf(t0.serviceId)) throw httpError(400, 'Choose a service first.');
        t = { id: db.newId('t'), serviceId: t0.serviceId };
        d.Tasks.push(t);
      }
      Object.assign(t, { group: '', name, description: clean(t0.description), slots: 1 });
      await db.write('Tasks', d.Tasks);
      return { ok: true };
    }

    case 'deleteTask': {
      d.Tasks = d.Tasks.filter(t => t.id !== b.id);
      d.Schedule = d.Schedule.filter(r => r.taskId !== b.id);
      await db.write('Tasks', d.Tasks);
      await db.write('Schedule', d.Schedule);
      return { ok: true };
    }

    case 'addToTask': {
      needOpen(b.weekStart);
      const task = d.Tasks.find(t => t.id === b.taskId && t.serviceId === b.serviceId);
      if (!task) throw httpError(404, 'Task not found in this service.');
      const onTeam = d.Team.some(t => t.serviceId === b.serviceId && t.personId === b.personId && t.on);
      if (!onTeam) throw httpError(400, 'That person is turned off in this service. Turn them on under People & team.');
      const exists = d.Schedule.some(r =>
        r.serviceId === b.serviceId && r.weekStart === b.weekStart && r.taskId === b.taskId && r.personId === b.personId);
      if (!exists) {
        d.Schedule.push({ serviceId: b.serviceId, weekStart: b.weekStart, taskId: b.taskId, personId: b.personId, fixed: false });
        await db.write('Schedule', d.Schedule);
      }
      return { ok: true };
    }

    case 'removeFromTask': {
      needOpen(b.weekStart);
      d.Schedule = d.Schedule.filter(r => !(
        r.serviceId === b.serviceId && r.weekStart === b.weekStart &&
        r.taskId === b.taskId && r.personId === b.personId));
      await db.write('Schedule', d.Schedule);
      return { ok: true };
    }

    case 'setFixed': {
      needOpen(b.weekStart);
      const row = d.Schedule.find(r =>
        r.serviceId === b.serviceId && r.weekStart === b.weekStart &&
        r.taskId === b.taskId && r.personId === b.personId);
      if (!row) throw httpError(404, 'That name is not on this task.');
      row.fixed = !!b.fixed;
      await db.write('Schedule', d.Schedule);
      return { ok: true };
    }

    case 'randomAssign': {
      needOpen(b.weekStart);
      const sid = b.serviceId, wk = b.weekStart;
      const tasks = d.Tasks.filter(t => t.serviceId === sid);
      const onIds = d.Team.filter(t => t.serviceId === sid && t.on).map(t => t.personId);
      const inWeek = d.Schedule.filter(r => r.serviceId === sid && r.weekStart === wk);
      const others = d.Schedule.filter(r => !(r.serviceId === sid && r.weekStart === wk));
      const kept = inWeek.filter(r => r.fixed);
      const busy = new Set(kept.map(r => r.personId));
      const pool = shuffle(onIds.filter(id => !busy.has(id)));
      const added = [];
      let unfilled = 0;
      tasks.forEach(t => {
        const have = kept.filter(r => r.taskId === t.id).length;
        // Random assign fills a task only if nobody is on it yet. Multiple people can still be added by hand.
        const need = have > 0 ? 0 : 1;
        for (let i = 0; i < need; i++) {
          if (pool.length) {
            added.push({ serviceId: sid, weekStart: wk, taskId: t.id, personId: pool.pop(), fixed: false });
          } else {
            unfilled++;
          }
        }
      });
      d.Schedule = others.concat(kept, added);
      await db.write('Schedule', d.Schedule);
      return { unfilled };
    }

    case 'clearUnfixed': {
      needOpen(b.weekStart);
      d.Schedule = d.Schedule.filter(r => !(
        r.serviceId === b.serviceId && r.weekStart === b.weekStart && !r.fixed));
      await db.write('Schedule', d.Schedule);
      return { ok: true };
    }

    case 'resetWeek': {
      needOpen(b.weekStart);
      d.Schedule = d.Schedule.filter(r => !(
        r.serviceId === b.serviceId && r.weekStart === b.weekStart));
      await db.write('Schedule', d.Schedule);
      return { ok: true };
    }

    // ---------- Attendance and registration ----------

    // Register a person on a public event's own list (not checked in yet).
    case 'registerPublic': {
      needOpen(b.weekStart);
      const s = svcOf(b.serviceId);
      if (!isPublicEvent(s)) throw httpError(400, 'Only public events have their own registration list.');
      const name = clean(b.name);
      if (!name) throw httpError(400, 'Name is required.');
      let p = findPublic(name);
      if (!p) p = addNewPublic(name);
      if (!rowFor(b.serviceId, b.weekStart, p.id)) {
        d.Attendance.push({ serviceId: b.serviceId, weekStart: b.weekStart, personId: p.id, source: 'admin', present: false });
      }
      await db.write('PublicPeople', d.PublicPeople);
      await db.write('Attendance', d.Attendance);
      return { ok: true };
    }

    // Tick or untick someone as checked in on a public event's list.
    case 'setCheckedIn': {
      needOpen(b.weekStart);
      const row = rowFor(b.serviceId, b.weekStart, b.personId);
      if (!row) throw httpError(404, 'Not on this list.');
      row.present = !!b.present;
      await db.write('Attendance', d.Attendance);
      return { ok: true };
    }

    // Check someone in. Works for church people and public list people.
    case 'checkIn': {
      needOpen(b.weekStart);
      const s = svcOf(b.serviceId);
      if (!s) throw httpError(404, 'Service not found.');
      const pool = isPublicEvent(s) ? d.PublicPeople : d.People;
      if (!pool.some(p => p.id === b.personId)) throw httpError(404, 'Person not found.');
      setAtt(b.serviceId, b.weekStart, b.personId, 'admin', true);
      await db.write('Attendance', d.Attendance);
      return { ok: true };
    }

    // Remove someone's attendance record for this date.
    case 'setPresent': {
      needOpen(b.weekStart);
      d.Attendance = d.Attendance.filter(a => !(
        a.serviceId === b.serviceId && a.weekStart === b.weekStart && a.personId === b.personId));
      await db.write('Attendance', d.Attendance);
      return { ok: true };
    }

    // Add a name that is not on the list. Church: goes to People. Public event: goes to the public list.
    case 'addNewcomer': {
      needOpen(b.weekStart);
      const name = clean(b.name);
      if (!name) throw httpError(400, 'Name is required.');
      const s = svcOf(b.serviceId);
      if (!s) throw httpError(404, 'Service not found.');
      if (isPublicEvent(s)) {
        let p = findPublic(name);
        if (!p) p = addNewPublic(name);
        setAtt(b.serviceId, b.weekStart, p.id, 'admin', true);
        await db.write('PublicPeople', d.PublicPeople);
        await db.write('Attendance', d.Attendance);
        return { ok: true };
      }
      let p = findChurch(name);
      if (!p) p = addNewPerson(name);
      setAtt(b.serviceId, b.weekStart, p.id, 'admin', true);
      if (b.newcomer) ensureNewcomer(p.id, b.serviceId, b.weekStart);
      await db.write('People', d.People);
      await db.write('Team', d.Team);
      await db.write('Attendance', d.Attendance);
      await db.write('Newcomers', d.Newcomers);
      return { ok: true };
    }

    case 'verifySubmission': {
      const sub = d.Submissions.find(s => s.id === b.id);
      if (!sub) throw httpError(404, 'Submission not found.');
      needOpen(sub.weekStart);
      const s = svcOf(sub.serviceId);
      const publicEvent = isPublicEvent(s);
      if (publicEvent) {
        // Public registration: the names are registered, and checked in later on the day.
        parts(sub.guests).forEach(g => {
          const name = clean(g);
          if (!name) return;
          let p = findPublic(name);
          if (!p) p = addNewPublic(name);
          if (!rowFor(sub.serviceId, sub.weekStart, p.id)) {
            d.Attendance.push({ serviceId: sub.serviceId, weekStart: sub.weekStart, personId: p.id, source: 'public', present: false });
          }
        });
        await db.write('PublicPeople', d.PublicPeople);
      } else {
        const flagged = new Set(parts(sub.newcomers).map(n => n.toLowerCase()));
        parts(sub.personIds).forEach(pid => {
          if (d.People.some(p => p.id === pid && !p.hidden)) setAtt(sub.serviceId, sub.weekStart, pid, 'public', true);
        });
        parts(sub.guests).forEach(g => {
          const name = clean(g);
          if (!name) return;
          let p = findChurch(name);
          if (!p) p = addNewPerson(name);
          setAtt(sub.serviceId, sub.weekStart, p.id, 'public', true);
          if (flagged.has(name.toLowerCase())) ensureNewcomer(p.id, sub.serviceId, sub.weekStart);
        });
        await db.write('People', d.People);
        await db.write('Team', d.Team);
        await db.write('Newcomers', d.Newcomers);
      }
      d.Submissions = d.Submissions.filter(x => x.id !== b.id);
      await db.write('Attendance', d.Attendance);
      await db.write('Submissions', d.Submissions);
      return { ok: true };
    }

    case 'dismissSubmission': {
      d.Submissions = d.Submissions.filter(s => s.id !== b.id);
      await db.write('Submissions', d.Submissions);
      return { ok: true };
    }

    // ---------- Newcomers (church only) ----------

    case 'setFollowUp': {
      const n = d.Newcomers.find(x => x.personId === b.personId);
      if (!n) throw httpError(404, 'Newcomer not found.');
      n.followedUp = !!b.followedUp;
      await db.write('Newcomers', d.Newcomers);
      return { ok: true };
    }

    case 'setNewcomerNote': {
      const n = d.Newcomers.find(x => x.personId === b.personId);
      if (!n) throw httpError(404, 'Newcomer not found.');
      n.notes = clean(b.notes).slice(0, 300);
      await db.write('Newcomers', d.Newcomers);
      return { ok: true };
    }

    case 'removeNewcomer': {
      d.Newcomers = d.Newcomers.filter(n => n.personId !== b.personId);
      await db.write('Newcomers', d.Newcomers);
      return { ok: true };
    }

    default:
      throw httpError(400, 'Unknown action.');
  }
}

// One-time clean-up: remove task groups and the people-per-task count. Runs only when needed.
async function migrateTasks(d) {
  const needs = d.Tasks.some(t => t.group || t.slots !== 1);
  if (!needs) return;
  d.Tasks.forEach(t => { t.group = ''; t.slots = 1; });
  await db.write('Tasks', d.Tasks);
}

// Keep the schedule to its eight-week window, but never remove event schedules.
async function prune(d, info) {
  const eventIds = new Set(d.Services.filter(isEvent).map(s => s.id));
  const sched = d.Schedule.filter(r => W.isInWindow(r.weekStart, info) || eventIds.has(r.serviceId));
  if (sched.length !== d.Schedule.length) { d.Schedule = sched; await db.write('Schedule', sched); }
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const body = req.body || {};
  try {
    guard(req, body.password);
    await db.ensureReady();
    const info = W.windowInfo();
    const d = await db.readAll(TABS);
    await migrateTasks(d);
    await prune(d, info);
    const result = await run(body, d, info);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(result || { ok: true });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
};
