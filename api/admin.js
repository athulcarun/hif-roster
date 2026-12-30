const db = require('../lib/sheets');

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '5050';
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

async function snapshot() {
  const [people, services, servicePeople, tasks, assignments] = await Promise.all(
    ['People', 'Services', 'ServicePeople', 'Tasks', 'Assignments'].map(n => db.read(n))
  );
  return { people, services, servicePeople, tasks, assignments };
}

async function run(b) {
async function syncSlots() {
  const tasks = await db.read('Tasks');
  const as = await db.read('Assignments');
  const out = [];
  tasks.forEach(t => {
    for (let i = 1; i <= t.slots; i++) {
      const found = as.find(a => a.taskId === t.id && a.slot === i);
      out.push(found || { serviceId: t.serviceId, taskId: t.id, slot: i, personId: '', fixed: false });
    }
  });
  const missing = out.filter(o => !as.includes(o));
  if (missing.length || out.length !== as.length) {
    await db.write('Assignments', out);
  }
}
  await syncSlots();
  switch (b.action) {
    case 'getAdmin':
      return snapshot();

    case 'addPerson': {
      const name = clean(b.name);
      if (!name) throw httpError(400, 'Name is required.');
      const p = { id: db.newId('p'), name, active: true };
      const people = await db.read('People');
      people.push(p);
      await db.write('People', people);
      const sp = await db.read('ServicePeople');
      (await db.read('Services')).forEach(s => sp.push({ serviceId: s.id, personId: p.id }));
      await db.write('ServicePeople', sp);
      return;
    }

    case 'updatePerson': {
      const people = await db.read('People');
      const p = people.find(x => x.id === b.id);
      if (!p) throw httpError(404, 'Person not found.');
      if (b.name != null && clean(b.name)) p.name = clean(b.name);
      if (b.active != null) p.active = !!b.active;
      await db.write('People', people);
      return;
    }

    case 'addService': {
      const name = clean(b.name);
      if (!name) throw httpError(400, 'Name is required.');
      const s = { id: db.newId('s'), name };
      const services = await db.read('Services');
      services.push(s);
      await db.write('Services', services);
      const sp = await db.read('ServicePeople');
      (await db.read('People')).filter(p => p.active).forEach(p => sp.push({ serviceId: s.id, personId: p.id }));
      await db.write('ServicePeople', sp);
      return;
    }

    case 'renameService': {
      const services = await db.read('Services');
      const s = services.find(x => x.id === b.id);
      if (!s) throw httpError(404, 'Service not found.');
      s.name = clean(b.name) || s.name;
      await db.write('Services', services);
      return;
    }

    case 'deleteService': {
      const id = b.id;
      await db.write('Services', (await db.read('Services')).filter(s => s.id !== id));
      await db.write('ServicePeople', (await db.read('ServicePeople')).filter(r => r.serviceId !== id));
      await db.write('Tasks', (await db.read('Tasks')).filter(t => t.serviceId !== id));
      await db.write('Assignments', (await db.read('Assignments')).filter(a => a.serviceId !== id));
      return;
    }

    case 'setServicePeople': {
      const sid = b.serviceId;
      const keep = new Set(b.personIds || []);
      const sp = (await db.read('ServicePeople')).filter(r => r.serviceId !== sid);
      keep.forEach(pid => sp.push({ serviceId: sid, personId: pid }));
      await db.write('ServicePeople', sp);
      const as = (await db.read('Assignments')).map(a =>
        (a.serviceId === sid && a.personId && !keep.has(a.personId)) ? { ...a, personId: '', fixed: false } : a
      );
      await db.write('Assignments', as);
      return;
    }

    case 'saveTask': {
      const t0 = b.task || {};
      const name = clean(t0.name);
      if (!name) throw httpError(400, 'Task name is required.');
      const slots = Math.min(10, Math.max(1, parseInt(t0.slots, 10) || 1));
      const tasks = await db.read('Tasks');
      let t = t0.id ? tasks.find(x => x.id === t0.id) : null;
      if (t0.id && !t) throw httpError(404, 'Task not found.');
      if (!t) {
        t = { id: db.newId('t'), serviceId: t0.serviceId };
        tasks.push(t);
      }
      Object.assign(t, { group: clean(t0.group), name, description: clean(t0.description), slots });
      await db.write('Tasks', tasks);

      const existing = await db.read('Assignments');
      const kept = existing.filter(a => a.taskId !== t.id);
      for (let i = 1; i <= slots; i++) {
        const found = existing.find(a => a.taskId === t.id && a.slot === i);
        kept.push(found || { serviceId: t.serviceId, taskId: t.id, slot: i, personId: '', fixed: false });
      }
      await db.write('Assignments', kept);
      return;
    }

    case 'deleteTask': {
      await db.write('Tasks', (await db.read('Tasks')).filter(t => t.id !== b.id));
      await db.write('Assignments', (await db.read('Assignments')).filter(a => a.taskId !== b.id));
      return;
    }

    case 'setAssignment': {
      const as = await db.read('Assignments');
      const row = as.find(a => a.taskId === b.taskId && a.slot === Number(b.slot));
      if (!row) throw httpError(404, 'Slot not found.');
      if (b.personId) {
        const ok = (await db.read('ServicePeople')).some(r => r.serviceId === row.serviceId && r.personId === b.personId);
        if (!ok) throw httpError(400, 'That person is not in this service.');
      }
      row.personId = b.personId || '';
      if (!row.personId) row.fixed = false;
      await db.write('Assignments', as);
      return;
    }

    case 'setFixed': {
      const as = await db.read('Assignments');
      const row = as.find(a => a.taskId === b.taskId && a.slot === Number(b.slot));
      if (!row) throw httpError(404, 'Slot not found.');
      if (b.fixed && !row.personId) throw httpError(400, 'Assign a person before fixing the pair.');
      row.fixed = !!b.fixed && !!row.personId;
      await db.write('Assignments', as);
      return;
    }

    case 'randomAssign': {
      const sid = b.serviceId;
      const activeIds = new Set((await db.read('People')).filter(p => p.active).map(p => p.id));
      const taskIds = new Set((await db.read('Tasks')).filter(t => t.serviceId === sid).map(t => t.id));
      const as = await db.read('Assignments');
      const rows = as.filter(a => a.serviceId === sid && taskIds.has(a.taskId));
      const fixedIds = new Set(rows.filter(a => a.fixed && a.personId).map(a => a.personId));
      const open = rows.filter(a => !a.fixed);
      open.forEach(a => { a.personId = ''; });

      let unfilled = 0;
      if (b.fill) {
        const pool = shuffle(
          (await db.read('ServicePeople'))
            .filter(r => r.serviceId === sid && activeIds.has(r.personId) && !fixedIds.has(r.personId))
            .map(r => r.personId)
        );
        open.forEach(a => {
          if (pool.length) a.personId = pool.pop();
          else unfilled++;
        });
      }
      await db.write('Assignments', as);
      return { unfilled };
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
    const result = await run(body);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(result || { ok: true });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
};
