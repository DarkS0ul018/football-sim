// Стадион и разметка в масштабе 105 × 68 м. Атлас строится локально один раз на матч.
const Stadium = (() => {
    const {rgb,white}=ArenaGL;
    // Стилизованные профили чаши. Ярусы, крыша, удаление от поля,
    // кривизна углов, несущие конструкции и высота первого сектора.
    const designs={
        'Спотифай Камп Ноу':[3,'open',3,20,'#a81c47',11],
        'Сантьяго Бернабеу':[3,'ring',1,12,'#b8cdfa',9],
        'Энфилд':[2,'kop',0,3,'#cf243e',12],
        'Эмирейтс':[2,'wave',2,14,'#dc3442',10],
        'Олд Траффорд':[3,'truss',0,5,'#c32c3f',8],
        'Этихад':[2,'wave',3,18,'#88cffb',11],
        'Тоттенхэм Хотспур':[2,'wall',1,13,'#cdd7fe',12],
        'Стэмфорд Бридж':[2,'kop',0,6,'#236af5',8],
        'Альянц Арена':[3,'ring',2,17,'#fe3539',10],
        'Сигнал Идуна Парк':[2,'wall',0,3,'#ffce17',14],
        'Сан-Сиро':[3,'truss',1,6,'#c9422c',11],
        'Олимпийский (Рим)':[2,'oval',9,28,'#96b2df',9],
        'Парк де Пренс':[2,'wave',2,18,'#e1345e',9],
        'Велодром':[2,'wave',2,24,'#47ceee',12],
        'Ла Бомбонера':[3,'open',0,4,'#fac026',9],
        'Маракана':[2,'oval',6,29,'#80ddee',13],
        'Газпром Арена':[3,'ring',2,19,'#56ddff',9],
        'Лукойл Арена':[2,'truss',1,9,'#f34550',10],
        'Озон Арена':[2,'ring',2,22,'#60d892',8],
        'ВЭБ Арена':[2,'kop',1,4,'#2471dc',8],
        'РЖД Арена':[2,'truss',1,5,'#39ad82',8],
        'ВТБ Арена':[2,'ring',1,8,'#458ffa',7],
        'Фишт':[2,'wave',5,17,'#68bbff',10]
    };
    function profile(match,venue){
        const {name,capacity,homeSide}=venue;
        const hash=hashString('arena:'+name);
        const home=homeSide&&match[homeSide];
        const fallback=[capacity<21000?1:capacity<68000?2:3,
            capacity<17000?'open':['truss','ring','wave','kop','oval'][Math.floor(hash*4.99)],
            Math.floor(hash*5),5+Math.round(hashString(name)*16),home?getTeamColors(home).primary:'#68e4ff',
            Math.min(12,4+Math.sqrt(capacity)/33)];
        const [tiers,roof,gap,curve,accent,lower]=designs[name]||fallback;
        return {tiers,roof,gap,curve,accent,lower,hash};
    }
    const lighting={
        day:{key:[-.265,.34,-.126],grade:[1.07,1.04,.98],sky:[.56,.76,.95],shadows:[[.74,.34,.34]]},
        evening:{key:[-.31,.21,.17],grade:[1.12,.98,.89],sky:[.93,.53,.42],shadows:[[1.25,-.64,.35]]},
        night:{key:[-.17,.38,.07],grade:[.96,1.02,1.11],sky:[.032,.053,.105],shadows:[[.48,.46,.21],[-.53,.39,.17]]}
    };

    function atlas(match,venue,design){
        const {time,pattern}=venue;
        const day=time==='day';
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=2048;
        const c=canvas.getContext('2d');
        let seed=1+Math.floor(design.hash*65535);
        const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
        function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h);}
        function circle(x,y,r,fill,start=0,end=2*Math.PI){
            c.beginPath();c.arc(x,y,r,start,end);
            if(fill){c.fillStyle=fill;c.fill();}else c.stroke();
        }
        // Тонкая фактура газона и полосы стрижки. Детерминированный шум не затрагивает генератор матча.
        const turf=c.createImageData(2048,1280),p=turf.data;
        const evening=time==='evening',spacing=pattern==='wide'?7.5:5.25;
        for(let y=0,i=0;y<1280;y++){
            const v=(y-640)*78/1280;
            const line=Math.floor(v/5.66)&1;
            for(let x=0;x<2048;x++){
                const u=(x-1024)*124/2048;
                const band=pattern==='rings'?Math.sqrt(u*u+v*v):pattern==='diagonal'?(u+.78*v):u;
                const stripe=(Math.floor(band/spacing)&1)^(pattern==='checks'?line:0);
                const noise=rand()*22-11;
                const edge=.000046*u*u+.000094*v*v;
                const beam=day?1:evening ? .94-.0018*u:1+.05*Math.cos(.126*u)*Math.cos(.12*v);
                const k=beam*(1-edge);
                p[i++]=(day?50:34)*k+stripe*15+noise;
                p[i++]=(day?148:136)*k+stripe*17+line*2+noise;
                p[i++]=(day?73:68)*k+stripe*5+noise*.68;p[i++]=255;
            }
        }
        const fmt=gameFormat();
        c.putImageData(turf,0,0);
        if(fmt.futsal){
            rect(0,0,2048,1280,'#06456b');
            for(let i=0;i<20;i++)rect(157+i*86.7,82,86.8,1116,i%2?'#177c9e':'#167697');
        }
        c.save();c.translate(1024,640);c.scale(2048/124,1280/78);
        c.strokeStyle='rgba(252,255,247,.96)';c.lineWidth=.158;
        c.strokeRect(-52.5,-34,105,68);rect(-.079,-34,.158,68,c.strokeStyle);
        circle(0,0,9.15);circle(0,0,.2,'white');
        for(const sign of [-1,1]){
            c.save();c.scale(sign,1);
            if(fmt.rolling){
                const x=105/fmt.len,y=68/fmt.wid;
                c.save();c.translate(52.5,0);c.scale(x,y);c.lineWidth=.14;
                if(fmt.futsal){
                    c.beginPath();c.arc(0,-1.5,6,-Math.PI/2,-Math.PI,true);
                    c.lineTo(-6,1.5);c.arc(0,1.5,6,Math.PI,Math.PI/2,true);
                    c.stroke();circle(-10,0,.13,'white');
                }else if(fmt.size===7)circle(0,0,6,null,Math.PI/2,1.5*Math.PI);
                else c.strokeRect(-11,-13.8,11,27.6);
                circle(-fmt.mark,0,.14,'white');
                c.restore();
            }else{
            c.strokeRect(36,-20.16,16.5,40.32);c.strokeRect(47,-9.16,5.5,18.32);
            circle(41.5,0,.18,'white');
            const a=Math.acos(5.5/9.15);
            circle(41.5,0,9.15,null,Math.PI-a,Math.PI+a);
            }
            circle(52.5,34,1,null,Math.PI,1.5*Math.PI);
            circle(52.5,-34,1,null,.5*Math.PI,Math.PI);
            rect(52.62,-3.86,2.1,7.72,'#07161935');
            c.restore();
        }
        c.restore();
        // Тень от навеса идёт вдоль края поля, оставаясь на месте при панорамировании.
        if(time!=='night'&&design.roof!=='open'){
            const sunset=time==='evening';
            c.save();c.beginPath();c.rect(0,0,2048,1280);c.clip();
            const r=design.curve*6;
            const left=(sunset?320:52)+design.tiers*44;
            c.beginPath();c.rect(0,0,2048,1280);
            c.moveTo(left+r,98);
            c.lineTo(2110,98);c.lineTo(2110,1330);c.lineTo(left+139,1330);
            c.lineTo(left,98+r);c.quadraticCurveTo(left,98,left+r,98);
            c.fillStyle=sunset?'#10213b66':'#0a1c313d';c.fill('evenodd');
            for(let j=0;j<20;j++)rect(j*108,92,16,19,'#15284037');
            c.restore();
        }
        const competition=matchCompetitionIdentity(match).name;
        for(let side=0;side<2;side++){
            const team=match[side?'team2':'team1'],kit=getTeamColors(team);
            const base=1024*side;
            rect(base,1280,1024,384,'#0e1a2c');
            const shirts=[kit.primary,kit.primary,kit.primary,kit.secondary,'#778693','#151d34','#243445','#f2f6ff','#252c39'];
            const faces=['#ca8869','#875949','#deb396','#f3c1a8','#ab8168'];
            for(let row=0;row<20;row++){
                const y=1285+row*19;
                rect(base,y+13,1024,3,'#334152');
                rect(base+968,y,38,19,'#58637b');rect(base+968,y+10,38,5,'#273448');
                for(let i=0;i<59;i++){
                    if(rand()>venue.crowd/venue.capacity)continue;
                    const x=base+12+i*16.3+rand()*3,top=y+rand()*5;
                    const shirt=shirts[Math.floor(rand()*shirts.length)],face=faces[Math.floor(rand()*faces.length)];
                    rect(x-6,top+6,12,10,shirt);rect(x-5,top+7,2,7,'#ffffff25');
                    rect(x-4,top+11,8,6,'#07142565');
                    circle(x,top+3,3.8,face);rect(x-3,top-1,6,2,'#241822');
                    if(rand()<.13){
                        rect(x-7,top-3,2,11,face);rect(x+5,top-3,2,11,face);
                        rect(x-8,top-4,16,3,kit.primary);rect(x-6,top-4,5,3,kit.secondary);
                    }
                }
            }
            const shade=c.createLinearGradient(0,1280,0,1664);
            shade.addColorStop(0,'#00071bbd');shade.addColorStop(1,'#0d213547');
            rect(base,1280,1024,384,shade);
            rect(base,1664,1024,96,kit.primary);
            rect(base+16,1674,112,76,kit.secondary);
            rect(base+896,1674,112,76,kit.secondary);
            c.textAlign='center';c.textBaseline='middle';c.font='900 72px Arial';
            c.fillStyle=kit.text;c.fillText(team.name.toUpperCase(),base+512,1716,720);
            rect(base,1760,1024,96,side?'#133983':'#071928');
            c.font='italic 900 61px Arial';c.fillStyle=side?'#ffffff':'#91f3fc';
            c.fillText(side?competition.toUpperCase():'///  FOOTBALL SIM PRO',base+512,1812,944);
        }
        c.font='900 36px Arial';c.fillStyle='#fff';
        for(let i=0;i<100;i++)c.fillText(String(i),24+i%32*48,1882+48*Math.floor(i/32),42);
        const shade=c.createRadialGradient(1616,1952,0,1616,1952,64);
        shade.addColorStop(0,'#fff');shade.addColorStop(.4,'#ffffff89');shade.addColorStop(1,'#ffffff00');
        rect(1552,1888,128,128,shade);
        for(let i=0;i<=24;i++)rect(1695+14*i,1860,1.7,140,'#ffffffaa');
        for(let i=0;i<=10;i++)rect(1696,1859+14*i,336,1.7,'#ffffffaa');
        // Лента над выходом и ткань флагов в свободной строке атласа.
        rect(196,2000,988,48,'#0b1628');
        c.textAlign='center';c.textBaseline='middle';c.fillStyle='#f0f8ff';c.font='900 38px Arial';
        c.fillText(venue.homeSide?venue.name.toUpperCase():competition.toUpperCase(),690,2026,898);
        for(let i=0;i<2;i++){
            const team=match[i?'team2':'team1'],kit=getTeamColors(team),base=1200+i*144;
            rect(base,2000,136,48,kit.primary);
            for(const k of [0,1,2,3])rect(base+6+k*35,2000,12,48,kit.secondary);
            circle(base+68,2024,23,kit.text);circle(base+68,2024,20,kit.primary);
            c.fillStyle=kit.text;c.font='italic 900 23px Arial';
            c.fillText(teamShort(team.name),base+68,2026,34);
        }
        return canvas;
    }
    function build(g,match,venue,kits){
        const {time}=venue,design=profile(match,venue);
        const day=time==='day',m=g.stadium,net=g.net;
        m.reset();net.reset();g.fans.reset();
        const dark=rgb('#101f31'),steel=rgb('#516179'),rail=rgb('#b5c7d6'),blue=rgb('#38d7ff');
        // Плавный переход от светлого горизонта к зениту над открытой чашей.
        const sky=lighting[time].sky;
        const horizon=rgb(day?'#d7edff':time==='evening'?'#ffbf78':'#233559');
        const zenith=rgb(day?'#4888d3':time==='evening'?'#565389':'#060d20');
        const skyAt=(i,h)=>[134*Math.cos(i*Math.PI/12),h,134*Math.sin(i*Math.PI/12)];
        for(let i=0;i<24;i++){
            let prev=m.n;
            for(const [h,c] of [[0,horizon],[32,horizon],[58,sky],[105,zenith]]){
                m.vertex(skyAt(i,h),c);m.vertex(skyAt(i+1,h),c);
                if(h)m.face(prev,prev+1,prev+3,prev+2);
                prev=m.n-2;
            }
        }
        m.quad([-62,0,-39],[62,0,-39],[62,0,39],[-62,0,39],white,[1,1,2046,1278]);
        m.quad([-76,-.04,-50],[76,-.04,-50],[76,-.04,50],[-76,-.04,50],rgb('#193d41'));
        for(const sign of [-1,1]){
            const x=52.5*sign,d=x+2*sign,r=3.66;
            m.rod([x,2.44,-r],[x,2.44,r],.081,white);
            for(const z of [-r,r]){
                m.rod([x,0,z],[x,2.5,z],.081,white);
                m.rod([d,0,z],[d,2.2,z],.035,rail);
                m.rod([d,2.2,z],[x,2.44,z],.035,white);
                net.quad([x,2.44,z],[d,2.2,z],[d,0,z],[x,0,z],white,[1696,1860,112,140]);
                const f=z>0?34:-34;
                m.rod([x,0,f],[x,1.65,f],.038,white);
                m.quad([x,1.65,f],[x+sign*.53,1.52,f+.14],[x+sign*.53,1.19,f+.14],[x,1.31,f],rgb('#ffb325'));
            }
            // Задняя стенка прогибается локально в точке удара.
            for(let i=0;i<24;i++)for(let j=0;j<10;j++){
                const z=-r+i*r/12,h=2.2-j*.22;
                net.quad([d,h,z],[d,h,z+r/12],[d,h-.22,z+r/12],[d,h-.22,z],white,[1696+i*14,1860+j*14,14,14]);
            }
            net.quad([x,2.44,-r],[x,2.44,r],[d,2.2,r],[d,2.2,-r],white,[1696,1860,336,112]);
        }
        // Сектора образуют замкнутую чашу со скошенными углами.
        const {tiers,roof,curve,gap,lower}=design;
        const tint=rgb(design.accent),supporters=['team1','team2'].map(side=>getTeamColors(match[side]));
        const extentX=62+gap,extentZ=42+gap;
        const rim=[[-3.5,-extentZ],[3.5,-extentZ]];
        // Четыре дуги одинаковой кривизны соединены прямыми трибунами.
        for(let edge=0;edge<4;edge++){
            const cx=(edge<2?1:-1)*(extentX-curve),cz=(edge===0||edge===3?-1:1)*(extentZ-curve);
            const steps=curve>14?3:2;
            for(let k=0;k<=steps;k++){
                const angle=(edge-1+k/steps)*Math.PI*.5;
                rim.push([cx+curve*Math.cos(angle),cz+curve*Math.sin(angle)]);
            }
        }
        let seed=1+Math.floor(design.hash*65535);
        const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
        const walkways=rgb('#263645'),fans=g.fans;
        const palettes=supporters.map(kit=>[kit.primary,kit.secondary,'#dddfe7','#354052'].map(rgb));
        const faces=['#e6bb95','#bc7e53','#885746'].map(rgb);
        const occupancy=venue.crowd/venue.capacity;
        const liveRows=matchMedia('(pointer:coarse)').matches?1:2;
        const home=venue.homeSide==='team1'?0:venue.homeSide==='team2'?1:-1;
        // Выделенный гостевой сектор. На нейтральном поле трибуны делятся поровну.
        function sector(x,z){
            if(home<0)return x<0?0:1;
            return (home===0?x:-x)>extentX-3&&z<14?1-home:home;
        }
        const ring=(x,z,h,b)=>[x*(1+b/extentX),h,z*(1+b/extentZ)];
        // Модуль U от 8 кодирует дальний сектор, знак — болельщиков команды.
        // Вершины зрителей и флагов используют меньшие значения для фазы движения.
        function terrace(panel,s,base,top,offset,depth,exposure){
            const first=fans.n,dir=s?1:-1;
            const u=dir*(8*2048+s*1024+4),v=u+dir*1016;
            fans.vertex(panel(0,top,offset+depth),white,exposure,u,1292);
            fans.vertex(panel(1,top,offset+depth),white,exposure,v,1292);
            fans.vertex(panel(1,base,offset),white,exposure,v,1652);
            fans.vertex(panel(0,base,offset),white,exposure,u,1652);
            fans.face(first,first+1,first+2,first+3);
        }
        const fanQuad=(a,b,c,d,col,phase,raise=0,base=0)=>{
            const i=fans.n;
            fans.vertex(a,col,1,phase,raise);fans.vertex(b,col,1,phase,raise);
            fans.vertex(c,col,.85,phase,base);fans.vertex(d,col,.85,phase,base);
            fans.face(i,i+1,i+2,i+3);
        };
        function stand(point,length,s,base,top,depth,offset){
            const palette=palettes[s];
            const count=Math.floor(length/.81);
            for(let row=0;row<liveRows;row++)for(let j=0;j<count;j++){
                if(random()>occupancy||j%18===0)continue;
                const t=(j+.45+row*.16)/count;
                const phase=(1+random()*6.28)*(s?1:-1)*2048;
                const y=base+.12+row*.57;
                const d=offset+row*.57*depth/(top-base)-.38;
                const face=faces[Math.floor(random()*3)];
                const color=palette[random()<.52?0:1+Math.floor(random()*3)];
                const at=(u,h,back=0)=>point(t+u/length,y+h,d+back);
                // Передние ряды имеют собственные тела, головы, руки и шарфы.
                fanQuad(at(-.24,.64),at(.24,.64),at(.18,0),at(-.18,0),color,phase,340);
                fanQuad(at(-.126,.91),at(.126,.91),at(.113,.62),at(-.113,.62),face,phase,340,340);
                fanQuad(at(-.12,.96,-.01),at(.12,.96,-.01),at(.13,.86,-.01),at(-.13,.86,-.01),dark,phase,340,340);
                const scarf=random()<.36;
                const hand=scarf ? .85:.29+.37*(Math.sin(phase)+1)/2;
                for(const sign of [-1,1]){
                    const x=sign*.29;
                    fanQuad(at(x-.045,hand,-.07),at(x+.045,hand,-.07),at(sign*.18+.05,.53),at(sign*.18-.05,.53),face,phase,2048,340);
                }
                if(scarf)fanQuad(at(-.37,.91,-.085),at(.37,.91,-.085),at(.37,.8,-.085),at(-.37,.8,-.085),palette[1],phase,2048,2048);
                else if(time!=='day')fanQuad(at(.25,hand+.06,-.12),at(.32,hand+.06,-.12),at(.32,hand-.08,-.12),at(.25,hand-.08,-.12),rail,phase,-2048,-2048);
            }
            if(length<9)return;
            const t=.16+random()*.34,phase=(1+random()*6.28)*(s?1:-1)*2048;
            const at=(u,y,shift)=>point(t+u/length,base+y,offset+.54+shift);
            m.rod(at(0,.35,0),at(0,4.35,0),.035,rail,4);
            // Флаг имеет закреплённый край и волнистую поверхность из десяти полос.
            for(let i=0;i<=10;i++){
                const u=i/10,v=2048*(2+u),fold=.22*Math.sin(10*u);
                fans.vertex(at(u*2.85,4.3-u*.2,fold),white,.94+.15*Math.cos(10*u),phase,v);
                fans.vertex(at(u*2.85,2.68-u*.2,fold),white,.89+.12*Math.cos(10*u),phase,v+4096);
                if(i){const n=fans.n;fans.face(n-4,n-2,n-1,n-3);}
            }
        }
        for(let i=0;i<rim.length;i++){
            const [x,z]=rim[i],[x2,z2]=rim[(i+1)%rim.length];
            const length=Math.hypot(x2-x,z2-z);
            const parts=Math.max(1,Math.round(length/17));
            const point=(k,h,b)=>ring(x+(x2-x)*k,z+(z2-z)*k,h,b);
            function strip(a,b,y,h,d,e,col,tex,light=1){
                m.quad(point(a,h,e),point(b,h,e),point(b,y,d),point(a,y,d),col,tex,light);
            }
            const end=Math.abs(x+x2)>extentX*1.86;
            const wall=(roof==='wall'||roof==='kop')&&end&&x<0;
            const rows=wall?1:tiers;
            const step=lower*(roof==='wall' ? .96:1.28);
            const tower=lower+(tiers-1)*(lower*.82+3.1)+1.85;
            strip(0,1,0,tower+2,36,36,dark);
            strip(0,1,0,1.7,0,0,walkways);
            strip(0,1,1.65,1.79,0,0,rail);
            if(roof==='oval')strip(0,1,-.005,-.005,-gap+.1,-.05,rgb('#964f4b'));
            for(let j=0;j<parts;j++){
                const a=j/parts,b=(j+1)/parts,center=point((a+b)/2,0,0);
                const s=sector(center[0],center[2]);
                const panel=(t,y,d)=>point(a+t*(b-a),y,d);
                if(i!==0){
                    strip(a,b,.08,.91,-3.4-gap,-3.4-gap,white,[1024*((i+j)%2)+3,1764,1018,88]);
                    strip(a,b,.91,.98,-3.4-gap,-3.4-gap,tint);
                    strip(a,b,.98,.98,-3.4-gap,-3.16-gap,rail);
                    strip(a,b,.01,.025,-3.41-gap,-2.8-gap,dark);
                }
                let base=1.79,offset=0;
                for(let r=0;r<rows;r++){
                    const depth=wall?step*2.1:step*(1-r*.11);
                    const top=wall?tower:base+lower*(r ? .82:1);
                    const exposure=(day?1.24:1.02)-r*.095;
                    terrace(panel,s,base,top,offset,depth,exposure);
                    if(r===0&&i!==0)stand(panel,length/parts,s,base,top,depth,offset);
                    const lip=offset+depth-.63;
                    strip(a,b,top,top+.17,lip,lip,rail);
                    if(i===0||length/parts<8||r>0&&roof==='ring'){
                        strip(a,b,top+.17,top+1.54,lip,lip,tint);
                    }else{
                        strip(a,b,top+.17,top+1.54,lip,lip,white,[1024*s+4,1668,1016,88]);
                    }
                    strip(a,b,top+1.54,top+1.72,lip,lip,tint);
                    if(r<rows-1){
                        strip(a,b,top+1.72,top+3.1,lip,lip,dark);
                        for(let k=0;k<8;k++)strip(a+(b-a)*k/8,a+(b-a)*(k+.89)/8,top+1.89,top+2.86,lip-.05,lip-.05,k%3?steel:rail);
                        strip(a,b,top+2.94,top+3.1,lip-1.6,lip-1.6,blue);
                        strip(a,b,top+3.1,top+3.1,lip-1.6,lip,steel);
                    }
                    base=top+3.1;offset=lip-1.6;
                }
                const back=offset+1.6,crest=tower+2;
                const h=t=>crest+(roof==='wave'?2.5+3*Math.cos(2*Math.PI*panel(t,0,0)[0]/extentX):
                    roof==='kop'&&end?4:roof==='ring'?1.5:0);
                const front=roof==='open'?back-2:roof==='kop'?6:2;
                const arch=(low,high,d,color)=>m.quad(panel(0,h(0)+high,d),panel(1,h(1)+high,d),panel(1,h(1)+low,d),panel(0,h(0)+low,d),color);
                if(roof!=='open'){
                    strip(a,b,tower,crest+3,back,back,dark);
                    m.quad(panel(0,crest+3,back),panel(1,crest+3,back),panel(1,h(1),front),panel(0,h(0),front),steel);
                    m.rod(panel(0,h(0),front),panel(0,crest,back),.16,rail);
                    arch(-.94,.04,front,dark);arch(-.98,-.84,front-.05,tint);
                    if(roof==='truss'){
                        for(let k=0;k<4;k++){
                            m.rod(panel(k/4,h(0)-(k%2?2.45:.9),front),panel((k+1)/4,h(0)-(k%2 ? .9:2.45),front),.13,tint);
                        }
                        arch(-2.61,-2.36,front,tint);
                    }
                }
                const lampY=roof==='truss'?-2.65:-.78;
                if(roof!=='open'||j===0){
                    for(let k=1;k<=5;k++){
                        const l=k/7,r=(k+.8)/7;
                        m.quad(panel(l,h(l)+lampY,front-.1),panel(r,h(r)+lampY,front-.1),
                            panel(r,h(r)+lampY-.5,front-.1),panel(l,h(l)+lampY-.5,front-.1),day?rail:white);
                    }
                    if(!day)net.quad(panel(0,h(0)+2,front-.4),panel(1,h(1)+2,front-.4),
                        panel(1,h(1)-5,front-.4),panel(0,h(0)-5,front-.4),[.68,.88,1,.54],[1552,1888,128,128]);
                }
            }
        }
        // Тоннель с наклонными откосами и световой лентой названия стадиона.
        const frame=(w,y,z,h,c)=>m.quad([-w,h,z],[w,h,z],[w,y,z],[-w,y,z],c);
        frame(4,0,-40,6.85,dark);frame(3.35,0,-39.94,4.35,tint);frame(3.15,0,-39.86,4.14,rgb('#030710'));
        frame(10,4.82,-39.92,6.61,tint);
        m.quad([-10,6.46,-39.88],[10,6.46,-39.88],[10,4.97,-39.88],[-10,4.97,-39.88],white,[198,2002,984,44]);
        g.setup(atlas(match,venue,design),Footballers.fabric(kits),lighting[time]);
    }
    return {build,profile};
})();
