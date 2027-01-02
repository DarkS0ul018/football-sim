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
        for(const [width,height] of [[1440,900],[390,844]]){
            const mobile=width<600;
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
            await tap('#btn-friendly');
            await check(()=>{
                window.snapshot48=()=>JSON.stringify([readSlotIndex(),readSlotIndex().map(x=>readSlot(x.id)),readHall()]);
                window.original48=snapshot48();
                window.scene48={frames:0,players:0,invalid:0,goals:[]};
                const draw=Footballers.actor,create=ArenaGL.create,ball=Footballers.football;
                Footballers.actor=(...args)=>{
                    scene48.players++;
                    if(args[3].portrait)scene48.faces=(scene48.faces||0)+1;
                    return draw(...args);
                };
                Footballers.football=(gpu,b,spin)=>{
                    if(b.hit)scene48.goals.push(b.x);
                    ball(gpu,b,spin);
                };
                ArenaGL.create=canvas=>{
                    const gpu=create(canvas),render=gpu.render;
                    gpu.render=options=>{
                        const project=render(options);
                        scene48.frames++;scene48.wide=!!options.wide;scene48.vertices=gpu.players.n;scene48.shot=options.shot;scene48.weather=options.weather;scene48.drops=gpu.particles.n;
                        scene48.last=scene48.players;scene48.players=0;
                        scene48.close=scene48.faces||0;scene48.faces=0;
                        if(![...options.eye,...options.aim,options.lens].every(Number.isFinite))scene48.invalid++;
                        if(scene48.frames%20===1&&!gpu.players.vertices.subarray(0,gpu.players.n*9).every(Number.isFinite))scene48.invalid++;
                        return project;
                    };
                    return gpu;
                };
            });
            await tap('#friendly-start');
            await wait(()=>scene48.frames>0&&scene48.last===0&&document.querySelector('#field-viewport.before-walkout.in-3d canvas'));
            assert.equal(await check(()=>scene48.vertices),0);
            assert.ok(await page.locator('#match-opening .opening-pair').isVisible());
            assert.equal(await check(()=>document.documentElement.scrollWidth),width);
            await snap('preview');
            await tap('#btn-sim-match');
            const preWalkout=await check(()=>({
                fieldClear:!!pitch.opening||!!pitch.walkout,
                held:!document.querySelector('.match-intro')||!!pitch.opening||!!pitch.walkout
            }));
            assert.ok(preWalkout.fieldClear&&preWalkout.held,'players appeared between opening and walkout');
            await tap('#btn-fullscreen');
            await wait(()=>isFieldFullscreen()&&pitch.walkout&&scene48.last>3);
            await page.waitForTimeout(540);
            await snap('walkout');
            if(await check(()=>!!pitch.walkout))await tap('.walkout-controls button');
            await check(()=>setMatchSpeed(10));
            await wait(()=>currentSim.minute>=2&&!interludeOn&&!pitch.restart);
            await check(()=>{setMatchSpeed(3);togglePause();});
            await wait(()=>isPaused);
            const stamp=()=>check(()=>JSON.stringify([currentSim.minute,currentSim.score,pitch.ball,pitch.ticks]));
            const before=await stamp();
            await snap('live');
            const weather=await check(()=>{
                const old=currentSim.weather;
                const types=['storm','snow','clear'].map(type=>{
                    currentSim.weather=type;Telecast.invalidate();Telecast.frame(performance.now());
                    return [scene48.weather,scene48.drops>0];
                });
                currentSim.weather=old;
                return types;
            });
            assert.deepEqual(weather,[['storm',true],['snow',true],['clear',false]]);
            await tap('#btn-camera');
            await page.waitForTimeout(170);
            const wideReady=()=>wait(()=>{
                const canvas=document.querySelector('#field-viewport.wide-air > .air-3d');
                return canvas&&scene48.wide&&scene48.last>=22&&scene48.vertices>1000&&
                    !document.querySelector('.air-guide')&&Math.abs(canvas.width/canvas.height-canvas.clientWidth/canvas.clientHeight)<.02;
            });
            await wideReady();
            await snap('wide');
            if(mobile){
                await page.setViewportSize({width:height,height:width});
                await wait(()=>document.querySelector('.air-3d')?.clientWidth>550);
                await wideReady();
                await page.setViewportSize({width,height});
                await wait(()=>document.querySelector('.air-3d')?.clientWidth<410);
                await wideReady();
            }
            await tap('#btn-camera');
            await wait(()=>!scene48.wide);
            await tap('#btn-dimension');
            assert.equal(await check(()=>!!document.querySelector('.air-3d')||prefs.view3d),false);
            await tap('#btn-dimension');
            await wait(()=>!!document.querySelector('#field-viewport.in-3d canvas'));
            if(mobile){
                await page.setViewportSize({width:844,height:390});
                await wait(()=>document.querySelector('canvas.air-3d').width>document.querySelector('canvas.air-3d').height);
                await snap('landscape');
            }
            assert.equal(before,await stamp());
            await check(()=>{
                const m=currentSim.match;
                const clips=[1,2].map(s=>protocolReplay(m,{s,type:'direct-freekick',min:36,leg:1,path:[[9,79,44]]},{t1:1,t2:1}));
                openMatchReplay(clips);
                setReplayPlaying(false);
            });
            await wait(()=>document.querySelector('.broadcast-replay .in-3d canvas'));
            await tap('button[data-angle="director"]');
            const cuts=await check(()=>[.08,.94,.08].map(t=>{
                matchReplay.elapsed=t*matchReplay.duration;
                drawReplay(matchReplay,t);
                return scene48.shot;
            }));
            assert.equal(cuts[0],cuts[2]);
            assert.notEqual(cuts[0],cuts[1]);
            assert.equal(cuts[1],'goal');
            for(const angle of ['top','behind','touchline','cable','tv']){
                await tap('button[data-angle="'+angle+'"]');
                assert.equal(await check(()=>matchReplay.angle),angle);
                await check(()=>{matchReplay.elapsed=matchReplay.duration*.846;drawReplay(matchReplay,.846);});
                if(angle==='behind')await snap('goal');
            }
            const crowded=await check(()=>{
                const original=ArenaGL.cameraAxes;
                try{
                    // Обе команды находятся рядом с камерой за воротами.
                    ArenaGL.cameraAxes=(frame,canvas)=>{
                        const axes=original(frame,canvas);
                        axes.visible=p=>{p.x=frame.eye[0];p.z=frame.eye[2];return true;};
                        frame.eye[1]=2;
                        return axes;
                    };
                    const results=[];
                    for(const quality of ['high','medium','low']){
                        Telecast.setQuality(quality);
                        results.push([scene48.close,scene48.vertices,Telecast.available]);
                    }
                    return results;
                }finally{
                    ArenaGL.cameraAxes=original;
                    Telecast.setQuality('auto');
                }
            });
            assert.deepEqual(crowded.map(r=>r[0]),[8,5,2]);
            assert.ok(crowded.every(r=>r[1]<65536&&r[2]),JSON.stringify(crowded));
            for(const [index,dir] of [[0,1],[1,-1]]){
                const x=await page.evaluate(i=>{
                    showReplayClip(i);setReplayPlaying(false);matchReplay.elapsed=matchReplay.duration;drawReplay(matchReplay,1);
                    return scene48.goals.at(-1);
                },index);
                assert.ok(dir*x>52.5&&dir*x<55.3,'goal line '+x);
            }
            await tap('[data-replay=close]');
            await wait(()=>!!document.querySelector('#field-viewport.in-3d canvas'));
            assert.equal(before,await stamp());
            const result=await check(()=>{
                const canvas=document.querySelector('.air-3d');
                const gl=canvas.getContext('webgl2')||canvas.getContext('webgl');
                return {frames:scene48.frames,invalid:scene48.invalid,players:scene48.last,gpu:gl.getParameter(gl.VERSION),err:gl.getError(),saved:snapshot48()===original48};
            });
            assert.equal(result.invalid,0);
            assert.equal(result.err,0);assert.ok(result.saved&&result.frames>10&&result.players>=22);
            // Проверяем все варианты пенальти в изолированном матче.
            if(!mobile){
                const attempts=await check(async()=>{
                    const sim=currentSim,results=[];
                    for(const side of ['team1','team2'])for(const outcome of ['goal','post','save','off']){
                        const taker=sim.sides[side].onPitch[8];
                        const play=sim.startPlay(side,'penalty',[taker],{r:89.5,y:50});
                        play.end={type:outcome==='goal'?'penalty-goal':'penalty-miss',outcome,taker:taker.number,foot:'left'};
                        if(outcome==='off')play.out={type:'goal-kick',at:{r:100,y:35}};
                        pitch.recording=[];
                        pitch.overrides=new Map();
                        placeBall(abs(side,89.5),50);
                        let done=0;
                        playPenaltyFlight(sim,'left',{}, {diveDir:outcome==='save'?'left':'right',onDone:()=>done++});
                        for(let i=0;pitch.path.length&&i<200;i++){
                            stepBall(16);
                            if(i%8===0){Telecast.invalidate();Telecast.frame(performance.now());}
                        }
                        await new Promise(resolve=>setTimeout(resolve,300));
                        const frames=unpackReplayFrames(packReplayFrames(pitch.recording));
                        results.push([done,frames?.[0]?.pose?.[1],frames?.[0]?.rivalPose?.[1],
                            !!pitch.ball.net=== (outcome==='goal'), (pitch.holder?.position==='GK')===(outcome==='save')]);
                    }
                    return results;
                });
                for(const attempt of attempts)assert.deepEqual(attempt,[1,'strike','dive',true,true]);
            }
            // Потеря контекста графики не должна останавливать матч.
            await check(()=>{
                const canvas=document.querySelector('.air-3d');
                const gl=canvas.getContext('webgl2')||canvas.getContext('webgl');
                gl.getExtension('WEBGL_lose_context').loseContext();
            });
            await wait(()=>!Telecast.available&&!document.querySelector('.air-3d'));
            const resumeStamp=await stamp();
            await check(()=>togglePause());
            await wait(()=>!isPaused&&pitch.ticks>0);
            await page.waitForTimeout(450);
            assert.notEqual(await stamp(),resumeStamp);
            await check(()=>Telecast.enable(false));
            await page.reload();
            assert.equal(await check(()=>prefs.view3d),false);
            assert.equal(await check(()=>document.getElementById('btn-dimension').textContent),'2D');
            assert.deepEqual(errors,[]);
            console.log('PASS',width,result);
            await page.close();
        }
    }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
