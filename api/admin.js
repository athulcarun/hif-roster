const db = require('../lib/sheets');
const W = require('../lib/weeks');

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '5050';
const TABS = ['People', 'Services', 'Team', 'Tasks', 'Schedule'];
const attempts = new Map();

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

function guard(req, pw) {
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
    weeks: info.weeks
  });
  const needFuture = ws => {
    if (!W.isFuture(ws, info)) throw httpError(400, 'Only upcoming weeks can be changed.');
  };

  switch (b.action) {
    case 'getAdmin':
      return out();

    case 'addPerson': {
      const name = clean(b.name);
      if (!name) throw httpError(400, 'Name is required.');
      const p = { id: db.newId('p'), name };
      d.People.push(p);
      d.Services.forEach(s => d.Team.push({ serviceId: s.id, personId: p.id, on: true }));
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
      await db.write('People', d.People);
      return { ok: true };
    }

    case 'deletePerson': {
      d.People = d.People.filter(p => p.id !== b.id);
      d.Team = d.Team.filter(t => t.personId !== b.id);
      d.Schedule = d.Schedule.filter(r => !(r.personId === b.id && W.isFuture(r.weekStart, info)));
      await db.write('People', d.People);
      await db.write('Team', d.Team);
      await db.write('Schedule', d.Schedule);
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
      await db.write('Services', d.Services);
      await db.write('Team', d.Team);
      await db.write('Tasks', d.Tasks);
      await db.write('Schedule', d.Schedule);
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
        d.Schedule = d.Schedule.filter(r => !(r.serviceId === b.serviceId && r.personId === b.personId && W.isFuture(r.weekStart, info)));
      }
      await db.write('Team', d.Team);
      await db.write('Schedule', d.Schedule);
      return { ok: true };
    }

    case 'turnOffAll': {
      d.Team.forEach(t => { if (t.serviceId === b.serviceId) t.on = false; });
      d.Schedule = d.Schedule.filter(r => !(r.serviceId === b.serviceId && W.isFuture(r.weekStart, info)));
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
      needFuture(b.weekStart);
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
      needFuture(b.weekStart);
      d.Schedule = d.Schedule.filter(r => !(
        r.serviceId === b.serviceId && r.weekStart === b.weekStart &&
        r.taskId === b.taskId && r.personId === b.personId));
      await db.write('Schedule', d.Schedule);
      return { ok: true };
    }

    case 'setFixed': {
      needFuture(b.weekStart);
      const row = d.Schedule.find(r =>
        r.serviceId === b.serviceId && r.weekStart === b.weekStart &&
        r.taskId === b.taskId && r.personId === b.personId);
      if (!row) throw httpError(404, 'That name is not on this task.');
      row.fixed = !!b.fixed;
      await db.write('Schedule', d.Schedule);
      return { ok: true };
    }

    case 'randomAssign': {
      needFuture(b.weekStart);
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
      needFuture(b.weekStart);
      d.Schedule = d.Schedule.filter(r => !(
        r.serviceId === b.serviceId && r.weekStart === b.weekStart && !r.fixed));
      await db.write('Schedule', d.Schedule);
      return { ok: true };
    }

    case 'resetWeek': {
      needFuture(b.weekStart);
      d.Schedule = d.Schedule.filter(r => !(
        r.serviceId === b.serviceId && r.weekStart === b.weekStart));
      await db.write('Schedule', d.Schedule);
      return { ok: true };
    }

    default:
      throw httpError(400, 'Unknown action.');
  }
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const body = req.body || {};
  try {
    guard(req, body.password);
    await db.ensureReady();
    const info = W.windowInfo();
    const d = await db.readAll(TABS);
    const kept = d.Schedule.filter(r => W.isInWindow(r.weekStart, info));
    if (kept.length !== d.Schedule.length) {
      d.Schedule = kept;
      await db.write('Schedule', kept);
    }
    const result = await run(body, d, info);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(result || { ok: true });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
};
