// Позы привязаны к точке касания. Изменять исход эпизода и координаты
// симуляции здесь нельзя. В эфире часы стоят на паузе, в записи доступны в обе стороны.
const FootballMotion=(()=>{
    const {sin,PI,min,max}=Math;
    const clamp=t=>max(0,min(1,t));
    const smooth=t=>{t=clamp(t);return t*t*(3-2*t);};
    const styles=[
        // Обычный, частый шаг, длинный шаг, силовой бег, приставной шаг вратаря.
        {length:1,lift:1,lean:1,arms:1,turn:1,bob:1},
        {length:.84,lift:.88,lean:1.18,arms:.83,turn:1.1,bob:.7},
        {length:1.13,lift:1.06,lean:.8,arms:1.09,turn:.89,bob:1.12},
        {length:1.04,lift:1.12,lean:1.22,arms:1.2,turn:1.16,bob:1.04},
        {length:.81,lift:.65,lean:.83,arms:.63,turn:.56,bob:.62}
    ];
    const profiles=new WeakMap(),looks=new WeakMap();
    // Личность остаётся той же при смене соперника, номера или стороны поля.
    function appearance(p){
        if(!looks.has(p)){
            // Младшие 16 бит сохраняют прежнюю внешность в старых повторах.
            const seed=Math.round(hashString('kit:'+(p.playerId||p.name||p.number))*65535);
            const cm=typeof PLAYER_HEIGHTS==='undefined'?0:PLAYER_HEIGHTS[p.playerId]||0;
            looks.set(p,seed+65536*cm);
        }
        return looks.get(p);
    }
    function gait(player){
        if(!player)return 0;
        if(player.position==='GK')return 4;
        if(profiles.has(player))return profiles.get(player);
        const key=player.playerId||player.name||String(player.number);
        const variation=hashString('run:'+key);
        const dribble=playerTraits(player).dribble;
        const pace=skillEdge(player,'pac');
        const style=dribble>=66&&variation<.85?1:
            pace>3||variation>.79?2:player.positionDetail==='CB'||variation<.32?3:0;
        profiles.set(player,style);
        return style;
    }
    const shots=/^(strike|volley|lowDrive|power|placed|curl|chip)$/;
    const saves=/^(dive|tip|parry|catch|low|spread)$/;
    const span=action=>action==='power'?290:action==='volley'?210:action==='placed'?175:225;
    // Отрицательное время — замах, ноль — отрыв мяча, положительное — проводка.
    function swing(action,time){
        const power=action==='power',volley=action==='volley',chip=action==='chip';
        const curl=action==='curl'||action==='placed';
        const weight=time<0?smooth((time+1)*1.8):1-smooth((time-.28)/.72);
        const load=weight*(1-smooth((time+.47)/.47));
        const through=weight*smooth(time/.33);
        const impact=weight-load;
        return {weight,load,through,open:curl ? .23*impact:0,
            reach:impact*(volley ? .64:chip ? .37:.5)+through*(chip ? .11:.26)-load*(power ? .71:curl ? .38:.56),
            lift:load*(power ? .49:.31)+through*(power ? .62:chip ? .35:.46)+impact*(volley ? .79:.042),
            rotation:load*(power ? .58:.36)-impact*.25-through*.21};
    }
    // У приёма стопа уходит назад вместе с мячом. В одно касание
    // замах короче, чем у передачи с места. Ноль совпадает с контактом.
    function boot(action,time,yaw,left,gap=0){
        const trap=action==='trap',quick=action==='quick';
        const weight=1-smooth(Math.abs(time));
        const back=smooth(-time),after=smooth(time);
        const reach=trap ? .29+.12*back-.22*after : .29-(quick ? .35:.64)*back+(quick ? .2:.32)*after;
        return {action,yaw,left,gap,weight,reach,lift:.052+(trap ? .04:.13)*Math.abs(time),
            touch:1-smooth(Math.abs(time)/(trap ? .39:.18))};
    }
    // Сгибание коленей, толчок, полёт к створу, приземление на бок и подъём.
    function leap(action,progress,height){
        const contact=clamp(height/2.5)*2.5;
        const side=/^(parry|dive|tip)$/.test(action);
        const high=action==='tip',low=action==='low',split=action==='spread';
        const t=clamp(progress),land=clamp(progress-1);
        const launch=clamp((t-.16)/.84);
        const push=sin(PI*clamp(t/.34))**2;
        const stand=smooth((land-.38)/.62);
        const reach=smooth(launch*1.31)*(1-stand);
        const floor=smooth(land/(high ? .51:.37));
        const angle=high ? .79:1.47-.66*smooth(contact/2.5);
        const tilt=side?angle*smooth(launch)+(1.43-angle)*floor:0;
        const target=low ? .49:split ? .53:side?min(1.74,.34+contact*.6):max(.73,contact-1.01);
        const arc=side ? .28:low||split?0:.1;
        const apex=.84+(target-.84)*smooth(launch)+arc*sin(PI*launch)-.13*push;
        const hip=apex+((side ? .25:min(.8,target))-apex)*floor;
        const brace=sin(PI*smooth((land-.27)/.6));
        return {hip:hip+(.84-hip)*stand-.05*brace,tilt:tilt*(1-stand),push,reach,brace,
            extend:side?1.03*sin(angle)*smooth(launch)*(1-stand):0,legs:sin(PI*launch)*.33,
            arms:reach*(1-.48*floor),height:contact+(max(.32,min(contact,.54))-contact)*floor,
            contact:smooth((t-.8)/.2)*(1-smooth(land/.14))};
    }
    // Если добивают до подъёма, второй толчок начинается с опорной руки
    // и колена. Положение перчаток к моменту контакта задаёт уже новый удар.
    function keeperPose(save){
        const pose=leap(save.action,save.progress,save.height);
        const previous=save.previous;
        if(!previous||save.progress>=.65)return pose;
        const prior=leap(previous.action,previous.progress,previous.height);
        const weight=1-smooth(save.progress/.65);
        for(const key of ['hip','tilt','extend','reach','brace','push','arms','legs','height']){
            const direction=(key==='tilt'||key==='extend')&&previous.sign!==save.sign?-1:1;
            pose[key]+=(prior[key]*direction-pose[key])*weight;
        }
        return pose;
    }
    // Частота касаний зависит от техники, длины шага и оставшихся сил.
    function dribble(p,distance,context={}){
        const traits=playerTraits(p);
        const {pressure=0,wet=false,side=0,scale=1}=context;
        const control=clamp(.19+.008*traits.dribble-.0028*(100-(p.fitness??100))-(wet?.07:0));
        const spacing=(4.3-1.94*control)*styles[gait(p)].length*
            (1-.36*pressure)*(wet?.9:1)*(pressure<.15&&distance>8?1.14:1);
        // В тесноте мяч ведут дальней от соперника ногой. На малом поле
        // физическая дистанция короче, но и шаг при ведении меньше.
        const count=min(48,max(1,Math.round(distance*Math.sqrt(scale)/spacing)));
        const left=pressure>.48 && side!==0 ? side<0 : traits.foot==='left';
        return {count,left,control,pressure};
    }
    // Одна фаза шага и для бутсы, и для мяча. Прибавка к скорости
    // максимальна сразу после касания, а суммарная дистанция не меняется.
    function push(profile,e){
        if(e<=0||e>=1)return 0;
        const w=2*PI*profile.count;
        const power=.64-.17*profile.control-.13*profile.pressure;
        return power*(sin(w*e-.59*PI)+sin(.59*PI))/w;
    }
    function driving(profile,e,yaw){
        const cycle=clamp(e)*profile.count;
        const step=Math.floor(cycle),phase=cycle-step;
        const tap=1-smooth(Math.abs(phase-.22)/.22);
        const weight=smooth(cycle*5)*(1-smooth((cycle-profile.count+.44)/.44));
        return {yaw,tap:tap*weight,weight,control:profile.control,
            left:profile.pressure>.48?profile.left:step%3===2?!profile.left:profile.left};
    }
    function aerial(kind,time,yaw){
        const weight=1-smooth(Math.abs(time));
        const header=kind==='header';
        return {kind,time,yaw,weight,
            lift:header?max(0,1-time*time):0,
            lean:weight*(header?-.18+.57*smooth((time+.48)/.7):-.28+.51*smooth((time+.05)/.72)),
            contact:1-smooth(Math.abs(time)/(header ? .19:.34))};
    }
    function tumble(progress,impact,sign){
        const down=smooth((progress-.06)/.39);
        const up=smooth((progress-.58)/.42);
        const weight=down*(1-up);
        return {weight,sign,tilt:sign*weight*(1.18+.31*impact),
            tuck:sin(PI*clamp(progress/.36))*.32+sin(PI*clamp((progress-.62)/.38))*.25,
            brace:smooth(progress/.28)*(1-smooth((progress-.73)/.27))};
    }
    // Ноль — общая точка контакта. Вход, инерция и подъём занимают
    // разное время у защитника и игрока с мячом.
    function contest(event,defender,ms){
        const {action,sign,impact,direction,stumble}=event;
        const slide=action==='tackle',body=action==='shoulder';
        const prepare=slide?340:body?300:215;
        const recover=defender&&slide?760:stumble&&!defender?500:360;
        if(ms<=-prepare||ms>=recover)return null;
        const pre=clamp(1+ms/prepare),post=clamp(ms/recover);
        const brace=smooth(pre)*(1-smooth(post));
        const recoil=sin(PI*smooth(post))*(.28+impact*.72);
        const weight=body?brace:0;
        const stretch=defender&&!body?smooth((pre-.23)/.77)*(1-smooth(post*1.52)):0;
        return {action,defender,sign,direction,brace,impact,stretch,
            slide:defender&&slide?smooth(pre)*(1-smooth((post-.24)/.76)):0,
            touch:defender&&!body?1-smooth(Math.abs(ms)/(slide?85:55)):0,
            push:(defender?-1:1)*(.24*weight-.18*recoil),
            bank:(defender?1:-1)*sign*direction*(.23*weight-.21*recoil),
            twist:sign*direction*(defender?1:-1)*(.42*weight+.24*stretch),
            stumble:!defender&&stumble?recoil:0,
            slideOn:slide&&defender?recoil:0};
    }
    // Встреча с верховым мячом привязана к времени его прилёта.
    // Проигравший дуэль запаздывает и не тянет мяч за головой.
    function jumpForBall(player,contest,ms){
        const {attacker,defender,winner,duel,direction}=contest;
        if(!duel || (player!==attacker&&player!==defender))return null;
        const attacking=player===attacker;
        const timing=attacking?duel.attackTime:duel.defenseTime;
        const peak=attacking?duel.height:duel.defenderHeight;
        const error=winner===player?0:45+85*(1-timing);
        const t=(ms-error)/(ms<error?245+timing*90:348);
        if(t< -1 || t>1)return null;
        const pose=aerial('header',t,(attacking?direction:-direction)*PI/2);
        pose.lift*=max(.5,min(1.38,(peak-1.77)/.39));
        if(winner!==player)pose.contact=0;
        return pose;
    }
    function live(player,at=pitch.poseTime||0){
        const seg=pitch.path[0];
        const now=pitch.poseTime||0;
        const lag=max(0,now-at);
        const elapsed=max(0,(seg?.t||0)-lag);
        const shot=player.el?.strike3d,land=player.el?.landing3d;
        const landing=player.el?.airLanding;
        const jump=seg?.aerial?jumpForBall(player,seg.aerial,elapsed-seg.dur)
            :landing && landing.at<=now && at-landing.at<500?jumpForBall(player,landing.contest,at-landing.at):null;
        if(jump)return {air:jump};
        // Короткое касание перед ударом может занимать всего один шаг движка.
        // В таком случае замах начинается ещё при подлёте передачи.
        let remaining=seg?seg.dur-elapsed:Infinity;
        for(let i=1;i<pitch.path.length&&remaining<=290;i++){
            const next=pitch.path[i],from=pitch.path[i-1];
            if(next.kick?.player===player&&next.kick.action==='header'){
                return {air:aerial('header',-remaining/290,Math.atan2(next.x-from.x,(next.y-from.y)*.648))};
            }
            if(next.kick?.player===player&&shots.test(next.kick.action)){
                const time=-remaining/span(next.kick.action);
                if(time>=-1)return {strike:{...next.kick,time,gap:from.runUp ? .89:0,
                    yaw:Math.atan2(next.x-from.x,(next.y-from.y)*.648)}};
                break;
            }
            remaining+=next.dur;
        }
        // Рендер может отставать на долю шага. Событие из будущего
        // относительно самих часов поля относится к прежней шкале времени.
        if(shot&&shot.at<=now){
            const age=max(0,at-shot.at);
            if(shot.action==='header'&&age<340)return {air:aerial('header',age/340,shot.yaw)};
            if(shots.test(shot.action)&&age<330)return {strike:{...shot,time:age/330}};
        }
        const stop=seg?.stop;
        if(stop?.player===player&&stop.action){
            const progress=clamp((elapsed/seg.dur-stop.delay)/(1-stop.delay));
            const previous=land && land.at<=now && at-land.at<land.duration?
                {...land,progress:1+clamp((at-land.at)/land.duration)}:null;
            return {save:{...stop,progress,previous}};
        }
        if(land&&land.at<=now&&at-land.at<land.duration){
            return {save:{...land,progress:1+clamp((at-land.at)/land.duration)}};
        }
        const challenge=seg?.contest;
        if(challenge&&(challenge.back===player||challenge.runner===player)){
            const duel=contest(challenge,challenge.back===player,elapsed-seg.dur);
            if(duel)return {duel};
        }
        const recent=player.el?.contest3d;
        const duel=recent&&recent.at<=now&&contest(recent,recent.defender,at-recent.at);
        const fall=player.el?.fall3d;
        if(fall&&fall.at<=now&&pitch.holder!==player){
            const progress=max(0,at-fall.at)/(760+fall.impact*440);
            if(progress<1)return {fall:tumble(progress,fall.impact,fall.sign),duel};
        }
        if(duel)return {duel};
        if(seg?.drift?.holder===player && elapsed<seg.leadMs-170){
            const {drive,yaw}=seg.drift;
            return {drive:driving(drive,elapsed/seg.leadMs,yaw)};
        }
        if(seg?.drive&&seg.carrier===player){
            const e=seg.prevProgress==null?seg.progress||0:seg.progress+(seg.prevProgress-seg.progress)*clamp(lag*.06);
            return {drive:driving(seg.drive,e,seg.drive.yaw??Math.atan2(seg.x-seg.fromX,(seg.y-seg.fromY)*.648))};
        }
        if(seg?.chest===player&&seg.dur-seg.t<245){
            return {air:aerial('chest',(elapsed-seg.dur)/245,seg.chestYaw)};
        }
        const chest=player.el?.chest3d;
        if(chest&&chest.at<=now&&seg?.settle===player)return {air:aerial('chest',clamp(elapsed/seg.dur),chest.yaw)};
        if(seg?.waitingPasser===player&&elapsed<seg.leadMs&&seg.leadMs-elapsed<170){
            return {boot:boot('pass',(elapsed-seg.leadMs)/170,Math.atan2(seg.x-seg.fromX,(seg.y-seg.fromY)*.648),
                playerTraits(player).foot==='left')};
        }
        const receiving=seg?.groundReceiver===player&&seg.distance>.7;
        if((receiving||seg?.preparingPass===player)&&seg.dur-elapsed<170){
            const next=pitch.path[1];
            const left=(seg.receivingFoot||playerTraits(player).foot)==='left';
            if(next?.pass&&next.groundReceiver!==player){
                const quick=next.quick===player;
                const gap=receiving?0:Math.hypot((player.x-seg.x)*(pitch.sim?.format?.len||105)/100,(player.y-seg.y)*(pitch.sim?.format?.wid||68)/100);
                return {boot:boot(quick?'quick':'pass',(elapsed-seg.dur)/(quick?100:170),
                    Math.atan2(next.x-seg.x,(next.y-seg.y)*.648),left,gap)};
            }
            if(receiving)return {boot:boot('trap',(elapsed-seg.dur)/170,Math.atan2(seg.fromX-seg.x,(seg.fromY-seg.y)*.648),left)};
        }
        const hit=player.el?.boot3d;
        if(hit&&hit.at<=now&&at-hit.at<hit.duration){
            return {boot:boot(hit.action,max(0,at-hit.at)/hit.duration,hit.yaw,hit.left,hit.gap)};
        }
        const bump=player.el?.bump3d;
        if(bump&&bump.at<=now&&at-bump.at<310){
            return {bump:{...bump,weight:bump.force*sin(PI*smooth((at-bump.at)/310))}};
        }
    }

    const tracks=new WeakMap();
    function analyse(frames,side){
        const actions=[];
        for(let i=0;i<frames.length-1;i++){
            const start=frames[i].midFlight?max(0,i-1):i;
            const end=min(frames.length-1,start+(frames[start+1]?.midFlight?2:1));
            const a=frames[start].ball,b=frames[end].ball;
            if(frames[i].contact){
                const [index,action,sign,amount,control,pressure]=frames[i].contact;
                const p=frames[i].players[index];
                const origin=action==='chest'?frames[max(0,i-1)].ball:b;
                if(p)actions.push({id:p.id,start:i,end:i+1,action,sign,amount,control,pressure,
                    yaw:Math.atan2(origin.x-a.x,(origin.y-a.y)*.648)});
            }
            for(const pose of [frames[i].pose,frames[i].rivalPose,frames[i].extraPose]){
                if(!pose)continue;
                const [index,action,sign,left,method]=pose;
                const p=frames[i].players[index];
                if(!p||!(shots.test(action)||action==='header'||action==='aerial'||saves.test(action)||/^(pass|quick|trap)$/.test(action)))continue;
                const fromBall=action==='trap'?frames[max(0,start-1)].ball:b;
                const gap=Math.hypot((p.x-a.x)*1.05,(p.y-a.y)*.68);
                const keeper=saves.test(action)&&frames[end].players.find(q=>q.id===p.id);
                const saved=!!keeper&&Math.hypot((b.x-keeper.x)*1.05,(b.y-keeper.y)*.68)<.8;
                actions.push({id:p.id,start,end,action,sign,left,method,gap,saved,yaw:Math.atan2(fromBall.x-a.x,(fromBall.y-a.y)*.648),height:(b.height||0)/8+.19});
            }
        }
        // Старая реконструкция может не хранить ни позу, ни имя игрока.
        const last=frames.at(-2);
        const focus=actions.findLast(a=>shots.test(a.action)||a.action==='header')?.id??
            last.players.filter(p=>p.s===side).sort((a,b)=>
                Math.hypot(a.x-last.ball.x,a.y-last.ball.y)-Math.hypot(b.x-last.ball.x,b.y-last.ball.y))[0]?.id;
        const contests=[];
        frames.forEach((f,i)=>{
            if(!f.contest)return;
            const [back,runner,action,sign,impact,stumble,direction]=f.contest;
            if(f.players[back])contests.push({i,action,sign,impact,stumble,direction,
                back:f.players[back].id,runner:f.players[runner]?.id});
        });
        const track={focus,actions,contests};tracks.set(frames,track);
        return track;
    }
    function replay(run){
        const frames=run.clip.frames;
        const {focus,actions,contests}=tracks.get(frames)||analyse(frames,run.clip.side);
        const pos=frames.indexOf(run.sample.from)+run.sample.progress;
        const moves=new Map();
        let subject=focus;
        for(const a of actions){
            const t=pos-a.start;
            if(a.action==='drive'&&t>=0&&t<1){
                moves.set(a.id,{drive:driving({left:a.sign<0,count:a.amount,control:a.control,pressure:a.pressure},t,a.yaw)});
            }else if(a.action==='fall'&&t>=0&&t<1.6){
                moves.set(a.id,{fall:tumble(t/1.6,a.amount,a.sign)});
            }else if(a.action==='aerial'&&pos>=a.end-.55&&pos<a.end+.55){
                const pose=aerial('header',(pos-a.end)/.55,a.yaw);
                pose.contact=0;
                moves.set(a.id,{air:pose});
            }else if((a.action==='header'||a.action==='chest')&&t>=-.65&&t<=1){
                moves.set(a.id,{air:aerial(a.action,t<0?t/.65:t,a.yaw)});
            }else if(/^(pass|quick|trap)$/.test(a.action)&&t>=-.25&&t<=.35&&!moves.has(a.id)){
                moves.set(a.id,{boot:boot(a.action,t<0?t/.25:t/.35,a.yaw,a.left,a.gap)});
            }else if(shots.test(a.action)&&t>=-.48&&t<=.75){
                moves.set(a.id,{strike:{...a,time:t<0?t/.48:t/.75}});
            }else if(saves.test(a.action)&&t>=0&&pos<=a.end+.9){
                const progress=pos>a.end?1+(pos-a.end)/.9:clamp((t/(a.end-a.start)-.14)/.86);
                const previous=moves.get(a.id)?.save;
                moves.set(a.id,{save:{...a,progress,previous,saved:a.saved&&(!run.clip.score||a.end<frames.length-1)}});
                // В повторе сейва после проводки переходим на вратаря.
                if(!run.clip.score&&progress>.34)subject=a.id;
            }
        }
        for(const c of contests){
            for(const id of [c.back,c.runner]){
                if(id==null)continue;
                const duel=contest(c,id===c.back,(pos-c.i)*800);
                const prior=moves.get(id);
                // Контакт плечом и удар с лёта могут попасть в один кадр.
                if(duel)moves.set(id,{...prior,duel});
            }
        }
        return {focus:subject,moves};
    }
    return {styles,gait,appearance,swing,boot,leap,keeperPose,dribble,driving,push,aerial,jumpForBall,tumble,contest,live,replay,shots,saves};
})();
