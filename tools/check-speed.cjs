// NODE_PATH содержит playwright-core, CHROME_PATH — путь к браузеру.
// У каждого прогона отдельный профиль. Время подаём в настоящий цикл поля.
const {chromium}=require('playwright-core');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');

(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
    try {
        for(const [width,height] of [[1440,900],[390,844]]){
            const page=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<600,offline:true});
            const errors=[];
            page.on('pageerror',err=>errors.push(err.message));
            await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
            assert.equal(await page.evaluate(()=>currentMatchSpeed),1);
            if(await page.locator('#entry-screen[open]').count())await page.click('#btn-enter-game');
            await page.click('#btn-friendly');
            await page.selectOption('#friendly-control','watch');
            await page.click('#friendly-start');
            await page.click('#btn-sim-match');
            await page.waitForFunction(()=>!!pitch.walkout);
            await page.click('.walkout-controls button');
            await page.waitForFunction(()=>!!simStep&&!pitch.walkout&&!pitch.restart&&!interludeOn);
            await page.click(width<600?'#touch-full':'#btn-fullscreen');
            await page.waitForFunction(()=>isFieldFullscreen());
            await page.click('.broadcast-speed [data-speed-step="1"]');
            assert.deepEqual(await page.evaluate(()=>[currentMatchSpeed,prefs.speed,$('touch-speed').textContent,$('speed-value').textContent]),[1.25,1.25,'×1,25','×1,25']);
            const result=await page.evaluate(()=>{
                const verify=(ok,msg)=>{if(!ok)throw Error(msg)};
                const frame=ts=>{pitchFrame(ts);cancelAnimationFrame(pitch.raf)};
                cancelAnimationFrame(pitch.raf);
                const start=performance.now();
                const run=(three,fps)=>{
                    Telecast.enable(three);
                    verify(Telecast.available===three,'renderer');
                    setMatchSpeed(1);
                    Object.assign(pitch,{budget:0,rate:0,poseTime:0,ticks:0,lastTs:start,holder:null,
                        overrides:new Map(),ball:{x:10,y:50,height:0},path:[{x:85,y:50,dur:6000,pass:true,liveTime:true}]});
                    for(let i=1;i<=fps;i++)frame(start+i*1000/fps);
                    return [pitch.ticks,pitch.ball.x,pitch.path[0].t,pitch.poseTime];
                };
                const plain=run(false,60),gpu=run(true,12);
                verify(plain[0]===60&&JSON.stringify(plain)===JSON.stringify(gpu),'2D/3D clock mismatch');
                // За один шаг физики на экране 120 Гц должны быть две разные
                // точки полёта. Координата движка по-прежнему обновляется 60 раз/с.
                const samples=[],physical=[],paint=Footballers.football;
                Footballers.football=(g,b,s)=>{samples.push(b.x);physical.push(pitch.ball.x);return paint(g,b,s)};
                try {
                    for(let i=1;i<=16;i++)frame(start+1000+i*1000/120);
                } finally { Footballers.football=paint; }
                verify(samples.length===16&&samples.every((x,i)=>i===0||x>samples[i-1]),'3D subframes');
                verify(new Set(physical).size===9&&pitch.ticks===68,'3D changed simulation step');
                const stamp=()=>JSON.stringify([pitch.ticks,pitch.ball,pitch.poseTime,currentSim.minute]);
                const before=stamp();
                togglePause();
                for(let i=1;i<=5;i++){
                    setMatchSpeed(i*2);
                    if(i===2||i===4)$('btn-dimension').click();
                    frame(start+1200+i*50);
                }
                verify(isPaused&&stamp()===before,'pause');
                togglePause();
                frame(start+2000);
                frame(start+62000);
                verify(before===stamp(),'catch-up after long stall');
                frame(start+62000+1000/60);
                verify(pitch.ticks>68&&pitch.rate>1&&pitch.rate<2,'smooth change');
                const path=pitch.path;
                setMatchSpeed(1.5);
                pitch.hotPlay=false;
                toggleHlMode();
                verify(pitch.requestedMs===100,'highlights');
                pitch.hotPlay=true;
                setMatchSpeed(2);
                verify(pitch.requestedMs===500,'shot in highlights');
                toggleHlMode();
                verify(pitch.path===path,'path replaced');
                const slider=$('match-speed');
                for(const i of [12,0,1,2,3,4,12,0]){
                    slider.value=i;
                    slider.dispatchEvent(new Event('input'));
                    slider.dispatchEvent(new Event('change'));
                    verify(prefs.speed===MATCH_SPEEDS[i]&&currentMatchSpeed===prefs.speed,'slider');
                }
                verify(document.documentElement.scrollWidth===innerWidth,'overflow');
                return {plain,gpu,full:isFieldFullscreen()};
            });
            assert.ok(result.full);
            const penalties=await page.evaluate(async()=>{
                const result=[];
                for(const three of [false,true]){
                    Telecast.enable(three);
                    const sim=currentSim, side='team1', taker=sim.sides[side].onPitch[8];
                    const play=sim.startPlay(side,'penalty',[taker],{r:89.5,y:50});
                    play.end={type:'penalty-miss',outcome:'save',taker:taker.number,foot:'left'};
                    pitch.path=[];pitch.recording=[];pitch.overrides=new Map();
                    placeBall(89.5,50);setMatchSpeed(1.25);
                    const [times,done]=await new Promise((resolve,reject)=>{
                        const limit=setTimeout(()=>reject(Error('penalty failed to finish')),5000);
                        let times;
                        showPenaltyMoment(sim.match,sim,{
                            side,taker:taker.name,scored:false,outcome:'save',direction:'left',
                            onStrike(dir,view){
                                playPenaltyFlight(sim,dir,{},view);
                                times=pitch.path.map(seg=>seg.dur);
                                let n=0;
                                while(pitch.path.length && ++n<200)stepBall(16);
                            }
                        },()=>{
                            clearTimeout(limit);
                            resolve([times,pitch.holder?.position==='GK'&&pitch.path.length===0]);
                        });
                    });
                    result.push({times,done});
                }
                return result;
            });
            assert.deepEqual(penalties[0],penalties[1]);
            assert.ok(penalties[0].done);
            assert.deepEqual(penalties[0].times,[376,348]);
            assert.deepEqual(errors,[]);
            console.log('PASS',width,result,'speed, pause, mode change, highlights, long stall');
            await page.close();
        }
    } finally {await browser.close();}
})()
