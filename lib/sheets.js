const crypto = require('crypto');
const { SEED_SERVICES, SEED_PEOPLE, SEED_TASKS } = require('./seed');

const SHEET_ID = process.env.SHEET_ID;
const CLIENT_EMAIL = process.env.GOOGLE_CLIENT_EMAIL;
const PRIVATE_KEY = (process.env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');

const TABLES = {
  People: ['id', 'name', 'active'],
  Services: ['id', 'name'],
  ServicePeople: ['serviceId', 'personId'],
  Tasks: ['id', 'serviceId', 'group', 'name', 'description', 'slots'],
  Assignments: ['serviceId', 'taskId', 'slot', 'personId', 'fixed']
};
const BOOL_COLS = ['active', 'fixed'];
const NUM_COLS = ['slot', 'slots'];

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
        let v = r[i] == null ? '' : r[i];
        if (BOOL_COLS.includes(h)) v = String(v).toUpperCase() === 'TRUE';
        else if (NUM_COLS.includes(h)) v = Number(v) || 0;
        o[h] = v;
      });
      return o;
    });
}

async function read(name) {
  const j = await gs('/values/' + encodeURIComponent(name));
  return parse(name, j.values || []);
}

async function write(name, rows) {
  const headers = TABLES[name];
  const data = [headers].concat(rows.map(o => headers.map(h => (o[h] == null ? '' : String(o[h])))));
  await gs('/values/' + encodeURIComponent(name) + ':clear', { method: 'POST', body: '{}' });
  await gs('/values/' + encodeURIComponent(name) + '!A1?valueInputOption=RAW', {
    method: 'PUT',
    body: JSON.stringify({ values: data })
  });
}

async function seed() {
  const people = SEED_PEOPLE.map(n => ({ id: newId('p'), name: n, active: true }));
  const services = SEED_SERVICES.map(n => ({ id: newId('s'), name: n }));
  const tasks = services.flatMap(s => SEED_TASKS.map(([group, name, description]) => ({
    id: newId('t'), serviceId: s.id, group, name, description, slots: 1
  })));
  const assignments = tasks.map(t => ({ serviceId: t.serviceId, taskId: t.id, slot: 1, personId: '', fixed: false }));
  const servicePeople = services.flatMap(s => people.map(p => ({ serviceId: s.id, personId: p.id })));

  await write('People', people);
  await write('Services', services);
  await write('ServicePeople', servicePeople);
  await write('Tasks', tasks);
  await write('Assignments', assignments);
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
    await gs('/values:batchUpdate', {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: missing.map(n => ({ range: n + '!A1', values: [TABLES[n]] }))
      })
    });
  }
  const people = await read('People');
  if (!people.length) await seed();
  ready = true;
}

module.exports = { read, write, newId, ensureReady, TABLES };
