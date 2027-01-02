// В метрах от центра поля. Геометрия и контакт общие для всех четырёх форматов.
const MatchSurface=(()=>{
    const {abs,min,max,sin,cos}=Math;
    const clamp=t=>max(0,min(1,t));
    function goal(net,fmt,sign){
        const r=fmt.goalWidth/2,h=fmt.goalHeight,back=h-(fmt.rolling?.32:.24);
        const x=sign*fmt.len/2,d=x+sign*fmt.depth;
        const col=ArenaGL.white;
        // Индексы соседних ячеек используют общие узлы. Для боковин и крыши
        // те же координаты шва, что у задней стенки.
        function panel(cols,rows,point){
            for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
                const index=net.n;
                net.vertex(point(i/cols,j/rows),col,1,1696+14*i,1860+14*j);
                if(i&&j)net.face(index-cols-2,index-cols-1,index,index-1);
            }
        }
        for(const z of [-r,r])panel(8,10,(u,v)=>[x+(d-x)*u,(h+(back-h)*u)*(1-v),z]);
        panel(24,8,(u,v)=>[x+(d-x)*v,h+(back-h)*v,(2*u-1)*r]);
        panel(24,10,(u,v)=>[d,back*(1-v),(2*u-1)*r]);
    }
    function impact(fmt,dir,y,z,time,power,reduced){
        const r=fmt.goalWidth*.5;
        const t=max(0,time);
        const strength=reduced?0:(.39+.32*clamp(power))*min(1,fmt.depth*.56);
        const edge=clamp((r-abs(z))/.72)*clamp(y/.45);
        // Положительная первая полуволна натягивает сетку. Мяч отделяется
        // на обратном ходе, больше не повторяет колебания полотна.
        const wave=sin(21*min(t,.15))*Math.exp(-5.3*t)*strength*edge;
        const back=clamp((t-.095)/.67);
        const drop=max(0,t-.052);
        const ground=Math.sqrt(2*max(0,y-.16)/9.81);
        const rebound=max(0,drop-ground);
        const lift=drop<=ground?max(0,y-.16-4.905*drop*drop):max(0,2.1*ground*rebound-4.905*rebound*rebound);
        return {x:dir*(fmt.len*.5+fmt.depth-.17+wave-.45*fmt.depth*back*(2-back)),
            h:lift,hit:[dir,y,z,strength],time:t};
    }
    // Координаты травинок привязаны к газону, а не к движению камеры.
    // Ближние участки подгружаются целыми метрами и повторно используют буфер.
    function grass(mesh,frame,fmt,compact,economy){
        const {eye,aim}=frame;
        if(fmt.futsal||frame.wide||economy||eye[1]>5.2){
            mesh.reset();mesh.patch=null;return;
        }
        const ix=Math.round(aim[0]*.63+eye[0]*.37),iz=Math.round(aim[2]*.63+eye[2]*.37);
        const key=ix+'/'+iz+'/'+fmt.len+'/'+compact;
        if(key===mesh.patch)return;
        mesh.patch=key;mesh.reset();mesh.changed=true;
        const radius=compact?4:6;
        const base=[.075,.30,.095,.46],tip=[.31,.61,.23,.55];
        for(let x=ix-radius;x<=ix+radius;x++)for(let z=iz-radius;z<=iz+radius;z++){
            let seed=Math.imul(x,73856093)^Math.imul(z,19349663)^117;
            const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)|0)>>>0)/4294967296;
            for(let i=0;i<(compact?16:24);i++){
                const a=x+rand(),b=z+rand();
                if(abs(a)>fmt.len*.5||abs(b)>fmt.wid*.5)continue;
                const edge=clamp((radius-max(abs(a-ix),abs(b-iz)))*.5);
                const lean=rand()*.033-.015,H=(.019+rand()*.023)*edge;
                const c=rand()*.022-.011,j=mesh.n,light=.88+rand()*.25;
                if(H<.005)continue;
                mesh.vertex([a-.011,.001,b-c],base,light);
                mesh.vertex([a+.011,.001,b+c],base,light);
                mesh.vertex([a+lean+.002,H,b-.014],tip,light);
                mesh.vertex([a+lean-.002,H,b-.014],tip,light);
                mesh.face(j,j+1,j+2,j+3);
            }
        }
    }
    function create(){
        const marks=[],active=new Set();
        let clip=null,half=null;
        function clear(){marks.length=0;active.clear();clip=null;half=null;}
        function update(gpu,frame,fmt,players,run,clock,compact,economy,reduced){
            grass(gpu.turf,frame,fmt,compact,economy);
            if(fmt.futsal||reduced){clear();return;}
            if((run?.clip||null)!==clip||frame.ends!==half){
                clear();half=frame.ends;clip=run?.clip||null;
                clip?.frames.forEach((f,i)=>{
                    const [idx,,action,sign,impact,,dir]=f.contest||[];
                    const p=f.players[idx];
                    if(action==='tackle'&&p)marks.push({x:(p.x-50)*fmt.len/100,z:(p.y-50)*fmt.wid/100,
                        dir,sign,impact,at:i/max(1,clip.frames.length-1)*run.duration/1000});
                });
            }
            if(!clip){
                for(const p of players){
                    const d=p.duel;
                    if(!(d?.slide>.76)){active.delete(p.id);continue;}
                    if(active.has(p.id))continue;
                    active.add(p.id);
                    marks.push({x:p.x,z:p.z,dir:d.direction,sign:d.sign,impact:d.impact,at:clock});
                }
                while(marks.length&&(marks.length>16||clock-marks[0].at>16))marks.shift();
            }
            const wet=frame.weather==='rain'||frame.weather==='storm';
            for(const mark of marks){
                const {x,z,dir,sign,impact,at}=mark,t=clock-at;
                if(t<0||t>=16||!frame.axes.visible(mark))continue;
                const length=(.68+impact*.61)*clamp(t/.26);
                const dx=-.88*dir,dz=-.47*sign;
                const point=(u,v,h=.017)=>[x+dx*u-dz*v,h,z+dz*u+dx*v];
                const fade=clamp(1-t/16);
                for(const edge of [-.085,.085]){
                    gpu.shadows.quad(point(-.15,edge-.025),point(-.19,edge+.038),
                        point(length,edge+.057),point(length*.96,edge-.04),[.14,.093,.028,.59*fade]);
                }
                if(t>.62||frame.wide||economy)continue;
                for(let i=0;i<(compact?7:wet?20:11);i++){
                    const dt=t-i*.007;
                    const h=dt*((wet?2.36:1.55)-i%5*.23-4.9*dt);
                    if(dt<=0||h<=0)continue;
                    const u=dt*(1.9+cos(i*5)),v=(.1+dt)*sin(i*4);
                    const w=wet?.015:.023;
                    gpu.particles.quad(point(u-w,v,h),point(u,v-w,h+w*2),point(u+w,v,h),point(u,v+w,h-w),
                        wet?[.8,.93,1,.78]:[.16,.27,.055,.9]);
                }
            }
        }
        return {update,clear};
    }
    return {goal,impact,create};
})();
