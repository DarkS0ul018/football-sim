// Два чистых профиля и локальная имитация Contents API. Внешняя сеть отключена.
const {chromium}=require('playwright-core');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
    const files=new Map(),blobs=new Map();
    const writes=[];
    let failIndex=false;
    const endpoint='https://api.github.com/repos/demo/private';
    async function device(width){
        const p=await browser.newPage({viewport:{width,height:850}});
        p.on('dialog',d=>d.accept());
        await p.route('**/*',async r=>{
            const req=r.request(),url=req.url();
            if(url.startsWith('file:'))return r.continue();
            if(!url.startsWith(endpoint))return r.abort();
            const file=url.slice(endpoint.length);
            const reply=(status,json={})=>r.fulfill({status,json,headers:{'Access-Control-Allow-Origin':'*'}});
            if(!file)return reply(200,{private:true,full_name:'demo/private'});
            if(file.startsWith('/git/blobs/'))return reply(200,blobs.get(file.split('/').pop()));
            const previous=files.get(file);
            if(req.method()==='GET')return previous?reply(200,previous):reply(404);
            if(failIndex&&file.endsWith('world.bin'))return reply(409);
            const body=req.postDataJSON();
            if(body.sha!==previous?.sha)return reply(409);
            const buffer=Buffer.from(body.content,'base64');
            const sha=createHash('sha256').update(buffer).digest('hex');
            assert.ok(!buffer.includes(Buffer.from('Барселона')));
            const stored={sha,type:'file',content:body.content,encoding:'base64',size:buffer.length};
            files.set(file,stored);blobs.set(sha,stored);writes.push(file);
            return reply(200,{content:{sha}});
        });
        await p.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
        if(await p.locator('#entry-screen[open]').count())await p.click('#btn-enter-game');
        await p.waitForFunction(()=>screens.home.classList.contains('active'));
        return p;
    }
    const sync=async(p,type='run')=>{
        await p.evaluate(type=>{
            if(type==='init'){
                $('sync-repo').value='demo/private';$('sync-token').value='github_pat_mock';
                $('sync-password').value='mock-test-password';$('sync-remember').checked=false;
                $('cloud-setup').dispatchEvent(new Event('submit',{cancelable:true}));
            }else if(type==='run')$('cloud-run').click();
            else document.querySelector('[data-resolve='+type+']').click();
        },type);
        if(await p.locator('.game-confirm[open]').count()){
            // close приходит асинхронно. При загрузке процессора 30 мс не
            // гарантируют даже запуск sync, и !busy могло быть истинно до него.
            await p.evaluate(()=>{
                window.confirmClosed=new Promise(resolve=>{
                    document.querySelector('.game-confirm[open]').addEventListener('close',()=>resolve(true),{once:true});
                });
            });
            await p.click('.game-confirm [data-r="1"]');
            await p.evaluate(()=>window.confirmClosed);
        }
        await p.waitForFunction(()=>!GameCloud.busy);
        return p.evaluate(()=>$('cloud-status').textContent);
    };
    const update=(p,count=1)=>p.evaluate(async count=>{
        const years=await WorldStore.read('getAllKeys');
        let s=years.length?await WorldStore.read('get',years.at(-1)):FootballWorld.create();
        for(let i=0;i<count;i++){
            const expected=await WorldStore.head();
            if(s.week===52)s=FootballWorld.create(s);
            if(count>1&&i===0)while(s.week<52)FootballWorld.advance(s);
            else FootballWorld.advance(s);
            await WorldStore.write([s],expected);
        }
        return WorldStore.head();
    },count);
    const head=p=>p.evaluate(()=>WorldStore.head());
    try{
        const a=await device(1440),b=await device(390);
        const first=await update(a,2);
        assert.match(await sync(a,'init'),/синхронизирован/i);
        assert.match(await sync(b,'init'),/синхронизирован/i);
        assert.equal(await head(b),first);
        const second=await update(b);
        await sync(b);await sync(a);
        assert.equal(await head(a),second);
        assert.equal(writes.filter(f=>f.endsWith('/2026.bin')).length,1);
        const left=await update(a),right=await update(b);
        await sync(a);
        assert.match(await sync(b),/двух устройствах/);
        assert.equal(await head(b),right);
        await sync(b,'cloud');assert.equal(await head(b),left);
        const newer=await update(a);
        failIndex=true;await sync(a);failIndex=false;
        await sync(b);assert.equal(await head(b),left);
        await sync(a);await sync(b);assert.equal(await head(b),newer);
        const stale=await a.evaluate(async()=>{
            const s=await WorldStore.read('get',2027);
            try{await WorldStore.write([s],'out-of-date');return false;}catch{return true;}
        });
        assert.ok(stale);
        console.log('PASS encrypted world with two profiles, immutable past season, both directions, divergence, interrupted upload and stale writer');
    }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
