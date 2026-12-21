// Shared, offline game payload. Never include build outputs, credentials or backups.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const target = path.join(root, process.argv[2] === 'windows' ? 'windows/obj' : 'android/work', 'web');
const {version} = require('../downloads/version.json');
if (!Number.isInteger(version) || !fs.readFileSync(path.join(root, 'sw.js'), 'utf8').includes("'football-sim-v" + version + "'"))
    throw Error('Version mismatch');
fs.mkdirSync(target, {recursive:true});
const output = fs.mkdtempSync(path.join(target, 'v' + version + '-'));
for (const name of ['js', 'css', 'icons', 'assets', 'manifest.webmanifest', 'data/standard.json']) {
    fs.cpSync(path.join(root, name), path.join(output, name), {recursive:true, filter: file => {
        if (fs.lstatSync(file).isSymbolicLink()) throw Error(file);
        return !path.basename(file).startsWith('.');
    }});
}
const policy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: data:; connect-src 'self' https://api.github.com https://darks0ul018.github.io; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
    .replace(/^.*<link[^>]+https:\/\/fonts\..*$/gm, '')
    .replace(/^.*<meta http-equiv="Content-Security-Policy".*$/gm, '')
    .replace('<head>', '<head>\n    <meta name="game-release" content="' + version + '">\n    <meta http-equiv="Content-Security-Policy" content="' + policy + '">');
if (!html.includes('name="game-release"')) throw Error('No release marker');
for (const [,file] of html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)) {
    if (!fs.existsSync(path.join(output, file))) throw Error(file);
}
fs.writeFileSync(path.join(output, 'index.html'), html);
console.log(output);
