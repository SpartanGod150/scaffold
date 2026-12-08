// The web version's messages must be readable by the computers and the phone (and the other way round).
const assert = require('assert');
const Web = require('../web/websync.js');
const Desk = require('../desktop/sync.js');
(async () => {
  const code = 'amber-cedar-4821';
  const obj = { d: 'web-1', p: { todos: { a: { id: 'a', title: 'Héllo ☕', ts: 5 } } }, s: 0 };
  // web → desktop
  const t1 = await Web.encrypt(code, obj);
  assert.deepStrictEqual(Desk.decrypt(Desk.keyFor(code), t1), obj, 'desktop reads what the web sent');
  // desktop → web
  const t2 = Desk.encrypt(Desk.keyFor(code), obj);
  assert.deepStrictEqual(await Web.decrypt(code, t2), obj, 'web reads what the desktop sent');
  // same topic
  assert.strictEqual(await Web.topicFor(code), Desk.topicFor(code), 'same topic');
  assert.strictEqual(await Web.topicFor('  AMBER-cedar-4821 '), Desk.topicFor(code), 'code is case/space tolerant');
  // big message
  const big = { d: 'x', p: { log: Object.fromEntries(Array.from({ length: 800 }, (_, i) => ['k' + i, { i, text: 'line ' + i + ' ' + 'z'.repeat(40) }])) }, s: 1 };
  assert.deepStrictEqual(Desk.decrypt(Desk.keyFor(code), await Web.encrypt(code, big)), big, 'big message');
  // wrong code fails
  await assert.rejects(Web.decrypt('other-code', t1));
  console.log('websync: ok (6 checks)');
})().catch((e) => { console.error(e); process.exit(1); });
