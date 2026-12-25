/* Scaffold's files on this computer, written so a crash or a power cut can't lose them (2026-12-24: the PC shut down badly,
   local.json came back unreadable, and Scaffold silently started with blank settings: no sync code, so no sync).
   - write(): the new text is really on the disk (fsync) before it takes the old one's place.
   - read(): an unreadable file falls back to its .bak copy, and is kept as .broken.
   - link.json: what connects this computer to the other devices. Written only when it changes, so a crash hardly ever meets it. */
const fs = require('fs');
const path = require('path');

const ok = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function parse(f) { try { const v = JSON.parse(fs.readFileSync(f, 'utf8')); return ok(v) ? v : null; } catch (e) { return null; } }

function put(f, text) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp', fd = fs.openSync(tmp, 'w');
  try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, f);
}

const restored = new Set();   // files that couldn't be read this time
/** The file's content; from its .bak if it can't be read; null if neither can. */
function read(f) {
  const v = parse(f); if (v) return v;
  if (fs.existsSync(f)) { try { fs.copyFileSync(f, f + '.broken'); } catch (e) {} restored.add(f); }
  else if (fs.existsSync(f + '.bak')) restored.add(f);
  return parse(f + '.bak');
}

const bakAt = {};
/** bak: also keep a second copy, at most every bakMs (0 = every time). */
function write(f, v, bak, bakMs) {
  try {
    const text = JSON.stringify(v);
    put(f, text);
    if (bak && Date.now() - (bakAt[f] || 0) >= (bakMs || 0)) { put(f + '.bak', text); bakAt[f] = Date.now(); }
    return true;
  } catch (e) { console.error('write ' + path.basename(f), e.message); return false; }
}

const LINK = ['syncCode', 'deviceId', 'deviceName', 'calUrl', 'calSecret', 'syncOff'];
let linkSig = '';
function saveLink(f, local) {
  const v = {}; LINK.forEach((k) => { if (local[k] !== undefined) v[k] = local[k]; });
  const sig = JSON.stringify(v); if (sig === linkSig) return;
  if (write(f, v, true)) linkSig = sig;
}
/** local.json, or its copy; the connection comes from link.json when local.json had to be replaced or lost it. */
function readLocal(f, linkF) {
  const main = parse(f), v = main || read(f) || {}, link = read(linkF);
  if (link && (!main || (!main.syncCode && !main.syncOff && link.syncCode))) {
    LINK.forEach((k) => { if (link[k] !== undefined) v[k] = link[k]; });
    if (v.firstRun === undefined) v.firstRun = false;   // not a new computer: no welcome window
  }
  return v;
}

module.exports = { read, write, readLocal, saveLink, restored };
