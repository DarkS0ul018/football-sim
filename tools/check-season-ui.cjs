// NODE_PATH содержит playwright-core, CHROME_PATH — путь к браузеру.
// Прогон без сети и без пользовательских профилей.
const {chromium}=require('playwright-core');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const url=pathToFileURL(path.resolve(__dirname,'../index.html')).href;
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
    try{
        for(const [width,height] of [[390,844],[1440,900],[844,390],[360,640]]){
            const mobile=width<900;
            const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,offline:true});
            const errors=[];
            page.on('pageerror',err=>{errors.push(err.message);console.error(err.message);});
            page.setDefaultTimeout(15000);
            const tap=s=>page.locator(s).click();
            const check=f=>page.evaluate(f);
            const wait=f=>page.waitForFunction(f);
            const snap=s=>page.screenshot({path:'android/work/arena-'+width+'-'+s+'.png'});
            await page.goto(url);
            if(await page.locator('#entry-screen[open]').count())await tap('#btn-enter-game');

            await check(()=>{openEditor();editor.type='world';editor.selected='Барселона';renderEditorForm();});
            await tap('.season-colors summary');
            await tap('[data-palette="2"]');
            assert.equal(await check(()=>PlayerColors.value(buildBaseRoster('Барселона',ratingOf('Барселона'))[0])),2);
            await tap('[data-palette="-1"]');
            await page.keyboard.press('Escape');
            await check(()=>openCupSheet(HOME_CUPS.find(t=>t.id==='unl')));
            await tap('.hs-item:has-text("Изменить участников")');
            await page.selectOption('#unl-nation','Россия');
            await tap('[data-apply]');
            assert.equal(await check(()=>nationsGroups()[0][0]),'Россия');
            await page.keyboard.press('Escape');
            await check(()=>openSeriesStart('unl'));
            await tap('.hs-item:has-text("Изменить участников")');
            await page.selectOption('#unl-nation','Германия');
            await tap('[data-apply]');
            assert.deepEqual(await check(()=>[nationsGroups()[0][0],nationsGroups()[1][0],new Set(seriesTeamPool('unl')).size]),['Германия','Россия',54]);
            await page.keyboard.press('Escape');
            await check(()=>trophyNight([['Кубок','Барселона'],['Лига','Аякс']].map(([t,name])=>[t,{name}])));await snap('award75');
            await page.keyboard.press('Escape');
            await check(()=>{openFriendly();selectFormat(11);$('friendly-control').value='watch';launchFriendly();});
            await page.waitForSelector('#btn-fullscreen');
            await page.waitForTimeout(600);
            const geometry=()=>check(()=>{
                const box=q=>document.querySelector(q).getBoundingClientRect();
                const board=box('.broadcast-scoreboard'),header=box('body > .topbar'),field=box('#field-viewport');
                const ok=board.top>=header.bottom-1&&board.bottom<=field.top+1&&board.right<=innerWidth+1;
                return {ok,top:board.top,header:header.bottom,bottom:board.bottom,field:field.top};
            });
            assert.equal(await page.locator('#mobile-nav').isVisible(),false);
            await snap('plain75');
            const a=await geometry();
            assert.ok(a.ok,JSON.stringify(a));
            await tap('#btn-fullscreen');await page.waitForTimeout(600);
            await snap('full75');
            const b=await geometry();
            assert.ok(b.ok,JSON.stringify(b));
            const replay=()=>check(()=>{
                const replay=[[[1,7,0,1,1,2],[2,1,1,4,1,3]],btoa(String.fromCharCode(75,50,74,50,95,50,96,50,77,50,95,50))];
                const clip=protocolReplay(currentSim.match,{leg:1,min:30,plus:0,s:1,p:'Игрок',replay});
                openMatchReplay([clip]);setReplayPlaying(false);
            });
            await replay();await page.waitForTimeout(350);
            const reachable=()=>check(()=>{
                const btn=document.querySelector('[data-replay="close"]'),r=btn.getBoundingClientRect();
                return r.top>=0&&r.right<=innerWidth&&btn===document.elementFromPoint(r.left+r.width/2,r.top+10);
            });
            await snap('replay75');
            assert.ok(await reachable());
            await page.keyboard.press('Escape');
            assert.equal(await check(()=>!!matchReplay),false);
            if(await check(()=>isFieldFullscreen()))await check(()=>gameBack());
            await page.waitForTimeout(450);await replay();await page.waitForTimeout(250);
            assert.ok(await reachable());
            await check(()=>gameBack());
            assert.equal(await check(()=>!!matchReplay),false);
            assert.deepEqual(errors,[]);
            console.log('PASS',width,'Nations League, awards, scoreboard, replay, Esc and back',a,b);
            await page.close();
        }
    }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
