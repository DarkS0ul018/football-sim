// Проверка локальной игры в изолированных профилях Chromium.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright-core');
const {pathToFileURL}=require('node:url');
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
    try{
        for(const [width,height] of [[390,844],[1280,720]]){
            const mobile=width<600;
            const p=await browser.newPage({offline:true,viewport:{width,height},isMobile:mobile,hasTouch:mobile});
            const errors=[];
            p.on('pageerror',e=>errors.push(e.message));
            p.on('dialog',d=>{errors.push(d.message());d.dismiss();});
            await p.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
            const tap=sel=>mobile?p.tap(sel):p.click(sel);
            if(await p.locator('#entry-screen[open]').count())await tap('#btn-enter-game');
            const tiers=await p.evaluate(()=>{
                const unit=graphicsProfile('auto',{deviceMemory:8,hardwareConcurrency:8},false);
                const play=(n,fps)=>{for(let i=0;i<n;i++)unit.sample(1/fps);return unit.tier;};
                const low=graphicsProfile('auto',{hardwareConcurrency:2},false);
                const manual=graphicsProfile('high',{hardwareConcurrency:2},true);
                for(let i=0;i<120;i++)manual.sample(.1);
                openSettings();
                return [low.tier,manual.tier,unit.tier,play(1,1),play(36,20),play(38,20),play(65,60),play(1900,60)];
            });
            assert.deepEqual(tiers,[0,2,2,2,1,0,0,2]);
            for(const q of ['high','medium','low','auto']){
                await tap('[data-graphics='+q+']');
                assert.deepEqual(await p.evaluate(()=>[Telecast.graphics.mode,JSON.parse(localStorage.getItem(PREFS_KEY)).graphics,
                    document.querySelectorAll('[data-graphics][aria-pressed=true]').length,
                    $('graphics-status').parentElement.scrollWidth<=$('graphics-status').parentElement.clientWidth+1]),[q,q,1,true]);
            }
            if(process.env.WORLD_SHOTS)await p.screenshot({path:path.join(process.env.WORLD_SHOTS,'graphics-'+width+'.png')});
            await tap('.settings-overlay [data-done]');
            await tap('#btn-friendly');
            await p.evaluate(()=>{
                window.eventsSeen=[];
                for(const e of ['input','change'])$('friendly-control').addEventListener(e,()=>eventsSeen.push(e));
            });
            await tap('#friendly-control');
            await tap('.game-choice [data-choice="2"]');
            assert.deepEqual(await p.evaluate(()=>[$('friendly-control').value,...eventsSeen]),['away','input','change']);
            await p.focus('#friendly-control');
            await p.keyboard.press('Space');await p.keyboard.press('Escape');
            assert.equal(await p.locator('.game-choice[open]').count(),0);
            await p.evaluate(()=>{
                const parent=document.createElement('dialog');
                parent.id='test-window';
                const select=document.createElement('select');
                select.id='check-clubs';
                for(const name of euroCupParticipants('ucl','classic'))select.add(new Option(name,name));
                parent.append(select);document.body.append(parent);parent.showModal();
            });
            for(const light of [false,true]){
                await p.evaluate(light=>document.body.classList.toggle('theme-light',light),light);
                await tap('#check-clubs');
                await p.fill('.game-choice input','Барсе');
                const box=await p.locator('.game-choice[open]').boundingBox();
                assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=height+1);
                const scheme=await p.locator('.game-choice').evaluate(d=>getComputedStyle(d).colorScheme);
                assert.equal(scheme,light?'light':'dark');
                await p.keyboard.press('Enter');
                assert.equal(await p.inputValue('#check-clubs'),'Барселона');
                assert.equal(await p.locator('#test-window[open]').count(),1);
            }
            await p.evaluate(()=>{window.answer=askConfirm('Проверка');});
            await p.keyboard.press('Escape');
            assert.equal(await p.evaluate(()=>answer),false);
            await p.evaluate(()=>{document.querySelector('#test-window').close();window.answer=askConfirm('Завершить расчёт?');});
            await tap('.game-confirm [data-r="1"]');
            assert.equal(await p.evaluate(()=>answer),true);
            await p.emulateMedia({reducedMotion:'reduce'});
            await tap('#friendly-control');
            assert.equal(await p.locator('.game-choice[open]').evaluate(x=>x.getAnimations().length),0);
            await tap('.game-choice header button');
            const result=await p.evaluate(async()=>{
                const names=euroCupParticipants('ucl','classic');
                const settings={mode:'ucl',count:36,euroCup:'ucl',euroDraw:'classic',simMode:'realistic',
                    teamType:'world',gameMode:'simulator',groupLegs:1,playoffLegs:2};
                const seedRandom=()=>{
                    let seed=4277;
                    Math.random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
                    createTournament({...settings},names.map(name=>({name,rating:teamRatings[name]})));
                };
                seedRandom();
                const expected=autoFinishTournament().name;
                seedRandom();
                let beats=0,frames=0;
                const timer=setInterval(()=>{if(document.querySelector('.game-wait[open]'))beats++;},10);
                const paint=()=>{if(gameTaskActive){frames++;requestAnimationFrame(paint);}};
                const pending=calculateGames(tournamentSchedule(),'Досчитываем турнир');
                requestAnimationFrame(paint);
                const repeated=await calculateGames(tournamentSchedule(),'Досчитываем турнир');
                const champion=await pending;
                clearInterval(timer);
                return {expected,champion:champion.name,beats,frames,closed:!gameTaskActive&&!document.querySelector('.game-wait[open]'),single:!repeated};
            });
            assert.equal(result.expected,result.champion);
            assert.ok(result.beats>1&&result.frames>1&&result.closed&&result.single,JSON.stringify(result));
            assert.deepEqual(errors,[]);
            console.log('PASS',width,'choice, search, nested confirm, themes, reduced motion, UCL',result);
            await p.close();
        }
    }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
