// Shared helpers for all /api functions (files starting with "_" are not exposed as routes).
const crypto = require('crypto');

// Accept any form of the project URL (with/without trailing slash, or accidentally ending in /rest/v1)
// and reduce it to just https://<project>.supabase.co
function normalizeSupabaseUrl(v) {
  let u = String(v || '').trim().replace(/^["']|["']$/g, '');
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  try { return new URL(u).origin; } catch (_) { return ''; }
}
const SB_URL = normalizeSupabaseUrl(process.env.SUPABASE_URL);
const SB_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim().replace(/^["']|["']$/g, '');
const SECRET = process.env.SESSION_SECRET || SB_KEY;
const BUCKET = 'photos';

function configured() { return !!(SB_URL && SB_KEY); }

// ---------- Supabase REST ----------
async function sb(path, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(`${SB_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SB_KEY,
      Authorization: `Bearer ${SB_KEY}`,
      'Content-Type': 'application/json',
      ...headers
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  if (!res.ok) {
    if (/PGRST205|PGRST125|42P01/.test(text)) throw new Error('Database tables not found — run supabase/schema.sql in the Supabase SQL Editor, and check SUPABASE_URL is like https://xxxx.supabase.co');
    throw new Error(`Supabase ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

// ---------- Storage (photos) ----------
async function uploadDataUrl(dataUrl, folder) {
  const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) throw new Error('Invalid image data');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 3 * 1024 * 1024) throw new Error('Image too large (max 3 MB)');
  const ext = m[1].split('/')[1].replace('jpeg', 'jpg');
  const path = `${folder}/${Date.now()}-${crypto.randomBytes(5).toString('hex')}.${ext}`;
  const res = await fetch(`${SB_URL}/storage/v1/object/${BUCKET}/${path}`, {
    method: 'POST',
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': m[1], 'x-upsert': 'true' },
    body: buf
  });
  if (!res.ok) throw new Error(`Storage ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return `${SB_URL}/storage/v1/object/public/${BUCKET}/${path}`;
}

// ---------- Passwords & session tokens ----------
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(pw, salt, 32).toString('hex');
  return `scrypt$${salt}$${h}`;
}
function checkPassword(pw, stored) {
  try {
    const [, salt, h] = String(stored).split('$');
    const a = Buffer.from(h, 'hex');
    const b = crypto.scryptSync(pw, salt, 32);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch (_) { return false; }
}
function safeEqual(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}
function signToken(payload, days = 7) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + days * 864e5 })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}
function verifyToken(req) {
  const h = req.headers.authorization || '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
  const [body, sig] = tok.split('.');
  if (!body || !sig || !SECRET) return null;
  const expect = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (sig.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.exp > Date.now() ? p : null;
  } catch (_) { return null; }
}

// ---------- Member row <-> client object ----------
const MEMBER_COLS = 'id,code,name_en,name_bn,role,blood,phone,email,joined,status,photo,approval,username,created_at';
function rowToMember(r) {
  return {
    id: r.id, code: r.code || '', name: { en: r.name_en || '', bn: r.name_bn || '' },
    role: r.role || 'Member', blood: r.blood || '', phone: r.phone || '', email: r.email || '',
    joined: r.joined || '', status: r.status || 'Active', photo: r.photo || '',
    approval: r.approval || 'approved', username: r.username || ''
  };
}

// ---------- HTTP helpers ----------
function send(res, code, obj) {
  res.status(code).setHeader('Cache-Control', 'no-store');
  res.json(obj);
}
function wrap(handler) {
  return async (req, res) => {
    try {
      if (!configured()) return send(res, 503, { error: 'Server not configured: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel.' });
      await handler(req, res);
    } catch (e) {
      console.error(e);
      send(res, 500, { error: e.message || 'Server error' });
    }
  };
}
function requireAdmin(req, res) {
  const t = verifyToken(req);
  if (!t || t.role !== 'admin') { send(res, 401, { error: 'Admin login required' }); return null; }
  return t;
}
const idOk = (s) => /^[A-Za-z0-9_-]{1,64}$/.test(String(s || ''));

module.exports = { sb, uploadDataUrl, hashPassword, checkPassword, safeEqual, signToken, verifyToken, rowToMember, MEMBER_COLS, send, wrap, requireAdmin, idOk };
