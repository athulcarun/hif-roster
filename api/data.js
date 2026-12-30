const db = require('../lib/sheets');
const W = require('../lib/weeks');

module.exports = async (req, res) => {
  try {
    await db.ensureReady();
    const info = W.windowInfo();
    const d = await db.readAll(['People', 'Services', 'Tasks', 'Schedule']);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      weeks: info.weeks,
      people: d.People,
      services: d.Services,
      tasks: d.Tasks,
      schedule: d.Schedule.filter(r => W.isInWindow(r.weekStart, info))
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
