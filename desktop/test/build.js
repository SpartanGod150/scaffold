// Builds dist-test/mac-arm64/Scaffold Test.app: same code as Scaffold, its own name, id, icon (TEST badge) and data.
const b = require('electron-builder'), p = require('../package.json').build;
b.build({ targets: b.Platform.MAC.createTarget('dir', b.Arch[process.arch] || b.Arch.arm64), config: Object.assign({}, p, {
  appId: 'com.scaffold.test', productName: 'Scaffold Test', extraMetadata: { name: 'scaffold-test', productName: 'Scaffold Test' },
  directories: { output: 'dist-test' }, mac: Object.assign({}, p.mac, { icon: 'test/icon.png' }) }) }).catch((e) => { console.error(e); process.exit(1); });
