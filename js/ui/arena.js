// Стадион и разметка в масштабе 105 × 68 м. Атлас строится локально один раз на матч.
const Stadium = (() => {
    const {rgb,white}=ArenaGL;
    function atlas(match,day){
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=2048;
        const c=canvas.getContext('2d');
        let seed=505;
        const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
        function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h);}
        function circle(x,y,r,fill,start=0,end=2*Math.PI){
            c.beginPath();c.arc(x,y,r,start,end);
            if(fill){c.fillStyle=fill;c.fill();}else c.stroke();
        }
        // Тонкая фактура газона и полосы стрижки. Детерминированный шум не затрагивает генератор матча.
        const turf=c.createImageData(2048,1280),p=turf.data;
        for(let y=0,i=0;y<1280;y++){
            const light=1-.19*((y-650)/650)**2;
            for(let x=0;x<2048;x++){
                const stripe=Math.floor((x-1024)*124/2048/5.25)&1;
                const line=Math.floor((y-640)*78/1280/5.66)&1;
                const noise=rand()*23-11;
                const k=light*(1-.18*((x-1024)/1024)**4);
                p[i++]=(day?55:38)*k+stripe*14+noise;
                p[i++]=(day?149:134)*k+stripe*15+line*4+noise;
                p[i++]=(day?68:71)*k+stripe*4+noise*.68;p[i++]=255;
            }
        }
        c.putImageData(turf,0,0);
        c.save();c.translate(1024,640);c.scale(2048/124,1280/78);
        c.strokeStyle='rgba(252,255,247,.96)';c.lineWidth=.158;
        c.strokeRect(-52.5,-34,105,68);rect(-.079,-34,.158,68,c.strokeStyle);
        circle(0,0,9.15);circle(0,0,.2,'white');
        for(const sign of [-1,1]){
            c.save();c.scale(sign,1);
            c.strokeRect(36,-20.16,16.5,40.32);c.strokeRect(47,-9.16,5.5,18.32);
            circle(41.5,0,.18,'white');
            const a=Math.acos(5.5/9.15);
            circle(41.5,0,9.15,null,Math.PI-a,Math.PI+a);
            circle(52.5,34,1,null,Math.PI,1.5*Math.PI);
            circle(52.5,-34,1,null,.5*Math.PI,Math.PI);
            rect(52.62,-3.86,2.1,7.72,'#07161935');
            c.restore();
        }
        c.restore();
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
                    if(rand()<.055)continue;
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
        return canvas;
    }
    function build(g,match,time){
        const day=time==='day',m=g.stadium,net=g.net;
        m.reset();net.reset();
        const dark=rgb('#101f31'),steel=rgb('#516179'),rail=rgb('#b5c7d6'),blue=rgb('#38d7ff');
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
        const rim=[[-3.4,-42],[3.4,-42],[47,-42],[56,-39],[62,-28],[62,28],[56,39],[47,42],[-47,42],[-56,39],[-62,28],[-62,-28],[-56,-39],[-47,-42]];
        for(let i=0;i<rim.length;i++){
            const [x,z]=rim[i],[x2,z2]=rim[(i+1)%rim.length];
            const length=Math.hypot(x2-x,z2-z);
            const parts=Math.max(1,Math.round(length/19));
            const point=(k,h,b)=>[(x+(x2-x)*k)*(1+b/62),h,(z+(z2-z)*k)*(1+b/42)];
            function strip(a,b,y,h,d,e,col,tex,light=1){
                m.quad(point(a,h,e),point(b,h,e),point(b,y,d),point(a,y,d),col,tex,light);
            }
            strip(0,1,0,1.6,0,0,dark);
            strip(0,1,1.6,1.74,0,0,rail);
            for(let j=0;j<parts;j++){
                const a=j/parts,b=(j+1)/parts,s=point((a+b)/2,0,0)[0]>0?1:0;
                const crowd=[1024*s+3,1284,1018,376];
                if(i!==0){
                    strip(a,b,1.74,11.3,0,14,white,crowd,day?1.14:.94);
                    strip(a,b,.12,1.36,-4,-4,white,[1024*((i+j)%2)+3,1764,1018,88]);
                    strip(a,b,1.36,1.43,-4,-4,blue);
                }
                strip(a,b,11.3,12.92,13.8,13.8,white,[1024*s+4,1668,1016,88]);
                strip(a,b,13,16,14,14,dark);
                for(let k=0;k<8;k++)strip(a+(b-a)*k/8,a+(b-a)*(k+.89)/8,13.48,15.2,13.9,13.9,k%3?steel:rail);
                strip(a,b,16,17.1,11,11,dark);
                strip(a,b,16.45,16.6,10.96,10.96,blue);
                strip(a,b,17.1,29,11,29,white,crowd,.77);
                strip(a,b,29,34,29,29,dark);
                strip(a,b,34,31,29,3,steel);
                strip(a,b,30,31,3,3,dark);
                m.rod(point(a,31,3),point(a,28.6,29),.23,rail);
                for(let k=0;k<10;k++){
                    const u=a+(b-a)*(k+.14)/10,v=a+(b-a)*(k+.86)/10;
                    strip(u,v,29.9,30.75,2.95,2.95,white);
                }
                if(!day)net.quad(point(a,34,2),point(b,34,2),point(b,26,2),point(a,26,2),[.68,.88,1,.48],[1552,1888,128,128]);
            }
        }
        // Выход со стороны дальней бровки.
        const frame=(w,y,z,h,c)=>m.quad([-w,h,z],[w,h,z],[w,y,z],[-w,y,z],c);
        frame(4,0,-40,11.4,dark);frame(3.35,0,-39.94,4.35,blue);frame(3.15,0,-39.86,4.14,rgb('#030710'));
        m.quad([-3.8,7.8,-39.9],[3.8,7.8,-39.9],[3.8,6.6,-39.9],[-3.8,6.6,-39.9],white,[4,1764,1016,88]);
        g.setup(atlas(match,day));
    }
    return {build};
})();
