// GET /api/state — public data for the portal (approved members only, no private fields).
const { sb, rowToMember, MEMBER_COLS, send, wrap } = require('./_lib');

module.exports = wrap(async (req, res) => {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
  const [items, members] = await Promise.all([
    sb('items?select=collection,id,data&order=sort.asc,created_at.desc'),
    sb(`members?select=${MEMBER_COLS}&approval=eq.approved&order=created_at.desc`)
  ]);
  const out = { initialized: false, settings: null, gallery: [], events: [], notices: [], funds: [] };
  for (const r of items) {
    if (r.collection === 'settings') { out.settings = r.data; out.initialized = true; }
    else if (out[r.collection]) out[r.collection].push(r.data);
  }
  out.members = members.map(rowToMember);
  send(res, 200, out);
});
