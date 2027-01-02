// Метры, Y вверх, Z к ближней бровке. Отдельные атласы стадиона и формы.
// Геометрия стадиона остаётся на GPU, для движущихся фигур обновляем только занятую часть.
const ArenaGL = (() => {
    const add=(a,b,k=1)=>[a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]];
    const unit=a=>{ const k=1/(Math.hypot(...a)||1); return [a[0]*k,a[1]*k,a[2]*k]; };
    const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    const white=[1,1,1],up=[0,1,0];
    const rgb=hex=>hexToRgb(hex).map(x=>x/255);
    const circles={};
    const sideAxis=[1,0,0],fixedLight=[-.12,.18,.064];
    class Mesh {
        constructor(gl){
            this.vbo=gl.createBuffer();this.ibo=gl.createBuffer();
            this.point=[0,0,0];this.rodProfile=[[0,0],[1,0]];
            this.vertices=new Float32Array(4096*9);this.indices=new Uint16Array(24576);
            this.reset();
        }
        reset(){this.n=this.count=0;}
        vertex(p,c,light=1,u=-2048,v=0){
            let data=this.vertices,i=9*this.n;
            if(i>=data.length){
                if(this.n>=65536)throw Error('Слишком много вершин');
                this.vertices=new Float32Array(data.length*2);
                this.vertices.set(data);data=this.vertices;
            }
            const a=this.anchor;
            if(a){
                data[i++]=a.x+(p[0]-a.x)*a.visualScale;
                data[i++]=p[1]*a.visualScale;
                data[i++]=a.z+(p[2]-a.z)*a.visualScale;
            }else{
                data[i++]=p[0];data[i++]=p[1];data[i++]=p[2];
            }
            data[i++]=c[0]*light;data[i++]=c[1]*light;data[i++]=c[2]*light;
            data[i++]=c[3]??1;data[i++]=u/2048;data[i]=v/2048;
            this.n++;
        }
        face(a,b,c,d){
            let data=this.indices,i=this.count;
            if(i+6>data.length){
                this.indices=new Uint16Array(data.length*2);
                this.indices.set(data);data=this.indices;
            }
            data[i++]=a;data[i++]=b;data[i++]=c;
            data[i++]=a;data[i++]=c;data[i++]=d;
            this.count=i;
        }
        // Верхний левый угол, по часовой стрелке. uv в пикселях атласа.
        quad(a,b,c,d,col=white,uv,light=1){
            const i=this.n;
            const [x,y,w,h]=uv||[-2048,0,0,0];
            this.vertex(a,col,light,x,y);this.vertex(b,col,light,x+w,y);
            this.vertex(c,col,light,x+w,y+h);this.vertex(d,col,light,x,y+h);
            this.face(i,i+1,i+2,i+3);
        }
        // Сечения [доля длины, радиус поперёк, радиус в глубину, освещённость].
        body(a,b,rings,color,axis=sideAxis,steps=7,shirt=null,cloth=null){
            // На общем плане силуэт важнее промежуточных колец мышц.
            if(this.distant)steps=Math.max(4,Math.ceil(steps*.56));
            // Локальные оси сечения. На каждом кадре строятся сотни
            // сегментов конечностей, здесь не создаём временных массивов.
            const lx=b[0]-a[0],ly=b[1]-a[1],lz=b[2]-a[2];
            const len=Math.sqrt(lx*lx+ly*ly+lz*lz);
            if(!len)return;
            let zx=axis[1]*lz-axis[2]*ly,zy=axis[2]*lx-axis[0]*lz,zz=axis[0]*ly-axis[1]*lx;
            let norm2=zx*zx+zy*zy+zz*zz;
            if(norm2<1e-8){
                // Отдельная опора для вертикального сегмента с вертикальной осью.
                if(Math.abs(ly)>.9*len){zx=0;zy=-lz;zz=ly;}
                else{zx=lz;zy=0;zz=-lx;}
                norm2=zx*zx+zy*zy+zz*zz;
            }
            const inv=1/Math.sqrt(norm2);
            zx*=inv;zy*=inv;zz*=inv;
            const xx=(ly*zz-lz*zy)/len,xy=(lz*zx-lx*zz)/len,xz=(lx*zy-ly*zx)/len;
            const circle=circles[steps]??=Array.from({length:steps},(_,i)=>[Math.cos(i*2*Math.PI/steps),Math.sin(i*2*Math.PI/steps)]);
            const light=this.light||fixedLight;
            const dx=light[0]*xx+light[1]*xy+light[2]*xz,dz=light[0]*zx+light[1]*zy+light[2]*zz;
            const axial=(light[0]*lx+light[1]*ly+light[2]*lz)/len;
            const wrap=shirt!==null;
            const count=steps+Number(wrap);
            let j=0;
            const point=this.point;
            for(let index=0;index<rings.length;index++){
                if(this.distant&&rings.length>=5&&index%2&&index!==rings.length-1)continue;
                const [t,rx,rz=rx,shade=1]=rings[index];
                const cx=a[0]+lx*t,cy=a[1]+ly*t,cz=a[2]+lz*t;
                const first=this.n;
                const lo=rings[index-1]||rings[index],hi=rings[index+1]||rings[index];
                const slope=(lo[1]-hi[1])/Math.max(.001,(hi[0]-lo[0])*len);
                const norm=1/Math.sqrt(1+slope*slope);
                // Вес таза падает к плечам. Ткань на поясе свободнее
                // и с запаздыванием следует за разворотом корпуса.
                const loose=cloth?(1-t)**2:0;
                const angle=cloth?(cloth.twist-cloth.bend)*loose:0;
                const turnC=cloth?Math.cos(angle):1,turnS=cloth?Math.sin(angle):0;
                const drift=cloth?cloth.shift*loose:0;
                for(let l=0;l<count;l++){
                    const pair=circle[l===steps?0:l];
                    const co=pair[0]*turnC-pair[1]*turnS,si=pair[1]*turnC+pair[0]*turnS;
                    const direct=(co*dx+si*dz+slope*axial)*norm;
                    const fold=cloth?loose*(co*si*(co*co-si*si)*4)*(.12+Math.abs(drift)*3):0;
                    const lum=(.877+direct+(direct<0?-.16*direct:0)+fold*.5)*shade;
                    const u=(rx+fold*.042)*co,v=(rz+fold*.039)*si+drift;
                    point[0]=cx+xx*u+zx*v;
                    point[1]=cy+xy*u+zy*v;
                    point[2]=cz+xz*u+zz*v;
                    this.vertex(point,color,lum,
                        wrap?2044-2040*l/steps:-2048,wrap?-2048-shirt*512-8-(1-t)*496:0);
                    if(l===steps)continue;
                    if(j){
                        const i=first+l,k=l+1===count?first:i+1;
                        this.face(i-count,k-count,k,i);
                    }
                }
                j++;
            }
        }
        rod(a,b,r,c,steps=6){
            this.rodProfile[0][1]=this.rodProfile[1][1]=r;
            this.body(a,b,this.rodProfile,c,Math.abs(a[0]-b[0])>Math.abs(a[1]-b[1])?up:sideAxis,steps);
        }
        shadow(x,z,rx,rz,opacity){
            this.quad([x-rx,.012,z-rz],[x+rx,.012,z-rz],[x+rx,.012,z+rz],[x-rx,.012,z+rz],
                [.01,.045,.075,opacity],[1552,1888,128,128]);
        }
    }

    // Одинаковая проекция для отсечения фигур и финального кадра.
    function cameraAxes({eye,aim,lens},canvas){
        const forward=unit(add(aim,eye,-1)),right=unit(cross(forward,up)),vertical=cross(right,forward);
        const fx=lens*canvas.height/canvas.width;
        // Запас покрывает прыжок, вытянутые руки и длинную вечернюю тень.
        const radius=4.5;
        const marginX=radius*Math.hypot(1,fx),marginY=radius*Math.hypot(1,lens);
        function visible(p){
            const x=p.x-eye[0],y=1-eye[1],d=p.z-eye[2],z=x*forward[0]+y*forward[1]+d*forward[2];
            return z>=-radius&&Math.abs(x*right[0]+y*right[1]+d*right[2])*fx<=z+marginX&&
                Math.abs(x*vertical[0]+y*vertical[1]+d*vertical[2])*lens<=z+marginY;
        }
        return {forward,right,vertical,fx,visible};
    }

    function create(canvas){
        const options={alpha:false,antialias:true,depth:true,stencil:true,powerPreference:'default'};
        const gl=canvas.getContext('webgl2',options)||canvas.getContext('webgl',options);
        if(!gl)throw Error('WebGL недоступен');
        const program=gl.createProgram();
        function shader(kind,source){
            const s=gl.createShader(kind);
            gl.shaderSource(s,source);gl.compileShader(s);
            if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
            gl.attachShader(program,s);gl.deleteShader(s);
        }
        shader(gl.VERTEX_SHADER,`
            attribute vec3 pos;
            attribute vec4 tint;
            attribute vec2 uv;
            varying lowp vec4 color;
            varying mediump vec2 tex;
            varying mediump vec2 nearRim;
            varying mediump vec4 surface;
            uniform vec3 eye, right, up, forward;
            uniform bool architecture;
            uniform vec4 bounds;
            uniform float windSpeed;
            uniform vec4 impact, support, netState;
            uniform vec3 shadowRay, grade;
            uniform bool crowd;
            void main(){
                vec3 p=pos-eye;
                // Срез со стороны камеры только у геометрии арены. Игроки, мяч и ворота остаются целыми.
                nearRim=architecture ? vec2(abs(eye.x)>bounds.x?sign(eye.x)*pos.x-bounds.x:-1.,
                    abs(eye.z)>bounds.y?sign(eye.z)*pos.z-bounds.y:-1.) : vec2(-1.);
                // Высота луча от бровки до камеры. Сохраняем нижние ряды
                // и рекламу только ниже луча, с запасом на наклон трибун.
                if(architecture)nearRim*=.75*max(eye.y,.1)/max(vec2(.5),abs(eye.xz)-bounds.xy);
                if(architecture && eye.y>bounds.w && pos.y>bounds.w)nearRim=vec2(1.);
                surface=vec4(pos.xz/bounds.xy,pos.y,architecture&&abs(pos.y)<.005&&uv.x>=0.?1.:0.);
                color=tint;
                tex=uv;
                if(crowd){
                    tex=vec2(-1.,0.);
                    // Для зрителей UV хранит сторону, сдвиг фазы и подвижную часть.
                    float energy=uv.x<0.?support.y:support.z;
                    bool terrace=abs(uv.x)>=8.;
                    float phase=terrace?dot(pos,vec3(.28,.65,.16)):abs(uv.x);
                    float clock=support.x;
                    float cheer=max(0.,energy);
                    float bob=sin(clock*9.+phase);
                    float jump=cheer*max(0.,bob)*.39;
                    float wave=smoothstep(.86,1.,sin(clock*3.-pos.x*.086-pos.z*.032))*support.w;
                    if(terrace){
                        // Верхние ряды двигаются секторами. Поля атласа защищают
                        // соседние текстуры при смещении силуэтов на 1–8 пикселей.
                        tex=vec2(abs(uv.x)-8.,uv.y+(.0036*jump+.0029*wave+.001*energy));
                        color.rgb*=1.+.14*jump+.16*wave;
                    }else if(uv.y>1.5){
                        float row=step(3.5,uv.y);
                        float tip=uv.y-2.-row*2.;
                        tex=vec2(1202.+step(0.,uv.x)*144.+132.*tip,2002.+44.*row)/2048.;
                        float wind=sin(clock*(3.+cheer*2.+windSpeed)+phase-tip*4.);
                        p.y+=tip*(.16+.19*cheer)*wind;
                        p.xz+=normalize(pos.xz)*tip*(.46+.085*windSpeed)*wind;
                    }else{
                        p.y+=jump+wave*.4+.025*sin(phase+clock*2.7)+min(0.,energy)*.21;
                        p.y+=abs(uv.y)*(cheer*(.52+.16*bob)+wave*.31+min(0.,energy)*.12);
                        if(uv.y<0.)color.rgb+=vec3(.8,.88,1.)*smoothstep(.76,1.,sin(phase+clock*1.6))*cheer;
                    }
                    color.rgb*=1.+.32*energy+wave*.19;
                }else if(shadowRay.z>0.){
                    p.xz+=pos.y*shadowRay.xy;
                    p.y=.018-eye.y;
                    tex=vec2(-1.,0.);
                    // Полутень у головы светлее, ближе к бутсам сохраняется контраст.
                    color=vec4(.014,.028,.072,shadowRay.z*(1.-.24*smoothstep(.15,2.1,pos.y)));
                }else if(impact.x*pos.x>netState.y && uv.x>.82 && uv.y>.9 && impact.w>0.){
                    // Фронт натяжения движется от точки попадания к стойкам.
                    float depth=abs(pos.x)-netState.y;
                    float back=netState.w;
                    float delta=length(vec3(depth-back,pos.yz-impact.yz));
                    float t=max(0.,netState.x-.063*delta);
                    float envelope=exp(-5.3*t-1.42*delta)*impact.w;
                    float pin=min(1.,pos.y/.45)*smoothstep(0.,back*.8,depth);
                    float seam=clamp((netState.z-abs(pos.z))/.72,0.,1.);
                    float wave=sin(t*21.)*envelope*pin;
                    p.x+=impact.x*wave*seam;
                    p.z+=sign(pos.z)*wave*.38*(1.-seam)*sin(depth/back*3.141593);
                }
                float z=dot(p,forward);
                gl_Position=vec4(dot(p,right),dot(p,up),1.00334*z-0.80134,z);
                color.rgb*=grade;
                color.rgb=mix(color.rgb,vec3(.39,.55,.68),smoothstep(42.,178.,z)*.27);
            }`);
        shader(gl.FRAGMENT_SHADER,`
            precision mediump float;
            varying lowp vec4 color;
            varying mediump vec2 tex;
            varying mediump vec2 nearRim;
            varying mediump vec4 surface;
            uniform sampler2D atlas, shirts;
            uniform vec4 flood;
            uniform vec4 turfLight;
            void main(){
                // Камера скрывает ближнюю трибуну, но не удаляет газон и дорожку.
                float cut=max(nearRim.x,nearRim.y);
                if(cut>0. && surface.z>cut)discard;
                if(tex.x<0.) gl_FragColor=color;
                else if(tex.y<0.) gl_FragColor=texture2D(shirts,vec2(tex.x,-tex.y-1.))*color;
                else gl_FragColor=texture2D(atlas,tex)*color;
                // Только натуральное покрытие. Мягкая тень крыши, блик
                // вдоль направления стрижки и неодинаковый свет на бровках.
                if(surface.w>.5 && turfLight.w>.5){
                    vec2 uv=surface.xy;
                    float rim=smoothstep(.72,1.04,max(abs(uv.x),abs(uv.y)));
                    float sun=1.-smoothstep(.48,.57,dot(uv,turfLight.xy));
                    float sheen=(.5+.5*dot(uv,turfLight.xy))*(1.-rim);
                    vec3 shade=mix(vec3(.81,.87,.94),vec3(1.035,1.035,1.),sun);
                    gl_FragColor.rgb*=mix(vec3(1.),shade,turfLight.z)*(1.-.086*rim);
                    gl_FragColor.rgb+=vec3(.028,.036,.012)*sheen*(.45+turfLight.z);
                }
                // Четыре перекрывающихся световых пятна. Мяч и игроки проходят
                // через те же зоны освещения, что и покрытие под ними.
                if(surface.z<7. && (flood.x>0. || flood.z>0. || flood.w>0.)){
                    vec2 offset=abs(surface.xy)-vec2(.61,.67);
                    float pool=max(0.,1.-dot(offset,offset)*1.44);
                    float energy=pool*pool*(.16*flood.x+flood.y);
                    gl_FragColor.rgb*=1.-.058*flood.x+energy;
                    if(surface.w>.5){
                        // Рассеянные отражения прожекторов на мокрых полосах газона.
                        float column=max(0.,1.-abs(offset.x+offset.y*.115)*4.5);
                        float gleam=pool*column*column*(.8+1.6*gl_FragColor.g);
                        gl_FragColor.rgb+=vec3(.69,.85,.96)*flood.z*(.04+gleam*.13);
                        gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.86,.95,1.),flood.w);
                    }
                }
            }`);
        gl.linkProgram(program);
        if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
        gl.useProgram(program);
        const attrs=['pos','tint','uv'].map(name=>gl.getAttribLocation(program,name));
        for(const a of attrs)gl.enableVertexAttribArray(a);
        const uniforms=['eye','right','up','forward'].map(name=>gl.getUniformLocation(program,name));
        const impact=gl.getUniformLocation(program,'impact'),netState=gl.getUniformLocation(program,'netState');
        const crowd=gl.getUniformLocation(program,'crowd'),support=gl.getUniformLocation(program,'support');
        const bounds=gl.getUniformLocation(program,'bounds'),turfLight=gl.getUniformLocation(program,'turfLight');
        const flood=gl.getUniformLocation(program,'flood'),wind=gl.getUniformLocation(program,'windSpeed');
        const shadowRay=gl.getUniformLocation(program,'shadowRay'),grade=gl.getUniformLocation(program,'grade');
        const stencil=gl.getContextAttributes().stencil;
        const cloth=gl.createTexture();
        gl.uniform1i(gl.getUniformLocation(program,'shirts'),1);
        const texture=gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D,texture);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        const aniso=gl.getExtension('EXT_texture_filter_anisotropic');
        if(aniso&&window.innerWidth>768)gl.texParameterf(gl.TEXTURE_2D,aniso.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
        gl.clearColor(.049,.103,.188,1);
        const architecture=gl.getUniformLocation(program,'architecture');
        const stadium=new Mesh(gl),net=new Mesh(gl),players=new Mesh(gl),shadows=new Mesh(gl),fans=new Mesh(gl),particles=new Mesh(gl),turf=new Mesh(gl);
        let lighting;
        function bind(m){
            gl.bindBuffer(gl.ARRAY_BUFFER,m.vbo);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.ibo);
        }
        function upload(m,dynamic){
            bind(m);
            if(!dynamic||m.capacity!==m.vertices.length||m.indexSize!==m.indices.length){
                m.capacity=m.vertices.length;m.indexSize=m.indices.length;
                gl.bufferData(gl.ARRAY_BUFFER,m.vertices.byteLength,gl.DYNAMIC_DRAW);
                gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,m.indices.byteLength,gl.DYNAMIC_DRAW);
            }
            gl.bufferSubData(gl.ARRAY_BUFFER,0,m.vertices.subarray(0,m.n*9));
            gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER,0,m.indices.subarray(0,m.count));
        }
        function paint(m,dynamic){
            if(!m.count)return;
            if(dynamic)upload(m,true);else bind(m);
            gl.vertexAttribPointer(attrs[0],3,gl.FLOAT,false,36,0);
            gl.vertexAttribPointer(attrs[1],4,gl.FLOAT,false,36,12);
            gl.vertexAttribPointer(attrs[2],2,gl.FLOAT,false,36,28);
            gl.drawElements(gl.TRIANGLES,m.count,gl.UNSIGNED_SHORT,0);
        }
        function setup(pixels,uniforms,lights){
            players.light=lights.key;
            lighting=lights;
            const sun=lights.sky[0]>.4;
            gl.uniform4f(turfLight,-.39,lights.key[2]<0?-.61:.61,sun?1:0,lights.bounds?.[3]<20?0:1);
            gl.uniform4fv(bounds,lights.bounds||[55.4,35.3,54.4,250]);
            gl.clearColor(...lights.sky,1);
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D,cloth);
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,uniforms);
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.activeTexture(gl.TEXTURE0);
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
            gl.generateMipmap(gl.TEXTURE_2D);
            upload(stadium);upload(net);upload(fans);
            if(gl.getError()!==gl.NO_ERROR)throw Error('Не удалось загрузить стадион');
        }
        function render({eye,aim,lens,hit,netWave,reaction,axes,lightShadows,softShadows,lights,exposure,shadowStrength=1,weather,ends=1}){
            const {forward,right,vertical,fx}=axes||cameraAxes({eye,aim,lens},canvas);
            // Трибуны остаются на своих местах при смене ворот. Фигуры,
            // тени и мяч используют единую систему координат симуляции.
            const basis=[eye,right.map(v=>v*fx),vertical.map(v=>v*lens),forward];
            const orient=sign=>basis.forEach((v,i)=>gl.uniform3f(uniforms[i],v[0]*sign,v[1],v[2]*sign));
            orient(ends);
            gl.viewport(0,0,canvas.width,canvas.height);
            gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
            gl.uniform3fv(grade,exposure?lighting.grade.map((v,i)=>v*exposure[i]):lighting.grade);
            gl.uniform4fv(flood,lights||[0,0,0,0]);
            gl.uniform1f(wind,weather==='wind'?3.3:weather==='storm'?2.4:0);
            gl.uniform1i(architecture,1);paint(stadium);
            gl.uniform1i(crowd,1);gl.uniform4fv(support,reaction);
            paint(fans);
            gl.uniform1i(crowd,0);gl.uniform1i(architecture,0);
            if(ends<0)orient(1);
            if(turf.count){paint(turf,turf.changed);turf.changed=false;}
            gl.depthMask(false);paint(shadows,true);
            upload(players,true);
            // Силуэт строится из того же скелета. Трафарет исключает повторное
            // затемнение газона, когда проекции руки и корпуса перекрываются.
            if(stencil&&!lightShadows){
                gl.enable(gl.STENCIL_TEST);
                gl.stencilFunc(gl.EQUAL,0,255);
                gl.stencilOp(gl.KEEP,gl.KEEP,gl.INCR);
                for(const direction of lighting.shadows){
                    // Сэмплы расходятся пропорционально высоте точки, у стоп сходятся.
                    const [dx,dz,weight]=direction;
                    const count=!softShadows?1:lighting.shadows.length>1?2:3;
                    const opacity=1-Math.pow(Math.max(0,1-weight*shadowStrength),1/count);
                    for(let i=0;i<count;i++){
                        const shift=(i-(count-1)*.5)*(count===2?.036:.025);
                        gl.clear(gl.STENCIL_BUFFER_BIT);
                        gl.uniform3f(shadowRay,ends*(dx-dz*shift),ends*(dz+dx*shift),opacity);
                        paint(players);
                    }
                }
                gl.disable(gl.STENCIL_TEST);
                gl.uniform3f(shadowRay,0,0,0);
            }
            gl.depthMask(true);paint(players);
            if(hit&&netWave)gl.uniform4fv(netState,netWave);
            gl.uniform4fv(impact,hit&&netWave?hit:[0,0,0,0]);
            gl.depthMask(false);paint(net);
            gl.uniform4f(impact,0,0,0,0);
            paint(particles,true);
            gl.depthMask(true);
            return point=>{
                const delta=add(point,eye,-1),z=dot(delta,forward);
                return [(1+dot(delta,right)*fx/z)*50,(1-dot(delta,vertical)*lens/z)*50];
            };
        }
        return {stadium,net,players,shadows,fans,particles,turf,setup,render};
    }
    return {add,unit,cross,dot,rgb,white,create,cameraAxes};
})();
