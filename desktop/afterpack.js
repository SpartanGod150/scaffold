// The helper programs keep Electron's internal name after packaging: give them Scaffold's. Runs before anything is zipped or signed.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
exports.default = async (c) => {
  if (c.electronPlatformName !== 'darwin') return;
  const name = c.packager.appInfo.productFilename, dir = path.join(c.appOutDir, name + '.app/Contents/Frameworks');
  fs.readdirSync(dir).filter((f) => f.endsWith('.app')).forEach((f) => execFileSync('plutil', ['-replace', 'CFBundleName', '-string', f.replace(/\.app$/, ''), path.join(dir, f, 'Contents/Info.plist')]));
};
