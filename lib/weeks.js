const DAY = 24 * 60 * 60 * 1000;

function todayInIndia() {
  const s = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

const iso = dt => dt.toISOString().slice(0, 10);

// Eight weeks: four past (the last one is the week in progress) and four upcoming.
// The first upcoming week is the next Sunday after today.
function windowInfo() {
  const today = todayInIndia();
  let add = 7 - today.getUTCDay();
  if (add === 0) add = 7;
  const anchor = new Date(today.getTime() + add * DAY);
  const weeks = [];
  for (let i = -4; i <= 3; i++) {
    const weekStart = iso(new Date(anchor.getTime() + i * 7 * DAY));
    const status = i >= 0 ? 'future' : i === -1 ? 'current' : 'past';
    weeks.push({ weekStart, status });
  }
  return { anchor: iso(anchor), weeks };
}

function isInWindow(weekStart, info) {
  return info.weeks.some(w => w.weekStart === weekStart);
}

function isFuture(weekStart, info) {
  return info.weeks.some(w => w.weekStart === weekStart && w.status === 'future');
}

// Attendance is open for the current week and the upcoming weeks.
function isOpen(weekStart, info) {
  return info.weeks.some(w => w.weekStart === weekStart && w.status !== 'past');
}

module.exports = { windowInfo, isInWindow, isFuture, isOpen };
