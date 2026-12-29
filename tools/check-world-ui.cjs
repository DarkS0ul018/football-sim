const {chromium}=require('playwright-core');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
    try{
        for(const [width,height] of [[1440,900],[390,844]]){
            const page=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<600,offline:true});
            const errors=[];
            page.on('pageerror',err=>errors.push(err.message));
            page.on('console',msg=>{if(msg.type()==='error')console.log(msg.text().slice(0,200));});
            const click=async selector=>{await page.locator(selector).first().click({timeout:7000});await page.waitForFunction(()=>!document.querySelector('#world-dialog[aria-busy]'));};
            const act=name=>click('[data-world='+name+']');
            const check=async()=>assert.ok(await page.evaluate(()=>{const d=document.querySelector('#world-dialog');return !d.querySelector('[role=alert]')&&d.scrollWidth<=d.clientWidth+1;}));
            const snap=async name=>{if(process.env.WORLD_SHOTS)await page.screenshot({path:path.join(process.env.WORLD_SHOTS,name+'-'+width+'.png')});};
            await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
            if(await page.locator('#entry-screen[open]').count())await click('#btn-enter-game');
            await snap('home55');
            await click('#world-open');await act('start');await check();await snap('world55');
            await click('[data-watch]');await click('#btn-instant-match');
            await page.waitForFunction(()=>document.querySelector('#btn-next-match').textContent==='В футбольный мир',null,{timeout:8500});
            await click('#btn-next-match');
            await page.waitForSelector('#world-dialog .w-hero');
            await act('calendar');await check();
            assert.equal(await page.locator('.w-fixture > b').count(),1);
            await act('now');await act('month');await act('tables');await check();
            await snap('table55');
            await act('now');await act('skip');await act('finish');await check();
            await snap('awards55');
            await act('next');await act('archive');await check();
            await page.selectOption('#w-year','any');await page.waitForSelector('.w-prizes article');
            await act('players');await act('assists');await check();
            await page.selectOption('#w-comp','eng');await check();
            await page.reload();
            if(await page.locator('#entry-screen[open]').count())await click('#btn-enter-game');
            await click('#world-open');await check();
            assert.match(await page.locator('.w-hero').innerText(),/2027.28/);
            assert.deepEqual(await page.evaluate(()=>[readSlotIndex().length,readHall().tournaments.length]),[0,0]);
            assert.deepEqual(errors,[]);
            console.log('PASS',width,'world broadcast, standings, archive, next season, reload');
            await page.close();
        }
    }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
