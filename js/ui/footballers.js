// Скелет в локальных координатах игрока. Шаг следует пройденному пути,
// голень и бедро сходятся в колене по положению опорной стопы.
const Footballers = (() => {
    const {add,rgb,white,unit,cross}=ArenaGL;
    const {sin,cos,atan2,PI,min,max,hypot}=Math;
    const ink=rgb('#151a27'),ice=rgb('#c1f9ff'),gold=rgb('#ffcf35');
    const skin=['#a46042','#f5bd92','#d5946c','#713e30','#eab089','#c37c52'].map(rgb);
    const hair=['#201914','#322019','#17141a','#5a3927','#241e18','#aa7645'].map(rgb);
    const boots=[ink,white,rgb('#ff562c'),gold,ice];
    const shirt=[[0,.167,.112,.7],[.32,.161,.11],[.73,.208,.133],[.93,.222,.12],[1,.111,.084,1.15]];
    const shorts=[[0,.179,.119,.7],[.57,.196,.137],[1,.172,.12]];
    const head=[[0,.066,.089,.77],[.27,.101,.117],[.72,.109,.118],[1,.075,.08]];
    const cap=[[0,.108,.122],[.68,.105,.119,1.15],[1,0,0]];
    const thigh=[[0,.087],[.65,.083],[1,.064]];
    const sock=[[0,.064],[.26,.072],[.86,.043],[1,.05,.05,.78]];
    const shoe=[[0,.048,.057],[.63,.065,.052],[1,.052,.04]];
    const arm=[[0,.058],[.36,.055],[1,.035]];
    const stretch=[[0,.062],[1,.053]];
    const glove=[[0,.048],[.64,.072],[1,.039]];
    const palm=[[0,.033],[.72,.044],[1,.024]];
    const kicks=/^(strike|volley|lowDrive|power|placed|curl|chip|pass|quick|fakeShot|poke|intercept|block|trap)$/;
    const dives=/^(parry|tip|dive)$/;
    function uniforms(match){
        const entries=Object.entries(getMatchKits(match));
        const kits={ref:{jersey:gold,trim:ink,shorts:ink,socks:ink,ink}};
        for(const [key,k] of entries){
            const jersey=rgb(k.primary),trim=rgb(k.secondary);
            const keeper=key.startsWith('gk');
            kits[key]={jersey,trim,ink:k.text==='#111'?ink:white,
                shorts:keeper?ink:trim,socks:jersey};
        }
        return kits;
    }

    function actor(g,kits,states,p,ball,dt){
        const {id,x,z,side,gk,action='',left,sign=1,t=0}=p;
        const kit=kits[gk?(side==='team1'?'gk1':'gk2'):side];
        const away=side==='team2',home=away?-1:1;
        const seed=p.seed;
        const m=g.players;
        let s=states.get(id);
        if(!s){
            s={x,z,yaw:p.entering?0:home*PI/2,speed:0,phase:seed*.71};
            states.set(id,s);
        }
        const dx=x-s.x,dz=z-s.z,travel=hypot(dx,dz);
        const speed=dt?min(8,travel/dt):0;
        s.x=x;s.z=z;
        s.speed+=(speed-s.speed)*(1-Math.exp(-dt*12));
        const run=min(1,s.speed/6);
        const moving=travel>.008&&s.speed>.45;
        const near=hypot(ball.x-x,ball.z-z);
        const watch=near<16&&near>.45;
        const faceBall=atan2(ball.x-x,ball.z-z);
        const keeper=gk&&near<24;
        const look=p.entering&&!moving?0:gk&&dives.test(action)?home*PI/2:keeper?faceBall:moving?atan2(dx,dz)
            :watch?faceBall:s.speed<.1?home*PI/2:s.yaw;
        const delta=atan2(sin(look-s.yaw),cos(look-s.yaw));
        const turn=max(-dt*9,min(dt*9,delta*(1-Math.exp(-dt*12))));
        s.yaw+=turn;
        s.phase+=min(travel*2*PI/(1.46+run*1.77),dt*2*PI*2.85);
        const pulse=sin(PI*t),jump=/^(aerial|header)$/.test(action)?pulse:0;
        const dive=dives.test(action)?pulse*home*sign:0;
        const low=action==='low'?pulse:0;
        const spread=action==='spread'?pulse:0;
        const slide=action==='tackle'?pulse:0;
        const feint=/^(stepover|bodyFeint|jockey|shield|shoulder)$/.test(action)?pulse*sign:0;
        const stumble=action==='stumble'?pulse:0;
        const cheer=action==='celebrate'?pulse:0;
        const kick=kicks.test(action)?pulse:0;
        const yaw=s.yaw+feint*.44+(action==='turn'?t*2*PI:0);
        const tilt=(action==='tip' ? .74:1.36)*dive+.21*feint-turn*.24;
        const scale=(1.09+(seed%7)*.012);
        const cosY=cos(yaw),sinY=sin(yaw),cosT=cos(tilt),sinT=sin(tilt);
        const right=[cosY*cosT,sinT,-sinY*cosT];
        const stride=run*(1-max(slide,jump,Math.abs(dive),kick*.83,spread));
        const ready=keeper ? .12*(1-run) : 0;
        const drop=.58*slide+.31*low+.27*spread+.15*stumble+ready;
        const hip=.92-drop+.39*jump+.08*stride*(.35-cos(2*s.phase))+(action==='tip' ? .35:-.26)*Math.abs(dive);
        const root=hip*scale;
        function joint(u,h,v){
            const r=(u*cosT-(h-hip)*sinT)*scale;
            return [x+r*cosY+v*scale*sinY, max(.035,root+(u*sinT+(h-hip)*cosT)*scale), z-r*sinY+v*scale*cosY];
        }
        const lean=.04+stride*.134+low*.28+stumble*.29+jump*.13-slide*.38+ready*.8;
        const body=(u,h,v)=>joint(u,hip+h,v+lean*h*1.7);
        const chest=body(0,.61,0);
        g.shadows.shadow(x,z,.63+Math.abs(dive),.47,.72-.4*jump);
        g.shadows.shadow(x+.44,z+.38,1.18,.92,.35);
        m.body(body(0,-.078,0),body(0,.12,0),shorts,kit.shorts,right,10);
        m.body(body(0,.07,0),chest,shirt,kit.jersey,right,10);
        m.rod(body(0,.59,0),body(0,.65,0),.10,kit.trim);
        const hue=skin[seed%skin.length];
        m.rod(chest,body(0,.72,.01),.076,hue);
        const gaze=watch?sin(faceBall-yaw)*.042:0;
        m.body(body(0,.66,.021),body(gaze,.89,.035),head,hue,right,9);
        m.body(body(gaze,.81,.032),body(gaze,.93,.02),cap,hair[(seed*7+3)%hair.length],right,9);
        // Лицо, виски, брови и нос читаются в момент приветствия.
        if(p.entering||cheer){
            for(const side of [-1,1]){
                const u=gaze*.55+side*.041;
                m.quad(body(u-.019,.797,.143),body(u+.019,.797,.143),
                    body(u+.018,.779,.143),body(u-.018,.779,.143),ink);
                m.rod(body(gaze+side*.098,.797,.027),body(gaze+side*.098,.76,.027),.018,hue);
            }
            m.rod(body(gaze,.769,.133),body(gaze,.742,.16),.017,hue);
        }
        const number=Number(p.n);
        if(number>0&&number<100){
            m.quad(body(.133,.505,-.15),body(-.133,.505,-.15),body(-.133,.216,-.15),body(.133,.216,-.15),
                kit.ink,[number%32*48,1856+48*Math.floor(number/32),48,48]);
        }
        m.quad(body(.055,.514,.15),body(.127,.514,.15),body(.12,.441,.15),body(.061,.441,.15),kit.trim);
        for(const d of [-1,1]){
            const a=s.phase+(d<0?PI:0);
            const swing=cos(a)*stride;
            const active=left?d===-1:d===1;
            const foot=active?kick:0;
            const kickHeight=action==='volley' ? .88:/^(pass|trap|quick|poke)$/.test(action) ? .16:.47;
            const hit=action==='fakeShot'?-.38:action==='trap' ? .29:.77;
            const leg=body(d*.107,0,0);
            let u=d*(.133+ready+.34*spread+.12*slide+.07*foot);
            if(action==='stepover'&&active)u+=.29*sin(2*PI*t);
            const reach=.45*swing+foot*hit+.73*slide+.24*jump+(d===1 ? .06:-.055)*low;
            const lift=.085+stride*.32*max(0,-sin(a))+.2*jump+foot*kickHeight+.07*slide;
            const ankle=joint(u,lift,reach);
            // Обратная кинематика колена. Опорная стопа остаётся у газона.
            const axis=add(ankle,leg,-1);
            const knee=add(add(leg,axis,.5),unit(cross(axis,right)),Math.sqrt(max(.002,.447**2-.25*ArenaGL.dot(axis,axis))));
            m.body(leg,knee,thigh,hue,right);
            m.body(leg,add(leg,add(knee,leg,-1),.63),[[0,.106],[.81,.112],[1,.107,.107,.74]],kit.shorts,right);
            const top=add(knee,add(ankle,knee,-1),.088);
            m.rod(knee,top,.061,hue);
            m.body(top,ankle,sock,kit.socks,right);
            m.rod(top,add(top,add(ankle,top,-1),.105),.069,kit.trim);
            m.body(joint(u,lift,reach-.059),joint(u,lift-.026+foot*.12,reach+.207),shoe,boots[seed%5],right);
            // Плечо опережает бедро противоположной ноги.
            const raise=max(cheer,Math.abs(dive),action==='throwIn'?pulse:0);
            const catchBall=/^(catch|parry|rollOut)$/.test(action)?pulse:0;
            const out=.078+.155*jump+.32*cheer+.19*spread+.17*kick+.18*Math.abs(feint)+ready*.9;
            const shoulder=body(d*.196,.524,-.028*swing);
            const elbow=joint(d*(.233+out*.62),hip+.218+.55*raise+.1*run+.13*catchBall,lean-.25*swing-.053+.25*catchBall);
            const hand=joint(d*(.203+out),hip-.039+.29*run*(1-raise)+.45*catchBall*(1-raise)+1.12*raise+.22*jump,lean+.116-.36*swing+.13*run+.39*catchBall+.24*low);
            const cuff=add(shoulder,add(elbow,shoulder,-1),.67);
            m.body(shoulder,elbow,stretch,gk?kit.jersey:hue,right);
            m.body(shoulder,cuff,[[0,.075],[.19,.089],[1,.077]],kit.jersey,right);
            m.rod(cuff,add(cuff,add(elbow,cuff,-1),.23),.079,p.captain&&d===-1?gold:kit.trim);
            m.body(elbow,hand,arm,gk?kit.jersey:hue,right);
            m.body(hand,add(hand,unit(add(hand,elbow,-1)),gk ? .153:.12),gk?glove:palm,gk?white:hue,right);
        }
        return {head:body(0,1.04,0),yaw,run};
    }
    function football(g,b,state){
        const m=g.players,r=.193;
        const y=b.h+r;
        const center=[b.x,y,b.z];
        g.shadows.shadow(b.x,b.z,.29,.26,.95-min(b.h*.14,.55));
        const dx=b.x-state.x,dz=b.z-state.z;
        if(Number.isFinite(dx+dz))state.turn+=max(-1.6,min(1.6,(dx+dz*.6)/r));
        state.x=b.x;state.z=b.z;
        const rings=[];
        for(let i=0;i<=8;i++){
            const angle=PI*i/8;
            rings.push([(1-cos(angle))*.5,r*sin(angle),r*sin(angle),.64+i*.07]);
        }
        m.body(add(center,[0,-r,0]),add(center,[0,r,0]),rings,white,[1,0,0],12);
        // Пять контрастных панелей в каждом из двух поясов.
        for(const sign of [-1,1])for(let i=0;i<5;i++){
            const a=state.turn+(i+sign*.25)*PI*.4;
            const axis=[sin(a)*.874,cos(a)*.874,.486*sign];
            const base=add(center,axis,r);
            const vx=[cos(a),-sin(a),0],vy=cross(axis,vx);
            const point=k=>add(add(base,vx,.069*cos(k)),vy,.069*sin(k));
            const v=m.n;
            for(let j=0;j<5;j++)m.vertex(point(j*PI*.4),ink);
            m.face(v,v+1,v+2,v+3);m.face(v,v+3,v+4,v);
        }
    }
    return {actor,football,uniforms};
})();
