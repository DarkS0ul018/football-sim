// Геометрия стадионов и разметка в метрах. Атлас строится локально один раз на матч.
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
        'Фишт':[2,'wave',5,17,'#68bbff',10],
        'Groupama Stadium':[3,'wave',1,12,'#3252bc',8],
        'Stadium of Light':[2,'truss',1,5,'#e12536',11],
        'Reale Arena':[2,'ring',1,14,'#5ea5ef',10],
        'Тумба':[1,'open',5,19,'#dadce2',13],
        'American Express Stadium':[2,'wave',2,9,'#4698ea',8],
        'Elland Road':[2,'kop',0,3,'#f3d63e',9],
        'Hill Dickinson Stadium':[2,'wall',1,6,'#4171f8',12],
        'Riverside Stadium':[2,'truss',1,6,'#d73c3b',8],
        'London Stadium':[2,'oval',10,29,'#80c9f8',11],
        'Estadio José Zorrilla':[2,'open',1,7,'#ad84ef',8],
        'Stadio Luigi Ferraris':[2,'truss',0,2,'#d55940',10],
        'Veltins Arena':[2,'ring',2,10,'#4e8bec',13],
        'Olympic Stadium Berlin':[2,'oval',11,30,'#6497df',12],
        'Volkswagen Arena':[2,'ring',1,6,'#86cd50',8],
        'Stade Geoffroy Guichard':[2,'wall',0,4,'#56bb84',10]
    };
    function perimeter(width,depth,radius,steps){
        const rim=[[-3.5,-depth],[3.5,-depth]];
        for(let edge=0;edge<4;edge++){
            const cx=(edge<2?1:-1)*(width-radius),cz=(edge===0||edge===3?-1:1)*(depth-radius);
            for(let k=0;k<=steps;k++){
                const angle=(edge-1+k/steps)*Math.PI*.5;
                rim.push([cx+radius*Math.cos(angle),cz+radius*Math.sin(angle)]);
            }
        }
        return rim;
    }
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
        const fmt=MATCH_FORMATS[venue.formatSize]||MATCH_FORMATS[11];
        const w=fmt.rolling?fmt.len+6:124,h=fmt.rolling?fmt.wid+6:78;
        const L=fmt.len/2,B=fmt.wid/2;
        c.save();c.beginPath();c.rect(0,0,2048,1280);c.clip();
        if(fmt.futsal)SmallArenas.parquet(c,rand);
        else{
            // Два масштаба фактуры: следы катка в направлении стрижки и отдельные травинки.
            const turf=c.createImageData(2048,1280),p=turf.data;
            const evening=time==='evening',spacing=fmt.rolling?fmt.len/12:pattern==='wide'?7.5:5.25;
            // Освещение и рельеф поперёк поля не меняются от ряда к ряду.
            const beams=new Float32Array(2048),edges=new Float32Array(2048);
            for(let x=0;x<2048;x++){
                const u=(x-1024)*w/2048;
                edges[x]=.14*(u/L)**2;
                beams[x]=evening?-.1*u/L-.03:Math.cos(.135*u);
            }
            for(let y=0,i=0;y<1280;y++){
                const v=(y-640)*h/1280;
                const line=Math.floor(v/(B/6))&1;
                const lamp=day?0:evening?1:.066*Math.cos(.126*v),border=.105*(v/B)**2;
                for(let x=0;x<2048;x++){
                    const u=(x-1024)*w/2048;
                    const band=pattern==='rings'?Math.sqrt(u*u+v*v):pattern==='diagonal'?(u+.78*v):u;
                    const stripe=(Math.floor(band/spacing)&1)^(pattern==='checks'?line:0);
                    const noise=rand()*25-12.5;
                    const edge=edges[x]+border;
                    const beam=1+lamp*beams[x];
                    const k=beam*(1-edge);
                    p[i++]=(day?50:34)*k+stripe*14+noise;
                    p[i++]=(day?148:136)*k+stripe*16+line*3+noise;
                    p[i++]=(day?73:68)*k+stripe*6+noise*.68;p[i++]=255;
                }
            }
            c.putImageData(turf,0,0);
            for(let i=0;i<16000;i++){
                const x=rand()*2048,y=rand()*1280;
                rect(x,y,.6+rand(),1+rand()*3,i&1?'#e4ffb229':'#00391e33');
            }
            for(const sign of [-1,1]){
                const x=1024+sign*(L-1.6)*2048/w;
                const wear=c.createRadialGradient(x,640,2,x,640,2048*3/w);
                wear.addColorStop(0,'#dfa76258');wear.addColorStop(1,'#b3905400');
                rect(x-150,484,300,312,wear);
            }
        }
        c.save();c.translate(1024,640);c.scale(2048/w,1280/h);
        c.strokeStyle=fmt.futsal?'#fff':'rgba(252,255,247,.96)';
        c.lineWidth=fmt.futsal?.084:fmt.rolling?.116:.158;
        c.strokeRect(-L,-B,2*L,2*B);rect(-c.lineWidth/2,-B,c.lineWidth,B*2,c.strokeStyle);
        circle(0,0,fmt.futsal?3:fmt.rolling?fmt.wall:9.15);circle(0,0,fmt.rolling?.1:.2,'white');
        for(const sign of [-1,1]){
            c.save();c.scale(sign,1);
            if(fmt.rolling){
                if(fmt.futsal){
                    c.beginPath();c.arc(L,-1.5,6,-Math.PI/2,-Math.PI,true);
                    c.lineTo(L-6,1.5);c.arc(L,1.5,6,Math.PI,Math.PI/2,true);
                    c.fillStyle='#0f7d9de8';c.fill();c.stroke();
                    circle(L-10,0,.1,'white');
                    for(const z of [-5,5])circle(L-10,z,.05,'white');
                    for(const x of [5,10])rect(x-.04,B-.4,.08,.8,'white');
                }else if(fmt.size===7)circle(L,0,6,null,Math.PI/2,1.5*Math.PI);
                else c.strokeRect(L-11,-13.8,11,27.6);
                circle(L-fmt.mark,0,.115,'white');
            }else{
                c.strokeRect(36,-20.16,16.5,40.32);c.strokeRect(47,-9.16,5.5,18.32);
                circle(41.5,0,.18,'white');
                const a=Math.acos(5.5/9.15);
                circle(41.5,0,9.15,null,Math.PI-a,Math.PI+a);
            }
            const corner=fmt.cornerRadius;
            circle(L,B,corner,null,Math.PI,1.5*Math.PI);
            circle(L,-B,corner,null,.5*Math.PI,Math.PI);
            rect(L+.12,-fmt.goalWidth/2-.15,fmt.depth,fmt.goalWidth+.3,'#07161935');
            c.restore();
        }
        c.restore();
        if(!fmt.futsal&&time!=='night'&&(fmt.size===8||!fmt.rolling&&design.roof!=='open')){
            const sunset=time==='evening';
            const reach=fmt.size===8?260:clamp(110+design.lower*design.tiers*5-design.gap*7,90,305);
            const shadow=c.createLinearGradient(0,0,0,reach);
            shadow.addColorStop(0,'#0e203478');shadow.addColorStop(.85,'#10213b44');shadow.addColorStop(1,'#10213b00');
            c.save();c.transform(1,sunset?.052:.022,0,1,0,0);
            rect(0,-120,2048,380,shadow);
            const span=design.roof==='truss'?82:122;
            for(let j=0;j<2048;j+=span){
                rect(j,0,9,reach*.91,'#1528401c');
                if(design.roof==='truss'){
                    c.save();c.transform(1,0,span/reach,1,0,0);
                    rect(j,0,6,reach*.9,'#1528401a');c.restore();
                }
            }
            c.restore();
        }else if(!fmt.rolling&&time==='night'){
            // Рассеянные пучки прожекторов запекаются в атлас один раз.
            const lamps=design.roof==='open'?2:4;
            for(let i=0;i<lamps;i++)for(const y of [145,1135]){
                const x=(i+.5)*2048/lamps;
                const beam=c.createRadialGradient(x,y,0,x,y,510);
                beam.addColorStop(0,'#defaff23');beam.addColorStop(1,'#e0faff00');
                rect(x-510,y-510,1020,1020,beam);
            }
        }
        c.restore();
        const competition=matchCompetitionIdentity(match).name;
        const derby=derbyTitle(match.team1,match.team2);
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
            if(derby){
                // Карточки над головами складываются в цветную мозаику сектора.
                c.save();
                for(let r=0;r<16;r++)for(let j=0;j<60;j++){
                    const d=Math.abs(j-30)+Math.abs(r-7)*1.45;
                    if(d>20&&r>8)continue;
                    rect(base+18+16*j,1293+r*19,15,16,d<6||d>10&&d<13?kit.secondary:kit.primary);
                }
                c.textAlign='center';c.textBaseline='middle';c.font='900 83px Arial';
                c.lineWidth=7;c.strokeStyle='#04121d';c.fillStyle='#fff';
                c.strokeText(teamShort(team.name),base+505,1430,295);
                c.fillText(teamShort(team.name),base+505,1430,295);
                c.restore();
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
        const rivalry=derbyTitle(match.team1,match.team2);
        const day=time==='day',m=g.stadium,net=g.net;
        m.reset();net.reset();g.fans.reset();
        const fmt=MATCH_FORMATS[venue.formatSize];
        const dark=rgb('#101f31'),steel=rgb('#516179'),rail=rgb('#b5c7d6'),blue=rgb('#38d7ff');
        const supporters=['team1','team2'].map(side=>getTeamColors(match[side]));
        let seed=1+Math.floor(design.hash*65535);
        const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
        const walkways=rgb('#263645'),fans=g.fans;
        const palettes=supporters.map(kit=>[kit.primary,kit.secondary,'#dddfe7','#354052'].map(rgb));
        const faces=['#e6bb95','#bc7e53','#885746'].map(rgb);
        const occupancy=venue.crowd/venue.capacity;
        const liveRows=matchMedia('(pointer:coarse)').matches?1:2;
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
                const phase=(1+(rivalry?t*4.5+row*.36+random()*.37:random()*6.28))*(s?1:-1)*2048;
                const y=base+.12+row*.57;
                const d=offset+row*.57*depth/(top-base)-.38;
                const face=faces[Math.floor(random()*3)];
                const color=palette[random()<.52?0:1+Math.floor(random()*3)];
                const at=(u,h,back=0)=>point(t+u/length,y+h,d+back);
                // Силуэт сохраняет объём при взгляде сбоку и сверху. Кольца одной
                // фигуры получают общую фазу, поэтому голова остаётся на плечах.
                const size=.92+.15*random(),hair=random()<.25?rgb('#63402e'):dark;
                const band=(h,w,b,col,lift,prev)=>{
                    const first=fans.n;
                    for(let k=0;k<6;k++){
                        const a=k*Math.PI/3,normal=Math.cos(a);
                        fans.vertex(at(w*Math.sin(a),h*size,-b*normal),col,.86+.13*normal+.07*Math.sin(a),phase,lift);
                    }
                    if(prev!=null)for(let k=0;k<6;k++){
                        const j=(k+1)%6;
                        fans.face(prev+k,prev+j,first+j,first+k);
                    }
                    return first;
                };
                const belt=band(0,.19,.12,color,0);
                const shoulders=band(.58,.27,.15,color,340,belt);
                band(.65,.12,.095,color,340,shoulders);
                const jaw=band(.641,.087,.09,face,340);
                const crown=band(.852,.135,.137,face,340,jaw);
                const fringe=band(.879,.141,.138,hair,340,crown);
                band(.974,.004,.004,hair,340,fringe);
                const scarf=random()<(rivalry?.74:.36);
                const hand=size*(scarf ? .86:.29+.37*(Math.sin(phase)+1)/2);
                for(const sign of [-1,1]){
                    const x=sign*.29;
                    fanQuad(at(x-.045,hand,-.13),at(x+.045,hand,-.13),at(sign*.18+.05,.53),at(sign*.18-.05,.53),face,phase,2048,340);
                }
                if(scarf)fanQuad(at(-.37,hand+.05,-.2),at(.37,hand+.05,-.2),at(.37,hand-.06,-.2),at(-.37,hand-.06,-.2),palette[1],phase,2048,2048);
                else if(time!=='day')fanQuad(at(.25,hand+.06,-.12),at(.32,hand+.06,-.12),at(.32,hand-.08,-.12),at(.25,hand-.08,-.12),rail,phase,-2048,-2048);
            }
            if(length<9&&!fmt?.rolling)return;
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
        if(fmt?.rolling)return SmallArenas.build(g,fmt,atlas(match,venue,design),Footballers.fabric(kits),lighting[time],venue,stand);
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
        // У камеры над бровкой остаётся видимым покрытие за полем.
        m.quad([-126,-.04,-98],[126,-.04,-98],[126,-.04,98],[-126,-.04,98],rgb('#193d41'));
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
        const tint=rgb(design.accent);
        const extentX=62+gap,extentZ=42+gap;
        // Рекламный периметр строится от поля отдельно. Уменьшенная
        // копия овальной трибуны проходила прямо через угловые флажки.
        const steps=curve>14?3:2;
        const rim=perimeter(extentX,extentZ,Math.min(curve,15+2*gap),steps);
        const boards=perimeter(58.6,38.6,Math.min(curve,8),steps);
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
                    const [bx,bz]=boards[i],[ex,ez]=boards[(i+1)%boards.length];
                    const ad=(t,h,r=0)=>[(bx+(ex-bx)*t)*(1+r/58.6),h,(bz+(ez-bz)*t)*(1+r/38.6)];
                    const face=(low,high,col,uv,rear=0)=>
                        m.quad(ad(a,high,rear),ad(b,high,rear),ad(b,low),ad(a,low),col,uv);
                    face(.08,.91,white,[1024*((i+j)%2)+3,1764,1018,88]);
                    face(.91,.98,tint);
                    face(.98,.98,rail,undefined,.24);
                    face(.01,.025,dark,undefined,.6);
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
                // Геометрия над верхним ярусом остаётся за пределами поля.
                if(roof==='open'&&j===0&&Math.abs(z)>extentZ*.8&&Math.abs(x)>extentX*.68){
                    const d=back+.8;
                    m.rod(panel(0,tower-2,d),panel(0,crest+9,d),.29,steel,5);
                    for(let k=0;k<3;k++){
                        const y=crest+7+k*.82;
                        m.quad(panel(-.12,y,d),panel(.12,y,d),panel(.12,y+.65,d),panel(-.12,y+.65,d),day?rail:white);
                    }
                }else if(roof==='wave'||roof==='oval'||roof==='ring'){
                    // Световая полоса и растяжки кольцевого козырька.
                    const rimY=roof==='wave'?2.15:1.55;
                    arch(-rimY,-rimY+.18,front,day?tint:rail);
                    m.rod(panel(0,h(0)-rimY,front),panel(.5,h(.5),front),.065,steel,4);
                    m.rod(panel(.5,h(.5),front),panel(1,h(1)-rimY,front),.065,steel,4);
                    if(roof==='ring')arch(.05,.46,front,tint);
                }else if((roof==='kop'||roof==='wall')&&end){
                    arch(-2.2,-1.47,front,tint);
                    arch(-2.26,-2.16,front-.05,white);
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
