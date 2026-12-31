const db = require('../lib/sheets');
const W = require('../lib/weeks');

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const TABS = ['People', 'Services', 'Team', 'Tasks', 'Schedule', 'Attendance', 'Submissions', 'Newcomers'];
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

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

async function run(b, d, info) {
  const out = () => ({
    people: d.People,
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
  // Schedules and attendance: current and upcoming weeks only.
  const needOpen = ws => {
    if (!W.isOpen(ws, info)) throw httpError(400, 'This week is closed. Only the current and upcoming weeks can be changed.');
  };
  const addNewPerson = name => {
    const p = { id: db.newId('p'), name };
    d.People.push(p);
    d.Services.forEach(s => d.Team.push({ serviceId: s.id, personId: p.id, on: true }));
    return p;
  };
  // Finding a hidden person brings them back, so a name typed again is not lost.
  const findByName = name => {
    const p = d.People.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (p && p.hidden) {
      p.hidden = false;
      d.Services.forEach(s => {
        const t = d.Team.find(x => x.serviceId === s.id && x.personId === p.id);
        if (t) t.on = true; else d.Team.push({ serviceId: s.id, personId: p.id, on: true });
      });
    }
    return p;
  };
  const hasAtt = (sid, wk, pid) =>
    d.Attendance.some(a => a.serviceId === sid && a.weekStart === wk && a.personId === pid);
  const addAtt = (sid, wk, pid, source) => {
    if (!hasAtt(sid, wk, pid)) d.Attendance.push({ serviceId: sid, weekStart: wk, personId: pid, source });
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
      // Hide the person from every list, but keep all their past attendance, newcomer and history records.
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

    case 'addService': {
      const name = clean(b.name);
      if (!name) throw httpError(400, 'Name is required.');
      const s = { id: db.newId('s'), name };
      d.Services.push(s);
      d.People.forEach(p => d.Team.push({ serviceId: s.id, personId: p.id, on: true }));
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
      d.Submissions = d.Submissions.filter(s => s.serviceId !== b.id);
      await db.write('Services', d.Services);
      await db.write('Team', d.Team);
      await db.write('Tasks', d.Tasks);
      await db.write('Schedule', d.Schedule);
      await db.write('Submissions', d.Submissions);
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

    case 'saveTask': {
      const t0 = b.task || {};
      const name = clean(t0.name);
      if (!name) throw httpError(400, 'Task name is required.');
      const slots = Math.min(10, Math.max(1, parseInt(t0.slots, 10) || 1));
      let t = t0.id ? d.Tasks.find(x => x.id === t0.id) : null;
      if (t0.id && !t) throw httpError(404, 'Task not found.');
      if (!t) {
        if (!d.Services.some(s => s.id === t0.serviceId)) throw httpError(400, 'Choose a service first.');
        t = { id: db.newId('t'), serviceId: t0.serviceId };
        d.Tasks.push(t);
      }
      Object.assign(t, { group: clean(t0.group), name, description: clean(t0.description), slots });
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
        const need = Math.max(0, (t.slots || 1) - have);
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

    // ---------- Attendance ----------

    case 'setPresent': {
      needOpen(b.weekStart);
      if (!d.People.some(p => p.id === b.personId)) throw httpError(404, 'Person not found.');
      if (b.present) {
        addAtt(b.serviceId, b.weekStart, b.personId, 'admin');
      } else {
        d.Attendance = d.Attendance.filter(a => !(
          a.serviceId === b.serviceId && a.weekStart === b.weekStart && a.personId === b.personId));
      }
      await db.write('Attendance', d.Attendance);
      return { ok: true };
    }

    case 'addNewcomer': {
      needOpen(b.weekStart);
      const name = clean(b.name);
      if (!name) throw httpError(400, 'Name is required.');
      let p = findByName(name);
      const created = !p;
      if (!p) p = addNewPerson(name);
      addAtt(b.serviceId, b.weekStart, p.id, 'admin');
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
      const flagged = new Set(parts(sub.newcomers).map(n => n.toLowerCase()));
      parts(sub.personIds).forEach(pid => {
        if (d.People.some(p => p.id === pid && !p.hidden)) addAtt(sub.serviceId, sub.weekStart, pid, 'public');
      });
      parts(sub.guests).forEach(g => {
        const name = clean(g);
        if (!name) return;
        let p = findByName(name);
        if (!p) p = addNewPerson(name);
        addAtt(sub.serviceId, sub.weekStart, p.id, 'public');
        if (flagged.has(name.toLowerCase())) ensureNewcomer(p.id, sub.serviceId, sub.weekStart);
      });
      d.Submissions = d.Submissions.filter(s => s.id !== b.id);
      await db.write('People', d.People);
      await db.write('Team', d.Team);
      await db.write('Attendance', d.Attendance);
      await db.write('Newcomers', d.Newcomers);
      await db.write('Submissions', d.Submissions);
      return { ok: true };
    }

    case 'dismissSubmission': {
      d.Submissions = d.Submissions.filter(s => s.id !== b.id);
      await db.write('Submissions', d.Submissions);
      return { ok: true };
    }

    // ---------- Newcomers ----------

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

// Keep the schedule to its eight-week window. Attendance and submissions are kept without a limit.
async function prune(d, info) {
  const sched = d.Schedule.filter(r => W.isInWindow(r.weekStart, info));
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
    await prune(d, info);
    const result = await run(body, d, info);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(result || { ok: true });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
};
