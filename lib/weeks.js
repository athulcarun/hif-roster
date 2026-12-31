const DAY = 24 * 60 * 60 * 1000;

function todayInIndia() {
  const s = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

const iso = dt => dt.toISOString().slice(0, 10);
const addWeeks = (isoDate, n) => iso(new Date(new Date(isoDate + 'T00:00:00Z').getTime() + n * 7 * DAY));

// Schedule window: eight weeks (three past, the current week, and four upcoming).
// The first upcoming week is the next Sunday after today.
function windowInfo() {
  const today = todayInIndia();
  let add = 7 - today.getUTCDay();
  if (add === 0) add = 7;
  const anchor = iso(new Date(today.getTime() + add * DAY));
  const weeks = [];
  for (let i = -4; i <= 3; i++) {
    const status = i >= 0 ? 'future' : i === -1 ? 'current' : 'past';
    weeks.push({ weekStart: addWeeks(anchor, i), status });
  }
  return { anchor, weeks };
}

// Attendance window: thirteen weeks back (about three months), the current week, and four upcoming.
function attendanceWeeks(info) {
  const weeks = [];
  for (let i = -13; i <= 3; i++) {
    const status = i >= 0 ? 'future' : i === -1 ? 'current' : 'past';
    weeks.push({ weekStart: addWeeks(info.anchor, i), status });
  }
  return weeks;
}

function isInWindow(weekStart, info) {
  return info.weeks.some(w => w.weekStart === weekStart);
}

// Schedules and attendance can be changed in the current week and upcoming weeks.
function isOpen(weekStart, info) {
  return attendanceWeeks(info).some(w => w.weekStart === weekStart && w.status !== 'past');
}

function isFuture(weekStart, info) {
  return info.weeks.some(w => w.weekStart === weekStart && w.status !== 'past');
}

module.exports = { windowInfo, attendanceWeeks, isInWindow, isOpen, isFuture };
