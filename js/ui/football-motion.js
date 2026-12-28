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
    const profiles=new WeakMap();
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
    // Сгибание коленей, толчок, полёт к створу, приземление на бок и подъём.
    function leap(action,progress,height){
        const contact=clamp(height/2.5)*2.5;
        const side=/^(parry|dive|tip)$/.test(action);
        const high=action==='tip',low=action==='low',split=action==='spread';
        const t=clamp(progress),land=clamp(progress-1);
        const launch=clamp((t-.16)/.84);
        const push=sin(PI*clamp(t/.29));
        const stand=smooth((land-.32)/.68);
        const reach=smooth(launch*1.35)*(1-stand);
        const floor=smooth(land/.39);
        const angle=high ? .89:1.41-.33*clamp(contact/2);
        const tilt=side?angle*smooth(launch)+(1.46-angle)*floor:0;
        const target=low ? .53:split ? .56:side?min(1.63,.37+contact*.63):max(.73,contact-1.11);
        const arc=side ? .35:low||split?0:.18;
        const apex=.93+(target-.93)*smooth(launch)+arc*sin(PI*launch)-.18*push;
        const hip=apex+((side ? .24:target)-apex)*floor;
        return {hip:hip+(.93-hip)*stand,tilt:tilt*(1-stand),push,reach,
            extend:side?reach*(high ? .85:1.17):0,legs:sin(PI*launch)*.33,
            arms:reach*(1-.64*floor),height:contact+(max(.32,min(contact,.52))-contact)*floor};
    }
    // Частота касаний зависит от техники, длины шага и оставшихся сил.
    function dribble(p,distance){
        const traits=playerTraits(p);
        const control=clamp(.19+.008*traits.dribble-.0028*(100-(p.fitness??100)));
        const spacing=(4.3-1.94*control)*styles[gait(p)].length;
        return {count:min(48,max(1,Math.round(distance/spacing))),left:traits.foot==='left',control};
    }
    function driving(profile,e,yaw){
        const cycle=clamp(e)*profile.count;
        const step=Math.floor(cycle),phase=cycle-step;
        const tap=1-smooth(Math.abs(phase-.22)/.22);
        const weight=smooth(cycle*5)*(1-smooth((cycle-profile.count+.44)/.44));
        return {yaw,tap:tap*weight,weight,control:profile.control,
            left:step%3===2?!profile.left:profile.left};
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
    function live(player){
        const seg=pitch.path[0];
        const at=pitch.poseTime||0;
        const shot=player.el?.strike3d,land=player.el?.landing3d;
        // Короткое касание перед ударом может занимать всего один шаг движка.
        // В таком случае замах начинается ещё при подлёте передачи.
        let remaining=seg?seg.dur-(seg.t||0):Infinity;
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
        if(shot?.action==='header'&&at-shot.at<340)return {air:aerial('header',(at-shot.at)/340,shot.yaw)};
        if(shot&&shots.test(shot.action)&&at-shot.at<330)return {strike:{...shot,time:(at-shot.at)/330}};
        const stop=seg?.stop;
        if(stop?.player===player&&stop.action){
            const progress=clamp((seg.t/seg.dur-stop.delay)/(1-stop.delay));
            return {save:{...stop,progress}};
        }
        if(land&&at-land.at<680)return {save:{...land,progress:1+(at-land.at)/680}};
        if(seg?.drive&&seg.carrier===player){
            return {drive:driving(seg.drive,seg.progress||0,Math.atan2(seg.x-seg.fromX,(seg.y-seg.fromY)*.648))};
        }
        if(seg?.chest===player&&seg.dur-seg.t<245){
            return {air:aerial('chest',(seg.t-seg.dur)/245,seg.chestYaw)};
        }
        const chest=player.el?.chest3d;
        if(chest&&seg?.settle===player)return {air:aerial('chest',clamp(seg.t/seg.dur),chest.yaw)};
        const fall=player.el?.fall3d;
        if(fall&&pitch.holder!==player){
            const progress=(at-fall.at)/(760+fall.impact*440);
            if(progress<1)return {fall:tumble(progress,fall.impact,fall.sign)};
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
                const [index,action,sign,amount,control]=frames[i].contact;
                const p=frames[i].players[index];
                const origin=action==='chest'?frames[max(0,i-1)].ball:b;
                if(p)actions.push({id:p.id,start:i,end:i+1,action,sign,amount,control,
                    yaw:Math.atan2(origin.x-a.x,(origin.y-a.y)*.648)});
            }
            for(const pose of [frames[i].pose,frames[i].rivalPose]){
                if(!pose)continue;
                const [index,action,sign,left]=pose;
                const p=frames[i].players[index];
                if(!p||!(shots.test(action)||action==='header'||saves.test(action)))continue;
                const gap=Math.hypot((p.x-a.x)*1.05,(p.y-a.y)*.68);
                actions.push({id:p.id,start,end,action,sign,left,gap,yaw:Math.atan2(b.x-a.x,(b.y-a.y)*.648),height:(b.height||0)/8+.19});
            }
        }
        // Старая реконструкция может не хранить ни позу, ни имя игрока.
        const last=frames.at(-2);
        const focus=actions.findLast(a=>shots.test(a.action)||a.action==='header')?.id??
            last.players.filter(p=>p.s===side).sort((a,b)=>
                Math.hypot(a.x-last.ball.x,a.y-last.ball.y)-Math.hypot(b.x-last.ball.x,b.y-last.ball.y))[0]?.id;
        const track={focus,actions};tracks.set(frames,track);
        return track;
    }
    function replay(run){
        const frames=run.clip.frames;
        const {focus,actions}=tracks.get(frames)||analyse(frames,run.clip.side);
        const pos=frames.indexOf(run.sample.from)+run.sample.progress;
        const moves=new Map();
        let subject=focus;
        for(const a of actions){
            const t=pos-a.start;
            if(a.action==='drive'&&t>=0&&t<1){
                moves.set(a.id,{drive:driving({left:a.sign<0,count:a.amount,control:a.control},t,a.yaw)});
            }else if(a.action==='fall'&&t>=0&&t<1.6){
                moves.set(a.id,{fall:tumble(t/1.6,a.amount,a.sign)});
            }else if((a.action==='header'||a.action==='chest')&&t>=-.65&&t<=1){
                moves.set(a.id,{air:aerial(a.action,t<0?t/.65:t,a.yaw)});
            }else if(shots.test(a.action)&&t>=-.48&&t<=.75){
                moves.set(a.id,{strike:{...a,time:t<0?t/.48:t/.75}});
            }else if(saves.test(a.action)&&t>=0&&pos<=a.end+.9){
                const progress=pos>a.end?1+(pos-a.end)/.9:clamp((t/(a.end-a.start)-.14)/.86);
                moves.set(a.id,{save:{...a,progress}});
                // В повторе сейва после проводки переходим на вратаря.
                if(!run.clip.score&&progress>.34)subject=a.id;
            }
        }
        return {focus:subject,moves};
    }
    return {styles,gait,swing,leap,dribble,driving,aerial,tumble,live,replay,shots,saves};
})();
