// Sends phone notifications (Web Push, RFC 8291 + VAPID) for new chat messages
// and for program / diet / supplement updates. Uses only Node's built-in crypto.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

function loadVapid(dataDir) {
  const f = path.join(dataDir, 'vapid.json');
  try { const v = JSON.parse(fs.readFileSync(f, 'utf8')); if (v.publicKey && v.privateKey) return v; } catch (e) {}
  const ec = crypto.createECDH('prime256v1'); ec.generateKeys();
  const v = { publicKey: b64u(ec.getPublicKey()), privateKey: b64u(ec.getPrivateKey()), subject: 'mailto:admin@amirgym.app' };
  fs.writeFileSync(f, JSON.stringify(v), { mode: 0o600 });
  return v;
}

function vapidKeyObject(v) {
  const pub = unb64u(v.publicKey);
  return crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)), d: v.privateKey } });
}

function vapidAuth(v, keyObj, endpoint) {
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const body = b64u(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: v.subject }));
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key: keyObj, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${v.publicKey}`;
}

const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();
function hkdf(salt, ikm, info, len) { const prk = hmac(salt, ikm); return hmac(prk, Buffer.concat([info, Buffer.from([1])])).subarray(0, len); }

// RFC 8291 aes128gcm payload encryption
function encrypt(payload, p256dh, auth) {
  const uaPub = unb64u(p256dh), authSecret = unb64u(auth);
  const ec = crypto.createECDH('prime256v1'); ec.generateKeys();
  const asPub = ec.getPublicKey();
  const shared = ec.computeSecret(uaPub);
  const ikm = hkdf(authSecret, shared, Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub]), 32);
  const salt = crypto.randomBytes(16);
  const cek = hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ct = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPub.length]), asPub, ct]);
}

async function sendPush(v, keyObj, sub, data) {
  const body = encrypt(JSON.stringify(data), sub.keys.p256dh, sub.keys.auth);
  const r = await fetch(sub.endpoint, {
    method: 'POST',
    headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high', Authorization: vapidAuth(v, keyObj, sub.endpoint) },
    body,
  });
  return r.status;
}

function startWorker({ base, email, password, vapid }) {
  if (!email || !password) { console.log('[push] PB_ADMIN_EMAIL/PASSWORD not set — notifications off'); return; }
  const keyObj = vapidKeyObject(vapid);
  let token = '', tokenAt = 0;
  const nowPB = () => new Date().toISOString().replace('T', ' ');
  let lastMsg = nowPB(), lastProg = nowPB();
  const pending = new Map(); // debounce program edits: key -> {due, trainee, data}
  const names = new Map();

  async function api(p, opt = {}) {
    if (!token || Date.now() - tokenAt > 20 * 60 * 1000) {
      const r = await fetch(base + '/api/collections/_superusers/auth-with-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identity: email, password }) });
      if (!r.ok) throw new Error('admin login failed ' + r.status);
      token = (await r.json()).token; tokenAt = Date.now();
    }
    const r = await fetch(base + p, { ...opt, headers: { ...(opt.headers || {}), Authorization: token } });
    if (r.status === 401) { token = ''; }
    if (!r.ok && r.status !== 204) throw new Error(p + ' ' + r.status);
    return r.status === 204 ? null : r.json();
  }
  const q = (o) => '?' + new URLSearchParams(o).toString();
  async function nameOf(id) {
    if (names.has(id)) return names.get(id);
    try { const u = await api('/api/collections/users/records/' + id); names.set(id, u.name || u.username); return names.get(id); } catch (e) { return 'پیام تازه'; }
  }
  async function notifyUser(userId, data) {
    const subs = (await api('/api/collections/pushsubs/records' + q({ filter: `user = "${userId}"`, perPage: 50 }))).items || [];
    for (const s of subs) {
      try {
        const st = await sendPush(vapid, keyObj, s, data);
        if (st === 404 || st === 410) await api('/api/collections/pushsubs/records/' + s.id, { method: 'DELETE' });
        else if (st >= 300) console.log('[push] status', st, new URL(s.endpoint).host);
      } catch (e) { console.log('[push] send error', e.message); }
    }
  }
  async function tick() {
    // 1) chat messages
    const ms = (await api('/api/collections/messages/records' + q({ filter: `created > "${lastMsg}"`, sort: 'created', perPage: 100 }))).items || [];
    for (const m of ms) {
      lastMsg = m.created;
      const from = await nameOf(m.from);
      const body = m.text ? String(m.text).slice(0, 140) : m.audio ? '🎤 پیام صوتی' : m.image ? '📷 عکس' : 'پیام تازه';
      await notifyUser(m.to, { title: from, body, tag: 'msg-' + m.from, url: './' });
    }
    // 2) program / diet / supplement changes → trainee (sent after 90s of no further edits)
    const progs = (await api('/api/collections/programs/records' + q({ filter: `updated > "${lastProg}"`, sort: 'updated', perPage: 100, fields: 'id,trainee,updated' }))).items || [];
    const plans = (await api('/api/collections/plans/records' + q({ filter: `updated > "${lastProg}"`, sort: 'updated', perPage: 100, fields: 'id,trainee,kind,updated' }))).items || [];
    for (const p of progs) { if (p.updated > lastProg) lastProg = p.updated; pending.set('prog-' + p.trainee, { due: Date.now() + 90000, trainee: p.trainee, data: { title: 'برنامه‌ی تمرین', body: 'مربی برنامه‌ات را به‌روز کرد 💪', tag: 'prog', url: './' } }); }
    for (const p of plans) { if (p.updated > lastProg) lastProg = p.updated; const diet = p.kind === 'diet'; pending.set(p.kind + '-' + p.trainee, { due: Date.now() + 90000, trainee: p.trainee, data: { title: diet ? 'برنامه‌ی غذایی' : 'مکمل و دارو', body: diet ? 'برنامه‌ی غذایی‌ات به‌روز شد 🥗' : 'لیست مکمل و دارو به‌روز شد 💊', tag: p.kind, url: './' } }); }
    for (const [k, v] of pending) if (v.due <= Date.now()) { pending.delete(k); await notifyUser(v.trainee, v.data); }
  }
  let running = false;
  const loop = async () => { if (running) return; running = true; try { await tick(); } catch (e) { if (!/ECONNREFUSED|fetch failed/.test(e.message)) console.log('[push]', e.message); } running = false; };
  setTimeout(() => { loop(); setInterval(loop, 4000); }, 6000);
  console.log('[push] notifications on');
}

module.exports = { loadVapid, startWorker, encrypt, vapidAuth, vapidKeyObject };
