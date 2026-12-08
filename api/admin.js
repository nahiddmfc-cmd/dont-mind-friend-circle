// POST /api/admin  { action, ... } — every action requires an admin token.
const crypto = require('crypto');
const { sb, uploadDataUrl, rowToMember, MEMBER_COLS, send, wrap, requireAdmin, idOk } = require('./_lib');

const COLLECTIONS = ['gallery', 'events', 'notices', 'funds'];
const clean = (v, n = 200) => String(v == null ? '' : v).trim().slice(0, n);
const asName = (n) => (n && typeof n === 'object') ? { en: clean(n.en), bn: clean(n.bn) } : { en: clean(n), bn: '' };

async function syncCollection(collection, arr) {
  arr = Array.isArray(arr) ? arr : [];
  const rows = [];
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i];
    if (!d || !idOk(d.id)) throw new Error(`Invalid id in ${collection}`);
    if (JSON.stringify(d).match(/"data:image\/(jpeg|png|webp|gif)/)) throw new Error('Images must be uploaded first (got inline image data)');
    rows.push({ collection, id: d.id, data: d, sort: i });
  }
  if (rows.length) {
    await sb('items?on_conflict=collection,id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: rows });
  }
  const existing = await sb(`items?select=id&collection=eq.${collection}`);
  const keep = new Set(rows.map(r => r.id));
  const del = existing.map(r => r.id).filter(id => !keep.has(id) && idOk(id));
  if (del.length) await sb(`items?collection=eq.${collection}&id=in.(${del.map(i => `"${i}"`).join(',')})`, { method: 'DELETE' });
}

async function nextCode() {
  const rows = await sb('members?select=code');
  let max = 0;
  for (const r of rows) { const m = /(\d+)\s*$/.exec(r.code || ''); if (m) max = Math.max(max, parseInt(m[1], 10)); }
  return `DMFC-${String(max + 1).padStart(3, '0')}`;
}

async function resolvePhoto(photo) {
  photo = String(photo || '');
  if (/^data:image\/(jpeg|png|webp|gif);base64,/.test(photo)) return uploadDataUrl(photo, 'members');
  if (photo.length > 40000) throw new Error('Invalid photo');
  return photo; // existing URL or generated SVG avatar
}

module.exports = wrap(async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  const b = req.body || {};

  switch (b.action) {
    case 'list': {
      const [members, msgs] = await Promise.all([
        sb(`members?select=${MEMBER_COLS}&order=created_at.desc`),
        sb('items?select=data&collection=eq.messages&order=created_at.desc')
      ]);
      return send(res, 200, { members: members.map(rowToMember), messages: msgs.map(r => r.data) });
    }

    case 'upload': {
      const url = await uploadDataUrl(b.dataUrl, ['gallery', 'branding', 'members'].includes(b.folder) ? b.folder : 'misc');
      return send(res, 200, { url });
    }

    case 'save_all': {
      const { settings } = b;
      if (settings) {
        if (JSON.stringify(settings).match(/"data:image\/(jpeg|png|webp|gif)/)) throw new Error('Images must be uploaded first');
        await sb('items?on_conflict=collection,id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: [{ collection: 'settings', id: 'main', data: settings, sort: 0 }] });
      }
      for (const c of COLLECTIONS) if (b[c] !== undefined) await syncCollection(c, b[c]);
      return send(res, 200, { ok: true });
    }

    case 'seed': { // one-time: only if nothing saved yet
      const has = await sb('items?select=id&collection=eq.settings&limit=1');
      if (has.length) return send(res, 200, { ok: true, skipped: true });
      await sb('items?on_conflict=collection,id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: [{ collection: 'settings', id: 'main', data: b.settings || {}, sort: 0 }] });
      for (const c of COLLECTIONS) await syncCollection(c, b[c]);
      const ms = (b.members || []).filter(m => idOk(m.id)).map(m => ({
        id: m.id, code: clean(m.code, 30), name_en: asName(m.name).en, name_bn: asName(m.name).bn, role: clean(m.role, 40) || 'Member',
        blood: clean(m.blood, 5), phone: clean(m.phone, 30), email: clean(m.email), joined: clean(m.joined, 20), status: clean(m.status, 20) || 'Active',
        photo: String(m.photo || '').slice(0, 40000), approval: 'approved'
      }));
      if (ms.length) await sb('members?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }, body: ms });
      return send(res, 200, { ok: true });
    }

    case 'member_save': {
      const m = b.member || {};
      const name = asName(m.name);
      if (!name.en) return send(res, 400, { error: 'English name is required' });
      const fields = {
        code: clean(m.code, 30), name_en: name.en, name_bn: name.bn, role: clean(m.role, 40) || 'Member',
        blood: clean(m.blood, 5), phone: clean(m.phone, 30), email: clean(m.email), joined: clean(m.joined, 20),
        status: clean(m.status, 20) || 'Active', photo: await resolvePhoto(m.photo)
      };
      let id = m.id;
      if (id) {
        if (!idOk(id)) throw new Error('Invalid id');
        await sb(`members?id=eq.${id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: fields });
      } else {
        id = 'm_' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
        if (!fields.code) fields.code = await nextCode();
        await sb('members', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: { id, ...fields, approval: 'approved' } });
      }
      const rows = await sb(`members?select=${MEMBER_COLS}&id=eq.${id}`);
      return send(res, 200, { member: rowToMember(rows[0]) });
    }

    case 'member_approval': {
      if (!idOk(b.id) || !['approved', 'rejected', 'pending'].includes(b.approval)) throw new Error('Bad request');
      const patch = { approval: b.approval };
      if (b.approval === 'approved') {
        const cur = await sb(`members?select=code&id=eq.${b.id}`);
        if (cur[0] && !cur[0].code) patch.code = await nextCode();
      }
      await sb(`members?id=eq.${b.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: patch });
      const rows = await sb(`members?select=${MEMBER_COLS}&id=eq.${b.id}`);
      return send(res, 200, { member: rowToMember(rows[0]) });
    }

    case 'member_delete': {
      if (!idOk(b.id)) throw new Error('Bad id');
      await sb(`members?id=eq.${b.id}`, { method: 'DELETE' });
      return send(res, 200, { ok: true });
    }

    case 'message_read': {
      if (!idOk(b.id)) throw new Error('Bad id');
      const r = await sb(`items?select=data&collection=eq.messages&id=eq.${b.id}`);
      if (r[0]) await sb(`items?collection=eq.messages&id=eq.${b.id}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: { data: { ...r[0].data, read: true } } });
      return send(res, 200, { ok: true });
    }

    case 'message_delete': {
      if (!idOk(b.id)) throw new Error('Bad id');
      await sb(`items?collection=eq.messages&id=eq.${b.id}`, { method: 'DELETE' });
      return send(res, 200, { ok: true });
    }

    default:
      return send(res, 400, { error: 'Unknown action' });
  }
});
