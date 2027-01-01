// NODE_PATH содержит playwright-core, CHROME_PATH — путь к браузеру.
// Изолированная проверка геометрии, движения и обратного матча без сети.
const {chromium}=require('playwright-core');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');

(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
    try{
        const page=await browser.newPage({offline:true,viewport:{width:1250,height:800}});
        const errors=[];
        page.on('pageerror',err=>errors.push(err.message));
        await page.goto(pathToFileURL(path.resolve(__dirname,'../index.html')).href);
        if(await page.locator('#entry-screen[open]').count())await page.click('#btn-enter-game');
        await page.click('#btn-friendly');
        await page.evaluate(()=>{
            const create=ArenaGL.create,build=Stadium.build;
            window.venues=[];
            Stadium.build=(g,m,v,k)=>{
                venues.push([v.name,v.homeSide,v.leg]);
                build(g,m,v,k);
            };
            ArenaGL.create=canvas=>{
                const gpu=create(canvas),render=gpu.render;
                gpu.render=options=>{
                    window.support=options.reaction;
                    window.shotEye=options.eye;
                    const result=render(options);
                    if(!window.grass&&options.eye[1]>14&&options.eye[2]>35){
                        const gl=canvas.getContext('webgl2')||canvas.getContext('webgl');
                        const pixels=new Uint8Array(64*64*4);
                        gl.readPixels(Math.floor(canvas.width/2)-32,Math.floor(canvas.height/2)-32,64,64,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                        window.grass=pixels.filter((v,i)=>i%4===1&&v>pixels[i-1]+22&&v>pixels[i+1]+12).length;
                    }
                    return result;
                };
                return gpu;
            };
        });
        await page.click('#friendly-start');
        await page.waitForSelector('#field-viewport.in-3d canvas');
        const result=await page.evaluate(()=>{
            const match=new Match(7,new Team(1,'Барселона'),new Team(2,'Реал Мадрид'),2,'playoff');
            const canvas=document.createElement('canvas');
            const gpu=ArenaGL.create(canvas);
            const gl=canvas.getContext('webgl2')||canvas.getContext('webgl');
            const kits=Footballers.uniforms(match);
            const designs=new Map(),lights=new Set();
            const check=(ok,message)=>{if(!ok)throw Error(message);};
            const verify=mesh=>{
                check(mesh.n>0&&mesh.n<65536,'mesh size');
                check(mesh.vertices.subarray(0,mesh.n*9).every(Number.isFinite),'invalid vertex');
                check(mesh.indices.subarray(0,mesh.count).every(i=>i<mesh.n),'invalid index');
            };
            const names=[...Object.keys(STADIUMS),'Клуб без домашнего стадиона'];
            let largest=0;
            for(const name of names){
                const stadium=stadiumOf(name);
                const venue={...stadium,crowd:stadium.capacity,time:'night',homeSide:'team1'};
                const p=Stadium.profile(match,venue);
                check(p.tiers>=1&&p.tiers<=3&&p.lower>0&&p.curve>0,venue.name);
                check(JSON.stringify(p)===JSON.stringify(Stadium.profile(match,venue)),'unstable venue');
                if(!designs.has(p.roof)||p.gap>designs.get(p.roof).gap)designs.set(p.roof,{...venue,gap:p.gap});
            }
            const neutral=describeVenue({match,leg:1,homeSide:null});
            check(neutral.neutral&&!neutral.homeSide,'neutral venue');
            for(const [i,v] of [...designs.values(),neutral].entries()){
                const time=['day','evening','night'][i%3];
                Stadium.build(gpu,match,{...v,time},kits);
                for(const mesh of [gpu.stadium,gpu.net,gpu.fans])verify(mesh);
                // Длинная грань даже при двух безопасных концах может
                // срезать угол. Проверяем вдоль всей рекламной панели.
                const mesh=gpu.stadium,points=mesh.vertices;
                let ads=0;
                for(let j=0;j+17<mesh.n*9;j+=9){
                    if(Math.abs(points[j+1]-.91)>.001||Math.abs(points[j+10]-.91)>.001)continue;
                    for(let k=0;k<=1;k+=.0625){
                        const x=Math.abs(points[j]*(1-k)+points[j+9]*k);
                        const z=Math.abs(points[j+2]*(1-k)+points[j+11]*k);
                        check(Math.hypot(Math.max(0,x-52.5),Math.max(0,z-34))>2.5,'board inside corner at '+v.name);
                    }
                    ads++;
                }
                check(ads>10,'missing boards');
                let home=0,away=0;
                for(let j=7;j<gpu.fans.n*9;j+=9)gpu.fans.vertices[j]<0?home++:away++;
                check(home>0&&away>0,'missing away sector at '+v.name);
                if(v.neutral)check(Math.abs(home-away)<.13*(home+away),'neutral sector balance');
                largest=Math.max(largest,gpu.fans.n);
                lights.add(gpu.players.light.join(','));
                gpu.render({eye:[-38,22,34],aim:[0,5,-6],lens:1.6,reaction:[1,1,-1,.3]});
                check(gl.getError()===gl.NO_ERROR,'WebGL '+v.name);
            }
            const states=new Map(),player={id:1,n:7,seed:7,side:'team1',x:0,z:0};
            const anchors=[null,null];
            let planted=0,fastest=0;
            for(let i=0;i<165;i++){
                gpu.players.reset();gpu.shadows.reset();
                if(i<65)player.x+=.105;
                else if(i<120)player.z-=.073;
                const pose=Footballers.actor(gpu,kits,states,player,{x:32,z:0},1/60);
                fastest=Math.max(fastest,pose.run);
                verify(gpu.players);
                const s=states.get(1);
                s.feet.forEach((f,j)=>{
                    if(f.contact&&anchors[j]){
                        check(f.x===anchors[j].x&&f.z===anchors[j].z,'moving foot anchor');
                        planted++;
                    }
                    anchors[j]=f.contact?{x:f.x,z:f.z}:null;
                });
            }
            check(fastest>.75&&states.get(1).speed<.01&&planted>25,'acceleration or braking');
            return {clubs:names.length-1,roofs:[...designs.keys()],lights:lights.size,largest,planted};
        });
        assert.ok(result.roofs.length>=7);
        assert.equal(result.lights,3);
        await page.click('#btn-sim-match');
        await page.waitForFunction(()=>!!pitch.walkout);
        await page.click('.walkout-controls button');
        await page.waitForFunction(()=>!!simStep&&!pitch.walkout&&!interludeOn);
        await page.evaluate(()=>{Telecast.react('team1','goal');standReaction('team2','sigh');});
        await page.waitForFunction(()=>support[1]>.6&&support[2]<-.4);
        await page.evaluate(()=>{if(!isPaused)togglePause();});
        assert.ok(await page.evaluate(()=>window.grass>512),'missing playing surface in the main camera');
        for(const x of [1,99]){
            const eye=await page.evaluate(x=>{
                pitch.cam.shot={kind:'follow',target:{x,y:99},until:performance.now()+1500};
                Telecast.invalidate();Telecast.frame(performance.now());
                pitch.cam.shot=null;
                return shotEye;
            },x);
            assert.ok(eye[1]<4&&eye[2]<38&&Math.abs(eye[0])<43,'camera inside stands '+eye);
        }
        await page.emulateMedia({reducedMotion:'reduce'});
        assert.deepEqual(await page.evaluate(()=>{
            Telecast.react(null,'wave');Telecast.invalidate();Telecast.frame(performance.now());
            return support;
        }),[0,0,0,0]);
        await page.emulateMedia({reducedMotion:'no-preference'});
        const legs=await page.evaluate(()=>{
            const match=new Match(7,new Team(1,'Барселона'),new Team(2,'Реал Мадрид'),2,'playoff');
            const clips=[1,2].map(leg=>protocolReplay(match,{leg,s:leg,type:'direct-freekick',min:36,path:[[9,79,44]]},{t1:1,t2:1}));
            venues.length=0;
            openMatchReplay(clips,{match});setReplayPlaying(false);
            showReplayClip(1);setReplayPlaying(false);drawReplay(matchReplay,.8);
            showReplayClip(0);setReplayPlaying(false);drawReplay(matchReplay,.8);
            return venues;
        });
        assert.deepEqual(legs,[['Спотифай Камп Ноу','team1',1],['Сантьяго Бернабеу','team2',2],['Спотифай Камп Ноу','team1',1]]);
        assert.deepEqual(errors,[]);
        console.log('PASS stadiums, sectors, lighting, acceleration, foot anchors, reactions, reduced motion and return leg',result);
    }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
