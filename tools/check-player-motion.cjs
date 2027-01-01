// Проверка без сети. NODE_PATH содержит playwright-core, CHROME_PATH — путь к Chrome.
const {chromium}=require('playwright-core');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');

(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
    try{
        for(const width of [1280,390]){
            const phone=width<600;
            const page=await browser.newPage({offline:true,isMobile:phone,hasTouch:phone,viewport:{width,height:phone?844:800}});
            const errors=[];
            page.on('pageerror',err=>errors.push(err.message));
            const snap=async label=>{
                if(process.env.MOTION_SHOTS)await page.screenshot({path:path.join(process.env.MOTION_SHOTS,label+'-'+width+'.png')});
            };
            await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
            if(await page.locator('#entry-screen[open]').count())await page.click('#btn-enter-game');
            await page.click('#btn-friendly');await page.click('#friendly-start');
            await page.click('#btn-sim-match');await page.click('#btn-fullscreen');
            await page.waitForFunction(()=>!!pitch.walkout);
            await page.click('.walkout-controls button');
            await page.waitForFunction(()=>!!simStep&&!pitch.walkout&&!pitch.restart&&!interludeOn);
            const summary=await page.evaluate(()=>{
                if(!isPaused)togglePause();
                const sim=currentSim,home=sim.sides.team1.onPitch,away=sim.sides.team2.onPitch;
                const striker=home.at(-1),keeper=away.find(p=>p.position==='GK');
                const check=(ok,message)=>{if(!ok)throw Error(message);};
                const motion=FootballMotion;
                const axes=ArenaGL.cameraAxes({eye:[0,1,6],aim:[0,1,0],lens:3},{width:500,height:500});
                check(axes.visible({x:0,z:0})&&axes.visible({x:5,z:0})&&!axes.visible({x:12,z:0})&&
                    !axes.visible({x:0,z:15}),'camera bounds and shadows');
                const styles=new Set([...home,...away].map(p=>motion.gait(p)));
                check(styles.size>=3&&motion.gait(keeper)===4,'running profiles');
                const shot=motion.swing('power',-.5),hit=motion.swing('power',0),end=motion.swing('power',1);
                check(shot.reach<-.5&&hit.reach>.4&&end.reach===0,'swing phases');
                const high=motion.leap('tip',.8,2.4),low=motion.leap('low',.8,.31);
                check(high.hip>1.3&&low.hip<.85&&motion.leap('dive',2,1.3).tilt===0,'jump and landing');
                const kits=Footballers.uniforms(sim.match);
                const mesh=ArenaGL.create(document.createElement('canvas'));
                let bones=0;
                const states=new Map();
                const runner={id:3,x:0,z:0,side:'team1',seed:3,culled:true};
                Footballers.actor(mesh,kits,states,runner,{x:40,z:0},1/60);
                const phase=states.get(3).phase;
                runner.x=.1;
                Footballers.actor(mesh,kits,states,runner,{x:40,z:0},1/60);
                check(phase!==states.get(3).phase&&mesh.players.n===0,'off-camera animation');
                runner.culled=false;
                Footballers.actor(mesh,kits,states,runner,{x:40,z:0},1/60);
                check(mesh.players.n>0,'return to frame');
                for(const sign of [-1,1])for(const action of ['tip','dive','parry','catch','spread','low']){
                    for(const height of [.21,1.25,2.49])for(let i=0;i<=24;i++){
                        mesh.players.reset();mesh.shadows.reset();
                        const {rig}=Footballers.actor(mesh,kits,states,{id:5,gk:true,side:'team2',x:49,z:0,seed:7,portrait:true,close:true,
                            save:{action,sign,height,progress:i/12}}, {x:49,z:0},1/60);
                        // Проверяем длины самих костей, независимо от ширины гетр.
                        for(const {leg} of rig.limbs){
                            for(const [a,b,size] of [[leg.start,leg.mid,.455],[leg.mid,leg.end,.447]]){
                                const length=Math.hypot(...a.map((v,i)=>v-b[i]));
                                check(Math.abs(length-size*1.043)<1e-6,'leg length '+length);
                                bones++;
                            }
                        }
                        check(mesh.players.vertices.subarray(0,mesh.players.n*9).every(Number.isFinite),'invalid keeper mesh');
                    }
                }
                check(bones>=3600,'missing keeper poses');
                function sample(move){
                    mesh.players.reset();mesh.shadows.reset();
                    const actor=Footballers.actor(mesh,kits,states,{...runner,...move},{x:.1,z:0},1/60);
                    check(mesh.players.vertices.subarray(0,mesh.players.n*9).every(Number.isFinite),'invalid contact mesh');
                    return actor;
                }
                for(let seed=0;seed<96;seed++){
                    sample({seed,close:true,portrait:true});
                }
                const duel=motion.contest({action:'tackle',sign:1,direction:1,impact:.8},true,0);
                check(sample({duel}).contact?.boot,'tackle boot');
                const full=mesh.players.n;
                mesh.players.distant=true;
                check(sample({duel}).contact?.boot,'distant tackle boot');
                const distant=mesh.players.n;
                mesh.players.distant=false;
                check(distant<full*.75&&distant>0,'mobile geometry budget '+distant+'/'+full);
                const toe=sample({drive:motion.driving({count:2,left:true,control:.8},.11,Math.PI/2)});
                check(toe.contact.weight>.99&&toe.contact.point[1]<.3,'boot at ground level');
                const head=sample({air:motion.aerial('header',0,Math.PI/2)});
                const chest=sample({air:motion.aerial('chest',0,Math.PI/2)});
                check(head.contact.point[1]>2.1&&chest.contact.point[1]>1.3&&chest.contact.point[1]<1.6,'head and chest height');
                check(!sample({air:motion.aerial('header',.3,1)}).contact,'ball stuck on forehead');
                const profiles=[...home,...away].map(p=>motion.dribble(p,18));
                check(new Set(profiles.map(p=>p.count)).size>1,'touch spacing');
                const legacy={...profiles[0],technique:0};
                check(motion.driving(legacy,.22/legacy.count,0).left!==motion.driving(legacy,2.22/legacy.count,0).left,'archived change foot');
                check(new Set(profiles.map(p=>p.technique)).size>=3,'individual control');
                check(profiles.some(p=>Array.from({length:p.count},(_,i)=>motion.driving(p,(i+.22)/p.count,0)).some(t=>t.left!==p.left)),'switch foot');
                for(const sign of [-1,1]){
                    for(let i=0;i<=40;i++){
                        const frame=sample({fall:motion.tumble(i/40,.85,sign)});
                        if(i===20)check(frame.head[1]<.6,'landing');
                        if(i===40)check(frame.head[1]>1.89,'recovery');
                    }
                }
                pitch.kickoff=false;pitch.path=[];pitch.overrides=new Map();pitch.recording=[];
                pitch.cam.shot=null;pitch.msPerMinute=700;
                // Короткий штрафной с реальным разбегом, отрывом и приёмом.
                const receiver=home[4];
                striker.el.strike3d={action:'power',at:pitch.poseTime+24000,yaw:0,gap:0,left:true};
                check(!motion.live(striker)?.strike,'stale strike after clock reset');
                striker.x=44;striker.y=50;receiver.x=58;receiver.y=51;
                placeBall(46,50);
                sim.play={kind:'freekick',side:'team1',chain:[striker.number,receiver.number],
                    points:[{r:46,y:50},{r:58,y:51}],restart:{mode:'short',location:{r:46,y:50},taker:striker.number}};
                animateMinute(sim,[],1000);
                let ready=false,sent=false,received=false;
                for(let i=0;i<600&&pitch.path.length;i++){
                    pitch.poseTime+=10;
                    stepBall(10);
                    const pass=motion.live(striker)?.boot,trap=motion.live(receiver)?.boot;
                    if(pass?.action==='pass'&&pitch.ball.x===46&&pass.weight>.05)ready=true;
                    if(pass?.action==='pass'&&pitch.ball.x>46&&pass.touch>.1)sent=true;
                    if(trap?.action==='trap'&&trap.touch>.9)received=true;
                }
                check(ready&&sent&&received&&pitch.holder===receiver,'pass timing '+[ready,sent,received]);
                const archive=unpackReplayFrames(packReplayFrames(pitch.recording));
                const contact=archive.find(f=>f.pose?.[1]==='pass');
                check(contact,'pass missing in archive');
                const replay=motion.replay({clip:{frames:archive,side:'team1'},sample:{from:contact,progress:0}});
                const foot=replay.moves.get(contact.players[contact.pose[0]].id)?.boot;
                check(foot?.touch===1&&!!foot.left===(playerTraits(striker).foot==='left'),'wrong replay foot');
                pitch.recording=[];pitch.poseTime+=500;
                const side='team1',play=sim.startPlay(side,'penalty',[striker],{r:89.5,y:50});
                play.end={type:'penalty-miss',outcome:'save',taker:striker.number,foot:'left'};
                keeper.x=98;keeper.y=50;striker.x=87;striker.y=50;
                placeBall(89.5,50);recordFrame(striker);
                playPenaltyFlight(sim,'left',{}, {diveDir:'left',onDone:()=>{}});
                let load=false,release=false,stretch=false;
                while(pitch.path.length){
                    pitch.poseTime+=16;
                    stepBall(16);
                    const kick=motion.live(striker)?.strike,stop=motion.live(keeper)?.save;
                    if(kick?.time<0){load=true;check(kick.left&&pitch.ball.x===89.5,'ball moved during windup');}
                    if(kick?.time>0)release=true;
                    if(stop?.progress>.8&&stop.sign===-1)stretch=true;
                }
                check(load&&release&&stretch&&pitch.holder===keeper,'live penalty');
                pitch.poseTime+=700;
                check(!motion.live(keeper),'keeper stuck on ground');
                const frames=unpackReplayFrames(JSON.parse(JSON.stringify(packReplayFrames(pitch.recording))));
                check(frames[0].players[home.length-1].gait===motion.gait(striker),'archive lost profile');
                check(frames[0].players[home.length-1].look===motion.appearance(striker),'archive lost appearance');
                check(motion.appearance(striker)===motion.appearance({...striker,number:96,side:'team2'}),'appearance tied to shirt');
                const r=frames.at(-2);
                check(r.pose[3]===1&&r.rivalPose[1]==='dive','poses');
                // Высокий сейв с дополнительным кадром полёта, как после обводящего удара.
                const last=frames.at(-1);
                last.ball.height=15;
                last.players[r.rivalPose[0]].y=last.ball.y=45;
                r.rivalPose[1]='tip';
                const middle=structuredClone(r);
                delete middle.pose;delete middle.rivalPose;
                middle.midFlight=true;middle.ball={x:94,y:48,height:11};
                frames.splice(-1,0,middle);
                const restored=unpackReplayFrames(packReplayFrames(frames));
                check(restored.at(-2).midFlight,'sample');
                openMatchReplay([{frames:restored,leg:1,minute:'9′',label:'Сейв',team:sim.match.team1,side,player:striker.name}]);
                setReplayPlaying(false);
                return {styles:styles.size,count:restored.length,bones,full,distant};
            });
            await page.click('[data-angle=player]');
            for(const [phase,label] of [[.18,'windup'],[.41,'strike'],[.98,'leap'],[.2,'rewind']]){
                const check=await page.evaluate(t=>{
                    matchReplay.elapsed=t*matchReplay.duration;
                    drawReplay(matchReplay,t);
                    const {focus,moves}=FootballMotion.replay(matchReplay);
                    const pose=moves.get(focus);
                    const rect=matchReplay.overlay.querySelector('[data-angle=player]').getBoundingClientRect();
                    return {angle:matchReplay.angle,save:!!pose?.save,time:pose?.strike?.time,
                        visible:rect.right<=innerWidth+1&&rect.left>=0&&rect.bottom<=innerHeight+1,valid:Telecast.available};
                },phase);
                assert.equal(check.angle,'player');
                assert.ok(check.visible&&check.valid,JSON.stringify(check));
                assert.equal(check.save,label==='leap');
                if(!check.save)assert.equal(check.time>0,label==='strike');
                if(label!=='rewind')await snap(label);
            }
            await page.click('[data-angle=portrait]');
            await page.click('[data-replay=slow]');
            assert.equal(await page.getAttribute('[data-replay=slow]','aria-pressed'),'true');
            for(const position of [220,980,340]){
                const result=await page.evaluate(value=>{
                    const r=matchReplay;
                    r.seek.value=value;
                    r.seek.dispatchEvent(new Event('input'));
                    const rect=r.portrait.getBoundingClientRect();
                    return {active:r.angle==='portrait'&&Telecast.available,paused:!r.playing,
                        fraction:r.sample.fraction,visible:rect.width>0&&rect.left>=0&&rect.right<=innerWidth+1&&rect.bottom<=innerHeight+1};
                },position);
                assert.deepEqual(result,{active:true,paused:true,fraction:position/1000,visible:true});
                await page.waitForTimeout(330);
                await snap('portrait77-'+position);
            }
            if(phone){
                await page.setViewportSize({width:844,height:390});
                await page.waitForTimeout(380);
                await snap('landscape77');
                assert.ok(await page.locator('.broadcast-replay-viewport').evaluate(el=>el.clientWidth>=345),'landscape video size');
                assert.ok(await page.evaluate(()=>[...matchReplay.overlay.querySelectorAll('button:not([hidden]),input')].every(b=>{
                    const r=b.getBoundingClientRect();return r.top>=-1&&r.bottom<=innerHeight+1&&r.left>=-1&&r.right<=innerWidth+1;
                })),'landscape replay controls');
                await page.setViewportSize({width:390,height:844});
            }
            assert.ok(await page.evaluate(()=>{
                const r=matchReplay;
                const mode=Telecast.graphics.mode;
                Telecast.setQuality('low');Telecast.setQuality(mode);
                Telecast.enable(false);
                const ok=r.angle==='top'&&r.portrait.hidden&&[...r.players.values()].every(el=>el.style.left&&el.style.top);
                Telecast.enable(true);
                return ok&&Telecast.available;
            }),'paused replay fallback');
            await page.click('[data-replay=close]');
            await page.waitForSelector('#field-viewport.in-3d canvas');
            for(const side of ['team1','team2']){
                const group=await page.evaluate(side=>{
                    const sim=currentSim,team=sim.sides[side].onPitch,scorer=team.at(-1);
                    pitch.path=[];pitch.overrides=new Map();pitch.holder=null;pitch.kickoff=false;pitch.msPerMinute=850;
                    for(const [i,p] of team.slice(-5).entries()){
                        p.x=abs(side,76+i*2);p.y=(side==='team1'?38:60)+i*2;p.vx=p.vy=0;
                    }
                    pitch.ball={x:abs(side,99),y:50,height:0,net:true};
                    onGoalAnimation(sim,{side,team:sim.match[side],minute:22,player:scorer,shotType:'open'});
                    const members=pitch.restart.group.members;
                    let maxStep=0;
                    for(let i=0;i<123;i++){
                        const last=[...members.keys()].map(p=>[p.x,p.y]);
                        stepCenterRestart(1/60);
                        [...members.keys()].forEach((p,j)=>{maxStep=Math.max(maxStep,Math.hypot(p.x-last[j][0],(p.y-last[j][1])*.66));});
                        if(i%5===0){Telecast.invalidate();Telecast.frame(performance.now()+i*16);}
                    }
                    const targets=[...members.values()].map(q=>JSON.stringify(q.target));
                    return [members.size,new Set(targets).size,members.get(scorer).lead,
                        [...members.keys()].every(p=>p.position!=='GK'&&p.side===side),maxStep<.25,Telecast.available];
                },side);
                assert.deepEqual(group,[5,5,true,true,true,true]);
                await snap('group-'+side);
                assert.ok(await page.evaluate(()=>{
                    const rest=pitch.restart;
                    while(!rest.layout)stepCenterRestart(1/60);
                    while(!rest.whistled)stepCenterRestart(1/60);
                    return !rest.group&&rest.layout.positions.every(q=>q.p.side==='team1'?q.p.x<=50:q.p.x>=50);
                }));
            }
            assert.deepEqual(errors,[]);
            await page.close();
            console.log('PASS',width,summary,'boot, dribble, chest, header, fall, save, archive, player camera, rewind, celebrations and restart');
        }
    }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
