const db = require('../lib/sheets');

module.exports = async (req, res) => {
  try {
    await db.ensureReady();
    const [people, services, tasks, assignments] = await Promise.all([
      db.read('People'), db.read('Services'), db.read('Tasks'), db.read('Assignments')
    ]);
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ people, services, tasks, assignments });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
