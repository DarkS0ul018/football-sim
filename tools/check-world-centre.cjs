const {chromium}=require('playwright-core');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
    try{
        for(const [width,height] of [[360,640],[844,390],[1440,900],[320,640]]){
            const page=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<600,offline:true});
            const errors=[];
            page.on('pageerror',err=>{errors.push(err.message);console.error(err.stack);});

            const click=async selector=>{await page.locator(selector).first().click({timeout:7000});await page.waitForFunction(()=>document.querySelector('.game-confirm[open]')||!document.querySelector('#world-dialog[aria-busy]'));
                if(await page.locator('.game-confirm[open]').count()){
                    await page.click('.game-confirm [data-r="1"]');
                    await page.waitForFunction(()=>!document.querySelector('#world-dialog[aria-busy]'));
                }};
            const act=async name=>{
                if(await page.locator('.cb-game details:not([open]) [data-world='+name+']').count())await click('.cb-game details:has([data-world='+name+']) summary');
                return click('[data-world='+name+']');
            };
            const check=async()=>assert.ok(await page.evaluate(()=>{const d=document.querySelector('#world-dialog');return !d.querySelector('[role=alert]')&&d.scrollWidth<=d.clientWidth+1;}));
            const snap=async name=>{if(process.env.WORLD_SHOTS)await page.screenshot({animations:"disabled",path:path.join(process.env.WORLD_SHOTS,name+'-'+width+'.png')});};
            await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
            if(await page.locator('#entry-screen[open]').count())await click('#btn-enter-game');

            await page.evaluate(()=>{prefs.theme='light';applyPrefs()});
            await click('#world-open');await snap('start78');
            await act('start');await check();await snap('overview78');
            assert.equal(await page.locator('#world-dialog > nav [aria-current=page]').count(),1);
            assert.ok(await page.locator('[data-score-game]').count()>0);
            assert.equal(await page.locator('.w-league-card').count(),12);
            assert.equal(await page.locator('.w-crest-club').count(),2);
            const testNav=async()=>assert.ok(await page.evaluate(()=>[...document.querySelectorAll('#world-dialog > nav button')].every(b=>b.scrollWidth<=b.clientWidth+1)));
            await testNav();
            await click('[data-pan="1"]');
            await page.waitForTimeout(600);
            assert.ok(await page.locator('.w-leagues .w-strip').evaluate(el=>el.scrollLeft>0));
            await click('[data-league=por]');await check();
            assert.equal(await page.inputValue('#w-comp'),'por');
            await snap('table78');
            await act('calendar');await check();
            await click('[data-league=swe]');await check();
            assert.equal(await page.inputValue('#w-comp'),'swe');
            assert.equal(await page.locator('.w-fixture').count(),8);
            await snap('schedule78');
            await act('now');await click('.w-dates [data-week="3"]');await check();
            assert.equal(await page.inputValue('#w-week'),'3');
            assert.equal(await page.inputValue('#w-comp'),'');
            await act('now');await act('month');await act('month');
            await check();await snap('scores78');
            const row=page.locator('[data-score-game]').first();
            const key=await row.getAttribute('data-score-game');
            const goals=await row.locator('.w-score-line>b').allTextContents();
            assert.ok(goals.length===2&&goals.every(v=>/^\d+$/.test(v)));
            await row.click();await check();
            const game=page.locator('[data-game="'+key+'"].cb-target');
            assert.equal(await game.locator('b').first().textContent(),goals.join(' : '));
            await act('now');
            assert.ok(await page.locator('.w-standing').count()>0);
            assert.equal(await page.locator('#world-dialog').evaluate(d=>d.innerText.includes('undefined')),false);
            await act('skip');await check();
            assert.equal(await page.locator('.w-week [data-world=finish]').count(),1);
            await click('.w-week [data-world=now]');await check();
            assert.equal(await page.locator('.w-dates [aria-current=date]').getAttribute('data-week'),'9');
            if(width===1440){
                await act('skip');await act('finish');await check();
                assert.equal(await page.locator('[data-world=next]').count(),1);
            }
            assert.deepEqual(errors,[]);
            console.log('PASS',width,'world, country switches, week, mini tables and light theme');
            await page.close();
        }
    }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
