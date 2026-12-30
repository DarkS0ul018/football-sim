// NODE_PATH содержит playwright-core. Браузер создаёт отдельные временные профили.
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
    page.setDefaultTimeout(7500);
    page.on('pageerror',err=>{errors.push(err.message);console.error(err.message);});
    const tap=selector=>page.locator(selector).click();
    const screen=async name=>{
        await page.locator('#screen-'+name+'.active').waitFor();
        await page.waitForTimeout(300);
        const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
        assert.ok(overflow<=1,name+' overflows '+overflow);
    };
    try{
        await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
        if(await page.locator('#entry-screen[open]').count())await tap('#btn-enter-game');
        await screen('home');
        await tap('#home-section-nav [data-home-section=series]');
        await tap('#home-series [data-series=eng]');
        await tap('.hs-item:first-child');
        await tap('#btn-series-play');
        await tap('#btn-start-tournament');
        await screen('dashboard');
        await tap('#btn-to-menu');
        const snapshot=()=>page.evaluate(()=>JSON.stringify([readSlotIndex(),readSlotIndex().map(x=>readSlot(x.id)),readHall()]));
        const before=await snapshot();
        assert.equal(await page.evaluate(()=>readSlotIndex().length),1);
        if(width<600)await page.evaluate(()=>{setPref('theme','light');applyPrefs();});
        await tap('#btn-friendly');
        await screen('quick');
        assert.ok(await page.locator('.friendly-banner small').evaluateAll(nodes=>nodes.every(el=>{
            const rgb=getComputedStyle(el).color.match(/\d+/g).map(Number);
            return rgb[0]>=175 && rgb[1]>=195 && rgb[2]>=205;
        })),'dark text on the stadium background');
        await page.screenshot({path:'android/work/quick-'+width+'.png'});
        for(const [size,end] of [[5,40],[7,50],[8,60]]){
            await tap('#friendly-formats [data-size="'+size+'"]');
            await page.selectOption('#friendly-control','home');
            await screen('quick');await tap('#friendly-start');
            await screen('tactics');
            assert.equal(await page.locator('#coach-pitch button').count(),size);
            assert.equal(await page.locator('#tactics-formation option').count(),3);
            await page.selectOption('#tactics-formation',{index:1});
            await tap('#btn-tactics-play');await screen('match');
            assert.deepEqual(await page.evaluate(()=>[currentSim.sides.team1.onPitch.length,currentSim.sides.team2.onPitch.length,currentSim.maxMinute]),[size,size,end]);
            await tap('#btn-instant-match');await page.locator('#match-summary:not([hidden])').waitFor();
            assert.equal(await page.evaluate(()=>currentSim.minute),end);
            assert.equal(await page.locator('#match-time').innerText(),end+'′');
            await tap('#btn-close-match');await screen('home');await tap('#btn-friendly');
            await screen('quick');assert.equal(await snapshot(),before);
        }
        await tap('#friendly-formats [data-size="11"]');await page.selectOption('#friendly-control','watch');
        console.log('PASS',width,'5, 7, 8, 11, formations, final clock and unchanged career');
        await page.selectOption('#friendly-kind','nations');
        await page.fill('#friendly-search','Испания');
        await tap('#friendly-list button[data-team="Испания"]');
        assert.equal(await page.locator('#friendly-list button[data-team="Испания"]').isDisabled(),true);
        await page.fill('#friendly-search','Франция');
        await tap('#friendly-list button[data-team="Франция"]');
        await tap('#friendly-swap');
        await page.selectOption('#friendly-venue','neutral');
        await tap('#friendly-start');
        await screen('match');
        assert.deepEqual(await page.evaluate(()=>[state.matches.length,state.teams[0].name,state.teams[1].name,currentSim.homeSide,currentSim.allowExtraTime]),[1,'Франция','Испания',null,false]);
        if(await page.locator('.pv-teams').count()){
            await tap('#match-preview .phase-panel summary');
            assert.equal(await page.locator('#match-preview .phase-line').count(),9);
            await screen('match');
        }
        await tap('#btn-instant-match');
        await page.locator('#match-summary:not([hidden])').waitFor();
        assert.equal(await page.locator('#btn-next-match').textContent(),'Реванш');
        await tap('#btn-next-match');
        await screen('match');
        assert.equal(await page.evaluate(()=>state.matches[0].isFinished),false);
        await tap('#btn-instant-match');
        await tap('#btn-close-match');
        await screen('home');
        assert.equal(await snapshot()===before,true,'friendly changed a tournament or its archive');
        await tap('#btn-friendly');
        await page.selectOption('#friendly-kind','clubs');
        await tap('#friendly-random');
        await page.selectOption('#friendly-control','away');
        await tap('#friendly-start');
        await screen('tactics');
        await tap('#tactics-profile summary');
        assert.equal(await page.locator('#tactics-profile .phase-line').count(),9);
        await tap('#coach-pitch button[data-key=l9]');
        await tap('#coach-selection .phase-panel summary');
        assert.equal(await page.locator('#coach-selection .phase-personal>div').count(),10);
        await screen('tactics');
        assert.equal(await page.evaluate(()=>state.userTeam===state.teams[1]),true);
        await tap('#btn-tactics-play');
        await screen('match');
        await tap('#btn-instant-match');
        await tap('#screen-match .btn-back');
        await screen('quick');
        await page.selectOption('#friendly-control','duo');
        await tap('#friendly-start');
        for(let i=0;i<2;i++){
            await tap('.handoff button');
            await screen('tactics');
            await tap('#btn-tactics-play');
        }
        await screen('match');
        await tap('#btn-instant-match');
        await tap('#btn-close-match');
        await screen('home');
        assert.equal(await snapshot()===before,true);
        await tap('#btn-friendly');
        await page.selectOption('#friendly-control','watch');
        await tap('#friendly-start');
        await tap('#btn-sim-match');
        await page.evaluate(()=>setMatchSpeed(10));
        await tap('#btn-fullscreen');
        await page.waitForFunction(()=>isFieldFullscreen());
        await page.waitForFunction(()=>currentSim?.minute>=2 && !interludeOn && !replayPaused,null,{timeout:35000});
        await page.evaluate(()=>{setMatchSpeed(3);exitFieldFullscreen();});
        await page.waitForFunction(()=>!isFieldFullscreen() && !interludeOn && !replayPaused);
        await tap(width<600?'#touch-pause':'#btn-pause-match');
        await tap('#screen-match .btn-back');
        await tap('button[data-r="1"]');
        await screen('quick');
        await tap('#friendly-back');
        assert.equal(await snapshot()===before,true,'live exit changed saved data');
        await tap('#btn-home-resume');
        await screen('dashboard');
        assert.equal(await page.evaluate(()=>state.teams.length),20);
        assert.deepEqual(errors,[]);
        console.log('PASS',width,height,'offline, friendly, rematch, opponent manager, duo, archive and existing season');
    }catch(error){
        console.error((await page.locator('body').innerText()).slice(0,420));
        await page.screenshot({path:'android/work/fail47.png'});
        throw error;
    }finally{await page.close();}
}
}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
