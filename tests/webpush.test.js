// Web Push: the encryption must match the standard (RFC 8291 appendix A) so Apple's / Google's push services deliver it.
const assert = require('assert'), crypto = require('crypto');
const WP = require('../desktop/webpush.js');
// RFC 8291 appendix A
const A = { plain: 'When I grow up, I want to be a watermelon', asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg', salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN' };
const got = WP.encrypt(A.plain, A.uaPublic, A.auth, { asPrivate: A.asPrivate, salt: A.salt });
assert.strictEqual(got.toString('base64url'), A.body, 'matches the RFC example');
assert.strictEqual(WP.decrypt(Buffer.from(A.body, 'base64url'), A.uaPrivate, A.uaPublic, A.auth), A.plain, 'decrypts the RFC example');
// random round trip with a fresh receiver
const rcv = crypto.createECDH('prime256v1'); rcv.generateKeys(); const auth = crypto.randomBytes(16);
const msg = JSON.stringify({ title: '📅 Dentist', body: 'in 10 min · Héllo', tag: 'e:1' });
const enc = WP.encrypt(msg, rcv.getPublicKey().toString('base64url'), auth.toString('base64url'));
assert.strictEqual(WP.decrypt(enc, rcv.getPrivateKey().toString('base64url'), rcv.getPublicKey().toString('base64url'), auth.toString('base64url')), msg, 'round trip');
// VAPID header: a valid ES256 token for the push service's origin, signed by the key it names
const kp = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }), jwk = kp.privateKey.export({ format: 'jwk' });
const pub = crypto.createECDH('prime256v1'); pub.setPrivateKey(Buffer.from(jwk.d, 'base64url'));
const vapid = { jwk, pub: pub.getPublicKey().toString('base64url') };
const h = WP.vapidHeader('https://web.push.apple.com/abc123', vapid, 1700000000000);
const m = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(h); assert(m, 'header shape');
assert.deepStrictEqual(JSON.parse(Buffer.from(m[2], 'base64url')), { aud: 'https://web.push.apple.com', exp: 1700000000 + 43200, sub: 'https://spartangod150.github.io/scaffold/' });
assert(crypto.verify('sha256', Buffer.from(m[1] + '.' + m[2]), { key: kp.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(m[3], 'base64url')), 'signature verifies');
assert.strictEqual(m[4], vapid.pub);
// targets(): only addresses made with the current key
const st = { cfg: { vapid: { id: 'vapid', jwk, pub: vapid.pub }, 'wpush:a': { id: 'wpush:a', pub: vapid.pub, sub: { endpoint: 'https://x/y', keys: { p256dh: 'a', auth: 'b' } } }, 'wpush:old': { id: 'wpush:old', pub: 'other', sub: { endpoint: 'https://x/z', keys: { p256dh: 'a', auth: 'b' } } }, 'wpush:gone': { id: 'wpush:gone', del: true, pub: vapid.pub, sub: { endpoint: 'https://x/q', keys: {} } } } };
assert.strictEqual(WP.targets(st).subs.length, 1);
assert.strictEqual(WP.targets({ cfg: {} }), null);
// send(): posts an encrypted body with the right headers
(async () => {
  let seen;
  const fake = (o, cb) => { const chunks = []; const res = new (require('events'))(); res.setEncoding = () => {}; seen = { o, chunks };
    return { setTimeout() {}, on() {}, destroy() {}, end(b) { chunks.push(b); setTimeout(() => { cb(res); res.emit('data', ''); res.statusCode = 201; res.emit('end'); }, 0); } }; };
  const sub = { endpoint: 'https://web.push.apple.com/abc123', keys: { p256dh: rcv.getPublicKey().toString('base64url'), auth: auth.toString('base64url') } };
  const r = await new Promise((ok) => { const res = new (require('events'))(); res.setEncoding = () => {}; res.statusCode = 201;
    WP.send(sub, vapid, { title: 't' }, { request: (o, cb) => { seen = { o }; return { setTimeout() {}, on() {}, destroy() {}, end(b) { seen.body = b; setTimeout(() => { cb(res); res.emit('end'); }, 0); } }; } }).then(ok); });
  assert.strictEqual(r.status, 201); assert.strictEqual(seen.o.headers['Content-Encoding'], 'aes128gcm'); assert(/^vapid t=/.test(seen.o.headers.Authorization));
  assert.strictEqual(JSON.parse(WP.decrypt(seen.body, rcv.getPrivateKey().toString('base64url'), rcv.getPublicKey().toString('base64url'), auth.toString('base64url'))).title, 't');
  console.log('webpush: ok (11 checks)');
})().catch((e) => { console.error(e); process.exit(1); });
