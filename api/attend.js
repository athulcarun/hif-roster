const db = require('../lib/sheets');
const W = require('../lib/weeks');

// Simple guard against repeated submissions from one device.
const hits = new Map();
const LIMIT = 10, WINDOW = 10 * 60000;

const clean = s => String(s == null ? '' : s).replace(/[|\r\n]+/g, ' ').trim().slice(0, 80);

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  try {
    const ip = String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
    const h = (hits.get(ip) || []).filter(t => Date.now() - t < WINDOW);
    if (h.length >= LIMIT) throw Object.assign(new Error('Too many submissions. Please try again later.'), { status: 429 });
    h.push(Date.now());
    hits.set(ip, h);

    const b = req.body || {};
    await db.ensureReady();
    const info = W.windowInfo();

    if (!W.isOpen(b.weekStart, info)) {
      throw Object.assign(new Error('Attendance can only be marked for the current and upcoming weeks.'), { status: 400 });
    }
    const d = await db.readAll(['People', 'Services', 'Submissions']);
    if (!d.Services.some(s => s.id === b.serviceId)) {
      throw Object.assign(new Error('Please choose a valid service.'), { status: 400 });
    }

    const personIds = (Array.isArray(b.personIds) ? b.personIds : [])
      .filter(id => d.People.some(p => p.id === id));
    const guests = (Array.isArray(b.guests) ? b.guests : [])
      .map(clean).filter(Boolean).slice(0, 30);
    if (!personIds.length && !guests.length) {
      throw Object.assign(new Error('Please choose at least one name.'), { status: 400 });
    }

    d.Submissions.push({
      id: db.newId('x'),
      serviceId: b.serviceId,
      weekStart: b.weekStart,
      personIds: [...new Set(personIds)].join('|'),
      guests: guests.join('|'),
      submittedAt: new Date().toISOString()
    });
    await db.write('Submissions', d.Submissions);
    res.status(200).json({ ok: true });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
};
