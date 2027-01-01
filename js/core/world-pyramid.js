// Сезоны с двумя дивизионами. Старые календари доигрываются по своим правилам.
const WorldPyramid=(()=>{
    const codes=Object.keys(SECOND_LEAGUES);
    const replacements=[['Реал Сосьедад B','Реал Сосьедад'],['Сельта Фортуна','Сельта']];
    const affiliates=()=>replacements.map(pair=>pair.map(shownNameOf));
    const eligible=name=>!replacements.some(([reserve])=>shownNameOf(reserve)===name);
    const parent=id=>id.replace(/^(rise-|cup-)/,'').replace(/2$/,'');
    function start(s){
        const date=Date.UTC(s.year,6,s.uefa?11:25);
        return s.nextPools?date-((new Date(date).getUTCDay()+4)%7)*86400000:date;
    }
    // Среда и суббота. Среды для лиг не пересекаются с кубками и сборными.
    function dates(id,count,windows){
        const lower=id.endsWith('2'),c=parent(id);
        const first=lower||['rpl','fnl'].includes(id)?2:c==='ger'?5:4;
        const last=lower?39:42;
        const pause=['rpl','fnl'].includes(id)?[21,22,23,24,25,26,27,28,29,30]:
            c==='ger'?[23,24]:['fra','esp','ita'].includes(c)?[24]:[];
        const weeks=[];
        for(let w=first;w<=last;w++)if(!windows.includes(w)&&!pause.includes(w))weeks.push(w);
        const slots=weeks.map(week=>({week,mid:false}));
        const mid=lower||['rpl','fnl'].includes(id)?[30,17,6,32,13,20,5,25,4,23,24,2,7,40]:[30,17,32,13,20,40,25];
        for(const week of mid){
            if(slots.length>=count)break;
            if(weeks.includes(week))slots.push({week,mid:true});
        }
        if(slots.length<count)throw Error('Не хватает игровых дней · '+id);
        slots.sort((a,b)=>a.week-b.week||Number(b.mid)-Number(a.mid));
        return Array.from({length:count},(_,i)=>slots[Math.round(i*(slots.length-1)/(count-1))]);
    }
    const ladder=(s,c)=>s.tables[c+'2'].filter(row=>eligible(row.name));
    const direct=(s,c)=>c==='ita'&&s.tables.ita2[2].pts-s.tables.ita2[3].pts>=14;
    const cross=c=>c==='ger'||c==='fra';
    function settle(s,c,third){
        const top=s.tables[c].slice(0,-3).map(t=>t.name);
        const lower=ladder(s,c).slice(0,2).map(t=>t.name);
        const up=[...top,...lower,third];
        const stay=new Set(up);
        const down=[...s.pools[c],...s.pools[c+'2']].filter(n=>!stay.has(n));
        if(stay.size!==s.pools[c].length||down.length!==s.pools[c+'2'].length)throw Error('Переходы · '+c);
        if(c==='esp'){
            const incoming=['Мирандес','Уэска'].map(shownNameOf).filter(n=>!down.includes(n)&&!stay.has(n));
            for(const [reserve,club] of affiliates())if(down.includes(club)&&down.includes(reserve)){
                const promoted=incoming.shift();
                if(!promoted)throw Error('Нет замены для резервной команды');
                down[down.indexOf(reserve)]=promoted;
                (s.reserveChanges??=[]).push({club,reserve,promoted});
            }
        }
        s.nextPools[c]=up;
        s.nextPools[c+'2']=down;
    }
    function fixtures(s,schedule,c,step,week,pairs,second=false){
        const two=step==='semi'||step==='final'&&c!=='eng';
        const title={start:'Предварительный раунд',semi:'Полуфинал стыков',final:'За место в высшей лиге'}[step];
        const r=schedule(s,'rise-'+c,week,title+(two?' · '+(second?'2':'1'):''),pairs,
            {rise:c,step,mid:step==='final'&&two&&!second,ko:!two||second,neutral:c==='eng'&&step==='final'});
        if(!r.ko)return r;
        const rows=ladder(s,c);
        for(const m of r.fixtures){
            const [a,b]=[m.a,m.b].map(n=>rows.findIndex(t=>t.name===n));
            const seeded=c==='esp'||c==='ita'&&(step!=='final'||rows[a].pts!==rows[b].pts);
            if(seeded)m.prefer=a<b?m.a:m.b;
            if(c==='ita'&&seeded&&step!=='start'||c==='fra'&&step!=='final')m.noExtra=true;
        }
        return r;
    }
    function open(s,week,schedule){
        if(week===39)for(const c of codes){
            const t=ladder(s,c).map(row=>row.name);
            if(c==='ger'||direct(s,c))continue;
            if(c==='fra')fixtures(s,schedule,c,'start',40,[[t[3],t[4]]]);
            else if(c==='esp')fixtures(s,schedule,c,'semi',41,[[t[5],t[2]],[t[4],t[3]]]);
            else fixtures(s,schedule,c,'start',40,[[t[4],t[7]],[t[5],t[6]]]);
        }
        if(week===42){
            if(direct(s,'ita'))settle(s,'ita',s.tables.ita2[2].name);
            for(const c of ['ger','fra']){
                const name=c==='ger'?s.tables.ger2[2].name:s.rounds.find(r=>r.rise===c&&r.step==='semi').fixtures[0].winner;
                const upper=s.tables[c].at(-3).name;
                fixtures(s,schedule,c,'final',45,[c==='ger'?[upper,name]:[name,upper]]);
            }
        }
    }
    function finish(s,r,schedule){
        const {rise:c,step}=r;
        if(!r.ko){
            const ret=fixtures(s,schedule,c,step,step==='final'?45:42,r.fixtures.map(m=>[m.b,m.a]),true);
            ret.fixtures.forEach((m,i)=>{
                const first=r.fixtures[i];
                m.first=[first.y,first.x];
                m.carry=first.y-first.x;
            });
            return;
        }
        const t=ladder(s,c).map(row=>row.name);
        const w=r.fixtures.map(m=>m.winner);
        if(step==='final')return settle(s,c,w[0]);
        if(step==='start'){
            if(c==='fra')schedule(s,'rise-fra',41,'Финал Лиги 2',[[t[2],w[0]]],
                {rise:c,step:'semi',ko:true}).fixtures[0].noExtra=true;
            else fixtures(s,schedule,c,'semi',41,[[w[1],t[2]],[w[0],t[3]]]);
        }else if(c!=='fra'){
            w.sort((a,b)=>t.indexOf(b)-t.indexOf(a));
            fixtures(s,schedule,c,'final',45,[w]);
        }
    }
    function changes(s){
        return codes.flatMap(c=>[c,c+'2'].flatMap(id=>{
            const up=id!==c,to=up?c:id+'2';
            const straight=up?ladder(s,c).slice(0,direct(s,c)?3:2):s.tables[c].slice(cross(c)?-2:-3);
            return s.tables[id].flatMap((t,i)=>s.nextPools[to].includes(t.name)?
                [{name:t.name,from:id,to,rank:i+1,playOff:!straight.includes(t)}]:[]);
        }));
    }
    function validate(s,fail){
        if(!s.nextPools)return;
        for(const c of codes){
            const second=c+'2',current=[...s.pools[c],...s.pools[second]];
            if(s.pools[c].length!==TOP5_LEAGUES[c].teams.length||
                s.pools[second].length!==SECOND_LEAGUES[c].teams.length||
                new Set(current).size!==current.length||s.pools[c].some(n=>!eligible(n)))fail();
            if(!s.nextPools[c]&&!s.nextPools[second]&&s.week<45)continue;
            const top=s.nextPools[c],lower=s.nextPools[second];
            if(!Array.isArray(top)||!Array.isArray(lower)||top.length!==s.pools[c].length||
                lower.length!==s.pools[second].length||top.some(n=>!eligible(n)))fail();
            const next=new Set([...top,...lower]);
            if(next.size!==current.length||current.some(n=>!next.has(n)&&eligible(n)))fail();
            if(c==='esp'){
                for(const [reserve,club] of affiliates())if(lower.includes(club)&&lower.includes(reserve))fail();
                for(const n of lower)if(!current.includes(n)&&!['Мирандес','Уэска'].map(shownNameOf).includes(n))fail();
            }
        }
        for(const r of s.rounds)if(r.rise){
            if(!codes.includes(r.rise)||r.id!=='rise-'+r.rise||!['start','semi','final'].includes(r.step))fail();
            for(const m of r.fixtures)if(m.prefer&&m.prefer!==m.a&&m.prefer!==m.b)fail();
        }
    }
    function scores(s){
        const points=new Map(),clubs=new Map();
        for(const c of codes)for(const name of [...s.pools[c],...(s.pools[c+'2']||[])])clubs.set(name,c);
        const cups=['ucl','uel','uecl'];
        for(const id of cups){
            for(const n of s.entrants[id])points.set(n,0);
            const bonus={ucl:1.5,uel:1,uecl:.5}[id];
            const started=s.tables[id].some(row=>row.p);
            s.tables[id].forEach(({name:n},i)=>{
                if(!started)return;
                const rank=id==='uecl'?Math.max(0,i<8?4-i*.25:2-(i-8)*.125):Math.max(0,6-i*.25);
                points.set(n,rank+(id==='ucl'?6:0));
            });
            for(const r of s.rounds)if(r.id===id)for(const m of r.fixtures){
                if(m.x==null)continue;
                // Бонус за выход в каждый раунд начиная с 1/8 начисляется один раз.
                const add=!r.league&&!m.first&&r.fixtures.length<=8&&r.week>31?bonus:0;
                points.set(m.a,points.get(m.a)+add+(m.x===m.y?1:m.x>m.y?2:0));
                points.set(m.b,points.get(m.b)+add+(m.x===m.y?1:m.y>m.x?2:0));
            }
        }
        return codes.map(c=>{
            const list=[...points].filter(([name])=>clubs.get(name)===c);
            return {c,score:list.reduce((sum,[,n])=>sum+n,0)/Math.max(1,list.length)};
        }).sort((a,b)=>b.score-a.score);
    }
    function tickets(s){
        const order=scores(s).map(q=>q.c),eps=order.slice(0,2);
        const result={ucl:[],uel:[],uecl:[]},used=new Set();
        function add(id,n){
            if(!n||used.has(n))return false;
            result[id].push(n);used.add(n);return true;
        }
        const ranks=Object.fromEntries(codes.map(c=>[c,s.tables[c].map(r=>r.name)]));
        for(const c of codes)for(const n of ranks[c].slice(0,c==='fra'?3:4))add('ucl',n);
        for(const id of ['ucl','uel'])add('ucl',s.win[id]);
        for(const c of eps)add('ucl',ranks[c].find(n=>!used.has(n)));
        for(const c of codes){
            if(!add('uel',s.win['cup-'+c]))add('uel',ranks[c].find(n=>!used.has(n)));
            add('uel',ranks[c].find(n=>!used.has(n)));
        }
        add('uel',s.win.uecl);
        // Лиги без внутреннего календаря сохраняют свои стартовые пулы.
        const domestic=new Set(Object.values(s.pools).flat());
        const outside=Object.keys(result).flatMap(id=>s.tables[id].map(t=>t.name))
            .filter(n=>!domestic.has(n)&&!used.has(n));
        // Два дополнительных места исходного пула (Англия и Франция) уступают
        // путёвкам действующих обладателей, если они не прошли через чемпионат.
        for(const c of ['eng','fra',...order.filter(k=>k!=='eng'&&k!=='fra')]){
            if(used.size+outside.length+codes.length>=108)break;
            add('uel',ranks[c].find(n=>!used.has(n)));
        }
        for(const c of codes)add('uecl',ranks[c].find(n=>!used.has(n)));
        for(const id of Object.keys(result))while(result[id].length<36){
            const n=outside.shift();
            if(!n)throw Error('Не хватает участников еврокубков');
            add(id,n);
        }
        return result;
    }
    return {codes,parent,eligible,start,validate,dates,open,finish,changes,scores,tickets,ladder,direct,cross};
})();
