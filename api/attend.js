const db = require('../lib/sheets');
const W = require('../lib/weeks');

// Simple guard against repeated submissions from one device.
const hits = new Map();
const LIMIT = 10, WINDOW = 10 * 60000;

const clean = s => String(s == null ? '' : s).replace(/[|\r\n]+/g, ' ').trim().slice(0, 80);
const parts = s => String(s || '').split('|').filter(Boolean);
const isPublicEvent = s => !!s && s.kind === 'public';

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
      throw fail(400, 'This date is closed. Choose today or a later date.');
    }

    const d = await db.readAll(['People', 'PublicPeople', 'Services', 'Attendance', 'Submissions']);
    const svc = d.Services.find(s => s.id === b.serviceId);
    if (!svc) throw fail(400, 'Please choose a valid service.');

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

    const guests = (Array.isArray(b.guests) ? b.guests : [])
      .map(clean).filter(Boolean).slice(0, 30);
    const newcomers = (Array.isArray(b.newcomers) ? b.newcomers : [])
      .map(clean).filter(Boolean).slice(0, 30);

    if (isPublicEvent(svc)) {
      // Public event: people register by typing their name. Duplicates are checked against the public list.
      if (!guests.length) throw fail(400, 'Please type your name.');
      const registered = new Set();
      d.Attendance
        .filter(a => a.serviceId === b.serviceId && a.weekStart === b.weekStart)
        .forEach(a => {
          const p = d.PublicPeople.find(x => x.id === a.personId);
          if (p) registered.add(p.name.toLowerCase());
        });
      const fresh = guests.filter(g => {
        const low = g.toLowerCase();
        return !registered.has(low) && !pendingGuests.has(low);
      });
      if (!fresh.length) throw fail(409, 'Already registered.');
      d.Submissions.push({
        id: db.newId('x'),
        serviceId: b.serviceId,
        weekStart: b.weekStart,
        personIds: '',
        guests: fresh.join('|'),
        submittedAt: new Date().toISOString(),
        newcomers: ''
      });
      await db.write('Submissions', d.Submissions);
      return res.status(200).json({ ok: true });
    }

    // Weekly service or church event: people are picked from the church list.
    const requested = [...new Set(Array.isArray(b.personIds) ? b.personIds : [])]
      .filter(id => d.People.some(p => p.id === id && !p.hidden));
    const fresh = requested.filter(id => !present.has(id) && !pendingIds.has(id));
    const freshGuests = guests.filter(g => !pendingGuests.has(g.toLowerCase()));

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
