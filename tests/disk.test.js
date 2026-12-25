// A crash or a power cut must never disconnect a computer (2026-12-24, the PC). Real files in a temporary folder.
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scaffold-disk-')), F = path.join(dir, 'local.json'), L = path.join(dir, 'link.json');
const MOD = path.join(__dirname, '../desktop/disk.js');
const fresh = () => { delete require.cache[MOD]; return require(MOD); };
let n = 0; const is = (a, b, m) => { n++; assert.deepStrictEqual(a, b, m); };
const good = { deviceId: 'pc-1', deviceName: 'PC', syncCode: 'TEST-CODE', ticked: { a: 1 }, firstRun: false, fbSince: 5 };
const save = (D, v) => { D.write(F, v, true, 0); D.saveLink(L, v); };
const wipe = () => fs.readdirSync(dir).forEach((f) => fs.unlinkSync(path.join(dir, f)));

const bad = { 'full of zeros (what a power cut leaves)': Buffer.alloc(4000), 'empty': '', 'cut in the middle': '{"deviceId":"pc-1","syn', 'not an object': '"x"' };
for (const how in bad) {
  wipe(); let D = fresh(); save(D, good); fs.writeFileSync(F, bad[how]);
  D = fresh(); is(D.readLocal(F, L), good, how + ': everything comes back'); is(D.restored.has(F), true); is(fs.existsSync(F + '.broken'), true, how + ': kept aside');
  fs.writeFileSync(F + '.bak', bad[how]);
  D = fresh(); const v = D.readLocal(F, L); is([v.syncCode, v.deviceId, v.deviceName, v.firstRun], ['TEST-CODE', 'pc-1', 'PC', false], how + ' in both copies: still connected');
  fs.writeFileSync(L, bad[how]);
  is(fresh().readLocal(F, L).syncCode, 'TEST-CODE', how + ' everywhere but the copy of the connection');
}
wipe(); { const D = fresh(); save(D, good); fs.unlinkSync(F); is(fresh().readLocal(F, L), good, 'file gone'); }
wipe(); { is(fresh().readLocal(F, L), {}, 'first start ever'); }
// Disconnected on purpose stays disconnected, also after a crash.
wipe(); { let D = fresh(); save(D, good); const off = Object.assign({}, good, { syncCode: '', syncOff: true }); save(D, off); is(fresh().readLocal(F, L).syncCode, '', 'Disconnect holds'); fs.writeFileSync(F, ''); fs.writeFileSync(F + '.bak', ''); is(fresh().readLocal(F, L).syncCode, '', 'Disconnect holds after a crash'); }
// Another code joined later wins over the old one.
wipe(); { const D = fresh(); save(D, good); save(D, Object.assign({}, good, { syncCode: 'NEW' })); fs.writeFileSync(F, ''); is(fresh().readLocal(F, L).syncCode, 'NEW'); }
// link.json is written only when the connection changes.
wipe(); { const D = fresh(); save(D, good); const t = fs.statSync(L).ino; for (let i = 0; i < 20; i++) save(D, Object.assign({}, good, { fbSince: i })); is(fs.statSync(L).ino, t, 'not rewritten'); }
// Killed at any moment while writing again and again: always readable.
wipe(); { const D = fresh(); save(D, good); let whole = 0;
  for (let i = 0; i < 12; i++) { cp.spawnSync(process.execPath, ['-e', `const D=require(${JSON.stringify(MOD)});for(let i=0;;i++){const v=Object.assign(${JSON.stringify(good)},{fbSince:i,big:'x'.repeat(200000)});D.write(${JSON.stringify(F)},v,true,0);D.saveLink(${JSON.stringify(L)},v)}`], { timeout: 120 + i * 13, killSignal: 'SIGKILL' }); if (fresh().readLocal(F, L).syncCode === 'TEST-CODE') whole++; }
  is(whole, 12, 'killed 12 times while writing'); }
fs.rmSync(dir, { recursive: true });
console.log(n + ' disk checks passed');
