// Номера рисуются в экранных пикселях. Снижение разрешения WebGL на
// телефоне не влияет на резкость подписей и метки мяча.
const FieldGuide=(()=>{
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    canvas.className='air-guide';
    canvas.setAttribute('aria-hidden','true');
    let width=0,height=0;
    function resize(host){
        width=host.clientWidth;height=host.clientHeight;
        const scale=Math.min(devicePixelRatio||1,2);
        canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
        ctx.setTransform(scale,0,0,scale,0,0);
    }
    function camera(aspect,top){
        // Продольный вид на высоком экране оставляет место обеим штрафным.
        const portrait=aspect<.94;
        const tilt=top?1:27;
        return portrait?{eye:[-tilt,180,0],aim:[top?0:-2,0,0],lens:Math.min(3.14,aspect*4.74),wide:true,portrait}:
            {eye:[0,170,tilt],aim:[0,0,top?0:1],lens:Math.min(4.5,aspect*2.96),wide:true,portrait};
    }
    function hide(){if(canvas.parentNode)canvas.remove();}
    function draw(host,project,players,kits,ball){
        if(!canvas.parentNode){host.append(canvas);resize(host);}
        const point=v=>{
            const [u,w]=project(v);
            const x=u*width/100,y=w*height/100;
            return {x,y,px:x,py:y};
        };
        ctx.clearRect(0,0,width,height);
        const radius=clampv(Math.sqrt(width*height)/64,7.5,14);
        const dot=point([ball.x,ball.h+.19,ball.z]);
        dot.r=radius*.86;
        const labels=[];
        for(const p of players){
            if(!p.n||p.side==='ref'||p.culled)continue;
            const key=p.gk?(p.side==='team1'?'gk1':'gk2'):p.side;
            const kit=kits[key];
            const label=point([p.x,1.3,p.z]);
            label.r=radius;label.kit=kit;label.player=p;
            label.y-=radius*.88;
            labels.push(label);
        }
        // Развести подписи на плотных стандартах, сохраняя точку игрока.
        const items=[dot,...labels];
        for(let pass=0;pass<5;pass++){
            for(let i=1;i<items.length;i++){
                const a=items[i];
                for(let j=0;j<i;j++){
                    const b=items[j],dx=a.x-b.x,dy=a.y-b.y;
                    const d=Math.hypot(dx,dy),depth=a.r+b.r+1.5-d;
                    if(depth<=0)continue;
                    const x=(d?dx/d:1)*depth,y=(d?dy/d:0)*depth;
                    a.x+=x*(j ? .5:1);a.y+=y*(j ? .5:1);
                    if(j){b.x-=x*.5;b.y-=y*.5;}
                }
                a.x=clampv(a.x,radius+2,width-radius-2);
                a.y=clampv(a.y,radius+2,height-radius-2);
            }
        }
        function circle(x,y,r,fill,edge,line){
            ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
            ctx.fillStyle=fill;ctx.fill();
            if(edge){ctx.strokeStyle=edge;ctx.lineWidth=line;ctx.stroke();}
        }
        ctx.lineWidth=1.6;ctx.strokeStyle='#0b1626cc';ctx.beginPath();
        for(const a of labels){
            if(Math.hypot(a.x-a.px,a.y-a.py)>radius*1.35){
                ctx.moveTo(a.px,a.py);ctx.lineTo(a.x,a.y);
            }
        }
        ctx.stroke();
        ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.font='bold '+Math.round(radius*1.27)+'px Arial, sans-serif';
        for(const {x,y,kit,player} of labels){
            const active=player.possession||player.focus;
            circle(x,y,radius+1.35,'#081322cc',active?'#ffe667':null,2.4);
            circle(x,y,radius-.6,kit.primary,'#fff',1.25);
            ctx.fillStyle=kit.text;
            ctx.fillText(player.n,x,y+.5,radius*1.64);
        }
        const {x,y,r}=dot;
        circle(x,y,r,'#17202d','#ffec59',2.2);
        circle(x,y,r*.68,'#fff');
        circle(x,y,r*.31,'#151921');
    }
    return {resize,camera,draw,hide};
})();
