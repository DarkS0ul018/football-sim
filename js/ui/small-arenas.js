// Малые арены. Все конструкции строятся один раз на матч в метрах.
// Нижняя часть общего атласа содержит сетку, сектора зрителей и баннеры клубов.
const SmallArenas=(()=>{
    const {white,rgb}=ArenaGL;
    const steel=rgb('#577189'),rail=rgb('#bbcfda'),ink=rgb('#14263e'),aqua=rgb('#19d2cf');
    const lamp=rgb('#efffff'),red=rgb('#e1393e');
    const sides=[-1,1];
    function parquet(c,rand){
        c.fillStyle='#063756';c.fillRect(0,0,2048,1280);
        c.save();c.translate(1024,640);c.scale(2048/46,1280/26);
        c.fillStyle='#13b9bc';c.fillRect(-20.92,-10.92,41.84,21.84);
        c.fillStyle='#123956';c.fillRect(-20.8,-10.8,41.6,21.6);
        c.beginPath();c.rect(-20,-10,40,20);c.clip();
        c.fillStyle='#b28359';c.fillRect(-20,-10,40,20);
        for(let i=0;i<100;i++){
            const z=-10+i*.2;
            for(let x=-22.5+rand()*2.5;x<20;x+=2.5){
                c.fillStyle='hsl('+(32+rand()*4)+' 61% '+(68+rand()*10)+'%)';
                c.fillRect(x,z,2.496,.197);
                c.fillStyle='#a6531e21';
                c.fillRect(x+rand()*.24,z+.02+rand()*.14,1.3+rand()*.9,.02);
            }
        }
        // Рассеянный свет под рядами потолочных приборов.
        for(const x of [-15,-5,5,15]){
            const spec=c.createLinearGradient(x-2,0,x+2,0);
            for(const [t,col] of [[0,'#ffffff00'],[.46,'#fff9e627'],[.54,'#ffffff40'],[1,'#ffffff00']])spec.addColorStop(t,col);
            c.fillStyle=spec;c.fillRect(x-2,-10,4,20);
        }
        c.beginPath();c.arc(0,0,3,0,2*Math.PI);c.fillStyle='#198eaa';c.fill();
        c.restore();
    }

    function goals(g,f){
        const m=g.stadium,n=g.net,r=f.goalWidth/2,h=f.goalHeight,back=h-.32;
        function post(a,b,count){
            const at=t=>a.map((v,i)=>v+(b[i]-v)*t/count);
            for(let j=0;j<count;j++)m.rod(at(j),at(j+1),f.futsal?.049:.058,j%2||!f.futsal?white:red,8);
        }
        for(const s of sides){
            const x=f.len*s/2,d=x+f.depth*s;
            post([x,h,-r],[x,h,r],f.futsal?11:1);
            for(const z of [-r,r]){
                post([x,0,z],[x,h,z],f.futsal?7:1);
                m.rod([d,0,z],[d,back,z],.026,rail);
                m.rod([x,h,z],[d,back,z],.026,white);
                m.rod([x,0,z],[d,0,z],.028,white);
                n.quad([x,h,z],[d,back,z],[d,0,z],[x,0,z],white,[1696,1860,98,140]);
            }
            n.quad([x,h,-r],[x,h,r],[d,back,r],[d,back,-r],white,[1696,1860,336,84]);
            for(let i=0;i<24;i++)for(let j=0;j<10;j++){
                const v=(u,t)=>[d,back*(1-t/10),r*(u/12-1)];
                n.quad(v(i,j),v(i+1,j),v(i+1,j+1),v(i,j+1),white,[1696+i*14,1860+j*14,14,14]);
            }
        }
    }
    function build(g,f,canvas,shirts,lighting,venue,stand){
        const m=g.stadium,fans=g.fans,L=f.len/2,B=f.wid/2;
        const hall=f.futsal,park=f.size===7;
        const lights=hall?{key:[-.14,.35,.08],grade:[1,1.01,1.035],sky:[.065,.13,.21],
            shadows:[[.24,.25,.2],[-.26,.19,.16]]}:lighting;
        const night=!hall&&venue.time==='night';
        const exposure=night?.64:1;
        const floor=(x,z,h,w,d,color,uv)=>m.quad([x,h,z],[x+w,h,z],[x+w,h,z+d],[x,h,z+d],color,uv);
        floor(-L-3,-B-3,0,2*L+6,2*B+6,white,[0,0,2048,1280]);
        floor(-L-44,-B-44,-.04,2*L+88,2*B+88,rgb(hall?'#102943':'#3e5a56'));
        goals(g,f);
        // Локальные оси трибуны. Знак определяет сторону и ориентацию текста.
        function section(s,end){
            const edge=end?L:B,span=end?B:L;
            const p=(u,y,v)=>end?[s*(edge+v),y,s*u]:[-s*u,y,s*(edge+v)];
            function panel(a,b,y,h,d,e,color,uv,light=1){
                m.quad(p(a,h,e),p(b,h,e),p(b,y,d),p(a,y,d),color,uv,light);
            }
            const beam=(a,b,r,col)=>m.rod(p(...a),p(...b),r,col);
            const barrier=end?2.45:1.75;
            const sections=2*Math.round(span/8);
            for(let i=0;i<sections;i++){
                const x=span*(2*i/sections-1);
                const club=(x+span/sections)*s>0?0:1;
                const sign=end||i%2===1?[((end?i:Math.floor(i/2))%2)*1024+4,1763,1016,89]:[club*1024+3,1666,1018,90];
                panel(x,x+2*span/sections,0,hall?.68:.84,barrier,barrier,white,sign);
            }
            const rows=park?2:hall?4.1:6;
            if(!end){
                // Отдельные блоки по сторонам центрального прохода.
                for(const side of sides){
                    const start=side<0?-span:1.7,step=(span-1.7)/3;
                    for(let i=0;i<3;i++){
                        const a=start+i*step,b=a+step-.4;
                        panel(a,b,.8,rows+1,3.2,3.2+rows,ink);
                        const team=side*s>0?0:1,dir=team?1:-1,first=fans.n;
                        const u=dir*(16384+team*1024+4),v=u+dir*Math.round((b-a)*22);
                        for(const [x,y,z,tx,ty] of [[a,rows+1,3.1+rows,u,1640-rows*31],[b,rows+1,3.1+rows,v,1640-rows*31],
                            [b,.85,3.1,v,1640],[a,.85,3.1,u,1640]])fans.vertex(p(x,y,z),white,.94,tx,ty);
                        fans.face(first,first+1,first+2,first+3);
                        panel(a,b,0,.86,3,3,ink);
                        stand((t,h,d)=>p(a+t*(b-a),h,d),b-a,team,.85,rows+1,rows,3.1);
                        beam([a,.95,3],[b,.95,3],.042,rail);
                        beam([b,.85,3.1],[b,rows+1,3.1+rows],.055,rail);
                    }
                }
                panel(-1.7,1.7,0,2.55,3.24,3.24,ink);
                panel(-1.7,1.7,2.45,2.96,3.23,3.23,aqua);
                for(const side of sides)beam([1.62*side,0,3.23],[1.62*side,2.5,3.23],.06,rail);
            }
            if(hall){
                const back=end?3.9:8;
                panel(-span-8,span+8,-.1,11.3,back,back,rgb('#1c3550'));
                panel(-span-8,span+8,5.6,5.78,back-.08,back-.08,aqua);
                const bayCount=end?6:8;
                for(let i=0;i<=bayCount;i++){
                    const x=(span+3)*(2*i/bayCount-1);
                    beam([x,0,back-.16],[x,11.25,back-.16],.14,steel);
                    if(i){
                        const w=2*(span+3)/bayCount;
                        panel(x-w+.32,x-.32,6.42,8.85,back-.1,back-.1,rgb('#325571'));
                        for(let j=0;j<4;j++)panel(x-w+.34,x-.34,6.6+j*.55,6.66+j*.55,back-.15,back-.15,steel);
                    }
                }
                if(end){
                    panel(-5,5,2.85,4.62,3.41,3.41,white,[s>0?1026:2,1667,1020,90]);
                    for(const side of sides)panel(side*6-1,side*6+1,0,2.42,3.54,3.54,ink);
                }
            }else if(!end&&!park){
                panel(-span-1,span+1,7.36,9.52,10,10,steel);
                panel(-span-1,span+1,9.52,10.6,10,2.1,rail);
                panel(-span-1,span+1,9.85,10.6,2.1,2.1,ink);
                for(let i=-4;i<=4;i++){
                    const x=i*span/4;
                    beam([x,0,10],[x,9.5,10],.18,rail);
                    beam([x,9.5,10],[x,10.6,2.1],.17,steel);
                    beam([x,8,10],[x,10.6,2.1],.09,steel);
                    panel(x-1.1,x+1.1,9.94,10.16,2,2,lamp);
                }
            }else{
                const z=end?3.6:6.4,high=end?(park?5.8:4.7):3;
                const count=Math.ceil(span/2.5);
                for(let i=0;i<=count;i++){
                    const x=span*(2*i/count-1);
                    beam([x,0,z],[x,high,z],.053,steel);
                    if(i)panel(x-2*span/count,x,0,high,z,z,white,[1696,1860,336,140],.46);
                }
                beam([-span,high,z],[span,high,z],.053,steel);
            }
        }

        if(hall){
            floor(-24,-18,13,48,36,ink);
            for(let i=-4;i<=4;i++){
                const x=i*5;
                m.rod([x,11.74,-18],[x,11.74,18],.095,rail);
                m.rod([x,12.86,-18],[x,12.86,18],.11,steel);
                for(let j=0;j<18;j++)m.rod([x,j%2?12.86:11.74,2*j-18],[x,j%2?11.74:12.86,2*j-16],.048,steel);
            }
            for(const z of [-12,-6,0,6,12]){
                m.rod([-24,11.85,z],[24,11.85,z],.085,steel);
                for(let x=-15;x<=15;x+=10){
                    floor(x-1.67,z-.5,11.88,3.34,1,steel);
                    floor(x-1.55,z-.36,11.67,3.1,.72,lamp);
                }
            }
        }else{
            for(let i=0;i<32;i++){
                const p=(j,y)=>[95*Math.sin(j*Math.PI/16),y,95*Math.cos(j*Math.PI/16)];
                const a=m.n,horizon=rgb(night?'#203048':venue.time==='day'?'#d9edfb':'#ffb788');
                m.vertex(p(i,47),lights.sky);m.vertex(p(i+1,47),lights.sky);
                m.vertex(p(i+1,-2),horizon);m.vertex(p(i,-2),horizon);
                m.face(a,a+1,a+2,a+3);
                const x=1.5*p(i,0)[0]/3,z=p(i,0)[2]/2;
                const h=5+Math.sin(i*84)*2+hashString('tree:'+i)*4;
                m.rod([x,0,z],[x,h*.67,z],.26,rgb('#624933'));
                m.body([x,h*.24,z],[x,h,z],[[0,.55],[.24,2.7],[.55,3.1],[.89,1.94],[1,0]],
                    rgb(night?'#133433':i%2?'#307457':'#457c49'));
            }
            for(const s of sides)for(const t of sides){
                const x=s*(L+3),z=t*(B+4),h=park?9:16;
                m.rod([x,0,z],[x,h,z],.14,steel);
                const w=park?.97:2;
                m.quad([x-w,h+1,z],[x+w,h+1,z],[x+w,h-1,z],[x-w,h-1,z],ink);
                for(let i=0;i<4;i++)for(let j=0;j<3;j++){
                    const a=x-w+i*w/2,b=h+j*.53-.72,d=z-t*.1;
                    m.quad([a+.06,b+.45,d],[a+w*.5-.05,b+.45,d],[a+w*.5-.05,b,d],[a+.06,b,d],lamp,undefined,night?1:.8);
                }
            }
            if(park)for(const s of sides)for(let i=-6;i<=6;i++){
                const x=i*10,h=10+Math.sin(i*s*3.93)*4+hashString('city:'+i*s)*7,z=s*59;
                m.quad([x-4,h,z],[x+4,h,z],[x+4,0,z],[x-4,0,z],steel,undefined,exposure);
                for(let y=3;y<h-1;y+=2.6)for(let a=x-3;a<x+4;a+=2.2){
                    const d=z-s*.1;
                    m.quad([a,y,d],[a+1.5,y,d],[a+1.5,y+1,d],[a,y+1,d],
                        night&&(y+i)%3<1?rgb('#ffd39a'):ink);
                }
            }
        }
        for(const s of sides){section(s,false);section(s,true);}
        // Отсекаем только ближний борт. Верхний план в зале проходит над фермами.
        g.setup(canvas,shirts,{...lights,bounds:[L+f.depth+.35,B+1,L+f.depth-.05,hall?11.5:250]});
    }
    return {parquet,build};
})();
