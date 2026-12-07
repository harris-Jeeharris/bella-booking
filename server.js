// Malam Santai Bersama Bella Astillah — booking system
// Zero-dependency Node.js (v22.5+) app: built-in HTTP server + built-in SQLite.
// Run:  ADMIN_PASSWORD=yourpassword node server.js

'use strict';
process.removeAllListeners('warning'); // hide the "SQLite is experimental" notice
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const CFG = require('./config');

// ---------- settings from environment ----------
const PORT = parseInt(process.env.PORT || '3000', 10);
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const TG_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const TG_CHAT = process.env.TELEGRAM_CHAT_ID || '';
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');

if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 6) {
  console.error('ERROR: set ADMIN_PASSWORD (at least 6 characters) before starting.');
  process.exit(1);
}
fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------- database ----------
const db = new DatabaseSync(path.join(DATA_DIR, 'bookings.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    token TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    pkg TEXT NOT NULL,
    qty INTEGER NOT NULL,
    pax INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    seats TEXT NOT NULL,
    guests TEXT NOT NULL,
    note TEXT DEFAULT '',
    pay_ref TEXT DEFAULT '',
    status TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'online',
    admin_note TEXT DEFAULT '',
    checked_in INTEGER NOT NULL DEFAULT 0,
    has_receipt INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS receipts (
    booking_id TEXT PRIMARY KEY,
    mime TEXT NOT NULL,
    data BLOB NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT);
  CREATE TABLE IF NOT EXISTS topups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    mime TEXT NOT NULL,
    data BLOB NOT NULL,
    created_at TEXT NOT NULL
  );
`);
// upgrades: remember how much has actually been paid, and every package change
{
  const cols = db.prepare('PRAGMA table_info(bookings)').all().map(c => c.name);
  if (!cols.includes('paid')) {
    db.exec('ALTER TABLE bookings ADD COLUMN paid INTEGER NOT NULL DEFAULT 0');
    db.exec("UPDATE bookings SET paid = amount WHERE status = 'CONFIRMED'");
  }
  if (!cols.includes('history')) db.exec("ALTER TABLE bookings ADD COLUMN history TEXT NOT NULL DEFAULT '[]'");
}

const getSetting = (k, d) => {
  const r = db.prepare('SELECT v FROM settings WHERE k=?').get(k);
  return r ? JSON.parse(r.v) : d;
};
const setSetting = (k, v) =>
  db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v));

// secret for admin login cookies (kept in the data folder)
const secretFile = path.join(DATA_DIR, '.secret');
if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(32).toString('hex'));
const SECRET = fs.readFileSync(secretFile, 'utf8').trim() + '|' + ADMIN_PASSWORD;

// ---------- seats ----------
const ACTIVE = ['PENDING', 'CONFIRMED'];
const pad = (n, w) => String(n).padStart(w, '0');

function seatRows(pkgKey) {
  const p = CFG.packages[pkgKey];
  const width = pkgKey === 'VIP' ? 1 : 2;
  return p.sections.map(s => ({
    name: s.name, last: !!s.last,
    rows: s.rows.map(([a, b]) => {
      const r = [];
      for (let i = a; i <= b; i++) r.push(p.seatPrefix + pad(i, width));
      return r;
    }),
  }));
}
const ALL_SEATS = Object.fromEntries(Object.keys(CFG.packages).map(k => [k, seatRows(k).flatMap(s => s.rows.flat())]));

function takenSeats(pkgKey, exceptId) {
  const rows = db.prepare(`SELECT id, seats FROM bookings WHERE pkg=? AND status IN ('PENDING','CONFIRMED')`).all(pkgKey);
  const set = new Set();
  for (const r of rows) if (r.id !== exceptId) for (const s of JSON.parse(r.seats)) set.add(s);
  return set;
}

// Automatic assignment, lot by lot in the order listed in config.js:
// 1) the first lot that has room for the whole group (fills that lot's gaps first; keeps the group
//    side by side in a row or in the lot where it can);
// 2) if no single lot fits, spread the group over the lots in order;
// lots marked `last` (beside the shop) are only used once all the other lots are full.
function allocate(pkgKey, n, taken) {
  const free = s => !taken.has(s);
  const windowIn = list => {
    for (let i = 0; i + n <= list.length; i++) {
      const w = list.slice(i, i + n);
      if (w.every(free)) return w;
    }
    return null;
  };
  const pick = lots => {
    for (const sec of lots) {
      const w = chooseInLot(sec, n, taken);
      if (w) return w;
    }
    const all = lots.flatMap(s => s.rows.flat());
    const left = all.filter(free);
    if (left.length < n) return null;
    return windowIn(all) || left.slice(0, n);
  };
  const secs = seatRows(pkgKey);
  return pick(secs.filter(s => !s.last)) || pick(secs);
}

// Best seats for a group of n inside one lot, or null if the lot can't take the whole group.
function chooseInLot(sec, n, taken) {
  const free = s => !taken.has(s);
  const lot = sec.rows.flat();
  const left = lot.filter(free);
  if (left.length < n) return null;
  const windowIn = list => {
    for (let i = 0; i + n <= list.length; i++) {
      const w = list.slice(i, i + n);
      if (w.every(free)) return w;
    }
    return null;
  };
  for (const row of sec.rows) { const w = windowIn(row); if (w) return w; }
  return windowIn(lot) || left.slice(0, n);
}

// "Fill gaps": move existing bookings forward into empty seats in earlier lots.
// Bookings in the latest lots (beside the shop) move first. A group only moves if it fits whole
// into one earlier lot. Checked-in guests are never moved.
function planFillGaps() {
  const moves = [];
  for (const pkgKey of Object.keys(CFG.packages)) {
    const secs = seatRows(pkgKey);
    const lotOf = {};
    secs.forEach((sec, i) => sec.rows.flat().forEach(s => { lotOf[s] = i; }));
    const rows = db.prepare(`SELECT id, name, phone, token, seats, created_at, checked_in FROM bookings
                             WHERE pkg=? AND status IN ('PENDING','CONFIRMED')`).all(pkgKey);
    const taken = new Set(rows.flatMap(r => JSON.parse(r.seats)));
    const cands = rows.filter(r => !r.checked_in).map(r => {
      const seats = JSON.parse(r.seats);
      const idx = seats.map(s => lotOf[s] ?? 0);
      return { r, seats, minLot: Math.min(...idx), maxLot: Math.max(...idx) };
    }).filter(c => c.minLot > 0)
      .sort((a, b) => b.maxLot - a.maxLot || a.r.created_at.localeCompare(b.r.created_at));
    for (const c of cands) {
      c.seats.forEach(s => taken.delete(s));
      let to = null;
      for (let j = 0; j < c.minLot && !to; j++) to = chooseInLot(secs[j], c.seats.length, taken);
      if (to) {
        to.forEach(s => taken.add(s));
        moves.push({ id: c.r.id, name: c.r.name, pkg: pkgKey, pkgLabel: CFG.packages[pkgKey].label, from: c.seats, to });
      } else c.seats.forEach(s => taken.add(s));
    }
  }
  return moves;
}

function availability() {
  const out = {};
  for (const k of Object.keys(CFG.packages)) {
    const total = ALL_SEATS[k].length;
    const used = takenSeats(k).size;
    out[k] = { total, left: total - used };
  }
  return out;
}

// What customers may see: only whether a package is sold out and how many they can book at once.
function publicAvailability() {
  const a = availability(), out = {};
  for (const [k, v] of Object.entries(a)) out[k] = { soldOut: v.left <= 0, maxQty: CFG.packages[k].maxPerBooking }; // never reveal how many are left
  return out;
}

function bookingsOpen() {
  const manual = getSetting('open', true);
  const beforeClose = Date.now() < Date.parse(CFG.event.closesAt);
  return { open: manual && beforeClose, manual, beforeClose };
}

// ---------- helpers ----------
const now = () => new Date().toISOString();
const ID_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newId() {
  for (;;) {
    let s = '';
    for (let i = 0; i < 4; i++) s += ID_CHARS[crypto.randomInt(ID_CHARS.length)];
    const id = `${CFG.idPrefix}-${s}`;
    if (!db.prepare('SELECT 1 FROM bookings WHERE id=?').get(id)) return id;
  }
}
const newToken = () => crypto.randomBytes(12).toString('base64url');

function normPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '6' + d;
  if (!d.startsWith('6')) d = '60' + d;
  return /^\d{10,13}$/.test(d) ? d : null;
}
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

const FOOD = new Set(CFG.menu.food);
const DRINKS = new Set(Object.values(CFG.menu.drinks).flat());

// package, quantity and each guest's food & drink
function validateChoice(b) {
  const pkg = String(b.pkg || '').toUpperCase();
  const P = CFG.packages[pkg];
  if (!P) return { error: 'Sila pilih pakej.' };
  const qty = parseInt(b.qty, 10);
  if (!(qty >= 1 && qty <= P.maxPerBooking)) return { error: `Jumlah untuk ${P.label} mestilah 1 hingga ${P.maxPerBooking}.` };
  const pax = pkg === 'VIP' ? qty * P.paxPerTable : qty;
  const guests = Array.isArray(b.guests) ? b.guests.slice(0, pax) : [];
  if (guests.length !== pax) return { error: 'Sila pilih makanan dan minuman untuk setiap tetamu.' };
  for (let i = 0; i < pax; i++) {
    const g = guests[i] || {};
    if (!FOOD.has(g.food) || !DRINKS.has(g.drink)) return { error: `Sila lengkapkan pilihan makanan & minuman tetamu ${i + 1}.` };
    guests[i] = { food: g.food, drink: g.drink, name: clean(g.name, 40) };
  }
  return { pkg, qty, pax, guests, amount: P.price * qty };
}

function parseReceipt(rc) {
  if (!rc || !rc.data) return { receipt: null };
  const mime = String(rc.mime || '');
  if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(mime)) return { error: 'Resit mesti gambar (JPG/PNG) atau PDF.' };
  const buf = Buffer.from(String(rc.data), 'base64');
  if (buf.length < 200) return { error: 'Fail resit tidak sah.' };
  if (buf.length > 6 * 1024 * 1024) return { error: 'Fail resit terlalu besar (maksimum 6MB).' };
  return { receipt: { mime, buf } };
}

function validateBooking(b, { needReceipt }) {
  const c = validateChoice(b);
  if (c.error) return c;
  const name = clean(b.name, 80);
  if (name.length < 2) return { error: 'Sila isi nama.' };
  const phone = normPhone(b.phone);
  if (!phone) return { error: 'Nombor telefon tidak sah.' };
  const rc = parseReceipt(b.receipt);
  if (rc.error) return rc;
  const receipt = rc.receipt;
  if (needReceipt && !receipt) return { error: 'Sila muat naik resit pembayaran.' };
  return {
    ...c, name, phone, receipt,
    note: clean(b.note, 300),
    payRef: clean(b.payRef, 60),
  };
}

function createBooking(v, { status, source }) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const n = v.pkg === 'VIP' ? v.qty : v.pax;
    const seats = allocate(v.pkg, n, takenSeats(v.pkg));
    if (!seats) { db.exec('ROLLBACK'); return { error: `Maaf, tempat ${CFG.packages[v.pkg].label} tidak mencukupi untuk jumlah ini. Sila kurangkan jumlah atau pilih pakej lain.` }; }
    const id = newId(), token = newToken(), t = now();
    db.prepare(`INSERT INTO bookings (id,token,created_at,updated_at,name,phone,pkg,qty,pax,amount,seats,guests,note,pay_ref,status,source,has_receipt,paid)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, token, t, t, v.name, v.phone, v.pkg, v.qty, v.pax, v.amount, JSON.stringify(seats), JSON.stringify(v.guests),
           v.note, v.payRef, status, source, v.receipt ? 1 : 0, status === 'CONFIRMED' ? v.amount : 0);
    if (v.receipt) db.prepare('INSERT INTO receipts (booking_id,mime,data,created_at) VALUES (?,?,?,?)').run(id, v.receipt.mime, v.receipt.buf, t);
    db.exec('COMMIT');
    return { id, token, seats };
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    throw e;
  }
}

// Move a booking to another package (upgrade, downgrade or more/fewer people).
// Old seats are released and new ones assigned in one step, so nobody else can grab them in between.
function changePackage(r, c, { status, paid, by, topup, preferSeats }) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const n = c.pkg === 'VIP' ? c.qty : c.pax;
    const taken = takenSeats(c.pkg, r.id);
    const cur = JSON.parse(r.seats);
    const free = list => list && list.length === n && list.every(s => ALL_SEATS[c.pkg].includes(s) && !taken.has(s));
    let seats = free(preferSeats) ? preferSeats : free(cur) && c.pkg === r.pkg ? cur : allocate(c.pkg, n, taken);
    if (!seats) {
      db.exec('ROLLBACK');
      return { error: `Maaf, tempat ${CFG.packages[c.pkg].label} tidak mencukupi untuk perubahan ini. Sila pilih jumlah atau pakej lain.` };
    }
    const t = now();
    const hist = JSON.parse(r.history || '[]');
    hist.push({ at: t, by, from: { pkg: r.pkg, qty: r.qty, pax: r.pax, amount: r.amount, seats: cur, guests: JSON.parse(r.guests), status: r.status },
                to: { pkg: c.pkg, qty: c.qty, amount: c.amount, seats } });
    db.prepare('UPDATE bookings SET pkg=?, qty=?, pax=?, amount=?, seats=?, guests=?, status=?, paid=?, history=?, updated_at=? WHERE id=?')
      .run(c.pkg, c.qty, c.pax, c.amount, JSON.stringify(seats), JSON.stringify(c.guests), status, paid, JSON.stringify(hist), t, r.id);
    if (topup) db.prepare('INSERT INTO topups (booking_id,amount,mime,data,created_at) VALUES (?,?,?,?,?)').run(r.id, topup.amount, topup.mime, topup.buf, t);
    db.exec('COMMIT');
    return { seats };
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    throw e;
  }
}

function publicView(r) {
  const hist = JSON.parse(r.history || '[]');
  return {
    id: r.id, name: r.name, phoneTail: r.phone.slice(-4), pkg: r.pkg, pkgLabel: CFG.packages[r.pkg].label,
    qty: r.qty, pax: r.pax, amount: r.amount, paid: r.paid, balance: r.amount - r.paid,
    seats: JSON.parse(r.seats), guests: JSON.parse(r.guests),
    status: r.status, createdAt: r.created_at, checkedIn: !!r.checked_in,
    changed: hist.length > 0,
    upgradeFrom: hist.length ? { pkgLabel: CFG.packages[hist[hist.length - 1].from.pkg].label, qty: hist[hist.length - 1].from.qty } : null,
  };
}
function adminView(r) {
  const topups = db.prepare('SELECT id, amount, mime, created_at FROM topups WHERE booking_id=? ORDER BY id').all(r.id)
    .map(x => ({ id: x.id, amount: x.amount, isPdf: x.mime === 'application/pdf', at: x.created_at }));
  const history = JSON.parse(r.history || '[]').map(h => ({ at: h.at, by: h.by,
    from: `${CFG.packages[h.from.pkg].label} × ${h.from.qty} (${h.from.seats.join(', ')}) RM${h.from.amount}`,
    to: `${CFG.packages[h.to.pkg].label} × ${h.to.qty} (${h.to.seats.join(', ')}) RM${h.to.amount}` }));
  return { ...publicView(r), phone: r.phone, token: r.token, note: r.note, payRef: r.pay_ref, source: r.source,
           adminNote: r.admin_note, hasReceipt: !!r.has_receipt, updatedAt: r.updated_at, topups, history };
}

async function notifyTelegram(text) {
  if (!TG_TOKEN || !TG_CHAT) return;
  try {
    await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: TG_CHAT, text, disable_web_page_preview: true }),
    });
  } catch (e) { console.error('Telegram failed:', e.message); }
}

// ---------- admin session ----------
const sign = v => crypto.createHmac('sha256', SECRET).update(v).digest('base64url');
function makeSession() {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 14;
  const v = `admin.${exp}`;
  return `${v}.${sign(v)}`;
}
function isAdmin(req) {
  const m = /(?:^|;\s*)msb_admin=([^;]+)/.exec(req.headers.cookie || '');
  if (!m) return false;
  const parts = m[1].split('.');
  if (parts.length !== 3) return false;
  const v = `${parts[0]}.${parts[1]}`;
  const good = sign(v);
  if (good.length !== parts[2].length || !crypto.timingSafeEqual(Buffer.from(good), Buffer.from(parts[2]))) return false;
  return Number(parts[1]) > Date.now();
}

// ---------- rate limiting ----------
const hits = new Map();
function limited(req, key, max, windowMs) {
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const k = key + '|' + ip, t = Date.now();
  const arr = (hits.get(k) || []).filter(x => t - x < windowMs);
  arr.push(t); hits.set(k, arr);
  return arr.length > max;
}
setInterval(() => { const t = Date.now(); for (const [k, a] of hits) if (!a.some(x => t - x < 3600e3)) hits.delete(k); }, 600e3).unref();

// ---------- http plumbing ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webp': 'image/webp' };
const PUB = path.join(__dirname, 'public');

function send(res, code, body, headers = {}) {
  res.writeHead(code, { 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin', ...headers });
  res.end(body);
}
const json = (res, code, obj) => send(res, code, JSON.stringify(obj), { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });

function readBody(req, limit = 9 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('too big'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch { reject(Object.assign(new Error('bad json'), { code: 400 })); } });
    req.on('error', reject);
  });
}

function serveStatic(res, rel) {
  const file = path.normalize(path.join(PUB, rel));
  if (!file.startsWith(PUB + path.sep)) return send(res, 404, 'Not found');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found');
    const ext = path.extname(file).toLowerCase();
    // pages, scripts and styles: always check for a newer version, so updates show at once
    const fresh = ['.html', '.js', '.css'].includes(ext);
    res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'x-content-type-options': 'nosniff',
      'cache-control': fresh ? 'no-cache' : 'public, max-age=3600' });
    fs.createReadStream(file).pipe(res);
  });
}

const csvCell = v => { if (v && v.raw) return v.raw; const s = String(v ?? ''); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : '') + s.replace(/"/g, '""')}"` : s; };

// ---------- routes ----------
async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const M = req.method;

  // pages
  if (M === 'GET' && (p === '/' || p === '/index.html')) return serveStatic(res, 'index.html');
  if (M === 'GET' && p === '/tiket') return serveStatic(res, 'tiket.html');
  if (M === 'GET' && p === '/admin') return serveStatic(res, 'admin.html');
  if (M === 'GET' && !p.startsWith('/api/')) return serveStatic(res, p.slice(1));

  // ----- public API -----
  if (M === 'GET' && p === '/api/info') {
    const pk = {};
    for (const [k, v] of Object.entries(CFG.packages)) pk[k] = { label: v.label, price: v.price, unit: v.unit, perks: v.perks, maxPerBooking: v.maxPerBooking, paxPerTable: v.paxPerTable || 1 };
    return json(res, 200, { event: CFG.event, whatsapp: CFG.whatsapp, whatsappDisplay: CFG.whatsappDisplay, packages: pk,
      menu: CFG.menu, availability: publicAvailability(), open: bookingsOpen().open });
  }

  if (M === 'POST' && p === '/api/book') {
    if (limited(req, 'book', 8, 15 * 60e3)) return json(res, 429, { error: 'Terlalu banyak cubaan. Sila cuba lagi sebentar.' });
    if (!bookingsOpen().open) return json(res, 403, { error: 'Tempahan telah ditutup. Sila hubungi kami melalui WhatsApp.' });
    const b = await readBody(req);
    if (!b.agree) return json(res, 400, { error: 'Sila tandakan pengesahan di bahagian bawah.' });
    const v = validateBooking(b, { needReceipt: true });
    if (v.error) return json(res, 400, v);
    const r = createBooking(v, { status: 'PENDING', source: 'online' });
    if (r.error) return json(res, 409, r);
    const P = CFG.packages[v.pkg];
    notifyTelegram(`🆕 Tempahan baru ${r.id}\n${v.name} (${v.phone})\n${P.label} × ${v.qty} = RM${v.amount}\nSeat: ${r.seats.join(', ')}\nStatus: menunggu semakan resit${PUBLIC_URL ? `\n${PUBLIC_URL}/admin` : ''}`);
    return json(res, 200, { id: r.id, token: r.token, seats: r.seats });
  }

  if (M === 'GET' && p === '/api/ticket') {
    const r = db.prepare('SELECT * FROM bookings WHERE id=?').get(String(url.searchParams.get('id') || '').toUpperCase());
    const k = String(url.searchParams.get('k') || '');
    if (!r || r.token.length !== k.length || !crypto.timingSafeEqual(Buffer.from(r.token), Buffer.from(k))) return json(res, 404, { error: 'Tempahan tidak dijumpai.' });
    return json(res, 200, publicView(r));
  }

  if (M === 'POST' && p === '/api/lookup') {
    if (limited(req, 'lookup', 15, 15 * 60e3)) return json(res, 429, { error: 'Terlalu banyak cubaan. Sila cuba lagi sebentar.' });
    const b = await readBody(req, 4096);
    const id = String(b.id || '').trim().toUpperCase();
    const phone = normPhone(b.phone);
    const r = db.prepare('SELECT id, token, phone FROM bookings WHERE id=?').get(id);
    if (!r || !phone || r.phone !== phone) return json(res, 404, { error: 'Tiada tempahan dengan ID dan nombor telefon ini.' });
    return json(res, 200, { id: r.id, token: r.token });
  }

  if (M === 'POST' && p === '/api/upgrade') {
    if (limited(req, 'upgrade', 8, 15 * 60e3)) return json(res, 429, { error: 'Terlalu banyak cubaan. Sila cuba lagi sebentar.' });
    if (!bookingsOpen().open) return json(res, 403, { error: 'Tempahan dalam talian telah ditutup. Sila hubungi kami melalui WhatsApp untuk naik taraf.' });
    const b = await readBody(req);
    const r = db.prepare('SELECT * FROM bookings WHERE id=?').get(String(b.id || '').toUpperCase());
    const k = String(b.k || '');
    if (!r || r.token.length !== k.length || !crypto.timingSafeEqual(Buffer.from(r.token), Buffer.from(k))) return json(res, 404, { error: 'Tempahan tidak dijumpai.' });
    if (r.status !== 'CONFIRMED') return json(res, 400, { error: 'Naik taraf hanya boleh dibuat selepas bayaran asal disahkan. Sila hubungi kami melalui WhatsApp.' });
    const c = validateChoice(b);
    if (c.error) return json(res, 400, c);
    if (c.amount <= r.paid) return json(res, 400, { error: `Pakej baharu mestilah melebihi jumlah yang telah dibayar (RM${r.paid}). Untuk perubahan lain, sila hubungi kami melalui WhatsApp.` });
    const rc = parseReceipt(b.receipt);
    if (rc.error) return json(res, 400, rc);
    if (!rc.receipt) return json(res, 400, { error: 'Sila muat naik resit bayaran baki.' });
    const balance = c.amount - r.paid;
    const out = changePackage(r, c, { status: 'PENDING', paid: r.paid, by: 'customer', topup: { amount: balance, ...rc.receipt } });
    if (out.error) return json(res, 409, out);
    const P0 = CFG.packages[r.pkg], P1 = CFG.packages[c.pkg];
    notifyTelegram(`⬆️ Naik taraf ${r.id}\n${r.name} (${r.phone})\n${P0.label} × ${r.qty} → ${P1.label} × ${c.qty}\nBaki dibayar: RM${balance}\nSeat baru: ${out.seats.join(', ')}\nStatus: menunggu semakan resit baki${PUBLIC_URL ? `\n${PUBLIC_URL}/admin` : ''}`);
    return json(res, 200, { ok: true, seats: out.seats, balance });
  }

  // ----- admin API -----
  if (M === 'POST' && p === '/api/admin/login') {
    if (limited(req, 'login', 10, 15 * 60e3)) return json(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });
    const b = await readBody(req, 4096);
    const a = Buffer.from(String(b.password || '')), e = Buffer.from(ADMIN_PASSWORD);
    if (a.length !== e.length || !crypto.timingSafeEqual(a, e)) return json(res, 401, { error: 'Wrong password.' });
    const secure = (req.headers['x-forwarded-proto'] === 'https' || PUBLIC_URL.startsWith('https')) ? '; Secure' : '';
    return send(res, 200, '{"ok":true}', { 'content-type': 'application/json', 'set-cookie': `msb_admin=${makeSession()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=1209600${secure}` });
  }
  if (p.startsWith('/api/admin/')) {
    if (!isAdmin(req)) return json(res, 401, { error: 'Please log in.' });
    if (M === 'POST' && (req.headers['content-type'] || '').indexOf('application/json') !== 0) return json(res, 400, { error: 'Bad request' });

    if (M === 'POST' && p === '/api/admin/logout')
      return send(res, 200, '{"ok":true}', { 'content-type': 'application/json', 'set-cookie': 'msb_admin=; Path=/; Max-Age=0' });

    if (M === 'GET' && p === '/api/admin/bookings') {
      const rows = db.prepare('SELECT * FROM bookings ORDER BY created_at DESC').all().map(adminView);
      const layout = Object.fromEntries(Object.keys(CFG.packages).map(k => [k, seatRows(k)]));
      return json(res, 200, { bookings: rows, availability: availability(), open: bookingsOpen(), layout, closesAt: CFG.event.closesAt });
    }

    let m = /^\/api\/admin\/receipt\/([A-Z0-9-]+)$/.exec(p);
    if (M === 'GET' && m) {
      const r = db.prepare('SELECT mime, data FROM receipts WHERE booking_id=?').get(m[1]);
      if (!r) return send(res, 404, 'No receipt');
      return send(res, 200, Buffer.from(r.data), { 'content-type': r.mime, 'content-security-policy': "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'", 'cache-control': 'private, max-age=600', 'content-disposition': `inline; filename="${m[1]}${r.mime === 'application/pdf' ? '.pdf' : '.jpg'}"` });
    }

    m = /^\/api\/admin\/topup\/(\d+)$/.exec(p);
    if (M === 'GET' && m) {
      const r = db.prepare('SELECT booking_id, mime, data FROM topups WHERE id=?').get(Number(m[1]));
      if (!r) return send(res, 404, 'No receipt');
      return send(res, 200, Buffer.from(r.data), { 'content-type': r.mime, 'content-security-policy': "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'", 'cache-control': 'private, max-age=600', 'content-disposition': `inline; filename="${r.booking_id}-topup${r.mime === 'application/pdf' ? '.pdf' : '.jpg'}"` });
    }

    m = /^\/api\/admin\/booking\/([A-Z0-9-]+)\/(package|undo)$/.exec(p);
    if (M === 'POST' && m) {
      const [, id, action] = m;
      const b = await readBody(req, 64 * 1024);
      const r = db.prepare('SELECT * FROM bookings WHERE id=?').get(id);
      if (!r) return json(res, 404, { error: 'Booking not found.' });
      if (!ACTIVE.includes(r.status)) return json(res, 400, { error: 'Only pending or confirmed bookings can be changed. Re-activate it first.' });
      let out;
      if (action === 'package') {
        const c = validateChoice(b);
        if (c.error) return json(res, 400, c);
        // paidNow: you have received the full new amount -> confirmed.
        // Otherwise: confirmed if what was paid already covers the new total, else pending until the balance is paid.
        let paid = r.paid, status;
        if (b.paidNow) { paid = c.amount; status = 'CONFIRMED'; }           // full new amount received
        else if (r.paid > 0) status = r.paid >= c.amount ? 'CONFIRMED' : 'PENDING'; // balance still owed -> pending
        else status = r.status;                                             // never paid yet: unchanged
        out = changePackage(r, c, { status, paid, by: 'admin' });
      } else {
        const hist = JSON.parse(r.history || '[]');
        const last = hist[hist.length - 1];
        if (!last) return json(res, 400, { error: 'Nothing to undo.' });
        const f = last.from;
        const c = { pkg: f.pkg, qty: f.qty, pax: f.pax, amount: f.amount, guests: f.guests };
        const status = r.paid >= f.amount && r.paid > 0 ? 'CONFIRMED' : f.status;
        out = changePackage(r, c, { status, paid: r.paid, by: 'admin (undo)', preferSeats: f.seats });
        if (!out.error) { // drop both the undone change and the undo itself from the history
          const h2 = JSON.parse(db.prepare('SELECT history FROM bookings WHERE id=?').get(id).history).slice(0, -2);
          db.prepare('UPDATE bookings SET history=? WHERE id=?').run(JSON.stringify(h2), id);
        }
      }
      if (out.error) return json(res, 409, out);
      return json(res, 200, adminView(db.prepare('SELECT * FROM bookings WHERE id=?').get(id)));
    }

    m = /^\/api\/admin\/booking\/([A-Z0-9-]+)\/(status|seats|checkin|note)$/.exec(p);
    if (M === 'POST' && m) {
      const [, id, action] = m;
      const b = await readBody(req, 8192);
      const r = db.prepare('SELECT * FROM bookings WHERE id=?').get(id);
      if (!r) return json(res, 404, { error: 'Booking not found.' });
      db.exec('BEGIN IMMEDIATE');
      try {
        if (action === 'status') {
          const st = String(b.status || '');
          if (!['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED'].includes(st)) throw new Error('Unknown status.');
          let seats = JSON.parse(r.seats);
          if (ACTIVE.includes(st) && !ACTIVE.includes(r.status)) {
            // re-activating: keep old seats if still free, otherwise assign new ones
            const taken = takenSeats(r.pkg, r.id);
            if (seats.some(s => taken.has(s))) {
              seats = allocate(r.pkg, seats.length, taken);
              if (!seats) throw new Error('Not enough free seats left to re-activate this booking.');
            }
          }
          db.prepare("UPDATE bookings SET status=?, seats=?, paid=CASE WHEN ?='CONFIRMED' THEN amount ELSE paid END, updated_at=? WHERE id=?")
            .run(st, JSON.stringify(seats), st, now(), id);
        } else if (action === 'seats') {
          const want = [...new Set((Array.isArray(b.seats) ? b.seats : []).map(s => String(s).trim().toUpperCase()).filter(Boolean))];
          const valid = new Set(ALL_SEATS[r.pkg]);
          const fixed = want.map(s => { // accept "S1" as "S01"
            const mm = /^([A-Z])(\d+)$/.exec(s); if (!mm) return s;
            return mm[1] + (r.pkg === 'VIP' ? String(+mm[2]) : pad(+mm[2], 2));
          });
          const need = JSON.parse(r.seats).length;
          if (fixed.length !== need) throw new Error(`This booking needs exactly ${need} seat(s).`);
          const bad = fixed.filter(s => !valid.has(s));
          if (bad.length) throw new Error(`Not a ${CFG.packages[r.pkg].label} seat: ${bad.join(', ')}`);
          const taken = takenSeats(r.pkg, r.id);
          const clash = fixed.filter(s => taken.has(s));
          if (clash.length && ACTIVE.includes(r.status)) throw new Error(`Already taken: ${clash.join(', ')}`);
          db.prepare('UPDATE bookings SET seats=?, updated_at=? WHERE id=?').run(JSON.stringify(fixed), now(), id);
        } else if (action === 'checkin') {
          db.prepare('UPDATE bookings SET checked_in=?, updated_at=? WHERE id=?').run(b.checked ? 1 : 0, now(), id);
        } else if (action === 'note') {
          db.prepare('UPDATE bookings SET admin_note=?, updated_at=? WHERE id=?').run(clean(b.note, 500), now(), id);
        }
        db.exec('COMMIT');
      } catch (e) {
        try { db.exec('ROLLBACK'); } catch {}
        return json(res, 400, { error: e.message });
      }
      return json(res, 200, adminView(db.prepare('SELECT * FROM bookings WHERE id=?').get(id)));
    }

    if (M === 'POST' && p === '/api/admin/manual') {
      const b = await readBody(req);
      const v = validateBooking(b, { needReceipt: false });
      if (v.error) return json(res, 400, v);
      const st = b.status === 'PENDING' ? 'PENDING' : 'CONFIRMED';
      const r = createBooking(v, { status: st, source: 'manual' });
      if (r.error) return json(res, 409, r);
      return json(res, 200, adminView(db.prepare('SELECT * FROM bookings WHERE id=?').get(r.id)));
    }

    if (p === '/api/admin/fillgaps' && (M === 'GET' || M === 'POST')) {
      if (M === 'GET') return json(res, 200, { moves: planFillGaps() });
      db.exec('BEGIN IMMEDIATE');
      let moves;
      try {
        moves = planFillGaps();
        const t = now();
        for (const mv of moves) {
          const r = db.prepare('SELECT * FROM bookings WHERE id=?').get(mv.id);
          const hist = JSON.parse(r.history || '[]');
          hist.push({ at: t, by: 'admin (fill gaps)', from: { pkg: r.pkg, qty: r.qty, pax: r.pax, amount: r.amount, seats: mv.from, guests: JSON.parse(r.guests), status: r.status },
                      to: { pkg: r.pkg, qty: r.qty, amount: r.amount, seats: mv.to } });
          db.prepare('UPDATE bookings SET seats=?, history=?, updated_at=? WHERE id=?').run(JSON.stringify(mv.to), JSON.stringify(hist), t, mv.id);
        }
        db.exec('COMMIT');
      } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
      const ids = moves.map(m => m.id);
      const updated = ids.map(id => adminView(db.prepare('SELECT * FROM bookings WHERE id=?').get(id)));
      return json(res, 200, { moves, bookings: updated });
    }

    if (M === 'POST' && p === '/api/admin/settings') {
      const b = await readBody(req, 4096);
      if (typeof b.open === 'boolean') setSetting('open', b.open);
      return json(res, 200, { open: bookingsOpen() });
    }

    if (M === 'GET' && p === '/api/admin/export.csv') {
      const rows = db.prepare('SELECT * FROM bookings ORDER BY created_at').all();
      const head = ['Booking ID', 'Created (MYT)', 'Status', 'Checked in', 'Name', 'Phone', 'Package', 'Qty', 'Pax', 'Amount (RM)', 'Paid (RM)', 'Seats', 'Food & drinks', 'Payment ref', 'Customer note', 'Admin note', 'Source'];
      const lines = [head.join(',')];
      for (const r of rows) {
        const g = JSON.parse(r.guests).map((x, i) => `${i + 1}. ${x.food} + ${x.drink}`).join(' | ');
        const t = new Date(r.created_at).toLocaleString('en-GB', { timeZone: 'Asia/Kuala_Lumpur' });
        lines.push([r.id, t, r.status, r.checked_in ? 'YES' : '', r.name, { raw: `="+${r.phone}"` }, CFG.packages[r.pkg].label, r.qty, r.pax, r.amount, r.paid,
          JSON.parse(r.seats).join(' '), g, r.pay_ref, r.note, r.admin_note, r.source].map(csvCell).join(','));
      }
      return send(res, 200, '﻿' + lines.join('\r\n'), { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="bella-bookings.csv"', 'cache-control': 'no-store' });
    }
  }

  return json(res, 404, { error: 'Not found' });
}

http.createServer((req, res) => {
  handle(req, res).catch(e => {
    const code = e.code === 413 ? 413 : e.code === 400 ? 400 : 500;
    if (code === 500) console.error(e);
    if (!res.headersSent) json(res, code, { error: code === 413 ? 'Fail terlalu besar.' : code === 400 ? 'Permintaan tidak sah.' : 'Ralat sistem. Sila cuba lagi.' });
    else res.end();
  });
}).listen(PORT, () => console.log(`Bella booking running on http://localhost:${PORT}  (data: ${DATA_DIR})`));
