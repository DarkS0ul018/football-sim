// Без сети, личных данных и обращения к GitHub. Node 22+.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../js/core/cloud.js'), 'utf8');
let result, publicRepo = false, uploads = 0;
const context = {
    crypto, TextEncoder, TextDecoder, btoa, atob, Blob, Response, CompressionStream, DecompressionStream,
    AbortController, setTimeout, clearTimeout, Uint8Array, JSON,
    CAREER_KEY: 'club', NATION_CAREER_KEY: 'national', SLOT_PREFIX: 'slot.', SAVE_VERSION: 3,
    describeSlot: () => ({}),
    async fetch(url, request) {
        assert.match(url, /^https:\/\/api\.github\.com\/repos\/demo\/private/);
        if (url.endsWith('demo/private')) return Response.json({full_name:'demo/private',private:!publicRepo});
        if (request.method === 'PUT') {
            uploads++;
            return new Response('',{status:409});
        }
        if (url.includes('/git/blobs/')) return Response.json({content: result});
        return Response.json({size:1200000,encoding:'none',sha:'rev',type:'file'});
    }
};
vm.runInNewContext(source.replace('return {init, schedule,', 'return {merge, fingerprints, validate, api, derive, seal, unseal, readRemote, init, schedule,') +
    '\nglobalThis.test = GameCloud;',context);
const sync = context.test;
const slot = n => ({at:n,data:JSON.stringify({series:{id:'a', season:n}})});
async function check() {
    const initial = {'slot.a':slot(1)};
    const changed = {'slot.a':slot(2)};
    const concurrent = {'slot.a':slot(3)};
    const career = {club:{at:0,data:'{"seasons":[1]}'}};
    const base = await sync.fingerprints(initial);
    const plan = await sync.merge({...initial,...career},changed,base);
    assert.ok(plan.push && plan.pull && !plan.conflicts.length);
    assert.equal(plan.records['slot.a'].at,2);
    assert.equal(plan.records.club.data,career.club.data);
    assert.equal((await sync.merge(changed,concurrent,base)).conflicts.length,1);
    assert.equal((await sync.merge(changed,concurrent,base,'cloud')).records['slot.a'].at,3);
    assert.equal((await sync.merge(changed,concurrent,base,'local')).records['slot.a'].at,2);
    assert.equal((await sync.merge({},initial,base)).records['slot.a'],null);
    assert.equal((await sync.merge({},changed,base)).conflicts.length,1);
    assert.ok((await sync.merge(initial,{'slot.a':null},base)).pull);
    for (const key of ['footballSimPro.ghToken','slot../x','__proto__','prefs']) {
        assert.throws(() => sync.validate(key,slot(1)));
    }
    const salt=crypto.getRandomValues(new Uint8Array(16));
    const password='local test passphrase';
    const config={repo:'demo/private',salt,key:await sync.derive(password,salt)};
    const first=await sync.seal(changed,config);
    assert.notDeepEqual(first,await sync.seal(changed,config));
    result=Buffer.from(first).toString('base64');
    const cloud=await sync.readRemote({repo:config.repo},password);
    assert.deepEqual(cloud.records,changed);
    first[first.length-1] ^= 1;
    await assert.rejects(sync.unseal(first,config));
    await assert.rejects(sync.readRemote({repo:config.repo},password+'!'));
    publicRepo=true;
    await assert.rejects(sync.readRemote(config),/закрытый/);
    assert.equal(uploads,0);
    await assert.rejects(sync.api(config,'/contents/file',{sha:'old'}),/изменилось/);
    console.log('PASS merge, conflicts, deletion, allowlist, encrypted backup, large files, private repository and concurrent updates');
}
check().catch(error => { console.error(error); process.exitCode = 1; });
