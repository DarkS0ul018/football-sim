// Одна камера и один WebGL-контекст на игру, включая повторы из архива.
// Отрисовка читает позиции после шага движка и не меняет симуляцию.
// Начальная оценка не требует опроса модели GPU. Позже учитываем длительность
// реальных кадров. Смена качества не влияет на время симуляции или запись матча.
function graphicsProfile(mode,device,coarse){
    const labels=['Экономия','Баланс','Высокое'];
    const fixed=['low','medium','high'].indexOf(mode);
    const small=(device.deviceMemory||8)<=2||(device.hardwareConcurrency||6)<=3;
    let tier=fixed>=0?fixed:small?0:coarse||(device.deviceMemory||8)<=4?1:2;
    let time=0,count=0,slow=0,good=0,lock=0,stalls=0;
    function clear(){
        time=count=slow=good=stalls=0;
    }
    function sample(gap){
        if(fixed>=0||!Number.isFinite(gap)||gap<=0||gap>=2)return false;
        // Один долгий кадр бывает при возврате из фона или открытии окна.
        if(gap>.24){
            if(++stalls<3)return false;
        }else stalls=0;
        time+=Math.min(.25,gap);
        count++;
        if(gap>1/26)slow++;
        lock=Math.max(0,lock-gap);
        if(time<1.6)return false;
        const fps=count/time;
        let next=tier;
        if(fps<28||slow>count*.34){next=Math.max(0,tier-1);good=0;}
        else if(!lock&&fps>51&&slow<count*.05){
            if(++good>=4)next=Math.min(2,tier+1);
        }else good=0;
        time=count=slow=0;
        if(next===tier)return false;
        lock=next<tier?14:4;
        tier=next;clear();return true;
    }
    return {sample,clear,get tier(){return tier;},get label(){return labels[tier];},
        get mode(){return fixed<0?'auto':mode;},
        pixels(compact){return (compact?[345000,650000,1220000]:[660000,1320000,2350000])[tier];}};
}

const Telecast = (() => {
    const {min,max,abs,hypot}=Math;
    let format=MATCH_FORMATS[11];
    const X=x=>(x-50)*format.len/100,Z=y=>(y-50)*format.wid/100;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const canvas=document.createElement('canvas'),marker=document.createElement('div');
    canvas.className='air-3d';marker.className='air-marker';
    canvas.setAttribute('aria-hidden','true');marker.setAttribute('aria-hidden','true');
    let gpu,arena,venue,kits,host,scene,view,failed=false,dirty=true,last=0;
    let matchClock=0,reactions={},lastPose=null;
    const moods={goal:[1,3.8],cheer:[.78,1.9],applause:[.49,1.36],sigh:[-.85,1.45],wave:[1,3.6]};
    function react(side,mood){
        if(reduced.matches||!prefs.view3d||failed||!moods[mood])return;
        const [amount,seconds]=moods[mood];
        reactions[side||'wave']={start:matchClock,seconds,amount};
    }
    function atmosphere(dt,run,ball){
        if(reduced.matches)return [0,0,0,0];
        if(run){
            const cheer=ball.hit?1:0;
            return [run.elapsed/1000,run.clip.side==='team1'?cheer:-cheer,run.clip.side==='team2'?cheer:-cheer,0];
        }
        if(!isPaused)matchClock+=dt;
        const danger=pitch.path[0]?.shot||Math.abs(ball.x)>format.len*.35;
        const phase=key=>{
            const r=reactions[key];
            const k=r?(matchClock-r.start)/r.seconds:1;
            if(k<1)return r.amount*min(1,k*14,(1-k)*2);
            if(key==='wave')return 0;
            if(pitch.walkout)return .52;
            return danger&&pitch.possession===key ? .32 : 0;
        };
        return [matchClock,phase('team1'),phase('team2'),phase('wave')];
    }
    const states=new Map();
    // Интерполируем уже сыгранный шаг, без предсказания направления следующего паса.
    // Кэш не затрагивает координаты поля, счёт и данные повтора.
    const previous=new WeakMap();
    let tickStart=null;
    function beforeTick(sim){
        if(!host||scene!==sim||pitch.restart||pitch.walkout)return;
        tickStart={time:pitch.poseTime||0,x:pitch.ball.x,y:pitch.ball.y,h:pitch.ball.height||0,turn:pitch.ball.turn};
        for(const side of ['team1','team2'])for(const p of sim.sides[side].onPitch){
            let point=previous.get(p);
            if(!point){point={};previous.set(p,point);}
            point.x=p.x;point.y=p.y;
        }
    }
    const surface=MatchSurface.create();
    let spin={turn:0};
    const button=$('btn-dimension');
    const observer=new ResizeObserver(()=>{dirty=true;if(matchReplay)repaintReplay(matchReplay);});
    let mobile=false,compact=false;
    const coarse=matchMedia('(pointer:coarse)');
    let quality=graphicsProfile(prefs.graphics,navigator,coarse.matches);
    function setQuality(mode){
        quality=graphicsProfile(mode,navigator,coarse.matches);
        setPref('graphics',quality.mode);
        dirty=true;
        if(matchReplay)repaintReplay(matchReplay);
        else if(pitch.sim&&host&&isPaused)frame(performance.now());
    }
    // Сохраняем запас в 16-битном буфере, даже когда обе команды
    // собираются в одной штрафной. Порядок контактов с мячом не меняем.
    function detailLevels(players,cameraFrame){
        const {eye,axes}=cameraFrame;
        const economy=quality.tier===0,rich=quality.tier===2;
        const portraits=[];
        for(const p of players){
            if(p===cameraFrame.hero)continue;
            p.culled=p.id!==pitch.holder&&!axes.visible(p);
            if(!p.culled&&cameraFrame.hero){
                const dx=p.x-eye[0],dz=p.z-eye[2];
                const {forward}=axes;
                const depth=dx*forward[0]+dz*forward[2];
                p.culled=depth<1.95&&Math.abs(dx*forward[2]-dz*forward[0])<.57;
            }
            if(p.culled)continue;
            const distance=hypot(eye[0]-p.x,eye[1]-1,eye[2]-p.z);
            p.close=distance<(economy?10:rich?24:16);
            p.portrait=distance<(economy?5:rich?10:8);
            p.distant=!p.close&&distance>(economy?13:rich?50:format.rolling?18:29)&&!p.focus&&!p.duel&&p.id!==pitch.holder;
            if(p.portrait){
                p.priority=p.focus||p.id===pitch.holder?-1:distance;
                portraits.push(p);
            }
        }
        const budget=(economy?2:rich?8:5)-(cameraFrame.hero?1:0);
        if(portraits.length>budget){
            portraits.sort((a,b)=>a.priority-b.priority);
            for(let i=budget;i<portraits.length;i++)portraits[i].portrait=false;
        }
    }
    function controls(){
        const on=prefs.view3d!==false&&!failed;
        button.textContent=on?'3D':'2D';
        button.title=on?'Перейти в 2D':'Перейти в 3D';
        button.setAttribute('aria-label',button.title);
        button.setAttribute('aria-pressed',String(on));
    }
    function detach(){
        observer.disconnect();
        host?.classList.remove('in-3d','wide-air');
        canvas.remove();marker.remove();
        host=null;scene=null;view=null;
        states.clear();surface.clear();quality.clear();last=0;lastPose=tickStart=null;
    }
    function restoreFlat(){
        if(!pitch.sim||matchReplay)return;
        drawBall();
        drawPlayers(pitch.sim,0);
    }
    function fallback(e){
        console.warn('Переход к 2D',e.message);
        const box=matchReplay?.field.parentElement||host||$('field-viewport');
        detach();failed=true;gpu=arena=null;
        restoreFlat();controls();
        const note=document.createElement('div');
        note.className='air-warning';note.setAttribute('role','status');
        note.textContent='3D недоступно на этом устройстве. Игра продолжится в 2D.';
        box.append(note);setTimeout(()=>note.remove(),4500);
        if(matchReplay){
            if(['director','tv','player','portrait','touchline','cable'].includes(matchReplay.angle))matchReplay.angle='top';
            renderReplayAngle(matchReplay);
            paintFlatReplay(matchReplay);
        }
    }
    canvas.addEventListener('webglcontextlost',event=>{
        event.preventDefault();
        if(host)fallback(Error('Потерян контекст WebGL'));else gpu=arena=null;
    });
    function reset(){
        detach();arena=kits=venue=null;matchClock=0;reactions={};
        if(gpu)canvas.width=canvas.height=1;
    }
    function enable(on){
        failed=false;setPref('view3d',on);controls();
        if(!on){detach();restoreFlat();}
        if(!matchReplay)resetFlatCamera();
        if(matchReplay){
            renderReplayAngle(matchReplay);
            if(on)repaintReplay(matchReplay);
            else paintFlatReplay(matchReplay);
        }
        else if(pitch.sim)frame(performance.now());
    }
    button.onclick=()=>enable(failed||prefs.view3d===false);
    controls();
    function attach(box,match,key,leg){
        if(!gpu)gpu=ArenaGL.create(canvas);
        if(arena!==match||venue?.leg!==leg){
            const active=pitch.sim?.match===match&&pitch.sim.leg===leg;
            venue=active?pitch.sim.venue:describeVenue({match,leg,homeSide:getHomeSide(match,leg)});
            format=MATCH_FORMATS[venue.formatSize]||MATCH_FORMATS[11];
            kits=Footballers.uniforms(match);
            Stadium.build(gpu,match,venue,kits);
            arena=match;
            reactions={};matchClock=0;
        }
        if(host!==box||scene!==key){
            detach();host=box;scene=key;
            box.append(canvas,marker);box.classList.add('in-3d');
            observer.observe(box);spin={turn:0};dirty=true;
        }
    }
    function resize(){
        const w=host.clientWidth,h=host.clientHeight;
        if(w<2||h<2)return false;
        mobile=w<540;
        compact=mobile||coarse.matches;
        const pixels=quality.pixels(compact);
        const d=min(window.devicePixelRatio||1,quality.tier===0?.85:2,Math.sqrt(pixels/(w*h)));
        const width=Math.round(w*d),height=Math.round(h*d);
        if(canvas.width!==width||canvas.height!==height){
            canvas.width=width;canvas.height=height;
        }
        dirty=false;
        return true;
    }
    // На крупном плане сначала строим скелет героя. Центр кадра
    // следует голове, без дрожания при каждом шаге и съёмки сквозь спину.
    function portrait(run,p,pose,aspect,dt){
        const {head}=pose.rig;
        const yaw=pose.yaw+(states.get(p.id)?.gaze||0)*.64;
        const side=p.side==='team1'?1:-1;
        const progress=run.sample.fraction;
        const cut=!view||view.hero!==p.id||Math.abs(progress-view.progress)>.1;
        const motion=reduced.matches?0:progress-.5;
        const action=p.save?.progress||p.fall?.weight||p.duel?.slide||p.air?.weight||0;
        const pull=clampv(action*1.35,0,1);
        const angle=yaw+side*(.35+.32*motion);
        const turn=cut?0:Math.atan2(Math.sin(angle-view.angle),Math.cos(angle-view.angle));
        const damping=1-Math.exp(-dt*12);
        const az=cut?angle:view.angle+clampv(turn*damping,-dt*4,dt*4);
        const range=2.62-.37*motion+pull*1.29;
        const center=head[1]-.175+.083*pull;
        const h=cut?center:view.h+clampv(center-view.h,-.25,.25)*damping;
        view={hero:p.id,angle:az,progress,h};
        const fx=Math.sin(az),fz=Math.cos(az);
        const eye=[head[0]+range*fx,max(.65,h+.105+.46*pull),head[2]+range*fz];
        const aim=[head[0]-.12*fz,h,head[2]+.12*fx];
        const frame={eye,aim,lens:min(4.87,aspect*4.54)-.96*pull,hero:p};
        const badge=run.portrait;
        if(badge&&badge.dataset.player!==String(p.id)){
            badge.dataset.player=String(p.id);
            badge.querySelector('b').textContent=p.n||'•';
            badge.querySelector('span').textContent=p.nm||kits[p.side].name;
            badge.querySelector('small').textContent=p.gk?'Вратарь':p.nm?kits[p.side].name:'Крупный план';
            badge.style.setProperty('--uniform',kits[p.side].primary);
            badge.style.setProperty('--uniform-ink',kits[p.side].text);
        }
        return frame;
    }
    function camera(ball,dt,run,now,players){
        const aspect=canvas.width/canvas.height;
        const ends=run?.ends??pitch.ends;
        const L=format.len/2,B=format.wid/2,small=format.rolling;
        const scale=format.len/105,depth=format.wid/68;
        const shot=pitch.cam.shot;
        const group=pitch.restart?.group;
        const cut=run?run.angle:!cameraOn()||reduced.matches?'wide':pitch.walkout?'entry':
            group?pitch.restart.elapsed<280?'tv':'celebration':
            shot?.until>now?shot.kind:'tv';
        if(cut==='director'&&!reduced.matches){
            view=null;
            return BroadcastEffects.director(run,ball,format,aspect);
        }
        if(cut==='wide'||cut==='top'||cut==='director'){
            view=null;
            const frame=FieldGuide.camera(aspect,cut==='top',format);
            frame.eye[0]*=ends;frame.eye[2]*=ends;
            return frame;
        }
        if(!run&&pitch.opening!=null&&pitch.kickoff&&!simStep){
            // Перед выходом команд даём общий план чаши со стороны углового флага.
            const t=clampv((now-pitch.opening)/5600,0,1);
            const move=t*(2-t);
            return {eye:[(-42+20*move)*scale,(24-9*move)*scale,B*(.85+.08*move)],
                aim:[5*scale,3*scale,-6*depth],lens:min(1.57+move*.2,aspect*1.25)};
        }
        if(cut==='entry'){
            const t=(now-pitch.walkout.start)/1000;
            const reveal=clampv((t-1.6)/2.8,0,1),exit=clampv((t-5.8)/1.9,0,1);
            const wide=reveal*reveal*(3-2*reveal);
            if(t<4.4)return {eye:[-5+wide*6,2.7+wide*7*scale,(-11+wide*38)*depth],aim:[0,1.3,(-32+20*reveal)*depth],lens:min(2.42-wide*1.05,aspect*1.46)};
            if(t<5.96){
                const captain=players.find(p=>p.captain&&p.side==='team1')||players[0];
                if(captain){
                    const {x,z}=captain;
                    return {eye:[x-1.3+(t-4.4)*.68,1.52,z+3.55],aim:[x,1.23,z],lens:min(3.13,aspect*3.05)};
                }
            }
            return {eye:[1,3+(6+exit*9)*scale,24*depth+exit*15*scale],aim:[0,1.4,(-5+exit*5)*depth],lens:min(1.43+exit*.93,aspect*(.95+exit*.51))};
        }
        if(cut==='celebration'){
            const x=X(group.scorer.x),z=Z(group.scorer.y),dir=group.sign;
            const t=clampv((pitch.restart.elapsed-280)/max(1,pitch.restart.celebrate-280),0,1);
            // Камера бежит перед автором и отъезжает, когда подтянутся партнёры.
            // При ускорении сразу даём более широкий кадр, без быстрого наезда.
            const intro=clampv((pitch.restart.celebrate-1500)/1300,0,1);
            const arc=clampv((t-.12)/.77,0,1);
            const open=1-intro*(1-arc*arc*(3-2*arc));
            return {eye:[x+dir*(.67-1.22*t),1.6+open*.34,z+dir*(2.49+open*2.9)],
                aim:[x,1.52-.43*open,z-dir*.16],lens:min(4.44-1.78*open,aspect*(4.23-2.03*open))};
        }
        if(cut==='player'){
            const hero=players.find(p=>p.focus);
            if(hero){
                const dir=hero.side==='team1'?1:-1;
                const end=run.clip.frames.at(-1).players.find(p=>p.id===hero.id);
                const edge=(end?.y??50)>50?-1:1;
                if(hero.gk)return {eye:[hero.x+dir*6.4,1.56,hero.z+edge*1.9],
                    aim:[hero.x,1.08,hero.z],lens:min(3.35,aspect*2.67)};
                return {eye:[hero.x+dir*2.15,1.38,hero.z+edge*4.45],
                    aim:[hero.x+dir*.43,1,hero.z],lens:min(3.12,aspect*2.42)};
            }
        }
        // Две камеры повтора. Сторону выбираем по началу эпизода,
        // чтобы при переводе мяча камера не пересекала ось игры.
        if(cut==='touchline'||cut==='cable'){
            const side=run.clip.side==='team1'?1:-1;
            const edge=run.clip.frames[0].ball.y>=50?1:-1;
            const high=cut==='cable';
            const reach=small?7:13;
            const z=high?clampv(.73*ball.z,-B*.7,B*.7):edge*(B+1.4);
            const x=high?ball.x-side*reach:ball.x-side*(small?4:8);
            const h=high?(small?8.7:15.5):small?1.95:2.55;
            const aimY=max(.76,ball.h*.82);
            const distance=hypot(ball.x-x,h-aimY,ball.z-z);
            const fov=high?(small?12:20):(small?9:15);
            return {eye:[x,h,z],aim:[ball.x,aimY,ball.z],
                lens:min(high?2.45:4.7,2*distance/max(fov/aspect,high?13:6.4))};
        }
        if(cut==='behind'){
            const side=run.clip.side==='team1'?1:-1;
            const back=L+(small?4.7:6.5),dist=abs(side*back-ball.x);
            return {eye:[side*back,small?4.6:6.6,ball.z*.18],aim:[ball.x*.58+side*L*.4,1,ball.z*.79],
                lens:min(1.65,aspect*min(1.38,.94+dist/65))};
        }
        if(cut==='goal-view'){
            const dir=shot.rz<0?1:-1;
            const x=X(shot.cx),z=Z(shot.cy);
            const back=max(small?10:17,abs(L*dir-x)*1.48+10*scale);
            return {eye:[x-dir*back,7,clampv(z*1.2,-B-3,B+3)],aim:[x,1,z*.72],lens:min(2.15,aspect*1.28)};
        }
        const follow=cut==='follow'&&shot.target;
        const seg=run?null:pitch.path[0];
        const spread=seg?.pass?clampv(((seg.distance||0)-16)/22,0,1):0;
        // На разбеге показываем дугу с исполнителем. Перед ударом
        // начинаем открывать штрафную без скачка между планами.
        const nearFlag=seg?.cornerSet&&!follow?
            clampv(1-(B-abs(ball.z))/(B*.38),0,1)*clampv((L?abs(ball.x)/L:0)*6-4.9,0,1):0;
        const corner=nearFlag*(seg?.preparingPass?clampv((seg.dur-(seg.t||0))/580,0,1):1);
        const dx=seg?clampv((X(seg.x)-ball.x)*.22,-9,9):0;
        const dz=seg?clampv((Z(seg.y)-ball.z)*.18,-6,6):0;
        // У штрафной оставляем в кадре и створ, и приближающегося форварда.
        const danger=clampv((abs(ball.x)/L-.53)/.36,0,1);
        const boxLead=Math.sign(ball.x)*danger*min(L-abs(ball.x),L*.14)*.46;
        const targetX=follow?X(follow.x):clampv(ball.x*.92+dx+boxLead,-L*.91,L*.91);
        const targetZ=follow?Z(follow.y):clampv(ball.z*.89+dz,-B*.88,B*.88);
        // Расширяем план плавно с ростом темпа, без скачка зума при смене деления.
        const zoomOut=run||pitch.kickoff ? 0 : clampv(((pitch.rate||1)-1)/5,0,1);
        // Открываем кадр по длине паса, оставляя пространство для адресата.
        const base=small?(mobile?10+format.len*.22:13+format.len*.34):(mobile?33:47);
        const loft=clampv((ball.h-.8)/4,0,1);
        const width=follow?(small?11:15):base+(zoomOut*11+spread*17+loft*6+
            (pitch.kickoff&&!run?8:0)-danger*(1-spread)*3.2-corner*(mobile?8:16))*scale;
        if(!view||view.cut!==cut||view.ends!==ends)view={cut,ends,x:targetX,z:targetZ,w:width,inside:targetX>0?-1:1};
        const k=1-Math.exp(-dt*(run?8:4.7+zoomOut*4.3));
        view.x+=(targetX-view.x)*k;view.z+=(targetZ-view.z)*k;
        view.w+=(width-view.w)*(1-Math.exp(-dt*(width>view.w?6:2.6)));
        if(!follow){
            // При ускоренной перемотке не дать мячу обогнать панораму.
            view.x=clampv(view.x,ball.x-view.w*.26,ball.x+view.w*.26);
            const band=min(5,view.w*.19/max(aspect,1));
            view.z=clampv(view.z,ball.z-band,ball.z+band);
        }
        const x=view.x,z=view.z;
        view.corner=(view.corner??corner)+(corner-(view.corner??corner))*k;
        // У ближней бровки плавно обходим игрока по дуге. Сохраняем дистанцию
        // до героя и остаёмся перед рекламными щитами даже у углового флага.
        const reach=small?8:14;
        const arc=clampv((z*ends-B+reach+2)*1.33/reach,0,1.48);
        const eye=follow?[x+view.inside*reach*Math.sin(arc),3.2,ends*min(B+3,ends*z+reach*Math.cos(arc))]:
            [x*(.78-.065*view.corner),small?4.35+format.wid*.198-2.2*view.corner:17+max(0,view.w-45)*.13-5.8*view.corner,
                ends*(small?min(B+6,ends*z+B+5-3*view.corner):min(40,ends*z+38-14*view.corner))];
        view.lift=(view.lift||0)+(loft-(view.lift||0))*k;
        const aim=[x,follow?1.12:(small?.82:1.55)+view.lift*1.35,z];
        const distance=hypot(eye[0]-x,eye[1]-aim[1],eye[2]-z);
        return {eye,aim,lens:min(3.9,2*distance/max(view.w/aspect,follow?8:small?9+format.wid*.11:20))};
    }
    function identity(n,side){return (Number(n)||0)+(side==='team2'?17:0);}
    function livePlayers(now,lag,at){
        if(pitch.walkout){
            return [...pitch.walkout.players,...pitch.walkout.officials].flatMap((a,i)=>{
                const p=a.player;
                if(!a.point||a.el.style.visibility==='hidden')return [];
                return [{id:p||a,x:X(a.point.x),z:Z(a.point.y),n:p?.number,side:p?.side||'ref',gk:p?.position==='GK',
                    seed:p?FootballMotion.appearance(p):i,tone:p?PlayerColors.value(p):5,entering:true,gait:FootballMotion.gait(p),
                    captain:p&&pitch.sim.sides[p.side].captain===p.number}];
            });
        }
        const list=[];
        for(const side of ['team1','team2']){
            const team=pitch.sim.sides[side];
            for(const p of team.onPitch){
                const role=pitch.restart?.group?.members.get(p);
                const pose=p.el?.pose3d;
                const t=pose&&(!pose.timed||pose.start<=pitch.poseTime)?
                    clampv(((pose.timed?at:now)-pose.start)/pose.duration,0,1):1;
                const prev=lag&&previous.get(p);
                const mix=prev&&Math.abs(prev.x-p.x)+Math.abs(prev.y-p.y)<2?lag:0;
                const party=role&&{...role,time:pitch.restart.elapsed/1000,
                    progress:pitch.restart.elapsed/pitch.restart.celebrate,
                    distance:hypot(X(role.target.x)-X(p.x),Z(role.target.y)-Z(p.y))};
                list.push({id:p,x:X(mix?p.x+(prev.x-p.x)*mix:p.x),z:Z(mix?p.y+(prev.y-p.y)*mix:p.y),n:p.number,side,gk:p.position==='GK',captain:team.captain===p.number,
                    seed:FootballMotion.appearance(p),tone:PlayerColors.value(p),gait:FootballMotion.gait(p),party,
                    action:t<1?pose.pose:'',left:pose?.left,sign:pose?.sign,t,
                    ...(!reduced.matches&&!party&&!pitch.kickoff&&FootballMotion.live(p,at))});
            }
        }
        const r=pitch.ref;
        if(r)list.push({id:r,x:X(r.x),z:Z(r.y),seed:6,side:'ref'});
        return list;
    }
    function replayPlayers(run){
        const {from,to,progress,carry}=run.sample;
        const {focus,moves}=FootballMotion.replay(run);
        return from.players.map((p,i)=>{
            const q=to.players[i]?.id===p.id?to.players[i]:to.players.find(x=>x.id===p.id)||p;
            const pose=from.pose?.[0]===i?from.pose:from.rivalPose?.[0]===i?from.rivalPose:from.extraPose?.[0]===i?from.extraPose:null;
            const onBall=carry&&carry.id===p.id;
            return {id:p.id,x:X(p.x+(q.x-p.x)*progress+(onBall?carry.ox:0)),z:Z(p.y+(q.y-p.y)*progress+(onBall?carry.oy:0)),
                side:p.s,gk:p.gk,n:p.n,nm:p.nm,tone:p.tone,seed:p.look??identity(p.n||i,p.s),
                gait:p.gait,focus:p.id===focus,action:pose?.[1],sign:pose?.[2],left:pose?.[3],t:progress,
                ...moves.get(p.id)};
        });
    }
    // В старой проекции створ ворот заканчивается на 1% / 99%, каркас на 0,8% / 99,2%.
    // В метрах эти последние точки лежат соответственно в сетке и на линии ворот.
    function ballPoint(run,now,lag){
        const b=run?run.sample.ball:pitch.ball;
        const goal=run?run.clip.score&&run.sample.to===run.clip.frames.at(-1):b.net||pitch.restart?.returnFrom?.net;
        const ball={x:X(b.x),z:Z(b.y),h:(b.height||0)/8,turn:b.turn};
        if(lag&&abs(b.x-tickStart.x)+abs(b.y-tickStart.y)<2){
            ball.x+=(X(tickStart.x)-ball.x)*lag;
            ball.z+=(Z(tickStart.y)-ball.z)*lag;
            ball.h+=(tickStart.h/8-ball.h)*lag;
            if(b.turn&&tickStart.turn)ball.turn=b.turn.map((a,i)=>a+(tickStart.turn[i]-a)*lag);
        }
        const dir=Math.sign(ball.x),range=abs(ball.x);
        const L=format.len/2,r=format.goalWidth/2,approach=L*46/52.5;
        if(goal&&range>approach){
            const contact=run?run.clip.frames.at(-1).ball:pitch.path[0]?.net?pitch.path[0]:pitch.restart?.returnFrom||b;
            const end=abs(X(contact.x));
            const k=clampv((range-approach)/max(1,end-approach),0,1);
            if(!run&&contact.fromX!=null)spin.shotPower=abs(X(contact.fromX)-X(contact.x))/max(6,(contact.dur||450)*.046);
            ball.x+=dir*(L+format.depth-.17-end)*k;
            if(abs(ball.x)>L-.3){
                ball.z=clampv(ball.z,-r+.22,r-.22);
                ball.h=min(ball.h,format.goalHeight-.46);
            }
            if(k>.997){
                const frames=run?.clip.frames;
                const prev=frames?.[frames.length-2];
                const pace=prev?abs(X(prev.ball.x)-X(contact.x))/12:spin.shotPower??.67;
                const elapsed=run?max(0,(run.elapsed-run.duration)/1000):max(0,matchClock-(spin.contact??=matchClock));
                const bump=MatchSurface.impact(format,dir,ball.h+.16,ball.z,elapsed,pace,reduced.matches);
                ball.x=bump.x;ball.h=bump.h;ball.hit=bump.hit;ball.netTime=elapsed;
            }else if(!run&&pitch.restart?.returnFrom){
                ball.x-=dir*format.depth*.45*k;
            }else spin.contact=null;
        }else{
            spin.contact=spin.shotPower=null;
            if(b.post&&range>L*49/52.5){
                const k=clampv((range*105/format.len-49)/2.66,0,1);
                ball.x+=dir*(.008*format.len-.2)*k;
                if(ball.h>format.goalHeight-.19)ball.h=format.goalHeight-.24;
                else ball.z=clampv(ball.z,-r,r);
            }
        }
        return ball;
    }
    function draw(now,run){
        if(prefs.view3d===false||failed)return;
        if(run)attach(run.field.parentElement,run.match,run.clip,run.clip.leg||1);
        else attach($('field-viewport'),pitch.sim.match,pitch.sim,pitch.sim.leg);
        const establishing=!run&&pitch.opening!=null&&pitch.kickoff&&!pitch.walkout&&!simStep;
        const sweep=establishing&&!reduced.matches&&cameraOn()&&now-pitch.opening<5600;
        if(!run&&!dirty&&last&&(isPaused||!simStep||pitch.sim.match.isFinished)&&!pitch.walkout&&
            (!sweep||now-last<32))return;
        if(dirty&&!resize())return;
        const gap=last?(now-last)/1000:0,dt=clampv(gap,0,.15);
        // Поступательное движение и шаги ног используют одно время поля.
        // Для повтора и выхода команд действует их собственная шкала.
        const lag=!run&&!pitch.restart&&!pitch.walkout&&!pitch.kickoff&&tickStart&&
            abs(pitch.poseTime-tickStart.time-1000/60)<.001?clampv(1-60*pitch.budget,0,1):0;
        const poseTime=(pitch.poseTime||0)-lag*1000/60;
        if(run&&(gap<0||gap>.3)){
            states.clear();spin={turn:0};view=null;
        }
        const motionDt=run||pitch.walkout||pitch.restart||lastPose==null ? dt
            : clampv((poseTime-lastPose)/1000,0,.25);
        lastPose=poseTime;
        last=now;
        if(!run&&!isPaused&&!document.hidden&&quality.sample(gap))dirty=true;
        const economy=quality.tier===0,rich=quality.tier===2;
        const ball=ballPoint(run,now,lag);
        const players=establishing?[]:run?replayPlayers(run):livePlayers(now,lag,poseTime);
        FootballMotion.shoulderPose(players);
        // В турнирах с обратными заменами за матч накапливались десятки
        // старых скелетов со ссылками на удалённые элементы игрового поля.
        if(!run&&!pitch.walkout&&states.size>players.length+4){
            const active=new Set(players.map(p=>p.id));
            for(const id of states.keys())if(!active.has(id))states.delete(id);
        }
        gpu.players.reset();gpu.shadows.reset();
        const hero=run?.angle==='portrait'&&players.find(p=>p.focus);
        let cameraFrame,primaryContact=null;
        if(hero){
            hero.close=hero.portrait=true;
            gpu.players.distant=false;
            ball.radius=.113;
            const pose=Footballers.actor(gpu,kits,states,hero,ball,motionDt);
            primaryContact=pose.contact;
            cameraFrame=portrait(run,hero,pose,canvas.width/canvas.height,dt);
        }else{
            if(view?.hero)view=null;
            cameraFrame=camera(ball,dt,run,now,players);
        }
        if(run?.portrait)run.portrait.hidden=!hero;
        // На крупном плане соблюдаем пропорции мяча и бутсы. На дальнем
        // увеличиваем силуэт плавно, иначе в движении он теряется на газоне.
        const [eyeX,eyeY,eyeZ]=cameraFrame.eye;
        const range=hypot(eyeX-ball.x,eyeY-ball.h,eyeZ-ball.z);
        ball.radius=.113+.08*clampv((range-7)/24,0,1);
        if(cameraFrame.wide)ball.radius=clampv(6.7*range/(host.clientHeight*cameraFrame.lens),.18,.59);
        cameraFrame.axes=ArenaGL.cameraAxes(cameraFrame,canvas);
        cameraFrame.lightShadows=economy;
        cameraFrame.softShadows=rich&&!cameraFrame.wide&&(range<26||!!run||!!pitch.walkout);
        cameraFrame.ends=run?.ends??pitch.ends;
        cameraFrame.hit=ball.hit;
        if(ball.hit)cameraFrame.netWave=[ball.netTime,format.len/2,format.goalWidth/2,format.depth];
        cameraFrame.reaction=atmosphere(dt,run,ball);
        const weather=run?run.clip.weather??(pitch.sim?.match===run.match?pitch.sim.weather:'clear'):pitch.sim.weather;
        const clock=run?max(run.sample.fraction*run.duration,run.sample.fraction===1?run.elapsed:0)/1000:matchClock;
        BroadcastEffects.conditions(cameraFrame,weather,venue.time,format,clock,reduced.matches);
        BroadcastEffects.particles(gpu.particles,cameraFrame,clock,economy||compact&&!rich,reduced.matches,format);
        surface.update(gpu,cameraFrame,format,players,run,clock,compact&&!rich,economy,reduced.matches);
        const fieldHeight=host.clientHeight;
        let head,caption='';
        detailLevels(players,cameraFrame);
        for(const p of players){
            if(p===hero)continue;
            gpu.players.distant=p.distant;
            p.visualScale=cameraFrame.wide?FieldGuide.scale(cameraFrame,p,fieldHeight):1;
            gpu.players.anchor=gpu.shadows.anchor=p.visualScale>1?p:null;
            const pose=Footballers.actor(gpu,kits,states,p,ball,motionDt);
            gpu.players.anchor=gpu.shadows.anchor=null;
            // Привязка только на короткой фазе контакта. Не двигаем мяч
            // симуляции и не притягиваем к игроку уже улетевший пас.
            if(pose?.contact&&(!primaryContact||pose.contact.weight>primaryContact.weight))primaryContact=pose.contact;
            if(!run&&p.id===pitch.holder&&!pitch.walkout){
                head=pose.head;caption=p.n+'  '+p.id.name.split(' ').at(-1);
                if(!p.drive&&!p.air&&!p.strike&&!p.save&&!pose?.contact&&ball.h<.2&&hypot(ball.x-p.x,ball.z-p.z)<.33){
                    const carry=.42*p.visualScale*(1-(p.boot?.weight||0));
                    ball.x+=Math.sin(pose.yaw)*carry;ball.z+=Math.cos(pose.yaw)*carry;
                }
            }
        }
        gpu.players.distant=false;
        // Во всех ракурсах один контакт. Не подталкиваем мяч дважды,
        // когда нападающий и защитник одновременно тянутся к нему.
        if(primaryContact&&!cameraFrame.wide&&!ball.hit){
            const {point:[x,y,z],weight,boot,glove}=primaryContact;
            const dx=x-ball.x,dy=max(0,y-ball.radius)-ball.h,dz=z-ball.z;
            const limit=boot?.31:glove?.36:1.12;
            const blend=weight*clampv((limit-hypot(dx,dy,dz))/(limit*.48),0,1);
            ball.x+=dx*blend;ball.h+=dy*blend;ball.z+=dz*blend;
        }
        if(run||!establishing&&!pitch.walkout)Footballers.football(gpu,ball,spin);
        const project=gpu.render(cameraFrame);
        // На общем плане видны сами модели. Короткий указатель не закрывает футболиста.
        host.classList.toggle('wide-air',!!cameraFrame.wide);
        if(hero||establishing){marker.hidden=true;return;}
        if(cameraFrame.wide){
            const focus=players.find(p=>p.possession||p.focus||p.drive||!run&&p.id===pitch.holder);
            marker.hidden=!focus||!!pitch.walkout;
            if(!marker.hidden){
                const [u,v]=project([focus.x,2.12*focus.visualScale,focus.z]);
                marker.style.left=u+'%';marker.style.top=v+'%';
                marker.textContent='';
            }
            return;
        }
        const tag=!run&&$('football-field').querySelector('.ball-tag')?.textContent;
        marker.hidden=cameraFrame.wide||!(tag||caption);
        if(!marker.hidden){
            const [u,v]=project(tag?[ball.x,ball.h+2.55,ball.z]:head);
            marker.hidden=u<0||u>100||v<0||v>100;
            marker.style.left=clampv(u,14,86)+'%';marker.style.top=max(11,v)+'%';
            const title=tag||caption;
            if(marker.textContent!==title)marker.textContent=title;
        }
    }
    function frame(ts){try{draw(ts,null);}catch(e){fallback(e);}}
    function repaintReplay(run){
        if(!run?.sample)return;
        try{draw(run.elapsed,run);}catch(e){fallback(e);}
    }
    function invalidate(){dirty=true;view=null;}
    return {frame,beforeTick,enable,setQuality,get graphics(){return quality;},reset,detach,invalidate,repaintReplay,react,get available(){return prefs.view3d!==false&&!failed;}};
})();
