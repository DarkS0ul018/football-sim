// node tools/offline-assets.cjs [--check]
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const files = ['crests', 'flags'].flatMap(dir => fs.readdirSync(path.join(root, 'assets', dir))
    .filter(name => /\.(svg|png|webp)$/i.test(name)).sort().map(name => 'assets/' + dir + '/' + name));
const dest = path.join(root, 'assets/offline.json');
const json = JSON.stringify(files, null, 2) + '\n';
if (process.argv.includes('--check')) require('node:assert/strict').equal(fs.readFileSync(dest,'utf8').replaceAll('\r\n','\n'),json);
else fs.writeFileSync(dest, json);
console.log(files.length, 'offline images');
