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
    function live(player){
        const seg=pitch.path[0];
        const at=pitch.poseTime||0;
        const shot=player.el?.strike3d,land=player.el?.landing3d;
        // Короткое касание перед ударом может занимать всего один шаг движка.
        // В таком случае замах начинается ещё при подлёте передачи.
        let remaining=seg?seg.dur-(seg.t||0):Infinity;
        for(let i=1;i<pitch.path.length&&remaining<=290;i++){
            const next=pitch.path[i],from=pitch.path[i-1];
            if(next.kick?.player===player&&shots.test(next.kick.action)){
                const time=-remaining/span(next.kick.action);
                if(time>=-1)return {strike:{...next.kick,time,gap:from.runUp ? .89:0,
                    yaw:Math.atan2(next.x-from.x,(next.y-from.y)*.648)}};
                break;
            }
            remaining+=next.dur;
        }
        if(shot&&shots.test(shot.action)&&at-shot.at<330)return {strike:{...shot,time:(at-shot.at)/330}};
        const stop=seg?.stop;
        if(stop?.player===player&&stop.action){
            const progress=clamp((seg.t/seg.dur-stop.delay)/(1-stop.delay));
            return {save:{...stop,progress}};
        }
        if(land&&at-land.at<680)return {save:{...land,progress:1+(at-land.at)/680}};
    }

    const tracks=new WeakMap();
    function analyse(frames,side){
        const actions=[];
        for(let i=0;i<frames.length-1;i++){
            const start=frames[i].midFlight?max(0,i-1):i;
            const end=min(frames.length-1,start+(frames[start+1]?.midFlight?2:1));
            const a=frames[start].ball,b=frames[end].ball;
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
        const focus=actions.findLast(a=>!saves.test(a.action))?.id??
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
            if(shots.test(a.action)&&t>=-.48&&t<=.75){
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
    return {styles,gait,swing,leap,live,replay,shots,saves};
})();
