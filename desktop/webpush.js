/* Push messages to the web version (an iPhone with Scaffold on its Home Screen, or any browser), so reminders arrive while
   the page is closed. Standard Web Push: the message is encrypted for that browser (RFC 8291, aes128gcm) and signed with the
   account's own key (VAPID, RFC 8292), then handed to the browser maker's push service (Apple, Google, Mozilla), which wakes
   the web version's service worker. No account or server of ours is involved. The key pair is made once by the first web
   device and shared with the other devices through the encrypted sync (cfg.vapid); each web device's address is
   cfg['wpush:' + deviceId]. */
const crypto = require('crypto');
const https = require('https');
const { URL } = require('url');

const b64u = (b) => Buffer.from(b).toString('base64url');
const unb = (s) => Buffer.from(String(s), 'base64url');
const SUBJECT = 'https://spartangod150.github.io/scaffold/';

// The VAPID header for one push service (its origin is the audience): a short-lived signed token + the public key.
function vapidHeader(endpoint, vapid, now) {
  const aud = new URL(endpoint).origin;
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const body = b64u(JSON.stringify({ aud, exp: Math.floor((now || Date.now()) / 1000) + 12 * 3600, sub: SUBJECT }));
  const key = crypto.createPrivateKey({ key: vapid.jwk, format: 'jwk' });
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key, dsaEncoding: 'ieee-p1363' });
  return 'vapid t=' + head + '.' + body + '.' + b64u(sig) + ', k=' + vapid.pub;
}

// RFC 8291 §3–4. opts (for tests): { asPrivate (base64url raw 32 bytes), salt (16 bytes) }.
function encrypt(payload, p256dh, auth, opts) {
  opts = opts || {};
  const uaPub = unb(p256dh), authSecret = unb(auth);
  const ecdh = crypto.createECDH('prime256v1');
  if (opts.asPrivate) ecdh.setPrivateKey(unb(opts.asPrivate)); else ecdh.generateKeys();
  const asPub = ecdh.getPublicKey();
  const secret = ecdh.computeSecret(uaPub);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', secret, authSecret, keyInfo, 32));
  const salt = opts.salt ? unb(opts.salt) : crypto.randomBytes(16);
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ct = Buffer.concat([c.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const head = Buffer.alloc(21); salt.copy(head, 0); head.writeUInt32BE(4096, 16); head[20] = asPub.length;
  return Buffer.concat([head, asPub, ct]);
}
// The other end (the browser does this itself; used by the tests).
function decrypt(body, uaPrivate, uaPublic, auth) {
  const salt = body.subarray(0, 16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const ecdh = crypto.createECDH('prime256v1'); ecdh.setPrivateKey(unb(uaPrivate));
  const secret = ecdh.computeSecret(asPub);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', secret, unb(auth), Buffer.concat([Buffer.from('WebPush: info\0'), unb(uaPublic), asPub]), 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
  const pt = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  return pt.subarray(0, pt.lastIndexOf(2)).toString('utf8');
}

// Sends one message. sub = { endpoint, keys: { p256dh, auth } }; vapid = { jwk, pub }. Resolves { status, gone } (gone: the
// browser no longer wants pushes: 404 / 410).
function send(sub, vapid, message, opts) {
  opts = opts || {};
  return new Promise((resolve, reject) => {
    let body;
    try { body = encrypt(JSON.stringify(message), sub.keys.p256dh, sub.keys.auth); } catch (e) { return reject(e); }
    const u = new URL(sub.endpoint);
    const r = (opts.request || https.request)({ method: 'POST', hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search, protocol: u.protocol,
      headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', 'Content-Length': body.length, TTL: String(opts.ttl || 3600), Urgency: 'high',
        Authorization: vapidHeader(sub.endpoint, vapid) } }, (res) => {
      let t = ''; res.setEncoding('utf8'); res.on('data', (c) => (t += c));
      res.on('end', () => resolve({ status: res.statusCode, gone: res.statusCode === 404 || res.statusCode === 410, text: t.slice(0, 200) }));
    });
    r.setTimeout(20000, () => r.destroy(new Error('timeout')));
    r.on('error', reject);
    r.end(body);
  });
}

// What the shared state knows: the key pair and every web device's address.
function targets(state) {
  const cfg = (state && state.cfg) || {}, v = cfg.vapid;
  if (!v || v.del || !v.jwk || !v.pub) return null;
  const subs = Object.keys(cfg).filter((k) => k.indexOf('wpush:') === 0).map((k) => cfg[k]).filter((s) => s && !s.del && s.sub && s.sub.endpoint && s.sub.keys && s.pub === v.pub);
  return subs.length ? { vapid: { jwk: v.jwk, pub: v.pub }, subs } : null;
}

module.exports = { send, encrypt, decrypt, vapidHeader, targets };
