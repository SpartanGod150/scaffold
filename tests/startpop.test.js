// "When it starts" pop-ups don't stack: node tests/startpop.test.js
const path = require('path'), assert = require('assert');
const E = require(path.join(__dirname, '../shared/engine.js'));
const at = (h, m) => new Date(2027, 0, 5, h, m || 0).getTime();
const ev = (id, h, extra) => Object.assign({ id, title: id, start: at(h), end: at(h) + 1800000, ts: 1 }, extra);
const state = { events: { a: ev('a', 10), b: ev('b', 11), c: ev('c', 11), d: ev('d', 12, { allDay: false }) }, gev: {}, marks: {}, cfg: {}, acks: {} };
const over = (id, h, now) => E.startPopOver(state, id + '@' + at(h), now);
assert.strictEqual(over('a', 10, at(10, 30)), false, 'alone, it stays');
assert.strictEqual(over('a', 10, at(11, 2)), true, 'the 11:00 one replaces the 10:00 one');
assert.strictEqual(over('b', 11, at(11, 2)), false, 'the newest stays');
assert.strictEqual(over('c', 11, at(11, 2)), false, 'two starting together both stay');
assert.strictEqual(over('b', 11, at(12, 1)), true);
assert.strictEqual(E.startPopOver(state, 'habit:x@' + at(10), at(11, 2)), false, 'habits are left alone');
console.log('6 start pop-up checks passed');
