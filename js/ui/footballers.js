// Скелет в локальных координатах игрока. Шаг следует пройденному пути,
// голень и бедро сходятся в колене по положению опорной стопы.
const Footballers = (() => {
    const {add,rgb,white,unit,cross}=ArenaGL;
    const {sin,cos,atan2,PI,min,max,hypot}=Math;
    const ink=rgb('#151a27'),ice=rgb('#c1f9ff'),gold=rgb('#ffcf35');
    const skin=KIT_PALETTE.map(rgb);
    const hair=['#201914','#322019','#17141a','#5a3927','#241e18','#aa7645'].map(rgb);
    const iris=['#65452e','#313745','#43626e','#49382b','#363f29'].map(rgb);
    const jaws=[.92,.98,1.04,1.1];
    const boots=[ink,white,rgb('#ff562c'),gold,ice];
    const shirt=[[0,.18,.124,.72],[.08,.184,.131],[.16,.172,.12,.87],[.31,.153,.113],[.48,.166,.122],[.65,.192,.14],[.79,.215,.144],[.884,.221,.128],[.95,.19,.108],[1,.113,.083,1.05]];
    const shorts=[[0,.179,.119,.7],[.57,.196,.137],[1,.172,.12]];
    const head=[[0,.04,.063,.76],[.082,.062,.092],[.21,.078,.107],[.38,.092,.117],[.52,.096,.119],[.62,.094,.118],[.72,.096,.12],[.87,.088,.112],[.965,.059,.084],[1,.021,.036]];
    const faces=jaws.flatMap(jaw=>[.97,1.025].map(cheek=>head.map(([t,x,z,k])=>[
        t,x*(1+(jaw-1)*max(0,1-t*2))*(1+(cheek-1)*sin(PI*t)),z*(1+(jaw-1)*.18),k
    ])));
    const cap=[[0,.101,.127,.80],[.09,.103,.131,.97],[.35,.105,.133],[.58,.098,.127],[.78,.086,.111],[.91,.068,.084],[.98,.039,.048],[1,0,0]];
    const stubble=skin.map(c=>c.map(v=>.62*v+.029));
    const hairline=[[0,.004,.005],[.37,.009,.011],[.86,.012,.014],[1,0,0]];
    // Контуры зависят от игрока, а не от позиции или текущей команды.
    // 5 вариантов плеч × 4 варианта корпуса × 4 варианта ног.
    const physiques=[];
    function physique(seed){
        const index=(Math.imul(seed+47,0x52397a1)>>>16)%80;
        if(physiques[index])return physiques[index];
        const width=.91+(index%5)*.045;
        const waist=.915+(index>>2)%4*.057;
        const legs=.918+Math.floor(index/20)*.058;
        const power=.45*width+.29*waist+.26*legs;
        const upper=.65*width+.35*waist;
        const cut=(rows,x,z=x)=>rows.map(([t,u,v=u,k])=>[t,u*x,v*z,k]);
        return physiques[index]={index,width,waist,legs,power,
            torso:shirt.map(([t,u,v,k])=>{
                const shoulder=clampv((t-.24)*2,0,1);
                const w=waist+(width-waist)*shoulder;
                return [t,u*w,v*(.52*power+.48*w),k];
            }),
            hips:cut(shorts,.45*waist+.55*legs,power),thigh:cut(thigh,legs),hem:cut(thighHem,legs),
            sock:cut(sock,.4+.6*legs),bicep:cut(stretch,upper),sleeve:cut(sleeve,upper),
            arm:cut(arm,.48+.52*upper),upper};
    }
    // Щетина следует форме конкретной челюсти. Второй слой полигонов
    // на подбородке давал мерцающие пятна при повороте к камере.
    const bearded=faces.map(rows=>rows.map(([t,x,z,k=1])=>
        [t,x,z,k*(t<.1?.54:t<.24?.74:1)]));
    const curls=[[0,.023,.027],[.48,.032,.036],[.83,.023,.021],[1,0,0]];
    const strand=[[0,.017,.024],[.35,.025,.026],[.72,.02,.018],[1,0,0]];
    const sheen=hair.map(c=>c.map(v=>v*1.16+.029));
    const hairHeight=[.914,.922,.932,.926,.924,.914];
    const temple=[[0,.012,.021,.72],[.62,.017,.04],[1,.017,.051]];
    const nose=[[0,.009,.009],[.57,.011,.014],[.84,.016,.016],[1,.01,.009,.72]];
    const clavicle=[[0,.038,.045],[.29,.072,.077],[.66,.08,.08],[.9,.059,.063],[1,.016,.015]];
    const thigh=[[0,.094],[.46,.096,.101],[.68,.084,.088],[.85,.068,.078],[1,.058,.063]];
    const sock=[[0,.062],[.14,.067,.072],[.3,.07,.08],[.5,.061,.071],[.76,.044,.052],[.92,.039,.044],[1,.044,.047,.78]];
    const shoe=[[0,.04,.057],[.15,.048,.071],[.56,.061,.063],[.85,.068,.045],[.96,.048,.033],[1,0,0]];
    const finger=[[0,.011],[.52,.012],[.84,.01],[.96,.007],[1,0]];
    const sclera=rgb('#e1dbcf');
    const arm=[[0,.047,.05],[.21,.055,.057],[.47,.049,.048],[.83,.034,.036],[1,.033,.031]];
    const sleeve=[[0,.036,.039],[.16,.077,.075],[.35,.091,.088],[.69,.084,.085],[1,.077,.079,.88]];
    const neck=[[0,.105,.087,.76],[.32,.069,.061,.9],[.75,.066,.062],[1,.076,.067]];
    const elbowCap=[[0,0],[.2,.044],[.38,.054],[.56,.058],[.74,.055],[.91,.034],[1,0]];
    const collar=[[0,.126,.089,.78],[.45,.115,.084],[1,.083,.073]];
    const thighHem=[[0,.097],[.24,.106,.114],[.72,.108,.115],[.93,.105,.11],[1,.106,.114,.76]];
    const ear=[[0,.003,.006],[.24,.013,.017],[.59,.015,.021],[.87,.012,.017],[1,0,0]];
    const nostril=[[0,0],[.36,.008,.008],[.73,.007,.006],[1,0]];
    const skinDetail=skin.map(c=>({lip:c.map((v,i)=>v*(i===0?.81:.59)),shade:c.map(v=>v*.76)}));
    const anklet=[[0,.048],[.32,.054,.062],[1,.048,.045]];
    const stretch=[[0,.071],[.39,.075,.078],[.66,.067,.066],[1,.049,.052]];
    const glove=[[0,.048],[.64,.072],[1,.039]];
    const palm=[[0,.033],[.32,.046,.039],[.72,.044,.036],[.94,.027],[1,0]];
    const jointCap=[[0,0],[.22,.055,.061],[.5,.064,.071],[.78,.061,.063],[1,0]];
    const kicks=/^(strike|volley|lowDrive|power|placed|curl|chip|pass|quick|fakeShot|poke|intercept|block|trap)$/;
    const dives=/^(parry|tip|dive)$/;
    const stripes=new Set(['Барселона','Интер','Милан','Ювентус','Атлетико','Бетис','Порту','ПСВ','Ньюкасл','Атлетик','Аргентина','Реал Сосьедад','Брюгге','Брайтон','Ботафого']);
    const hoops=new Set(['Селтик','Спортинг','Фламенго','КПР']);
    function uniforms(match){
        const entries=Object.entries(getMatchKits(match));
        const kits={ref:{jersey:gold,trim:ink,shorts:ink,socks:ink,ink,sleeve:gold}};
        for(const [row,[key,k]] of entries.entries()){
            const jersey=rgb(k.primary),trim=rgb(k.secondary);
            const keeper=key.startsWith('gk');
            const team=match[key]||match[key==='gk1'?'team1':'team2'];
            const name=team.name;
            const away=k.primary!==getTeamColors(team).primary;
            const pattern=keeper?'keeper':away?'solid':stripes.has(name)?'stripes':hoops.has(name)?'hoops':
                ['Ривер Плейт','Перу','Райо Вальекано'].includes(name)?'sash':
                ['Бока Хуниорс','Спартак','ПСЖ'].includes(name)?'band':name==='Аякс'?'panel':'solid';
            const mono=['Реал Мадрид','Ливерпуль','Бавария','ПСЖ','Барселона','Зенит','Динамо','Наполи','Челси'].includes(name)&&!away;
            const shorts=keeper?ink:mono?jersey:pattern==='stripes'&&luminance(k.primary)>.65?trim:
                ['Милан','Интер','Ювентус','Ньюкасл'].includes(name)?ink:trim;
            kits[key]={jersey,trim,ink:k.text==='#111'?ink:white,shorts,socks:jersey,
                row,pattern,primary:k.primary,secondary:k.secondary,text:k.text,name,
                sleeve:name==='Арсенал'&&!keeper&&!away?trim:jersey};
        }
        return kits;
    }

    // Четыре развёртки, шов под рукой. Цвета берутся из той же пары форм, что в 2D.
    function fabric(kits){
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=1024;
        const c=canvas.getContext('2d');
        for(const k of Object.values(kits)){
            if(k.row===undefined)continue;
            c.save();c.translate(0,k.row*256);c.beginPath();c.rect(0,0,1024,256);c.clip();
            const fill=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
            fill(0,0,1024,256,k.primary);
            if(k.pattern==='stripes')for(let j=0;j<8;j++)fill(29+128*j,0,68,256,k.secondary);
            if(k.pattern==='hoops')for(let j=0;j<4;j++)fill(0,20+64*j,1024,30,k.secondary);
            if(k.pattern==='band')fill(0,85,1024,64,k.secondary);
            if(k.pattern==='panel')for(const x of [256,768]){
                fill(x-256,0,119,256,k.secondary);fill(x+137,0,119,256,k.secondary);
            }
            if(k.pattern==='sash')for(const x of [256,768]){
                c.beginPath();c.moveTo(x-188,0);c.lineTo(x-63,0);c.lineTo(x+188,256);c.lineTo(x+63,256);
                c.fillStyle=k.secondary;c.fill();
            }
            if(k.pattern==='keeper')for(let x=0;x<1024;x+=32){
                fill(x,0,16,130+Math.sin(x*.04)*46,'#01132435');
            }
            if(k.pattern!=='solid')fill(116,31,280,184,k.primary);
            for(const x of [0,512,1024]){
                fill(x-23,0,46,256,'#0e122c35');fill(x-10,0,8,256,k.secondary);
                fill(x+6,0,4,256,k.secondary);
            }
            // Боковые вставки из сетки, диагональное плетение и двойная строчка.
            for(let u=-128;u<1024;u+=16){
                c.beginPath();c.moveTo(u,0);c.lineTo(u+72,128);c.lineTo(u,256);
                c.lineWidth=4;c.strokeStyle='#ffffff0b';c.stroke();
            }
            for(const x of [0,512,1024]){
                for(const d of [-1,1]){
                    c.beginPath();c.moveTo(x,62);c.lineTo(x+86*d,66);
                    c.quadraticCurveTo(x+39*d,155,x+68*d,240);c.lineTo(x,240);c.closePath();
                    c.fillStyle='#06132038';c.fill();
                    c.strokeStyle='#ffffff30';c.lineWidth=2;c.stroke();
                    for(let y=78;y<235;y+=8)for(let i=14;i<57;i+=9)
                        fill(x+(i+y%5)*d,y,3,2,'#03081b40');
                }
            }
            for(const x of [256,768]){
                c.beginPath();c.moveTo(x-172,41);
                c.quadraticCurveTo(x,4,x+172,41);c.lineWidth=3;c.strokeStyle='#05112530';c.stroke();
            }
            for(let x=0;x<1024;x+=8)fill(x,234,5,1,'#ffffff50');
            for(let y=4;y<256;y+=5)fill(0,y,1024,1,'#ffffff0d');
            for(let x=0;x<1024;x+=6)fill(x,0,1,256,'#0209240b');
            for(const x of [256,768]){
                for(const sign of [-1,1]){
                    c.beginPath();c.moveTo(x+sign*62,4);c.lineTo(x+sign*221,30);
                    c.lineWidth=7;c.strokeStyle=k.secondary;c.stroke();
                }
            }
            fill(0,238,1024,5,k.secondary);fill(0,245,1024,3,'#0a1a2e66');
            // Геометрический клубный щит и нашивка без внешних изображений.
            c.beginPath();c.moveTo(807,47);c.lineTo(852,47);c.lineTo(847,72);
            c.lineTo(830,80);c.lineTo(812,72);c.closePath();
            c.fillStyle=k.primary;c.fill();c.strokeStyle=k.text;c.lineWidth=3;c.stroke();
            const initials=k.name.split(/[\s-]+/).map(x=>x[0]).join('').slice(0,2);
            c.font='900 22px Arial';c.fillStyle=k.text;c.textAlign='center';
            c.fillText(initials,830,70,29);
            // Вытачки под ключицами и дуги рельефа на груди.
            for(const sign of [-1,1]){
                const x=768;
                for(let i=0;i<6;i++){
                    c.beginPath();c.moveTo(x+sign*(20+i*5),8);
                    c.quadraticCurveTo(x+sign*65,36+i*2,x+sign*(117+i*6),29+i*3);
                    c.strokeStyle=i%2?'#ffffff30':'#00072221';c.lineWidth=2;c.stroke();
                }
                for(let i=0;i<4;i++){
                    c.beginPath();c.moveTo(x+sign*(12+i*9),103+i*7);
                    c.quadraticCurveTo(x+sign*71,124+i*6,x+sign*144,88+i*9);
                    c.strokeStyle=i%2?'#05192e17':'#ffffff14';c.lineWidth=4;c.stroke();
                }
            }
            const shadeSides=c.createLinearGradient(0,0,1024,0);
            for(const u of [0,.5,1]){
                if(u>0)shadeSides.addColorStop(u-.136,'#03122200');
                shadeSides.addColorStop(u,'#03122252');
                if(u<1)shadeSides.addColorStop(u+.136,'#03122200');
            }
            fill(0,0,1024,256,shadeSides);
            for(let j=0;j<3;j++)fill(691+9*j,60-j*4,5,6+j*4,k.text);
            const shade=c.createLinearGradient(0,0,0,256);
            shade.addColorStop(0,'#00041222');shade.addColorStop(.24,'#ffffff15');
            shade.addColorStop(.57,'#ffffff00');shade.addColorStop(.86,'#00112829');shade.addColorStop(1,'#ffffff19');
            fill(0,0,1024,256,shade);c.restore();
        }
        return canvas;
    }
    // Опору храним в метрах газона. Носок освобождается последним, при
    // резком повороте контакт ослабевает до предела досягаемости ноги.
    function strideFoot(s,d,stride,scale,x,z,cosY,sinY,stance,ready){
        const phase=(s.phase+(d<0 ? .5:0))%1;
        const support=.58-.31*stride;
        const sprint=stride*stride*max(0,s.forward);
        const swing=clampv((phase-support)/(1-support),0,1);
        const load=clampv(phase/support,0,1);
        const moving=min(1,s.speed*1.35+s.pivot);
        const reach=min(.42,s.cycle*support*.5/scale)*min(1,s.speed*1.35);
        const along=phase<support?reach*(1-2*load):
            -reach*cos(swing*PI)-.125*stride*sin(2*swing*PI);
        const v=along*s.forward;
        // На приставном шаге стопы не перекрещиваются.
        const width=.115*s.build.legs+.016*stride+ready+.077*Math.abs(s.lateral)+.021*s.pivot;
        let u=d*max(.066,width+d*along*s.lateral);
        const foot=s.feet[d>0?1:0];
        let ahead=v;
        if(!foot.contact&&phase<support&&stance>.9&&moving>.34){
            foot.x=x+scale*(u*cosY+v*sinY);
            foot.z=z+scale*(v*cosY-u*sinY);
            foot.contact=true;
        }
        if(phase>=support||moving<.07||stance<.1)foot.contact=false;
        if(foot.contact){
            const dx=(foot.x-x)/scale,dz=(foot.z-z)/scale;
            const side=dx*cosY-dz*sinY,forward=dx*sinY+dz*cosY;
            const error=hypot(side-u,forward-v);
            const hold=clampv((.34-error)/.17,0,1)*clampv((1-load)*6,0,1)*moving*stance;
            if(error>1e-10){
                u+=(side-u)*hold;
                ahead+=(forward-v)*hold;
            }
            if(error>.34)foot.contact=false;
        }
        // После толчка пятка поднимается за спину, перед касанием голень
        // распрямляется. На боковом шаге высокая фаза возврата не нужна.
        const arc=sin(PI*swing)**2;
        const lift=(.091-.047*s.pivot+.267*stride+.084*sprint)*moving*arc*(1+.76*cos(PI*swing));
        ahead+=sprint*arc*(.105-.27*cos(PI*swing));
        const roll=moving*(.06*clampv((load-.62)/.38,0,1)*(1-swing)**3-.025*max(0,1-load*4));
        return {u,v:ahead,lift,roll,toe:lift*(.33+.14*cos(PI*swing))+roll,plant:phase<support?stance*moving:0,
            push:clampv((load-.63)*2.7,0,1),land:max(0,1-load*4)};
    }

    // Скелет в метрах. Прямая кинематика вдоль позвоночника,
    // обратная от точек опоры, мяча и перчаток к тазу и плечам.
    class PlayerRig {
        constructor(){
            this.limbs=[{},{}];
            this.channels=Object.create(null);
            this.cloth={shift:0,speed:0,bend:0,turn:0};
            this.face={effort:0,joy:0,pain:0};
        }
        pose(joint,hip,pelvis,twist,lean,vertical,bank){
            this.root=joint(0,hip,0);
            this.joint=joint;
            this.hip=hip;
            this.pelvis=pelvis;
            this.twist=twist;
            this.bank=bank;
            this.lean=lean;
            this.vertical=vertical;
            this.spine=this.point(0,.27,0);
            this.chest=this.point(0,.54,0);
            this.neck=this.point(0,.613,0);
        }
        point(u,h,v){
            const w=clampv(h/.5,0,1);
            const yaw=-this.pelvis+(this.twist+this.pelvis)*w*w*(3-2*w);
            const c=cos(yaw),s=sin(yaw);
            const lateral=u*c+v*s;
            // Поясница слегка разгибается на выносе ноги. Верх корпуса
            // сохраняет равновесие при переносе веса с бедра на бедро.
            const curve=this.bank*w;
            return this.joint(lateral+curve*h,this.hip+h*this.vertical-curve*lateral,
                v*c-u*s+this.lean*h*(.84+.16*w));
        }
        // При смене действия затухает только разница с предыдущей позой.
        // Дальнейший шаг и момент удара не отстают от траектории мяча.
        begin(action,dt){
            this.changed=this.action!==action;
            this.action=action;
            this.dt=dt;
            this.decay=Math.exp(-dt*26);
        }
        follow(key,value,limit,lock=0){
            const q=this.channels[key];
            if(!q){this.channels[key]={value,error:0};return value;}
            if(this.changed)q.error=clampv(q.value-value,-limit,limit);
            q.error*=this.decay;
            if(Math.abs(q.error)<.0001||lock>=1)q.error=0;
            q.value=value+q.error*(1-lock);
            return q.value;
        }
        solve(bone,a,goal,pole,upper,lower){
            const diff=add(goal,a,-1),dist=hypot(...diff);
            const axis=dist>1e-6?add([0,0,0],diff,1/dist):[0,-1,0];
            const length=clampv(dist,Math.abs(upper-lower)+.008,upper+lower-.001);
            const along=(length*length+upper*upper-lower*lower)/(2*length);
            // Плоскость сгиба переносим на новую ось кости. Когда направляющая
            // почти параллельна конечности, сохраняем прежний сгиб, иначе колено
            // или локоть перескакивает на противоположную сторону за один кадр.
            const dot=ArenaGL.dot;
            let across=add(pole,axis,-dot(axis,pole));
            const weight=dot(across,across);
            let bend=weight>1e-8?unit(across):null;
            if(bone.bend){
                const prior=add(bone.bend,axis,-dot(axis,bone.bend));
                if(dot(prior,prior)>1e-7){
                    const from=unit(prior);
                    if(weight<.0036)bend=from;
                    else if(dot(bend,from)<.9999){
                        const tangent=cross(axis,from);
                        const angle=atan2(dot(tangent,bend),dot(from,bend));
                        const limit=(this.dt??1/60)*(6+min(1,weight*7)*16);
                        if(Math.abs(angle)>limit){
                            const step=clampv(angle,-limit,limit),c=cos(step),s=sin(step);
                            bend=[from[0]*c+tangent[0]*s,from[1]*c+tangent[1]*s,from[2]*c+tangent[2]*s];
                        }
                    }
                }
            }
            bone.bend=bend||unit(cross(axis,Math.abs(axis[0])<.9?[1,0,0]:[0,0,1]));
            bone.start=a;
            bone.mid=add(add(a,axis,along),bone.bend,Math.sqrt(max(0,upper*upper-along*along)));
            bone.end=length===dist?goal:add(a,axis,length);
            return bone;
        }
        dynamics(dt,load,turn,twist,effort,joy,pain) {
            const c=this.cloth;
            // Свободный низ формы запаздывает за разгоном и торможением.
            // Малые подшаги дают устойчивость при низкой частоте кадров.
            for(let left=min(dt,.12);left>0;){
                const h=min(left,1/90);
                c.speed+=((load-c.shift)*205-c.speed*19)*h;
                c.shift=clampv(c.shift+c.speed*h,-.028,.028);
                c.turn+=((turn-c.bend)*174-c.turn*17)*h;
                c.bend=clampv(c.bend+c.turn*h,-.18,.18);
                left-=h;
            }
            c.twist=twist;
            const face=this.face;
            const k=1-Math.exp(-dt*12);
            face.effort+=(effort-face.effort)*k;
            face.joy+=(joy-face.joy)*k;
            face.pain+=(pain-face.pain)*k;
        }
    }

    function actor(g,kits,states,p,ball,dt){
        const {id,x,z,side,gk,t=0,strike,save,party,drive,air,fall,boot,duel,bump}=p;
        const down=fall?.weight||0;
        const tap=drive?.tap||0;
        const action=strike?.action||save?.action||boot?.action||(drive||air||fall||duel?'':p.action)||'';
        const left=duel&&!strike&&!boot?duel.sign*(side==='team2'?-1:1)>0:strike?.left??drive?.left??boot?.left??p.left,sign=save?.sign??p.sign??1;
        const style=FootballMotion.styles[p.gait]||FootballMotion.styles[0];
        const blow=strike?FootballMotion.swing(action,strike.time):null;
        const leap=save?FootballMotion.keeperPose(save):null;
        const joined=party?clampv(1-party.distance/2.2,0,1):0;
        const kit=kits[gk?(side==='team1'?'gk1':'gk2'):side];
        const home=side==='team2'?-1:1,seed=p.seed&65535,m=g.players;
        const cm=p.seed>>>16,stature=cm?clampv(cm/183,.89,1.12):1;
        let s=states.get(id);
        if(!s||hypot(x-s.x,z-s.z)>max(2,dt*16)){
            s={rig:new PlayerRig(),build:physique(seed),omega:0,pivot:0,x,z,yaw:p.entering?0:home*PI/2,speed:0,phase:seed*.618%1,feet:[{},{}],
                forward:1,lateral:0,lean:0,bank:0,clock:seed*.73,accel:0,trailX:0,trailZ:0,ready:0};
            states.set(id,s);
        }
        const dx=x-s.x,dz=z-s.z,travel=hypot(dx,dz);
        // Оцениваем направленное смещение за короткий интервал. Мелкие
        // встречные толчки корпуса не должны превращаться в бег на месте.
        if(dt>0){
            const k=1-Math.exp(-dt*17);
            s.vx=(s.vx||0)*(1-k)+dx/dt*k;
            s.vz=(s.vz||0)*(1-k)+dz/dt*k;
        }
        const coherent=clampv((hypot(s.vx||0,s.vz||0)-.24)/.44,0,1);
        const speed=dt?min(10,travel/dt)*coherent:s.speed;
        const smooth=1-Math.exp(-dt*13);
        const change=(speed-s.speed)*(1-Math.exp(-dt*(speed>s.speed?10:14)));
        s.accel+=(clampv(change/max(dt,.001)/8,-1,1)-s.accel)*(1-Math.exp(-dt*11));
        const brake=max(0,-s.accel);
        // На старте корпус успевает податься вперёд, при остановке таз
        // догоняет опору. Поправка мала и не переносится на момент удара.
        const drag=Math.exp(-dt/.038);
        s.trailX=(s.trailX+dx)*drag;s.trailZ=(s.trailZ+dz)*drag;
        s.x=x;s.z=z;s.clock+=dt;
        s.speed+=change;
        const run=min(1,s.speed/7.8);
        const moving=speed>.2&&travel>.00001;
        const near=hypot(ball.x-x,ball.z-z);
        const watch=!party&&!p.entering&&near<23&&near>.45;
        const faceBall=atan2(ball.x-x,ball.z-z);
        const keeper=gk&&!p.entering&&!party;
        s.ready+=((keeper?clampv((28-near)/12,0,1):0)-s.ready)*smooth;
        const direction=atan2(dx,dz);
        const chase=watch&&s.speed<2.6&&!p.entering;
        const look=party&&(party.lead||joined>.08)?atan2(-party.offset*.72,party.sign):
            strike?strike.yaw:air?air.yaw:drive?drive.yaw:boot?boot.yaw:p.entering&&(!moving||p.captain&&z>-11)?0:gk&&(leap||dives.test(action))?home*PI/2:keeper&&s.ready>.1&&near>.55||chase?faceBall:moving?direction
            :watch?faceBall:s.speed<.1?home*PI/2:s.yaw;
        const target=duel?.action==='shoulder'?duel.direction*PI/2:
            duel?.defender?atan2(-duel.direction,-.54*duel.sign):look;
        const build=s.build;
        let delta=atan2(sin(target-s.yaw),cos(target-s.yaw));
        // На развороте через спину не меняем опорную ногу от шума направления.
        if(Math.abs(delta)>3.02&&Math.abs(s.omega)>1.2)delta=Math.sign(s.omega)*Math.abs(delta);
        // В тесноте ставим стопу ближе, сгибаем колени и разворачиваемся
        // короткими шагами. Фаза шага по-прежнему зависит от пройденного пути.
        const crowd=drive?.pressure??(duel?.brace||id?.el?.tight||0);
        s.compact=(s.compact||0)+(crowd-(s.compact||0))*smooth;
        // Плечи начинают движение раньше таза. На полном ходу дуга
        // поворота шире, а при приёме мяча можно довернуться в один шаг.
        const urgent=!!(boot||strike||air||leap||duel);
        const limit=urgent?13:(9.1-3.1*run+2*s.compact)/build.power;
        const desired=clampv(delta*(urgent?21:12),-limit,limit);
        s.omega+=(desired-s.omega)*(1-Math.exp(-dt*(urgent?42:19)));
        const turn=clampv(s.omega*dt,min(0,delta),max(0,delta));
        s.yaw+=turn;
        const pivot=urgent||fall||party||p.entering?0:clampv((Math.abs(s.omega)-1.4)/4,0,1)*(1-run);
        s.pivot+=(pivot-s.pivot)*smooth;
        s.bank+=(clampv(-delta*.14*run,-.21,.21)-s.bank)*smooth;
        s.lean+=(.026+run*.155*style.lean+.145*s.accel-.046*brake+.014*run*sin(s.phase*2)-s.lean)*smooth;
        s.forward+=((moving?cos(direction-s.yaw):1)-s.forward)*smooth;
        s.lateral+=((moving?sin(direction-s.yaw):0)-s.lateral)*smooth;
        const cycle=style.length*(.38+.62*stature)*(1-.23*s.compact)*(1.23+run*2.21)*(1+.018*(seed%5-2))*(1-.18*brake-.12*Math.abs(s.lateral));
        // Длина шага меняется постепенно, частота остаётся привязана к пройденному пути.
        s.cycle=s.cycle==null?cycle:s.cycle+(cycle-s.cycle)*smooth;
        s.phase=(s.phase+min(max(travel*coherent/s.cycle,Math.abs(turn)*s.pivot*.38),dt*(2.95/style.length)))%1;
        // Поворот и фаза шага за кадром сохраняются. Геометрия снова
        // строится до входа игрока или его тени в видимую часть поля.
        if(p.culled){
            s.feet[0].contact=s.feet[1].contact=false;
            return;
        }
        const pulse=sin(PI*t),jump=air?air.lift:/^(aerial|header)$/.test(action)?pulse:0;
        const dive=leap?leap.tilt*home*sign/1.46:dives.test(action)?pulse*home*sign:0;
        const low=action==='low'?leap?.reach??pulse:0,spread=action==='spread'?leap?.reach??pulse:0;
        const slide=duel?.slide||(action==='tackle'?pulse:0);
        const shock=bump?.weight||0;
        const press=duel?.brace||0;
        const feint=/^(stepover|bodyFeint|jockey|shield|shoulder)$/.test(action)?pulse*sign:0;
        const stumble=duel?.stumble||(action==='stumble'?pulse:0),cheer=party?
            clampv((party.time-.16-party.index*.085)*3.1,0,1)*clampv((1-party.progress)*6,0,1)*
            (party.lead?1:.52+joined*.48):action==='celebrate'?pulse:0;
        const kick=blow?blow.weight:boot?boot.weight:kicks.test(action)?pulse:0;
        const facing=leap?s.yaw+atan2(sin(home*PI/2-s.yaw),cos(home*PI/2-s.yaw))*leap.reach:s.yaw;
        const yaw=facing+feint*.44+(action==='turn'?sign*.69*pulse:0);
        const rig=s.rig;
        rig.begin(fall?'fall':leap?'save':duel?.action||action||(air?'air':drive?'carry':party?'cheer':bump?'bump':'run'),dt);
        const lock=max(tap,boot?.touch||0,blow?max(0,1-Math.abs(strike.time)*6):0,leap?.contact||0,air?.contact||0);
        const leanAway=bump?shock*(bump.nz*sin(yaw)-bump.nx*cos(yaw))*.27:0;
        const tilt=rig.follow("tilt",leap?leap.tilt*home*sign:(s.bank+(drive?.sway||0)+(drive?.shield||0)*(left?-.13:.13)+(duel?.bank||0)+leanAway)*(1-down)+.21*feint+(left?-1:1)*.14*kick+(fall?.tilt||0),.34,lock);
        // Позиция розыгрыша — центр мяча. При замахе таз смещается за
        // опорную стопу. У штрафного разбег уже создаёт нужный зазор.
        const plant=blow?max(0,.68-strike.gap)*blow.weight:boot?max(0,.63-boot.gap)*kick:
            drive?drive.weight*.59+(.32-.16*drive.control)*(drive.roll??((1-tap)*drive.weight)):air ? .27*air.weight:0;
        const trail=(1-max(kick,leap?.reach||0,tap,air?.weight||0,down))*min(1,.17/max(.001,hypot(s.trailX,s.trailZ)));
        const shift=duel?-.19*duel.slideOn+.06*duel.stretch:0;
        const baseX=x-sin(yaw)*plant-trail*s.trailX-home*(leap?.reach||0)*.26+(duel?duel.direction*shift:0)+shock*(bump?.nx||0)*.105;
        const baseZ=z-cos(yaw)*plant-sign*((leap?.extend||0)+.5*spread)-trail*s.trailZ+(duel?duel.sign*duel.push:0)+shock*(bump?.nz||0)*.105;
        const scale=cm?1.037*stature:1.008+(seed%7)*.012+(gk ? .035:0);
        const cosY=cos(yaw),sinY=sin(yaw),cosT=cos(tilt),sinT=sin(tilt);
        const right=[cosY*cosT,sinT,-sinY*cosT],front=[sinY,0,cosY];
        const stride=clampv(rig.follow('stride',run*(1-.21*s.compact)*(1-max(slide,jump,Math.abs(dive),kick*.92,spread,leap?.reach||0,joined,fall?.brace||0,air?.weight||0)),.52,lock),0,1);
        const beat=2*PI*s.phase;
        const weightShift=(.032-.015*run)*stride*cos(beat-1.03)*(1-.68*Math.abs(s.lateral));
        const compression=stride*max(0,cos(2*beat-1.08))**2*(.009+.016*brake+.014*s.compact);
        const counterStep=bump?shock*(bump.nz*cosY+bump.nx*sinY):0;
        const ready=.11*s.ready*(1-.68*run)+s.compact*.047*(1-down);
        const drop=compression+(drive?.lower||0)+.043*s.pivot+.69*slide+.095*(duel?.knee||0)+.31*low+.27*spread+.15*stumble+ready+.70*down+(fall?.tuck||0)+.058*brake+
            (.1*press+.075*shock+.12*(duel?.stretch||0))*(1-max(slide,down));
        const hop=party&&joined>.6&&party.index!==1&&party.index!==2?
            .145*cheer*max(0,sin(party.time*8.6+party.index)):0;
        let hip=leap?leap.hip:.932-drop-.075*kick+hop+.39*jump+.047*stride*style.bob*(.3-cos(2*beat-1.6))+(action==='tip' ? .35:-.30)*Math.abs(dive);
        const stance=1-max(slide,jump,Math.abs(dive),spread,low,leap?.reach||0,fall?.brace||0,cheer);
        const steps=[];
        for(const d of [-1,1]){
            const support=stance*(1-((left?d===1:d===-1)?max(kick,tap):0));
            const step=strideFoot(s,d,stride,scale,baseX,baseZ,cosY,sinY,support,ready);
            steps.push(step);
            // Сгибаем колено и опускаем таз, чтобы не растягивать ногу
            // и не отрывать опорную пятку при наклоне в повороте.
            if(support>.5&&step.lift<.1&&!leap){
                const lateral=step.u-d*.1*cosT;
                const forward=step.v-.07*cos(beat+(d<0?PI:0)+.46)*stride*style.arms;
                const highest=.083+step.lift*style.lift-d*.1*sinT+Math.sqrt(max(.48,.896**2-lateral*lateral-forward*forward));
                hip+=min(0,highest-hip)*support;
            }
        }
        hip=rig.follow('hip',hip,.115,lock);
        const root=hip*scale;
        const wind=clampv(s.omega*.026,-.21,.21)*(1-max(down,slide,kick,jump));
        const pelvis=.126*stride*cos(beat+.27)+wind*.39+(drive?.sway||0)*.79;
        const twist=rig.follow('twist',wind-(drive?.sway||0)*1.32+(drive?.shield||0)*(left?.26:-.26)+stride*.23*style.turn*cos(beat+.35)+.25*feint+(left?-1:1)*(blow?.rotation??(.32*kick))+(duel?.twist||0),.25,lock);
        function joint(u,h,v){
            const r=(u*cosT-(h-hip)*sinT)*scale;
            return [baseX+r*cosY+v*scale*sinY, max(.035,root+(u*sinT+(h-hip)*cosT)*scale), baseZ-r*sinY+v*scale*cosY];
        }
        const slideAngle=.63*slide-.3*(duel?.knee||0);
        const lean=rig.follow("lean",.16*counterStep+(leap?.push||0)*.24+(leap?.brace||0)*.27+s.lean*(1-(leap?.reach||0))*(1-slide)+(blow?.load||0)*.14-.07*cheer+low*.28+stumble*.29+(air?air.lean:jump*.13)-sin(slideAngle)+ready*.8+.06*tap+(fall?.tuck||0),.18,lock);
        const breath=.009*sin(s.clock*2.55)*(1-stride);
        rig.pose(joint,hip,pelvis,twist,lean,cos(slideAngle)+breath,
            .026*stride*sin(beat+.35)-weightShift+.038*feint-.033*press*sign);
        rig.dynamics(dt,-.013*run-.012*s.accel+.005*stride*sin(2*beat),s.bank*.4-.05*feint,
            twist+pelvis,max(run,.88*kick,press,ready*6),cheer,max(shock,stumble,down));
        const body=(u,h,v)=>rig.point(u,h,v);
        const lateral=add(body(1,.54,0),body(0,.54,0),-1);
        const chest=rig.neck;
        g.shadows.shadow(baseX,baseZ,.41+.32*down,.28+Math.abs(dive)+.24*slide,.53-.34*jump-.24*(leap?.legs||0)-hop);
        m.body(body(0,-.076,0),body(0,.115,0),build.hips,kit.shorts,add(body(1,0,0),body(0,0,0),-1),10);
        m.body(body(0,.065,0),chest,build.torso,kit.row==null?kit.jersey:white,lateral,p.close?18:14,kit.row,m.distant?null:rig.cloth);
        m.body(body(0,.593,0),body(0,.634,0),collar,kit.trim,lateral,10);
        // Независимые варианты волос, оттенка кожи и черт лица у соседних номеров.
        const variation=Math.imul(seed+31,0x9e3779b1)>>>0;
        const tone=PlayerColors.valid(p.tone)?p.tone:5;
        const hue=skin[tone];
        if(m.distant)m.rod(chest,body(0,.726,.012),.068,hue);
        else m.body(body(0,.58,0),body(0,.718,.006),neck,hue,lateral,9);
        if(p.close){
            // Швы и складка на поясе следуют скручиванию корпуса.
            for(const d of [-1,1]){
                m.rod(body(.085*d,.595,.046),body(.196*d*build.width,.533,.049),.0042,kit.trim,6);
                m.rod(body(.17*d*build.width,.13,.01),body(.151*d*build.width,.211,.02),.003,kit.trim,5);
            }
            m.rod(body(-.069,.604,.079),body(0,.558,.119),.009,kit.trim,5);
            m.rod(body(.069,.604,.079),body(0,.558,.119),.009,kit.trim,5);
        }
        // Без мяча футболист время от времени проверяет плечо, не перебирая ногами.
        const scan=watch&&!keeper&&!strike&&!drive&&near>5&&run<.35?
            .48*sin(s.clock*2.3)*max(0,sin(s.clock*.94))**4:0;
        const lookAt=watch&&!air?clampv(atan2(sin(faceBall-yaw),cos(faceBall-yaw)),-.9,.9)*.69+scan:0;
        // Шея компенсирует поворот плеч, взгляд движется плавнее корпуса.
        const targetGaze=lookAt-twist*.66;
        s.gaze=air?0:(s.gaze??targetGaze)+(targetGaze-(s.gaze??targetGaze))*(1-Math.exp(-dt*12));
        const gaze=s.gaze,cg=cos(gaze),sg=sin(gaze);
        const nod=air?0:clampv(.13*(drive?.weight||0)+.057*brake-.36*lean+.03*stride*cos(2*beat),-.18,.16);
        const cn=cos(nod),sn=sin(nod);
        const face=(u,h,v)=>{
            const proportion=1-.32*(stature-1);
            u*=proportion;v*=proportion;h=.68+(h-.68)*proportion;
            const depth=v*cn+(h-.68)*sn;
            return body(u*cg+depth*sg,.68+(h-.68)*cn-v*sn,.027+depth*cg-u*sg);
        };
        rig.head=face(0,.77,0);
        const headRight=add(face(1,.77,0),rig.head,-1);
        const jawModel=(variation>>>21)%5===1?bearded:faces;
        m.body(face(0,.654,0),face(0,.894,0),jawModel[(variation>>>5)%faces.length],hue,headRight,p.portrait?18:11);
        const cut=(variation>>>7)%hairHeight.length;
        const dye=(variation>>>17)%hair.length;
        const hairColor=hair[dye];
        const swept=cut===1||cut===3;
        const crown=hairHeight[cut];
        m.body(face(0,.822,-.002),face(swept?.009:0,crown,-.004),cap,hairColor,headRight,p.close?22:10);
        if(p.entering||cheer||p.close){
            // Контур затылка, виски, щетина и отдельные пряди видны на крупных планах.
            m.body(face(0,.75,-.076),face(0,.846,-.063),[[0,.062,.032],[1,.103,.071]],hairColor,headRight,9);
            if(p.portrait){
                for(let i=-4;i<=4;i++){
                    const u=i*.017,v=.125*Math.sqrt(1-(u/.101)**2);
                    const h=.825-.009*(i/4)**2+.002*sin(seed+i*5);
                    m.body(face(u,h,v-.003),face(u+(swept?.011:0),.85,v-.012),hairline,i%3?hairColor:sheen[dye],headRight,5);
                }
            }
            const bridge=.126+.003*((variation>>>19)%6);
            if(p.portrait&&cut){
                if(swept){
                    const way=cut===3?-1:1;
                    for(let i=-3;i<=3;i++){
                        const u=i*.023, h=crown-.004*i*i;
                        m.body(face(u,.835,.09-.003*i*i),face(u+.029*way,h+.009,.012),
                            strand,i%3?sheen[dye]:hairColor,headRight,7);
                    }
                }else if(cut===5){
                    m.body(face(0,.852,-.095),face(0,.907,-.16),curls,hairColor,headRight,10);
                }else{
                    for(let j=0;j<2;j++)for(let i=-2;i<=2;i++){
                        const u=.034*i+j*.009, h=crown+.014*sin(seed+i*2+j)-.008*i*i;
                        m.body(face(u,.84,.026-j*.068),face(u+.006,h,.073-j*.1),
                            curls,(i+j)%3?sheen[dye]:hairColor,headRight,7);
                    }
                }
            }
            for(const sign of [-1,1]){
                const u=sign*(.032+(variation>>>15)%3*.002);
                if(p.portrait){
                    const eye=(a,b,h,v)=>face(u+sign*a,b,h-a*v);
                    const blink=max(0,1-Math.abs((s.clock%3.8)-1.4)*14);
                    const {pain,joy,effort}=rig.face;
                    const top=.791-.009*blink-.002*joy-.004*pain-.001*effort;
                    const look=clampv((lookAt-gaze)*.014+gaze*.004,-.005,.005);
                    const inner=eye(-.016,.783,.117,.4),outer=eye(.016,.784,.117,.4);
                    const lid=eye(0,top,.118,.41),base=eye(0,.779,.118,.41);
                    if(blink<.7)m.quad(inner,lid,outer,base,sclera);
                    if(blink<.7){
                        m.rod(face(u+look,top,.12),face(u+look,.78,.12),.006,iris[seed%iris.length],8);
                        m.rod(face(u+look,.789,.125),face(u+look,.783,.125),.0035,ink);
                        m.rod(face(u+look-.002,.789,.129),face(u+look-.002,.787,.129),.0014,white,5);
                    }
                    m.rod(inner,lid,.0015,stubble[tone]);m.rod(lid,outer,.0017,hairColor);
                    const brow=.803+.005*joy-.004*effort+.004*pain+.0015*(seed%3);
                    m.rod(eye(-.019,brow-.004*effort+.003*pain,.115,.42),eye(.01,brow+.006,.115,.42),.0034,hairColor);
                    m.rod(eye(.01,brow+.006,.115,.42),eye(.026,brow+.001,.115,.42),.0025,hairColor);
                }else m.quad(face(u-.018,.797,.119),face(u+.018,.797,.119),
                    face(u+.018,.785,.119),face(u-.018,.785,.119),ink);
                if(p.portrait){
                    m.body(face(sign*.095,.745,.012),face(sign*.098,.803,.003),ear,hue,headRight,7);
                    m.body(face(.004*sign,.75,bridge-.003),face(sign*.017,.742,bridge-.006),nostril,hue,headRight,6);
                }else m.rod(face(sign*.093,.799,.007),face(sign*.092,.748,.007),.017,hue);
                m.body(face(sign*.085,cut===0?.803:.783,-.019),face(sign*.084,.842,-.016),temple,hairColor,headRight,7);
            }
            m.body(face(0,.79,.11),face(0,.746,bridge),nose,hue,headRight,p.portrait?11:6);
            if(p.portrait){
                const {lip,shade}=skinDetail[tone];
                const {joy,effort,pain}=rig.face;
                const jaw=.004*effort*(1+.35*sin(s.clock*6))+.015*joy+.006*pain;
                if(jaw>.001){
                    const wide=.012+.014*joy+.005*pain;
                    m.quad(face(-wide,.717,.116),face(wide,.717,.116),
                        face(wide*.64,.717-jaw,.112),face(-wide*.64,.717-jaw,.112),ink);
                    if(joy>.3)m.rod(face(-.019,.715,.117),face(.019,.715,.117),.003,sclera);
                }
                for(const sign of [-1,1]){
                    m.rod(face(0,.718,.115),face(sign*(.024+.006*joy),.716+.009*joy-.006*pain,.109),.0037,lip);
                    m.rod(face(.104*sign,.784,.013),face(.104*sign,.761,.01),.006,shade);
                    m.rod(face(.006*sign,.743,bridge+.007),face(.012*sign,.744,bridge+.004),.0021,shade);
                    m.rod(face(.013*sign,.775,.121),face(.046*sign,.772,.108),.0017,shade);
                }
                m.rod(face(-.015,.713-jaw,.112),face(.015,.713-jaw,.112),.0034,lip);
            }else m.rod(face(-.026,.717,.12),face(.026,.717,.12),.005,ink);
        }
        // Центр мяча находится на радиус перед точкой касания, а не внутри сетки тела.
        const radius=ball.radius??.193;
        let contact=air?.contact?{point:air.kind==='header'?face(0,.813,.11+radius):body(0,.455,.144+radius),
            weight:air.contact}:null;
        const number=Number(p.n);
        const digits=number>0&&number<100?[number%32*48,1856+48*Math.floor(number/32),48,48]:null;
        if(digits){
            m.quad(body(.139,.505,-.151),body(-.139,.505,-.151),body(-.139,.223,-.151),body(.139,.223,-.151),kit.ink,digits);
        }
        for(const d of [-1,1]){
            const a=beat+(d<0?PI:0);
            const swing=cos(a+.46)*stride*style.arms;
            // В локальной системе ось +Z направлена вперёд, +X — к левой ноге.
            const active=left?d===1:d===-1;
            const foot=active?kick:0;
            const kickHeight=action==='volley' ? .88:/^(pass|trap|quick|poke)$/.test(action) ? .16:.47;
            const hit=action==='fakeShot'?-.38:action==='trap' ? .29:.77;
            const leg=joint(d*.10*cos(pelvis),hip,.07*swing+.1*d*sin(pelvis));
            const limb=rig.limbs[d===1?1:0];
            const step=steps[d===1?1:0];
            const stretchLeg=active&&duel?duel.stretch:0;
            const ground=1-max(slide,jump,Math.abs(dive),blow||boot?kick:foot,spread,leap?.reach||0,stretchLeg);
            let u=step.u+d*(.34*spread+.12*slide+.07*foot+(active&&blow?blow.open:0));
            if(action==='stepover'&&active)u+=.29*sin(2*PI*t);
            let reach=step.v*ground+(active&&blow?blow.reach:foot*(boot?.reach??hit))+(active ? .76:.33)*slide+.24*jump+(d===1 ? .06:-.055)*low;
            let lift=.083+(step.lift*style.lift+max(0,step.roll)*.66)*ground+.2*jump+hop+(active&&blow?blow.lift:foot*(boot?.lift??kickHeight))+
                .07*slide+.25*Math.abs(dive)+(leap?.legs||0)*(d===1?1:.65);
            const flat=stance*(1-foot);
            const localU=u*cosT+(lift-hip)*sinT;
            lift+=flat*(hip-u*sinT+(lift-hip)*cosT-lift);
            u+=flat*(localU-u);
            if(air?.kind==='header'){
                // Ведущее колено идёт вверх, толчковая нога остаётся сзади.
                const knee=d===(seed%2?1:-1);
                lift+=jump*(knee ? .43:.27);
                reach+=jump*(knee ? -.11:-.57);
            }
            if(active&&tap){
                u+=(d*.096-u)*tap;
                lift+=(.145-lift)*tap;
                reach+=(.22-reach)*tap;
            }
            // Сначала подводим ботинок к точке удара. Контакт в эфире
            // ограничен по времени и расстоянию, мяч не тянет за собой ногу.
            const strikeTouch=blow?max(0,1-Math.abs(strike.time)/(strike.time>0?.078:.16)):0;
            const touch=near<1.1&&active?(tap||boot?.touch||strikeTouch*strikeTouch*(3-2*strikeTouch)):0;
            if(touch){
                const lateral=((ball.x-baseX)*cosY-(ball.z-baseZ)*sinY)/scale;
                const along=((ball.x-baseX)*sinY+(ball.z-baseZ)*cosY-radius)/scale;
                const side=(lateral*cosT+(lift-hip)*sinT);
                u+=clampv(side-u,-.17,.17)*touch;
                const cushion=boot?.action==='trap'?.046:tap?.03:0;
                reach+=clampv(along-.204+cushion-reach,-.19,.19)*touch;
                const targetLift=(ball.h||0)+radius+.013-(boot?.action==='trap'?.024:0);
                lift+=clampv(targetLift/scale-lift,-.06,.095)*touch;
            }
            if(fall){
                const upper=d*fall.sign>0;
                lift+=(hip-(upper ? .53:.8)-lift)*down;
                reach+=((upper ? .14:-.32)-reach)*down;
                u+=d*.052*down;
            }
            if(leap){
                // Отталкивание дальней ногой. Ближнее колено ведёт прыжок.
                const nearSide=d*home*sign<0;
                u+=d*leap.plant*(nearSide?.16:.09);
                lift+=nearSide?.15*leap.spring:.026*leap.spring;
                reach+=leap.spring*(nearSide?.22:-.19)-.095*leap.plant;
                if(save.method==='scoop'&&!nearSide){
                    const kneel=leap.reach*(1-leap.cushion*.45);
                    reach-=.37*kneel;u+=d*.072*kneel;
                }
            }
            if(leap&&action==='catch'){
                lift+=max(0,hip-.91)*leap.reach;
                reach-=.16*leap.legs;
            }
            if(leap&&spread&&d*home*sign<0){
                // В ближнем бою вратарь закрывает нижний угол стопой.
                u+=(d*.5/scale-u)*spread;
                lift+=(clampv(leap.height/scale,.11,.48)-lift)*spread;
                reach+=((.26-radius)/scale-.204-reach)*spread;
            }
            if(leap&&leap.extend){
                // В полёте стопы отрываются от газона вместе с тазом. Дальняя
                // нога подбирается чуть больше, чем толчковая.
                const fold=d*home*sign>0 ? .22:.055;
                lift+=(hip-.87+fold+leap.legs*.28-lift)*leap.reach;
                reach+=(-.08-fold-reach)*leap.reach;
                u+=d*.12*leap.reach;
            }
            if(stretchLeg){
                // Ведущая нога идёт в точку отбора, свободная остаётся согнутой.
                const lateral=((ball.x-baseX)*cosY-(ball.z-baseZ)*sinY)/scale;
                const along=((ball.x-baseX)*sinY+(ball.z-baseZ)*cosY-radius)/scale;
                const follow=duel.touch;
                const aim=slide>.2 ? .81:duel.action==='intercept' ? .36:.52;
                u+=(clampv(lateral,-.36,.36)-u)*follow;
                reach+=(aim+clampv(along-.204-aim,-.32,.19)*follow-reach)*stretchLeg;
                lift+=(.108+.09*(1-follow)-lift)*stretchLeg;
            }else if(slide){
                // Согнутая нога не скрещивается с вытянутой при подъёме.
                reach-=(.49+.12*(duel?.slideOn||0))*slide;
                u+=d*.14*slide;
                lift+=.045*slide;
                reach+=.24*(duel?.knee||0);
            }
            // Свободная нога делает компенсирующий шаг в сторону толчка.
            if(bump&&shock>0&&!touch){
                const outward=d*(bump.nx*cosY-bump.nz*sinY);
                const catchStep=(.24+.76*max(0,outward))*(1-step.plant);
                u+=d*.125*catchStep*shock;
                reach+=.105*catchStep*counterStep;
                lift+=.07*shock*catchStep;
            }
            const fixed=max(lock,step.plant*ground);
            reach=rig.follow(d>0?'leftReach':'rightReach',reach,.18,fixed);
            lift=rig.follow(d>0?'leftLift':'rightLift',lift,.13,fixed);
            const length=hypot(u-d*.10,lift-hip,reach-.07*swing);
            if(length>.9){
                const k=.9/length;
                u=d*.10+(u-d*.10)*k;
                lift=hip+(lift-hip)*k;
                reach=.07*swing+(reach-.07*swing)*k;
            }
            const pole=add(front,right,d*(.09+.13*s.compact));
            const {mid:knee,end:ankle}=rig.solve(limb.leg??={},leg,joint(u,lift,reach),pole,.455*scale,.447*scale);
            m.body(leg,knee,build.thigh,hue,right,p.close?12:7);
            if(p.close||slide||jump||kick){
                // Надколенник поворачивается вместе с бедром и голенью.
                const axis=unit(add(ankle,leg,-1));
                const cap=add(knee,front,.009);
                m.body(add(cap,axis,-.086),add(cap,axis,.078),jointCap,hue,right,p.close?11:7);
            }
            const hem=add(leg,add(knee,leg,-1),.53);
            m.body(leg,hem,build.hem,kit.shorts,right,9);
            const offset=(v,r)=>add(v,right,d*r);
            m.rod(offset(leg,.101*build.legs),offset(hem,.106*build.legs),.009,kit.trim);
            if(d===1&&digits&&(p.entering||p.close)){
                const normal=unit(cross(add(hem,leg,-1),right));
                const patch=(u,h)=>add(add(add(hem,add(leg,hem,-1),h),right,u),normal,.12);
                m.quad(patch(-.062,.74),patch(.062,.74),patch(.062,.25),patch(-.062,.25),
                    kit.shorts===kit.trim?kit.jersey:kit.ink,digits);
            }
            const top=add(knee,add(ankle,knee,-1),.084);
            m.rod(knee,top,.062,hue);
            const calfPoint=t=>add(top,add(ankle,top,-1),t);
            m.body(top,ankle,build.sock,kit.socks,right,p.close?12:7);
            m.body(top,calfPoint(.092),[[0,.072,.073],[1,.076,.079]],kit.trim,right,p.close?12:7);
            if(p.close){
                m.body(calfPoint(.14),calfPoint(.175),[[0,.077,.081],[1,.079,.084]],kit.trim,right,12);
                m.body(calfPoint(.73),calfPoint(.79),[[0,.057,.061],[1,.054,.058]],white,right,12);
            }
            const roll=step.toe*ground*(1-(active?tap:0));
            // Пятка, опора на плюсну, отрыв носка. В повороте носок
            // опережает таз, а при ударе направление задаётся контактом.
            const plant=step.plant*ground;
            const openFoot=boot?.action==='trap'?.28:boot?.action==='quick'?.16:.11;
            const yawFoot=(d*(.08+.07*ready)+.32*s.lateral+.15*s.bank+wind*(1-plant))*(1-max(foot,stretchLeg))
                +d*(active?(drive?.turn??.30)*tap+openFoot*foot:.06*brake)*ground
                +d*(active?.19:-.37)*slide;
            const footSide=sin(yawFoot),depth=cos(yawFoot);
            // Поворот и перекат вокруг голеностопа, без растяжения стопы.
            const slope=clampv((-.025-.95*roll+foot*(boot?.025:.12)+.014*step.land*plant-.021*step.push*plant)/.27,-.84,.6);
            const flatFoot=Math.sqrt(1-slope*slope);
            const axis=[(cosY*footSide+sinY*depth)*flatFoot,slope,(cosY*depth-sinY*footSide)*flatFoot];
            const pivot=[ankle[0],ankle[1]-.006*scale,ankle[2]];
            const heel=add(pivot,axis,-.066*scale),toe=add(pivot,axis,.204*scale);
            heel[1]=max(.069,heel[1]);toe[1]=max(.053,toe[1]);
            // При перекате точка опоры переходит к носку. Удерживаем её
            // на газоне до отталкивания, отпускаем при срыве опоры или ударе.
            if(plant>.65&&toe[1]<.093&&!touch&&step.push<.92){
                const anchor=limb.anchor??={x:toe[0],z:toe[2]};
                const dx=anchor.x-toe[0],dz=anchor.z-toe[2];
                const shift=clampv((.075-hypot(dx,dz))/.04,0,1);
                heel[0]+=dx*shift;heel[2]+=dz*shift;
                toe[0]+=dx*shift;toe[2]+=dz*shift;
                toe[1]+=(.053-toe[1])*shift;
            }else limb.anchor=null;
            limb.heel=heel;limb.toe=toe;limb.plant=plant;
            if(touch){
                // Касание внутренней стороной при передаче, подъёмом при ударе.
                // Ось бутсы задают фактические пятка и носок после решения суставов.
                const inside=boot?.action==='trap'?.74:boot?.action==='pass'?.55:
                    action==='curl'||action==='placed'?.41:tap?clampv(.25+(drive?.turn||0)*.35,.15,.67):.06;
                const instep=add(toe,add(heel,toe,-1),inside*.28);
                const normal=unit(add(front,right,-d*inside*.61));
                const point=add(instep,normal,radius+.014);
                point[1]=max(radius,instep[1]+(boot?.action==='trap'?.027:.012));
                contact={point,weight:touch,boot:true};
            }
            if(stretchLeg&&duel.touch&&near<1.6)contact={point:add(toe,front,radius),weight:duel.touch,boot:true};
            if(spread&&save?.saved&&leap.contact&&d*home*sign<0){
                contact={point:add(toe,front,radius),weight:leap.contact,boot:true};
            }
            m.body(heel,toe,shoe,boots[seed%5],right);
            m.rod(add(heel,[0,-.038,0]),add(add(toe,add(heel,toe,-1),.10),[0,-.024,0]),.026,ink);
            if(p.close){
                // Отделка бутсы вращается вместе со стопой, включая опорную ногу.
                const axis=add(toe,heel,-1),up=unit(cross(axis,right));
                const shoeAt=(t,u,y)=>add(add(add(heel,axis,t),right,u),up,y);
                const piping=seed%5===1?ink:white;
                m.rod(shoeAt(.18,d*.047,-.021),shoeAt(.72,d*.063,.012),.009,piping,5);
                if(p.portrait){
                    for(const a of [-1,1])for(const t of [.16,.63,.79]){
                        m.rod(shoeAt(t,a*.035,-.041),shoeAt(t,a*.035,-.057),.009,ink,4);
                    }
                    // Высота шнуровки повторяет профиль колодки.
                    for(const t of [.36,.46,.56])for(const a of [-1,1])
                        m.rod(shoeAt(t,a*.029,.059),shoeAt(t+.096,-a*.029,.056),.0037,piping,4);
                    m.rod(shoeAt(.12,.046,.006),shoeAt(.1,-.046,.006),.008,kit.trim,5);
                }
            }
            if(ankle[1]<.29){
                const occlusion=clampv((.29-ankle[1])*5,0,1);
                g.shadows.shadow(ankle[0],ankle[2],.173,.173,.56*occlusion);
                if(!m.distant)g.shadows.shadow(toe[0],toe[2],.137,.137,.58*clampv((.21-toe[1])*6,0,1));
            }
            const raise=max(cheer,Math.abs(dive),action==='throwIn'?pulse:0);
            const catchBall=/^(catch|parry|rollOut)$/.test(action)?pulse:0;
            const out=.044+(drive?.shield||0)*(active?.04:.29)+.155*jump+.24*cheer+.19*spread+.17*kick+.18*Math.abs(feint)+ready;
            const shoulder=body(d*.182*build.width,.508-.012*swing,-.021*swing);
            // Противофаза рук и ног. Плечо и предплечье вращаются, длины сегментов фиксированы.
            // Кисть чуть отстаёт от плеча в крайнем положении маха.
            const pump=stride*style.arms*cos(a+.29);
            const upper=-.11-.76*pump+.46*catchBall+raise*2.43+ready*1.6;
            const fore=upper+.29+(.98-.15*cos(a+.51)+.14*sin(a+.29))*stride+.95*catchBall+.48*low+ready*5.4;
            const vertical=[-cosY*sinT,cosT,sinY*sinT];
            const along=(at,angle,w,length)=>add(at,unit(add(add(add([0,0,0],vertical,-cos(angle)),right,d*w),front,sin(angle))),length*scale);
            let elbow=along(shoulder,upper,out+.14,.318);
            let hand=along(elbow,fore,out-.12-.23*max(0,-pump),.274);
            if(leap||party||blow||fall||air||duel||bump){
                let target,blend;
                if(leap){
                    // При ловле ладони охватывают мяч. На дальнем прыжке
                    // ведущая перчатка идёт вперёд, при подъёме вторая служит опорой.
                    const leading=d*home*sign<0;
                    const one=action==='tip'||action==='parry'&&save.method!=='punch'||save.method==='wide';
                    const protect=one&&!leading;
                    target=spread?body(d*.59,.37,.31):protect?body(d*.36,.51,.28):
                        [x-home*.085,leap.height+d*.058,z-d*home*(one ? .025:.115)];
                    if(save.method==='punch')target=[x+home*(.29*leap.punch-.19),leap.height+.055,z+d*.064];
                    if(save.method==='scoop')target=[x+home*.045,max(.12,leap.height-.073),z+d*.119];
                    if(leap.cushion){
                        // Амортизировать мяч к груди только после контакта.
                        const pocket=body(d*.149,save.method==='scoop'?.168:.32,.24);
                        target=add(target,add(pocket,target,-1),leap.cushion);
                    }
                    if(leap.sweep&&leading){
                        target[2]+=sign*.29*leap.sweep;
                        target[1]+=leap.sweep*(action==='tip'?.21:-.093);
                    }
                    blend=max(leap.arms,leap.cushion)*(protect ? .68:1);
                    if(!leading&&leap.brace>0&&!leap.cushion&&!spread){
                        const ground=body(d*.38,.12,.32);
                        ground[1]=.093;
                        target=add(target,add(ground,target,-1),leap.brace);
                        blend=max(blend,leap.brace);
                    }
                }else if(fall){
                    target=body(d*.36,.21,d*fall.sign<0 ? .43:.26);
                    target[1]=max(.09,target[1]-.34*fall.brace);
                    blend=fall.brace;
                }else if(duel||bump){
                    const inside=duel&&d*duel.sign*duel.direction*(duel.defender?-1:1)<0;
                    target=body(d*(inside ? .33:.65),inside ? .31:.4,inside ? .27:-.15);
                    if(duel?.support){
                        target[1]+=((active ? .39:.09)-target[1])*duel.support;
                        target[0]-=sinY*.22*slide;
                        target[2]-=cosY*.22*slide;
                    }
                    blend=max(press,shock,slide,duel?.support||0);
                }else if(air){
                    target=body(d*.71,.35+.13*jump,.14-air.lean);
                    blend=air.weight;
                }else if(party){
                    const inside=party.index>0&&party.index<=2&&d*party.sign*party.offset<0;
                    const pump=sin(party.time*9+seed);
                    target=inside?body(d*.78,.54,-.2):
                        party.lead?body(d*.74,.93+.15*pump,.12):
                        body(d*.39,.95+.14*pump,.17);
                    blend=cheer*(inside?joined:1);
                }else{
                    target=body(d*(active ? .36:.78),active ? .18:.48,(active?1:-1)*.33*(blow.load-blow.through));
                    blend=kick;
                }
                const goal=add(hand,add(target,hand,-1),blend);
                const outside=add(add([0,-.8,0],right,d*.8),front,-.46);
                const armPose=rig.solve(limb.arm??={},shoulder,goal,outside,.318*scale,.274*scale);
                elbow=armPose.mid;
                hand=armPose.end;
            }else{
                const armPose=limb.arm??={};
                armPose.start=shoulder;armPose.mid=elbow;armPose.end=hand;
                armPose.bend=null;
            }
            if(fall||slide){elbow[1]=max(.07,elbow[1]);hand[1]=max(.09,hand[1]);}
            if(leap){
                hand[1]=max(.1,hand[1]);elbow[1]=max(.085,elbow[1]);
                if(save.saved&&leap.contact&&action!=='spread'&&d*home*sign<0){
                    contact={point:add(hand,front,.088),weight:leap.contact,glove:true};
                }
            }
            const cuff=add(shoulder,add(elbow,shoulder,-1),.64);
            const wrist=add(elbow,add(hand,elbow,-1),.88);
            if(p.portrait){
                // Двойной кант и нашивка плотно прилегают к движущемуся рукаву.
                const axis=add(cuff,shoulder,-1);
                const outside=unit(cross(front,axis));
                const sign=ArenaGL.dot(outside,right)*d>0?1:-1;
                const patch=(t,u,r)=>add(add(add(shoulder,axis,t),front,u),outside,sign*r*build.upper);
                m.quad(patch(.24,-.032,.094),patch(.24,.032,.094),patch(.6,.026,.089),patch(.6,-.026,.089),kit.ink);
                for(const t of [.34,.43,.52])m.rod(patch(t,-.017,.096),patch(t,.017,.096),.005,kit.jersey,4);
                m.rod(patch(.74,0,0),patch(.80,0,0),.09*build.upper,kit.trim,12);
            }
            if(p.close)m.body(body(d*.124*build.width,.49,0),add(shoulder,right,d*.061),clavicle,kit.sleeve,front,12);
            m.body(shoulder,elbow,build.bicep,gk?kit.jersey:hue,right,p.close?10:7);
            m.body(add(shoulder,add(shoulder,elbow,-1),.13),cuff,build.sleeve,kit.sleeve,right,9);
            m.rod(cuff,add(cuff,add(elbow,cuff,-1),.22),.081*build.upper,p.captain&&d===1?gold:kit.trim,p.close?12:7);
            m.body(elbow,hand,build.arm,gk?kit.jersey:hue,right,p.close?10:7);
            if(p.close){
                const axis=unit(add(hand,shoulder,-1));
                m.body(add(elbow,axis,-.054),add(elbow,axis,.054),elbowCap,gk?kit.jersey:hue,right);
                m.body(add(ankle,[0,.04,0]),heel,anklet,kit.socks,right);
            }
            if(gk){
                m.rod(wrist,hand,.055,ink);
                if(p.close)m.rod(wrist,add(wrist,add(hand,wrist,-1),.43),.057,ice);
            }else if(p.close&&seed%3===0&&d===-1)m.rod(wrist,hand,.041,white);
            const wristDir=unit(add(hand,elbow,-1));
            const palmDir=leap&&leap.contact&&!spread?
                unit(add(wristDir,add(front,wristDir,-1),leap.contact*.78)):wristDir;
            m.body(hand,add(hand,palmDir,gk ? .153:p.portrait?.094:.12),gk?glove:palm,gk?white:hue,right);
            if(p.portrait){
                if(gk)for(let i=-1.5;i<2;i++){
                    const knuckle=add(add(hand,palmDir,.085),right,i*(.031+.009*(leap?.sweep||0)));
                    const tips=add(knuckle,palmDir,.085-.012*Math.abs(i)-.061*(leap?.punch||0));
                    tips[1]-=.033*(leap?.punch||leap?.cushion||0);
                    m.rod(knuckle,tips,.018,ice);
                }
                if(!gk){
                    // Согнутые пальцы в беге и сжатая кисть при праздновании.
                    const across=unit(cross(palmDir,front));
                    const fold=.012+.019*stride+.031*cheer;
                    for(let i=-1.5;i<2;i++){
                        const base=add(add(hand,palmDir,.06),across,i*.019);
                        const tip=add(add(base,palmDir,.066-.009*Math.abs(i)-.48*fold),front,fold);
                        m.body(base,tip,finger,hue,across,5);
                    }
                }
                const thumb=add(hand,palmDir,.055);
                m.rod(add(thumb,right,-d*.03),add(add(thumb,right,-d*.045),front,.046),.022,gk?white:hue);
            }
        }
        return {head:body(0,1.04,0),yaw,run,contact,rig};
    }
    function football(g,b,state){
        const m=g.players,r=b.radius??.193;
        const y=b.h+r;
        const center=[b.x,y,b.z];
        g.shadows.shadow(b.x,b.z,r*1.5,r*1.35,.95-min(b.h*.14,.55));
        const dx=b.x-state.x,dz=b.z-state.z;
        if(Number.isFinite(dx+dz))state.turn+=max(-1.6,min(1.6,(dx+dz*.6)/r));
        state.x=b.x;state.z=b.z;
        const [rx,rz,ry]=b.turn||[0,-state.turn,0];
        const cx=cos(rx),sx=sin(rx),cy=cos(ry),sy=sin(ry),cz=cos(rz),sz=sin(rz);
        const rotate=(x,y,z)=>{
            const a=y*cx-z*sx,d=y*sx+z*cx;
            const u=x*cz-a*sz;
            return [u*cy+d*sy,x*sz+a*cz,d*cy-u*sy];
        };
        const rings=[];
        for(let i=0;i<=8;i++){
            const angle=PI*i/8;
            rings.push([(1-cos(angle))*.5,r*sin(angle),r*sin(angle),.64+i*.07]);
        }
        m.body(add(center,[0,-r,0]),add(center,[0,r,0]),rings,white,[1,0,0],12);
        // Пять контрастных панелей в каждом из двух поясов.
        for(const sign of [-1,1])for(let i=0;i<5;i++){
            const a=(i+sign*.25)*PI*.4;
            const axis=rotate(sin(a)*.874,cos(a)*.874,.486*sign);
            const base=add(center,axis,r*.964);
            const vx=rotate(cos(a),-sin(a),0),vy=cross(axis,vx);
            const point=k=>add(add(base,vx,r*.34*cos(k)),vy,r*.34*sin(k));
            const v=m.n;
            m.vertex(add(center,axis,r*1.012),ink);
            for(let j=0;j<5;j++)m.vertex(point(j*PI*.4),ink);
            for(let j=0;j<5;j++)m.face(v,v+1+j,v+1+(j+1)%5,v);
        }
    }
    return {actor,football,uniforms,fabric,physique};
})();
