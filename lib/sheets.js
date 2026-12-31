const crypto = require('crypto');
const { SEED_SERVICES, SEED_PEOPLE, SEED_TASKS } = require('./seed');

const SHEET_ID = process.env.SHEET_ID;
const CLIENT_EMAIL = process.env.GOOGLE_CLIENT_EMAIL;
const PRIVATE_KEY = (process.env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');

const TABLES = {
  People: ['id', 'name', 'hidden'],
  PublicPeople: ['id', 'name', 'hidden'],
  Services: ['id', 'name', 'kind', 'date'],
  Team: ['serviceId', 'personId', 'on'],
  Tasks: ['id', 'serviceId', 'group', 'name', 'description', 'slots'],
  Schedule: ['serviceId', 'weekStart', 'taskId', 'personId', 'fixed'],
  Attendance: ['serviceId', 'weekStart', 'personId', 'source', 'present'],
  Submissions: ['id', 'serviceId', 'weekStart', 'personIds', 'guests', 'submittedAt', 'newcomers'],
  Newcomers: ['personId', 'name', 'firstWeek', 'firstService', 'followedUp', 'notes', 'addedAt']
};

const BOOLS = ['on', 'fixed', 'followedUp', 'hidden'];

let token = null, tokenExpiry = 0, ready = false;

function b64url(input) {
  return Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function getToken() {
  if (token && Date.now() < tokenExpiry - 60000) return token;
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({
    iss: CLIENT_EMAIL,
    scope: 'https://www.googleapis.com/auth/spreadsheets',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(header + '.' + claims);
  const signature = b64url(signer.sign(PRIVATE_KEY));

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: header + '.' + claims + '.' + signature
    })
  });
  const j = await res.json();
  if (!res.ok) throw new Error('Google sign-in failed: ' + (j.error_description || j.error));
  token = j.access_token;
  tokenExpiry = Date.now() + j.expires_in * 1000;
  return token;
}

async function gs(path, options = {}) {
  const t = await getToken();
  const res = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + SHEET_ID + path, {
    ...options,
    headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json', ...(options.headers || {}) }
  });
  const j = await res.json();
  if (!res.ok) throw new Error('Sheets error: ' + (j.error && j.error.message ? j.error.message : res.status));
  return j;
}

function newId(prefix) {
  return prefix + crypto.randomBytes(4).toString('hex');
}

function parse(name, values) {
  const headers = TABLES[name];
  return values.slice(1)
    .filter(r => r.some(c => c !== '' && c != null))
    .map(r => {
      const o = {};
      headers.forEach((h, i) => {
        const v = r[i] == null ? '' : r[i];
        if (BOOLS.includes(h)) o[h] = String(v).toUpperCase() === 'TRUE';
        // Older attendance rows have no present column. Those count as present.
        else if (h === 'present') o[h] = v === '' ? true : String(v).toUpperCase() === 'TRUE';
        else if (h === 'slots') o[h] = Number(v) || 1;
        else o[h] = String(v);
      });
      return o;
    });
}

async function readAll(names) {
  const q = names.map(n => 'ranges=' + encodeURIComponent(n)).join('&');
  const j = await gs('/values:batchGet?' + q);
  const out = {};
  names.forEach((n, i) => {
    const vr = (j.valueRanges || [])[i];
    out[n] = parse(n, (vr && vr.values) || []);
  });
  return out;
}

async function write(name, rows) {
  const headers = TABLES[name];
  const data = [headers].concat(rows.map(o => headers.map(h => {
    const v = o[h];
    if (v == null) return '';
    if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
    return String(v);
  })));
  const range = encodeURIComponent(name);
  await gs('/values/' + range + ':clear', { method: 'POST', body: '{}' });
  await gs('/values/' + range + '!A1?valueInputOption=RAW', {
    method: 'PUT',
    body: JSON.stringify({ values: data })
  });
}

async function seed() {
  const people = SEED_PEOPLE.map(n => ({ id: newId('p'), name: n, hidden: false }));
  const services = SEED_SERVICES.map(n => ({ id: newId('s'), name: n, kind: 'service', date: '' }));
  const tasks = services.flatMap(s => SEED_TASKS.map(([group, name, description]) => ({
    id: newId('t'), serviceId: s.id, group, name, description, slots: 1
  })));
  const team = services.flatMap(s => people.map(p => ({ serviceId: s.id, personId: p.id, on: true })));
  await write('People', people);
  await write('Services', services);
  await write('Tasks', tasks);
  await write('Team', team);
  await write('Schedule', []);
}

async function ensureReady() {
  if (ready) return;
  const meta = await gs('?fields=sheets.properties.title');
  const have = new Set(meta.sheets.map(s => s.properties.title));
  const missing = Object.keys(TABLES).filter(n => !have.has(n));
  if (missing.length) {
    await gs(':batchUpdate', {
      method: 'POST',
      body: JSON.stringify({ requests: missing.map(title => ({ addSheet: { properties: { title } } })) })
    });
    for (const n of missing) await write(n, []);
  }
  // Older tabs get any new columns written in the right place on the next save.
  const d = await readAll(['People', 'Services', 'Team']);
  if (!d.People.length && !d.Services.length) {
    await seed();
  } else if (!d.Team.length && d.People.length && d.Services.length) {
    await write('Team', d.Services.flatMap(s => d.People.map(p => ({ serviceId: s.id, personId: p.id, on: true }))));
  }
  ready = true;
}

module.exports = { readAll, write, newId, ensureReady, TABLES };
