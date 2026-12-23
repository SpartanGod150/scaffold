const { spawn } = require('child_process'), path = require('path');
const dir = process.arch === 'arm64' ? 'mac-arm64' : 'mac';
spawn(path.join(__dirname, '..', 'dist-test', dir, 'Scaffold Test.app/Contents/MacOS/Scaffold Test'), ['--show'].concat(process.argv.slice(2)), { stdio: 'inherit' }).on('exit', (c) => process.exit(c || 0));
