// Fails when a packaged app shows Electron's name or default icon where a person can see it.
//   node tools/brand-check.js <Scaffold.app | Scaffold.exe>...
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), crypto = require('crypto');
const nm = path.join(__dirname, '../desktop/node_modules'), bad = [];
const sha = (b) => crypto.createHash('sha256').update(Buffer.from(b)).digest('hex');
const EL = /electron/i;
function mac(app) {
  const plist = (p) => JSON.parse(execFileSync('plutil', ['-convert', 'json', '-o', '-', p]).toString());
  const one = (dir) => {
    const c = path.join(dir, 'Contents'), i = plist(path.join(c, 'Info.plist')), name = path.basename(dir, '.app');
    Object.keys(i).filter((k) => k !== 'ElectronAsarIntegrity').forEach((k) => { if (EL.test(JSON.stringify(i[k]))) bad.push(`${name}: ${k} = ${JSON.stringify(i[k])}`); });   // that key is internal and never shown
    ['CFBundleName', 'CFBundleDisplayName', 'CFBundleExecutable', 'CFBundleIdentifier'].forEach((k) => { if (!/scaffold/i.test(i[k] || '')) bad.push(`${name}: ${k} doesn't say Scaffold (${i[k]})`); });
    if (!fs.existsSync(path.join(c, 'MacOS', i.CFBundleExecutable || '?'))) bad.push(name + ': its program is missing');
    return i;
  };
  const i = one(app), icon = path.join(app, 'Contents/Resources', i.CFBundleIconFile || '?');
  if (!fs.existsSync(icon)) bad.push('Mac icon missing');
  else if (sha(fs.readFileSync(icon)) === sha(fs.readFileSync(path.join(nm, 'electron/dist/Electron.app/Contents/Resources/electron.icns')))) bad.push("Mac icon is Electron's");
  const fw = path.join(app, 'Contents/Frameworks'), hs = fs.readdirSync(fw).filter((f) => f.endsWith('.app'));
  if (hs.length < 4) bad.push('helper programs missing'); hs.forEach((h) => one(path.join(fw, h)));
}
function win(exe) {
  const { NtExecutable, NtExecutableResource } = require(path.join(nm, 'pe-library')), { Resource, Data } = require(path.join(nm, 'resedit'));
  const res = NtExecutableResource.from(NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true }));
  const vs = Resource.VersionInfo.fromEntries(res.entries); if (!vs.length) bad.push('Scaffold.exe has no version details');
  vs.forEach((v) => v.getAllLanguagesForStringValues().forEach((l) => { const s = v.getStringValues(l);
    Object.keys(s).forEach((k) => { if (EL.test(s[k])) bad.push(`Scaffold.exe: ${k} = ${s[k]}`); });
    ['ProductName', 'FileDescription'].forEach((k) => { if (s[k] !== 'Scaffold') bad.push(`Scaffold.exe: ${k} isn't Scaffold (${s[k]})`); }); }));
  // its icon must be the one made from assets/icon.png: the largest picture in it is compared with that file
  const g = Resource.IconGroupEntry.fromEntries(res.entries); if (!g.length) { bad.push('Scaffold.exe has no icon'); return; }
  const big = g[0].getIconItemsFromEntries(res.entries).filter((x) => !x.isIcon()).map((x) => Buffer.from(x.bin)).sort((a, b) => b.length - a.length)[0];
  if (!big) { bad.push('Scaffold.exe: no large icon'); return; }
  const T = fs.mkdtempSync(path.join(require('os').tmpdir(), 'brand-')), px = (f, o) => { execFileSync('sips', ['-s', 'format', 'bmp', '-z', '32', '32', f, '--out', o], { stdio: 'ignore' }); return fs.readFileSync(o).subarray(-32 * 32 * 3); };
  fs.writeFileSync(T + '/a.png', big); const a = px(T + '/a.png', T + '/a.bmp'), b = px(path.join(__dirname, '../desktop/assets/icon.png'), T + '/b.bmp');
  let d = 0; for (let n = 0; n < a.length; n++) d += Math.abs(a[n] - b[n]); d /= a.length; fs.rmSync(T, { recursive: true });
  if (d > 12) bad.push("Scaffold.exe: the icon isn't Scaffold's (difference " + d.toFixed(1) + ')');
}
process.argv.slice(2).forEach((f) => { if (!fs.existsSync(f)) bad.push('not found: ' + f); else if (f.endsWith('.app')) mac(f.replace(/\/$/, '')); else win(f); });
if (process.argv.length < 3) bad.push('nothing to check');
if (bad.length) { console.error('BRAND CHECK FAILED\n  ' + bad.join('\n  ')); process.exit(1); }
console.log('brand check passed: ' + (process.argv.length - 2) + ' packages say Scaffold everywhere');
