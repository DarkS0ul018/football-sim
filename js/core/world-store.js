// Одна хронология. Импорт всех лет фиксируется одной транзакцией.
const WorldStore=(()=>{
    let db;
    async function connect(){
        if(db)return;
        db=await new Promise((resolve,reject)=>{
            const req=indexedDB.open('football-world',1);
            req.onupgradeneeded=()=>req.result.createObjectStore('seasons',{keyPath:'year'});
            req.onsuccess=()=>resolve(req.result);
            req.onerror=()=>reject(req.error);
        });
    }
    async function read(method,key){
        await connect();
        return new Promise((resolve,reject)=>{
            const store=db.transaction('seasons').objectStore('seasons');
            const req=key==null?store[method]():store[method](key);
            req.onsuccess=()=>resolve(req.result);
            req.onerror=()=>reject(req.error);
        });
    }
    function stamp(s){
        if(!s)return '';
        if(s.stamp)return s.stamp;
        // Архив из v55 ещё не имел меток ветки.
        return [s.year,s.revision,s.week,Math.floor(hashString(JSON.stringify(s))*4294967295)].join('-');
    }
    async function head(){
        const years=await read('getAllKeys');
        return years.length?stamp(await read('get',years.at(-1))):'';
    }
    function validate(s,year){
        const fail=()=>{throw Error('Повреждён или несовместим сезон '+year);};
        if(!s||s.year!==year||!Number.isInteger(year)||year<2026||year>9999||!Number.isInteger(s.revision)||
            !Number.isInteger(s.week)||s.week<0||s.week>52||!s.rosters||!Array.isArray(s.rounds)||!s.tables?.eng||
            !s.pools||!s.entrants||!s.win||!s.routes||s.schema!=null&&s.schema!==2||s.stamp&&!/^[a-f0-9]{32}$/.test(s.stamp))fail();
        for(const [name,list] of Object.entries(s.rosters)){
            if(!Array.isArray(list)||list.some(p=>typeof p.name!=='string'||!Number.isFinite(p.rating)||!Object.hasOwn(FORMATION,p.position)))fail();
        }
        for(const r of s.rounds){
            if(!/^[a-zA-Z0-9-]+$/.test(r.id)||!Number.isInteger(r.week)||r.week<1||r.week>52||
                typeof r.stage!=='string'||!Array.isArray(r.fixtures))fail();
            for(const m of r.fixtures){
                if(m.prep&&!WorldPlayers.validPlan(m,m.prep))fail();
                if(typeof m.a!=='string'||typeof m.b!=='string'||m.a===m.b||m.x!=null&&
                    (!Number.isInteger(m.x)||!Number.isInteger(m.y)||!Array.isArray(m.goals)||m.goals.length!==m.x+m.y))fail();
            }
        }
        for(const plan of Object.values(s.plans||{}))if(!Object.hasOwn(FORMATIONS,plan.formation)||!Object.hasOwn(STYLES,plan.style))fail();
        if(s.staff){
            const a=s.staff;
            if(a.closedJobs!=null&&!Array.isArray(a.closedJobs))fail();
            for(const job of [...(a.closedJobs||[]),...Object.values(a.jobs||{})]){
                if(!job||typeof job.name!=='string'||!['club','country'].includes(job.role)||
                    ![job.wins,job.draws,job.losses].every(n=>Number.isSafeInteger(n)&&n>=0)||
                    job.cups!=null&&(!Array.isArray(job.cups)||job.cups.some(id=>typeof id!=='string'||!/^[a-zA-Z0-9-]+$/.test(id))))fail();
            }
            if(!Array.isArray(a.watch)||!Array.isArray(a.history)||!Array.isArray(a.offers)||!a.jobs||!s.calls||
                !a.limits||!a.rejected||!a.talks||!Number.isFinite(a.reputation)||!Number.isFinite(a.income)||!Number.isFinite(a.annual))fail();
            for(const [role,j] of Object.entries(a.jobs))if(!['club','country'].includes(role)||s.coach[role]!==j.name||
                !Number.isInteger(j.trust)||j.trust<0||j.trust>100||!Array.isArray(j.form)||!j.goals)fail();
            for(const [key,c] of Object.entries(s.calls)){
                if(!Object.hasOwn(NATIONS,c.name)||key!==WorldCoach.campKey(c.name,c.week)||!Array.isArray(c.players)||
                    c.players.length>23||c.players.some(p=>!Number.isInteger(p.number)||typeof p.id!=='string'||
                    typeof p.name!=='string'||!Number.isFinite(p.rating)||!Object.hasOwn(FORMATION,p.position))||
                    new Set(c.players.map(p=>p.id)).size!==c.players.length||new Set(c.players.map(p=>p.number)).size!==c.players.length)fail();
            }
        }
        if(s.worldFinalists){
            for(const [code,n] of Object.entries(WORLD_CONFED_SPOTS)){
                const path=s.worldFinalists[code];
                if(!Array.isArray(path?.direct)||path.direct.length!==n||!Array.isArray(path.contenders)||
                    ![...path.direct,...path.contenders].every(t=>typeof t==='string'&&Object.hasOwn(NATIONS,t)))fail();
            }
        }
        if(s.nextEurope){
            if(s.week!==52||!FootballWorld.europe.every(id=>Array.isArray(s.nextEurope[id])&&
                s.nextEurope[id].every(name=>typeof name==='string'&&s.rosters[name])))fail();
            FootballWorld.qualified(s);
        }
        if(s.policies)for(const [n,k] of Object.entries(s.policies))if(!s.rosters[n]||!Object.hasOwn(WorldMarket.profiles,k))fail();
        WorldPyramid.validate(s,fail);
        WorldEurope.validate(s,fail);
        WorldBoard.validate(s,fail);
        WorldDevelopment.validate(s,fail);
        WorldClub.validate(s,fail);
        WorldCabinet.validate(s,fail);
        return s;
    }
    function parse(text,year){
        const s=JSON.parse(text,(key,value)=>{
            if(['__proto__','constructor','prototype'].includes(key)||/[<>]/.test(key)||typeof value==='string'&&/[<>]/.test(value))
                throw Error('Недопустимое поле архива');
            return value;
        });
        return validate(s,year);
    }
    async function write(list,expected,replace=false){
        await connect();
        if(replace){
            if(!list.length)throw Error('Архив пуст');
            list.forEach((s,i)=>{
                validate(s,2026+i);
                if(i<list.length-1&&s.week!==52)throw Error('Предыдущий сезон ещё не завершён');
            });
        }
        return new Promise((resolve,reject)=>{
            const tx=db.transaction('seasons','readwrite');
            const store=tx.objectStore('seasons');
            const latest=store.openCursor(null,'prev');
            tx.onabort=()=>reject(tx.error||Error('Сезон изменён в другом окне. Откройте мир заново.'));
            latest.onsuccess=()=>{
                const old=latest.result?.value;
                if(stamp(old)!==expected){tx.abort();return;}
                if(replace)store.clear();
                else{
                    const s=list[0];
                    if(old&&s.year!==old.year&&!(old.week===52&&s.year===old.year+1)){tx.abort();return;}
                    s.revision++;
                    s.stamp=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
                }
                for(const s of list)store.put(s);
            };
            tx.oncomplete=()=>resolve();
        });
    }
    async function backup(){
        const years=await read('getAllKeys'),items=[],before=await head();
        if(!years.length)throw Error('Сначала начните сезон');
        for(const year of years){
            const s=await read('get',year);
            const bytes=await new Response(new Blob([JSON.stringify(s)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
            let text='';
            const data=new Uint8Array(bytes);
            for(let i=0;i<data.length;i+=32768)text+=String.fromCharCode(...data.subarray(i,i+32768));
            items.push(btoa(text));
        }
        if(before!==await head())throw Error('Архив изменился, повторите экспорт');
        const blob=new Blob([JSON.stringify({app:'football-world',version:1,items})],{type:'application/json'});
        const name='football-world-'+years.at(-1)+'.json';
        if(window.InstalledGame?.platform==='Android'&&blob.size>18000000)
            throw Error('Мир больше 18 МБ. Для переноса используйте синхронизацию через «Приложение → Сохранения».');
        if(window.InstalledGame?.save(blob,name))return;
        const a=document.createElement('a');
        a.href=URL.createObjectURL(blob);a.download=name;a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),3000);
    }
    async function restore(file){
        const before=await head();
        const pack=JSON.parse(await file.text());
        if(pack.app!=='football-world'||pack.version!==1||!Array.isArray(pack.items)||!pack.items.length)throw Error('Выберите файл футбольного мира');
        const list=[];
        for(const entry of pack.items){
            const bytes=Uint8Array.from(atob(entry),c=>c.charCodeAt(0));
            const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
            const reader=stream.getReader(),chunks=[];
            let size=0;
            while(true){
                const {done,value}=await reader.read();
                if(done)break;
                size+=value.length;
                if(size>16000000){await reader.cancel();throw Error('Недопустимый размер сезона');}
                chunks.push(value);
            }
            list.push(parse(await new Blob(chunks).text(),2026+list.length));
        }
        if(!await askConfirm('Загрузить мир до сезона '+FootballWorld.season(list.at(-1).year)+'? Текущая хронология мира будет заменена.'))return false;
        await write(list,before,true);
        window.dispatchEvent(new Event('football-save'));
        return true;
    }
    return {read,head,stamp,write,parse,backup,restore};
})();
