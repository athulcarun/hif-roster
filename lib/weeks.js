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
  return { anchor, today: iso(today), weeks };
}

// Attendance window for weekly services: thirteen weeks back, the current week, and four upcoming.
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

// A date is open while it is the current week or later.
// For one-time events the date itself is the key, so an event stays open until its date passes.
function isOpen(weekStart, info) {
  if (!weekStart) return false;
  if (attendanceWeeks(info).some(w => w.weekStart === weekStart && w.status !== 'past')) return true;
  return weekStart >= info.today;
}

function isFuture(weekStart, info) {
  return isOpen(weekStart, info);
}

// Status of a single date, used for one-time events.
function statusOfDate(date, info) {
  if (date > info.today) return 'future';
  if (date === info.today) return 'current';
  return 'past';
}

module.exports = { windowInfo, attendanceWeeks, isInWindow, isOpen, isFuture, statusOfDate };
