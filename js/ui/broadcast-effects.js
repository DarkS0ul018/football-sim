// Время воспроизведения управляет монтажом и погодой. Случайные числа движка не используются.
const BroadcastEffects=(()=>{
    const {min,max,abs,sin,cos,hypot}=Math;
    const drops=Array.from({length:1050},(_,i)=>[
        (i*.7548776662)%1,(i*.569840291)%1,(i*.31415926)%1,(i*.1414213)%1
    ]);
    // Составляем монтажный лист один раз на запись, включая сейв перед добиванием.
    const edits=new WeakMap();
    function analyse(frames){
        const end=frames.length-1;
        let strike=-1,header=false,duel=-1,save=-1,touch=-1;
        for(let i=0;i<end;i++){
            const f=frames[i];
            if(f.contest)duel=i;
            if(f.contact)touch=i;
            for(const pose of [f.pose,f.rivalPose,f.extraPose]){
                if(!pose)continue;
                const action=pose[1];
                if(FootballMotion.saves.test(action))save=i;
                if(FootballMotion.shots.test(action)||action==='header'){
                    strike=f.midFlight?max(0,i-1):i;header=action==='header';
                }
            }
        }
        const shot=frames[max(0,strike<0?end-1:strike)];
        const release=clampv((strike<0?end-1:strike)/max(end,1),.38,.83);
        const first=end>=4&&release>=.48?clampv(release-.32,.22,release-.2):0;
        const plan={release,first,header,duel:duel>=0&&duel/end<=first+.06,
            carry:touch>=0&&touch/end<=first+.06,save:save>=0,side:shot.ball.y>50?-1:1};
        edits.set(frames,plan);
        return plan;
    }
    function director(run,ball,format,aspect){
        const {clip,sample}=run,dir=clip.side==='team1'?1:-1;
        const {release,first,header,duel,carry,save,side}=edits.get(clip.frames)||analyse(clip.frames);
        const t=sample.fraction,L=format.len/2,z=ball.z,x=ball.x,h=max(.78,ball.h+.15);
        const scale=format.rolling?.77:1;
        // Выдерживаем одну сторону оси атаки до удара.
        if(t<first){
            if(duel||carry){
                const d=(duel?7.4:10.4)*scale;
                return {eye:[x-dir*d*.57,duel?1.95:3.52,z+side*d],aim:[x+dir*.54,h,z],
                    lens:min(2.07+t*.5,aspect*1.93),shot:duel?'duel':'carry'};
            }
            const d=format.rolling?14:23;
            return {eye:[x-dir*d*.36,d*.64,z+side*d],aim:[x+dir*1.25,h,z],
                lens:min(2.04+t*.65,aspect*1.85),shot:'build'};
        }
        if(t<release){
            const u=(t-first)/(release-first),a=u*u*(3-2*u);
            const high=header||/^corner/.test(clip.type),spot=/^penalty/.test(clip.type);
            const dist=scale*(high?11.8:spot?5.8:8.6);
            const back=spot?6.7:5.2-a*2.7;
            return {eye:[x-dir*back,high?4.7:spot?1.49:2.28+.47*a,z+side*(dist-a)],
                aim:[x+dir*.4,high?max(1.47,h):h,z],lens:min(2.14+a*.32,aspect*1.8),shot:high?'header':'strike'};
        }
        const k=(t-release)/(1-release),near=abs(L-dir*x);
        if(!clip.score&&save){
            return {eye:[dir*(L-2.95),1.68+.46*k,side*(format.goalWidth*.5+5.9)],
                aim:[x,h,z],lens:min(1.82+.61*k,aspect*1.73),shot:'save'};
        }
        const eye=[dir*(L+5.4),3.1+min(2,near*.1),side*(format.goalWidth*.52+1.6-k)];
        return {eye,aim:[x,h,z],lens:min(1.69+k*.48,aspect*1.7),shot:'goal'};
    }
    function conditions(frame,weather,time,format,clock,reduced){
        const hall=!!format.futsal;
        const type=hall?'clear':weather||'clear';
        const wet=type==='storm'?1:type==='rain'?.74:0;
        const snow=type==='snow';
        const cloud=wet||snow||type==='cloudy';
        const lamps=hall?.56:time==='night'?1:time==='evening'?.56:wet*.42;
        const t=reduced?0:clock;
        // Медленное изменение общей экспозиции. Никаких вспышек при грозе.
        const cloudShadow=cloud&&!hall?.033*(1+sin(.22*t+.68*cos(t*.13)))*(1-lamps):0;
        const lum=1-(cloud?.06:0)-cloudShadow-wet*.075+(type==='heat'?.028:0);
        const blue=cloud?1.045:type==='heat'?.92:1;
        const focus=frame.reaction[1]+frame.reaction[2];
        frame.exposure=[lum,lum,lum*blue];
        frame.lights=[lamps,lamps*(.04*sin(.47*t)+.042*max(0,focus)),wet,snow?.29:0];
        frame.shadowStrength=1-.5*wet-(snow?.45:0);
        frame.weather=type;
        return type;
    }
    // Капли и хлопья движутся в координатах стадиона. Тест глубины скрывает их за трибунами и игроками.
    function particles(mesh,frame,clock,compact,reduced,format){
        mesh.reset();
        const type=frame.weather,snow=type==='snow',storm=type==='storm';
        if(reduced||format.futsal||(!snow&&!storm&&type!=='rain'))return;
        const {right,forward,vertical}=frame.axes;
        const [cx,cy,cz]=frame.eye;
        const w=format.len+12,b=format.wid+12;
        const count=Math.floor((storm?1050:snow?740:680)*(compact?.56:1));
        const ice=snow?[.96,.98,1,.85]:[.76,.89,1,storm?.48:.35];
        const gust=(storm?5.4:snow?1.16:2.1)*clock+.5*sin(clock*1.36);
        for(let i=0;i<count;i++){
            const [u,v,q,r]=drops[i],speed=snow?1.25+r:10+6*r;
            const y=10-((q*10+clock*speed)%10);
            const x=(u*w+gust+w)%w-w/2+(snow?.46*sin(clock*2+i):0);
            const z=(v*b+clock*.61)%b-b/2;
            const dx=x-cx,dy=y-cy,dz=z-cz;
            const distance=dx*forward[0]+dy*forward[1]+dz*forward[2];
            if(distance<2.4||abs(dx*right[0]+dz*right[2])*frame.axes.fx>distance+.5||
                abs(dx*vertical[0]+dy*vertical[1]+dz*vertical[2])*frame.lens>distance+1)continue;
            const size=clampv(distance/(frame.lens*(compact?380:740)),.007,.085);
            const radius=snow?size*1.24:size*.61;
            const point=(s,k)=>[x+right[0]*radius*s+(snow?vertical[0]*radius:-.09*(storm?2:1))*k,
                y+(snow?vertical[1]*radius:.17+.16*r)*k,z+right[2]*radius*s+(snow?vertical[2]*radius:-.025)*k];
            if(!snow&&y<.16){
                const a=(.16-y)*.9;
                mesh.quad([x-a,.028,z],[x,.028,z+a],[x+a,.028,z],[x,.028,z-a],ice);
            }else mesh.quad(point(-1,1),point(1,1),point(1,-1),point(-1,-1),ice);
        }
    }
    return {director,conditions,particles};
})();
