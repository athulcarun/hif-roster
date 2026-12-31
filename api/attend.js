const db = require('../lib/sheets');
const W = require('../lib/weeks');

// Simple guard against repeated submissions from one device.
const hits = new Map();
const LIMIT = 10, WINDOW = 10 * 60000;

const clean = s => String(s == null ? '' : s).replace(/[|\r\n]+/g, ' ').trim().slice(0, 80);
const parts = s => String(s || '').split('|').filter(Boolean);

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  try {
    const ip = String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
    const h = (hits.get(ip) || []).filter(t => Date.now() - t < WINDOW);
    if (h.length >= LIMIT) throw fail(429, 'Too many submissions. Please try again later.');
    h.push(Date.now());
    hits.set(ip, h);

    const b = req.body || {};
    await db.ensureReady();
    const info = W.windowInfo();
    if (!W.isOpen(b.weekStart, info)) {
      throw fail(400, 'Attendance can only be marked for the current and upcoming weeks.');
    }

    const d = await db.readAll(['People', 'Services', 'Attendance', 'Submissions']);
    if (!d.Services.some(s => s.id === b.serviceId)) throw fail(400, 'Please choose a valid service.');

    const present = new Set(d.Attendance
      .filter(a => a.serviceId === b.serviceId && a.weekStart === b.weekStart)
      .map(a => a.personId));
    const pendingIds = new Set();
    const pendingGuests = new Set();
    d.Submissions
      .filter(s => s.serviceId === b.serviceId && s.weekStart === b.weekStart)
      .forEach(s => {
        parts(s.personIds).forEach(id => pendingIds.add(id));
        parts(s.guests).forEach(g => pendingGuests.add(g.toLowerCase()));
      });

    // Keep only real people, and drop anyone already marked or already waiting for confirmation.
    const requested = [...new Set(Array.isArray(b.personIds) ? b.personIds : [])]
      .filter(id => d.People.some(p => p.id === id && !p.hidden));
    const fresh = requested.filter(id => !present.has(id) && !pendingIds.has(id));

    const guests = (Array.isArray(b.guests) ? b.guests : [])
      .map(clean).filter(Boolean).slice(0, 30);
    const freshGuests = guests.filter(g => !pendingGuests.has(g.toLowerCase()));

    const newcomers = (Array.isArray(b.newcomers) ? b.newcomers : [])
      .map(clean).filter(Boolean).slice(0, 30);

    if (!requested.length && !guests.length) {
      throw fail(400, 'Please choose at least one name.');
    }
    if (!fresh.length && !freshGuests.length) {
      throw fail(409, 'Already marked.');
    }

    d.Submissions.push({
      id: db.newId('x'),
      serviceId: b.serviceId,
      weekStart: b.weekStart,
      personIds: fresh.join('|'),
      guests: freshGuests.join('|'),
      submittedAt: new Date().toISOString(),
      newcomers: newcomers.join('|')
    });
    await db.write('Submissions', d.Submissions);
    res.status(200).json({ ok: true });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
};
