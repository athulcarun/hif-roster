const db = require('../lib/sheets');
const W = require('../lib/weeks');

const parts = s => String(s || '').split('|').filter(Boolean);

module.exports = async (req, res) => {
  try {
    await db.ensureReady();
    const info = W.windowInfo();
    const d = await db.readAll(['People', 'Services', 'Tasks', 'Schedule', 'Attendance', 'Submissions']);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      weeks: info.weeks,
      people: d.People.filter(p => !p.hidden),
      services: d.Services,
      tasks: d.Tasks,
      schedule: d.Schedule.filter(r => W.isInWindow(r.weekStart, info)),
      // Only what the attendance form needs to warn about duplicates, for the current and upcoming weeks.
      attendance: d.Attendance
        .filter(a => W.isOpen(a.weekStart, info))
        .map(a => ({ serviceId: a.serviceId, weekStart: a.weekStart, personId: a.personId })),
      pending: d.Submissions
        .filter(s => W.isOpen(s.weekStart, info))
        .map(s => ({
          serviceId: s.serviceId,
          weekStart: s.weekStart,
          personIds: parts(s.personIds),
          guests: parts(s.guests).map(g => g.toLowerCase())
        }))
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
