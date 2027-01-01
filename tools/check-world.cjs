const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const memory=new Map();
Object.assign(global,{localStorage:{getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)},
    document:{getElementById:()=>null},window:{},location:{protocol:'http:'}});
const read=file=>fs.readFileSync(require('node:path').resolve(__dirname,'..',file),'utf8');
for(const [,file] of read('index.html').matchAll(/src="(js\/(?:data|core)\/.*?\.js)"/g))
    vm.runInThisContext(read(file),{filename:file});
applyCustomData();
let seed=9854;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
const W=FootballWorld;
let last=null,games=0;
const snapshot=JSON.stringify(state);
for(let i=0;i<24;i++){
    const s=W.create(last);
    assert.equal(Object.keys(s.uefa.access).length,237);
    for(const [club,list] of Object.entries(s.rosters)){
        assert.equal(new Set(list.map(p=>p.number)).size,list.length,'duplicate number '+club+' '+s.year);
        for(const p of list)if(p.id.startsWith('y')&&p.id.startsWith('y'+s.year+'-'))assert.ok(p.age>=17&&p.age<=19);
    }
    if(last){
        const report=W.outlook(last);
        assert.deepEqual(WorldEurope.group(s.uefa.access),last.nextEurope,'calendar differs from sealed season');
        for(const {id,clubs} of report.europeans)assert.deepEqual(WorldEurope.group(s.uefa.access)[id],clubs.map(c=>c.name));
        assert.equal(report.changes.length%2,0);
        for(const change of report.changes){
            assert.ok(s.pools[change.to].includes(change.name));
            assert.ok(last.pools[change.from].includes(change.name));
        }
        assert.ok(s.entrants.ucl.includes(last.win.ucl)&&s.entrants.ucl.includes(last.win.uel));
        // Проигравший в 3-м раунде пути лиг попадает в общий этап ЛЕ.
        const guaranteed=n=>['C4','E4','L2'].includes(s.uefa.access[n]);
        assert.ok(guaranteed(last.win.uecl),last.win.uecl);
        for(const k of Object.keys(TOP5_LEAGUES)){
            assert.ok(s.entrants.ucl.includes(last.win[k]),'champion '+k);
            assert.ok(guaranteed(last.win['cup-'+k]),last.win['cup-'+k]);
        }
        assert.equal(s.pools.rpl.length,16);
        assert.equal(s.pools.fnl.length,18);
        assert.equal(new Set([...s.pools.rpl,...s.pools.fnl]).size,34);
        assert.ok(last.tables.fnl.slice(0,2).every(t=>s.pools.rpl.includes(t.name)));
        assert.ok(last.tables.rpl.slice(-2).every(t=>s.pools.fnl.includes(t.name)));
    }
    const first=s.rounds[0],m=first.fixtures[0];
    const player=WorldPlayers.teamSheet(s,m.a,first).xi[3];
    W.play(s,first,m,{x:1,y:0,goals:[{s:1,p:player.name,min:20}]});
    for(let n=1;n<=52;n++)W.advance(s);
    assert.equal(m.x,1);assert.equal(m.y,0);
    if(last)for(const id of ['uecl',...Object.keys(TOP5_LEAGUES).map(k=>'cup-'+k)]){
        assert.ok([...s.entrants.ucl,...s.entrants.uel].includes(last.win[id]),id+' '+last.win[id]);
    }
    const occupied=new Set();
    let goals=0,passes=0;
    for(const r of s.rounds)for(const m of r.fixtures){
        assert.ok(Number.isInteger(m.x+m.y)&&m.goals.length===m.x+m.y,r.id+' '+r.week);
        for(const n of [m.a,m.b]){
            const key=[r.week,r.slot??(r.mid?0:1),n].join('/');
            assert.ok(!occupied.has(key),key+' '+r.id+' '+r.stage);
            occupied.add(key);
        }
        games++;goals+=m.goals.length;
        for(const [side,p,a] of m.goals){
            assert.notEqual(p,a);
            if(a)passes++;
            const name=side?m.b:m.a;
            const roster=s.rosters[name].concat(s.departed[name]||[]);
            assert.ok(roster.some(t=>t.name===p)&&(!a||roster.some(t=>t.name===a)));
        }
        if(r.ko)assert.ok(m.winner===m.a||m.winner===m.b);
        if(r.league&&W.europe.includes(r.id))assert.notEqual(euroAssociation(m.a,'realistic'),euroAssociation(m.b,'realistic'));
    }
    if(i===0){
        const apps=W.performance([s],'eng');
        assert.ok(apps.some(p=>!p.goals&&!p.assists&&p.games>0&&p.position==='GK'));
        for(const p of apps){
            const [minutes,marks,,games]=s.lines.eng[p.id];
            assert.equal(p.minutes,minutes);assert.equal(p.games,games);
            assert.equal(p.average,Math.round(marks/minutes/10)/10);
            assert.ok([...p.teams].every(team=>s.pools.eng.includes(team)));
        }
        const old={...s,nextEurope:undefined};
        assert.deepEqual(W.qualified(old),s.nextEurope);
    }
    const totals=W.totals([s]);
    assert.equal(totals.all.reduce((v,p)=>v+p.goals,0),goals);
    assert.equal(totals.all.reduce((v,p)=>v+p.assists,0),passes);
    assert.equal(new Set(Object.values(s.entrants).flat()).size,108);
    for(const [k,rows] of Object.entries(s.tables)){
        assert.ok(s.win[k],k);
        const count=W.europe.includes(k)?k==='uecl'?6:8:(rows.length-1)*2;
        for(const row of rows)assert.equal(row.p,count,k);
    }
    assert.equal(new Set(s.divisions.flat()).size,54);
    for(const k of ['eng','fra','esp','ger','ita','rpl'])assert.ok(s.win['cup-'+k]);
    if(i%4===3){
        assert.equal(new Set(s.groups.worldcup.flat().map(t=>t.name)).size,48);
        assert.ok(s.win.worldcup);
        const qualified=new Set(s.groups.worldcup.flatMap(g=>g.map(p=>p.name)));
        for(const [id,count] of Object.entries(WORLD_CONFED_SPOTS)){
            const path=s.worldFinalists[id];
            assert.equal(path.direct.length,count);
            for(const team of path.direct)assert.ok(qualified.has(team));
        }
        const inter=s.rounds.find(r=>r.id==='inter'&&r.slot===1);
        assert.equal(inter.fixtures.length,2);
        for(const f of inter.fixtures)assert.ok(qualified.has(f.winner));
        assert.equal(qualified.size,48);
    }else if(i%4===1)assert.ok(s.win.euro&&s.win.copa);
    else assert.ok(s.win.unl);
    if(last){
        const combined=W.totals([last,s],'eng').all;
        const expected=[last,s].flatMap(y=>y.rounds.filter(r=>r.id==='eng').flatMap(r=>r.fixtures)).reduce((n,m)=>n+m.x+m.y,0);
        assert.equal(combined.reduce((n,p)=>n+p.goals,0),expected);
        const apps=W.performance([last,s],'eng');
        for(const p of apps)assert.equal(p.games,(last.lines.eng[p.id]?.[3]||0)+(s.lines.eng[p.id]?.[3]||0));
    }
    last=JSON.parse(JSON.stringify(s));
}
assert.equal(JSON.stringify(state),snapshot);
console.log('PASS 24 world seasons, eligibility, no fixture conflicts, archive, awards and qualification',games);

function broadcast(s,r,m){
    createTournament({quickMatch:true,mode:'friendly',teamType:'all',count:2,gameMode:'career',
        simMode:'realistic',neutral:!!r.neutral,groupLegs:1,playoffLegs:1},
        [m.a,m.b].map(name=>({name,rating:ratingOf(name),emoji:''})),m.a);
    const match=state.matches[0];
    match.world={ko:!!r.ko,id:r.id,stage:r.stage,carry:m.carry,prefer:m.prefer,noExtra:m.noExtra};
    WorldPlayers.bind(s,r,match);
    const sim=new MatchSimulation(match,1);
    sim.runToEnd();
    let pens;
    if(needsShootout(match)){
        const so=computeShootout(match,sim);
        pens=[so.t1,so.t2];
    }
    const report=WorldPlayers.report(sim);
    assert.ok(report.every(side=>side.length>=11));
    W.play(s,r,m,{x:sim.score.t1,y:sim.score.t2,report,pens,extra:match.extraTime,goals:match.goals});
    if(r.ko)assert.equal(m.winner,pens?(pens[0]>pens[1]?m.a:m.b):winnerByScore(match).name);
}

const P=WorldPlayers;
let current=W.create();
const player=P.roster(current,'Барселона').find(p=>p.name==='Ламин Ямаль');
const country=P.roster(current,'Испания').find(p=>p.id===player.id);
assert.ok(country);
const fixture={week:2,id:'esp'};
const today=P.day(current,fixture);
current.health[player.id]={day:today,load:34,until:today+4,injury:'Ушиб',bans:{esp:{games:1}}};
assert.equal(P.condition(current,country,{week:2,id:'unl'}).suspended,0);
assert.equal(P.condition(current,country,fixture).fitness,66);
assert.equal(P.condition(current,country,{week:2,id:'unl'}).days,4);
assert.ok(!P.teamSheet(current,'Испания',{week:2,id:'unl'}).xi.some(p=>p.id===player.id));
assert.ok(P.condition(current,player,{week:3,id:'ucl'}).fitness>90);
assert.equal(P.condition(current,player,{week:3,id:'esp'}).suspended,1);
current.coach={club:'Барселона',country:'Испания'};
const home=current.coach.club;
const offer=current.rosters[home].find(p=>P.offer(current,p));
const buyer=P.offer(current,offer),money=current.money[home]+current.money[buyer];
P.move(current,home,buyer,offer.id);
assert.ok(!current.rosters[home].includes(offer)&&current.rosters[buyer].includes(offer));
assert.equal(new Set(current.rosters[buyer].map(p=>p.number)).size,current.rosters[buyer].length);
assert.ok(Math.abs(current.money[home]+current.money[buyer]-money)<.01);
assert.throws(()=>P.move(current,buyer,home,offer.id));
const expiring=current.rosters[home].find(p=>p.until===2027);
P.extend(current,expiring);
assert.ok(expiring.until>2027);
assert.equal(P.windowOpen({...current,week:7}),false);
const counted=new Set();
for(let i=0;i<4;i++){
    if(i)current=W.create(current);
    assert.equal(current.coach.country,'Испания');
    assert.equal(current.coach.club,home);
    if(i)assert.ok(current.news.retired&&current.news.youth);
    while(current.week<52){
        for(const r of current.rounds.filter(r=>r.week===current.week+1&&P.slot(r)===current.phase)){
            const key=r.id+(r.ko?':ko':'')+(r.id==='inter'?r.slot:'');
            if(counted.has(key)||r.ko&&W.europe.includes(r.id)&&r.stage!=='Финал'&&!r.fixtures[0].first)continue;
            const m=r.fixtures[0];
            assert.ok(W.playable(current,r,m));
            broadcast(current,r,m);
            assert.ok(!W.playable(current,r,m));
            counted.add(key);
        }
        W.nextDay(current);
    }
    const awards=P.prizes(current);
    assert.equal(new Set(awards.eleven.map(p=>p.id)).size,11);
    assert.ok(awards.ranked.every(p=>Number.isFinite(p.score)&&p.minutes>=p.games));
    const yr=WorldStore.parse(JSON.stringify(current),current.year);
    assert.deepEqual(yr.win,current.win);
}
for(const key of ['inter:ko0','inter:ko1','worldcup:ko','copa:ko','UEFA:ko','AFC:ko','ucl:ko','promotion:ko','unlStay:ko','cup-rpl:ko','euro:ko'])assert.ok(counted.has(key),key);
console.log('PASS club & country availability, contracts, market, awards and full match engine across',counted.size,'competition paths');
