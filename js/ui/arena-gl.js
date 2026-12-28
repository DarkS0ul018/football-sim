// Метры, Y вверх, Z к ближней бровке. Одна текстура, один буфер на слой.
// Геометрия стадиона остаётся на GPU, для движущихся фигур обновляем только занятую часть.
const ArenaGL = (() => {
    const add=(a,b,k=1)=>[a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]];
    const unit=a=>{ const k=1/(Math.hypot(...a)||1); return [a[0]*k,a[1]*k,a[2]*k]; };
    const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    const white=[1,1,1],up=[0,1,0];
    const rgb=hex=>hexToRgb(hex).map(x=>x/255);
    const circles={};
    class Mesh {
        constructor(gl){
            this.vbo=gl.createBuffer();this.ibo=gl.createBuffer();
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
            data[i++]=p[0];data[i++]=p[1];data[i++]=p[2];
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
        body(a,b,rings,color,axis=[1,0,0],steps=7){
            const length=add(b,a,-1);
            let z=cross(axis,length);
            if(dot(z,z)<1e-8)z=cross(up,length);
            z=unit(z);
            const x=unit(cross(length,z));
            const circle=circles[steps]??=Array.from({length:steps},(_,i)=>[Math.cos(i*2*Math.PI/steps),Math.sin(i*2*Math.PI/steps)]);
            const dx=.18*x[1]-.12*x[0]+.064*x[2],dz=.18*z[1]-.12*z[0]+.064*z[2];
            let j=0;
            for(const [t,rx,rz=rx,shade=1] of rings){
                const center=add(a,length,t),first=this.n;
                for(let l=0;l<steps;l++){
                    const [co,si]=circle[l];
                    this.vertex(add(add(center,x,rx*co),z,rz*si),color,(.88+co*dx+si*dz)*shade);
                    if(j){
                        const i=first+l,k=first+(l+1)%steps;
                        this.face(i-steps,k-steps,k,i);
                    }
                }
                j++;
            }
        }
        rod(a,b,r,c,steps=6){
            this.body(a,b,[[0,r],[1,r]],c,Math.abs(a[0]-b[0])>Math.abs(a[1]-b[1])?up:[1,0,0],steps);
        }
        shadow(x,z,rx,rz,opacity){
            this.quad([x-rx,.012,z-rz],[x+rx,.012,z-rz],[x+rx,.012,z+rz],[x-rx,.012,z+rz],
                [.01,.045,.075,opacity],[1552,1888,128,128]);
        }
    }

    function create(canvas){
        const options={alpha:false,antialias:true,depth:true,stencil:false,powerPreference:'default'};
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
            uniform vec3 eye, right, up, forward;
            uniform vec4 impact;
            void main(){
                vec3 p=pos-eye;
                if(uv.x>.82 && uv.y>.9 && abs(pos.x)>54.4){
                    float delta=distance(pos.yz,impact.yz);
                    p.x+=impact.x*impact.w*max(0.,1.-delta*.46)*max(0.,1.-abs(pos.z)*.26)*min(1.,pos.y*3.);
                }
                float z=dot(p,forward);
                gl_Position=vec4(dot(p,right),dot(p,up),1.00334*z-0.80134,z);
                color=tint;
                color.rgb=mix(color.rgb,vec3(.39,.55,.68),smoothstep(42.,178.,z)*.27);
                tex=uv;
            }`);
        shader(gl.FRAGMENT_SHADER,`
            precision mediump float;
            varying lowp vec4 color;
            varying mediump vec2 tex;
            uniform sampler2D atlas;
            void main(){
                vec4 c=texture2D(atlas,tex);
                gl_FragColor=tex.x<0.?color:c*color;
            }`);
        gl.linkProgram(program);
        if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
        gl.useProgram(program);
        const attrs=['pos','tint','uv'].map(name=>gl.getAttribLocation(program,name));
        for(const a of attrs)gl.enableVertexAttribArray(a);
        const uniforms=['eye','right','up','forward'].map(name=>gl.getUniformLocation(program,name));
        const impact=gl.getUniformLocation(program,'impact');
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
        const stadium=new Mesh(gl),net=new Mesh(gl),players=new Mesh(gl),shadows=new Mesh(gl);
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
        function setup(pixels){
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
            gl.generateMipmap(gl.TEXTURE_2D);
            upload(stadium);upload(net);
            if(gl.getError()!==gl.NO_ERROR)throw Error('Не удалось загрузить стадион');
        }
        function render({eye,aim,lens,hit}){
            const forward=unit(add(aim,eye,-1)),right=unit(cross(forward,up)),vertical=cross(right,forward);
            const fx=lens*canvas.height/canvas.width;
            [eye,right.map(v=>v*fx),vertical.map(v=>v*lens),forward].forEach((v,i)=>gl.uniform3fv(uniforms[i],v));
            gl.viewport(0,0,canvas.width,canvas.height);
            gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
            paint(stadium);
            gl.depthMask(false);paint(shadows,true);
            gl.depthMask(true);paint(players,true);
            gl.uniform4fv(impact,hit||[0,0,0,0]);
            gl.depthMask(false);paint(net);
            gl.uniform4f(impact,0,0,0,0);
            gl.depthMask(true);
            return point=>{
                const delta=add(point,eye,-1),z=dot(delta,forward);
                return [(1+dot(delta,right)*fx/z)*50,(1-dot(delta,vertical)*lens/z)*50];
            };
        }
        return {stadium,net,players,shadows,setup,render};
    }
    return {add,unit,cross,dot,rgb,white,create};
})();
