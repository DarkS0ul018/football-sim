const {chromium}=require('playwright-core');
const path=require('node:path');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
    try{
        for(const [width,height] of [[390,844],[1366,850],[320,640]]){
            const page=await browser.newPage({viewport:{width,height},offline:true,isMobile:width<600,hasTouch:width<600});
            const errors=[];
            page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
            page.setDefaultTimeout(15500);
            const tap=selector=>page.locator(selector).first().click();
            const check=async name=>{
                await page.waitForSelector('#screen-'+name+'.active');
                await page.waitForTimeout(300);
                assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflow '+width);
            };
            const shot=async label=>{if(process.env.WORLD_SHOTS)await page.screenshot({path:path.join(process.env.WORLD_SHOTS,label+'79-'+width+'.png')})};
            await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
            if(await page.locator('#entry-screen[open]').count())await tap('#btn-enter-game');
            assert.ok(await page.evaluate(async()=>{
                const loaded=await Promise.all(['Oswald','Inter'].map(name=>document.fonts.load('600 18px '+name,'Турнир 5×5')));
                return loaded.every(list=>list.length>=2&&list.every(face=>face.status==='loaded'));
            }),'offline fonts');
            if(width===390)await page.evaluate(()=>{setPref('theme','light');applyPrefs()});
            for(const size of [5,7,8]){
                await tap('#btn-friendly');await tap('#friendly-formats [data-size="5"]');
                await tap('#friendly-tournament');await check('setup');
                await tap('#tournament-sizes [data-format="'+size+'"]');
                assert.equal(await page.locator('#size-futsal').isVisible(),size===5);
                await page.selectOption('#tournament-mode',size===5?'league':size===7?'knockout':'groups');
                await page.selectOption('#team-count','8');
                await page.selectOption('#team-pick','random');
                await page.selectOption('#game-mode','simulator');
                if(size===5)await shot('formats');
                await tap('#btn-start');await check('teams-list');
                await tap('#btn-start-tournament');await check('dashboard');
                assert.deepEqual(await page.evaluate(()=>{
                    const id=currentSlotId;
                    const reloaded=loadGame(id);
                    return [reloaded,gameFormat().size,state.matches[0].formatSize,getSquad(state.teams[0]).lineup.length];
                }),[true,size,size,size]);
                await page.evaluate(()=>openMatchScreen(state.matches[0]));
                await check('match');
                await page.waitForTimeout(880);
                if(size===5)await shot('before');
                const layout=await page.evaluate(()=>{
                    const stage=$('match-opening'),box=stage.getBoundingClientRect();
                    const inside=[...stage.querySelectorAll('.opening-place,.opening-club,.opening-play')].filter(el=>el.offsetWidth).every(el=>{
                        const b=el.getBoundingClientRect();return b.top>=box.top-1&&b.bottom<=box.bottom+1&&b.left>=box.left-1&&b.right<=box.right+1;
                    });
                    return [currentSim.format.size,currentSim.sides.team1.onPitch.length,Telecast.available,inside];
                });
                assert.deepEqual(layout,[size,size,true,true]);
                await tap('#btn-dimension');
                assert.equal(await page.locator('#football-field .player:visible').count(),0);
                await tap('#btn-dimension');
                if(size===5){
                    await tap('#btn-fullscreen');
                    await page.waitForFunction(()=>isFieldFullscreen());
                    await tap('#match-opening button');
                    await page.waitForFunction(()=>pitch.walkout&&$('match-opening').hidden);
                    await tap('.walkout-controls button');
                    await page.waitForFunction(()=>!interludeOn&&!pitch.walkout&&simStep);
                    await page.evaluate(()=>{setMatchSpeed(10);});
                    await page.waitForFunction(()=>currentSim.minute>=3);
                    await page.evaluate(()=>{togglePause();exitFieldFullscreen();});
                    await page.waitForFunction(()=>!isFieldFullscreen());
                }else{
                    await tap('#btn-instant-match');
                    await page.waitForSelector('#match-summary:not([hidden]), #btn-so-skip:visible, #btn-so-continue:visible');
                    if(await page.locator('#btn-so-skip').isVisible())await tap('#btn-so-skip');
                    if(await page.locator('#btn-so-continue').isVisible())await tap('#btn-so-continue');
                    await page.waitForSelector('#match-summary:not([hidden])');
                    assert.ok(await page.evaluate(()=>currentSim.minute===currentSim.format.regulation||currentSim.minute===currentSim.format.fullTime));
                }
                await page.evaluate(()=>{leaveMatchScreen();goHome()});
                await check('home');
            }
            assert.deepEqual(errors,[]);
            assert.equal(await page.evaluate(()=>readSlotIndex().length),3);
            console.log('PASS',width,'small tournaments, reload, empty stadium, full screen walkout, live and instant games');
            await page.close();
        }
    }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
