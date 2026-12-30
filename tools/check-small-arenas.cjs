// NODE_PATH содержит playwright-core. CHROME_PATH — исполняемый файл браузера.
// Без сети. Проверяем настоящую проекцию и пиксели после прохода WebGL.
const {chromium}=require('playwright-core');
const path=require('node:path');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
    try{
        for(const [width,height] of [[1120,700],[390,844]]){
            const page=await browser.newPage({offline:true,viewport:{width,height},isMobile:width<600,hasTouch:width<600});
            const errors=[];
            page.on('pageerror',e=>errors.push(e.message));
            await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
            if(await page.locator('#entry-screen[open]').count())await page.click('#btn-enter-game');
            await page.evaluate(()=>{
                const create=ArenaGL.create,football=Footballers.football;
                Footballers.football=(g,b,s)=>{window.sphere={...b};return football(g,b,s);};
                ArenaGL.create=canvas=>{
                    const gpu=create(canvas),render=gpu.render;
                    window.mesh=gpu;
                    gpu.render=options=>{
                        const project=render(options);
                        const gl=canvas.getContext('webgl2')||canvas.getContext('webgl');
                        const data=new Uint8Array(64*64*4);
                        gl.readPixels(Math.floor(canvas.width/2)-32,Math.floor(canvas.height/2)-32,64,64,gl.RGBA,gl.UNSIGNED_BYTE,data);
                        let floor=0;
                        for(let i=0;i<data.length;i+=4){
                            const [r,g,b]=data.subarray(i,i+3);
                            if(g>r+22&&g>b+10||r>b+37&&g>b+18||g>r+55&&b>r+65)floor++;
                        }
                        window.probe={project,eye:options.eye,floor,error:gl.getError(),wide:options.wide};
                        return project;
                    };
                    return gpu;
                };
            });
            for(const size of [5,7,8,11]){
                await page.evaluate(size=>{
                    openFriendly();selectFormat(size);$('friendly-control').value='watch';launchFriendly();
                },size);
                await page.waitForFunction(size=>pitch.sim?.format.size===size&&!!window.probe,size);
                const result=await page.evaluate(size=>{
                    const check=(v,m)=>{if(!v)throw Error(size+' '+m);};
                    const f=MATCH_FORMATS[size],L=f.len/2,B=f.wid/2;
                    check(size===11||pitch.sim.venue.name===f.ground,'wrong venue');
                    pitch.kickoff=null;pitch.cam.shot=null;pitch.path.length=0;
                    const frame=(x,y,wide=false,net=false)=>{
                        prefs.camera=!wide;
                        Object.assign(pitch.ball,{x,y,height:0,net});
                        window.probe=null;
                        Telecast.invalidate();Telecast.frame(performance.now());
                        check(probe&&Telecast.available&&!probe.error,'3D fallback');
                        check(probe.eye.every(Number.isFinite),'camera');
                        const uv=probe.project([sphere.x,sphere.h,sphere.z]);
                        check(uv.every(t=>t>0&&t<100),'offscreen ball '+[x,y,uv]);
                    };
                    frame(50,50);
                    check(probe.floor>320,'center hidden '+probe.floor);
                    for(const m of [mesh.stadium,mesh.fans,mesh.players,mesh.net]){
                        check(m.n>0&&m.n<=65536,'mesh size');
                        check(m.vertices.subarray(0,m.n*9).every(Number.isFinite),'vertex');
                        check(m.indices.subarray(0,m.count).every(i=>i<m.n),'index');
                    }
                    const net=mesh.net.vertices;
                    check(Math.abs(Math.abs(net[0])-L)<.001&&Math.abs(net[1]-f.goalHeight)<.001&&
                        Math.abs(Math.abs(net[2])-f.goalWidth/2)<.001,'goal dimensions');
                    for(const x of [1,99]){
                        for(const y of [1,99])frame(x,y);
                        frame(x,50,false,true);
                        check(Math.abs(sphere.x)>L&&Math.abs(sphere.x)<L+f.depth+.8,'net collision');
                    }
                    frame(50,50,true);
                    check(probe.wide&&probe.floor>320,'roof covering pitch');
                    for(const x of [-L,L])for(const z of [-B,B]){
                        const uv=probe.project([x,0,z]);
                        check(uv.every(t=>t>0&&t<100),'outside wide view '+uv);
                    }
                    prefs.camera=true;pitch.ball.net=false;Telecast.invalidate();Telecast.frame(performance.now());
                    return {size,stadium:mesh.stadium.n,players:mesh.players.n};
                },size);
                await page.click('#btn-fullscreen');
                await page.waitForFunction(()=>isFieldFullscreen());
                await page.evaluate(()=>{
                    Telecast.enable(false);
                    const field=$('football-field'),box=$('field-viewport');
                    const f=pitch.sim.format;
                    pitch.cam.z=2;
                    $('stadium').style.transform='scale(2)';
                    toggleCamera();
                    const rect=field.getBoundingClientRect(),outer=box.getBoundingClientRect();
                    if(Math.abs(rect.width/rect.height-f.len/f.wid)>.01||
                        rect.x<outer.x-1||rect.y<outer.y-1||rect.right>outer.right+1||rect.bottom>outer.bottom+1)
                        throw Error('2D dimensions '+JSON.stringify([f.size,rect.toJSON(),outer.toJSON()]));
                    Telecast.enable(true);
                    Telecast.invalidate();Telecast.frame(performance.now());
                    if(!probe.wide||box.querySelector('.air-guide'))throw Error('wide mode masks models');
                    toggleCamera();
                });
                await page.click('#btn-fullscreen');
                await page.waitForFunction(()=>!isFieldFullscreen());
                if(process.env.WORLD_SHOTS)await page.screenshot({path:path.join(process.env.WORLD_SHOTS,'arena-'+width+'-'+size+'.png')});
                console.log('PASS',width,result);
            }
            assert.deepEqual(errors,[]);
            await page.close();
        }
    }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
