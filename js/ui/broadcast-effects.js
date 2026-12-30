// Время воспроизведения управляет монтажом и погодой. Случайные числа движка не используются.
const BroadcastEffects=(()=>{
    const {min,max,abs,sin,cos,hypot}=Math;
    const drops=Array.from({length:1050},(_,i)=>[
        (i*.7548776662)%1,(i*.569840291)%1,(i*.31415926)%1,(i*.1414213)%1
    ]);
    // Начало эпизода, выход к удару и полёт мяча. Для короткой записи оставляем два плана.
    function director(run,ball,format,aspect){
        const {clip,sample}=run,end=clip.frames.length-1,dir=clip.side==='team1'?1:-1;
        const t=sample.fraction;
        const strike=clip.frames.findLastIndex(f=>f.pose&&FootballMotion.shots.test(f.pose[1])||f.pose?.[1]==='header');
        const release=clampv((strike<0?end-1:strike)/end,.42,.8);
        const L=format.len/2, z=ball.z, x=ball.x, h=max(.84,ball.h+.15);
        const side=clip.frames[Math.max(0,strike<0?end-1:strike)].ball.y>50?-1:1;
        if(t<release*.53&&end>=4){
            // Высокая камера движется параллельно атаке, оставляя пространство для рывка.
            const d=format.rolling?14:23;
            return {eye:[x-dir*d*.36,d*.64,z+side*d],aim:[x+dir*1.25,h,z],
                lens:min(2.04+t*.65,aspect*1.85),shot:'build'};
        }
        if(t<release){
            // Проезд вдоль бровки. Всегда виден мяч, даже если его не успели принять.
            const a=t/release;
            return {eye:[x-dir*(5.2-a*2.7),2.25+.75*a,z+side*(8.4-1.6*a)],
                aim:[x+dir*.4,h,z],lens:min(2.17+a*.32,aspect*1.8),shot:'strike'};
        }
        // Задняя камера стоит за створом и видит реакцию вратаря с другой стороны сетки.
        const k=(t-release)/(1-release),near=abs(L-dir*x);
        const eye=[dir*(L+5.4),3.1+min(2,near*.1),side*(format.goalWidth*.52+1.6-k)];
        const aim=[x,h,z];
        return {eye,aim,lens:min(1.69+k*.48,aspect*1.7),shot:'goal'};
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
        const lum=1-(cloud?.06:0)-wet*.075+(type==='heat'?.028:0);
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
            if(distance<2.4||!frame.axes.visible({x,z}))continue;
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
