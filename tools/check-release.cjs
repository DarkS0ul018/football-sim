const fs = require('node:fs');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const verify = new Function(fs.readFileSync('js/release.js','utf8') + '\nreturn verifyGameRelease;')();
const release = require('../downloads/release.json');
(async () => {
    assert.equal(release.version, require('../downloads/version.json').version);
    assert(await verify(release));
    for (const [field, file] of [['apk','FootballSimPro.apk'], ['msi','FootballSimPro-Setup.msi']]) {
        assert.equal(crypto.createHash('sha256').update(fs.readFileSync('downloads/'+file)).digest('hex'), release[field]);
        assert.equal(await verify({...release, [field]:'0'.repeat(64)}),false);
    }
    assert.equal(await verify({...release, version:release.version+1}),false);
    console.log('PASS signed release, both downloads, modified hashes and version rejected');
})();
