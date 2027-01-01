// Проверяем не только исход жеребьёвки, но и развилки с малой вероятностью.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
Object.assign(global,{localStorage:{getItem:()=>null,setItem(){}},document:{getElementById:()=>null},window:{},location:{protocol:'http:'}});
const read=file=>fs.readFileSync(require('node:path').resolve(__dirname,'..',file),'utf8');
for(const [,file] of read('index.html').matchAll(/src="(js\/(?:data|core)\/.*?\.js)"/g))
    vm.runInThisContext(read(file),{filename:file});
applyCustomData();
let seed=764;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
const W=FootballWorld,D=WorldPyramid,P=WorldPlayers;
// Страница аудита использует собственный список скриптов. Проверяем его
// в чистом контексте, иначе пропущенные пакеты маскирует основной экран.
const audit=vm.createContext({localStorage:global.localStorage,document:global.document,window:{},location:global.location});
for(const [,file] of read('tools/check-data.html').matchAll(/src="\.\.\/(js\/.*?\.js)"/g))
    vm.runInContext(read(file),audit,{filename:file});
const report=validateGameData();
const auditSummary=vm.runInContext('validateGameData().summary',audit);
assert.deepEqual(JSON.parse(JSON.stringify(auditSummary)),JSON.parse(JSON.stringify(report.summary)));
assert.equal(report.summary.leaguesPassed,18);
assert.equal(report.summary.errors+report.summary.warnings+report.summary.leagueErrors+report.summary.euroErrors,0);
assert.ok(validateTeamData('Нет формы',SQUADS.world['Мидлсбро'],71,'⚽').warnings.length>0);
console.log('PASS club names, ratings, shirts and crests',report.summary);
const s=W.create();
const people=new Set();
for(const n of P.clubs(s))for(const p of s.rosters[n]){
    assert.ok(!people.has(p.id),n+' '+p.name);
    people.add(p.id);
}
const offline=new Set(JSON.parse(read('assets/offline.json')));
for(const [n,[file]] of Object.entries(SECOND_IDENTITIES)){
    assert.ok(offline.has(file)&&read(file).includes('PNG'),n);
    assert.ok(s.rosters[n]?.length>=22||['Мирандес','Уэска'].includes(n),n);
}
assert.equal(Object.keys(s.pools).length,18);
for(const [c,size] of Object.entries({eng:24,esp:22,ita:20,ger:18,fra:18})){
    assert.equal(s.pools[c+'2'].length,size);
    for(const id of [c,c+'2']){
        const pairs=new Set();
        for(const r of s.rounds.filter(r=>r.id===id)){
            assert.equal(WorldCabinet.date(s,P.day(s,r)).getUTCDay(),r.mid?3:6);
            assert.ok(![10,11,15,34,38,44].includes(r.week));
            for(const {a,b} of r.fixtures)pairs.add(a+'|'+b);
        }
        const count=s.pools[id].length;
        assert.equal(pairs.size,count*(count-1));
    }
}
const tie={world:{ko:true,prefer:'B',carry:-1},team1:{name:'A'},team2:{name:'B'},aggregateScore:{t1:1,t2:0}};
assert.equal(needsShootout(tie),false);
assert.equal(winnerByScore(tie),tie.team2);
delete tie.world.prefer;
assert.equal(needsShootout(tie),true);
assert.equal(winnerByScore(tie),null);
const game=(s,id,week,stage,pairs,opts)=>{const r={id,week,stage,fixtures:pairs.map(([a,b])=>({a,b})),...opts};s.rounds.push(r);return r;};
const italy={tables:structuredClone(s.tables),pools:s.pools,nextPools:{},rounds:[]};
italy.tables.ita2[2].pts=14;
D.open(italy,39,game);
assert.ok(!italy.rounds.some(r=>r.rise==='ita'));
italy.rounds.find(r=>r.rise==='fra').fixtures[0].winner=s.tables.fra2[3].name;
D.finish(italy,italy.rounds.find(r=>r.rise==='fra'),game);
italy.rounds.at(-1).fixtures[0].winner=s.tables.fra2[2].name;
D.open(italy,42,game);
assert.ok(italy.nextPools.ita.includes(s.tables.ita2[2].name));
while(s.week<39)W.advance(s);
for(const c of D.codes){
    const games=s.rounds.filter(r=>r.id==='cup-'+c);
    const all=new Set(games.flatMap(r=>r.fixtures.flatMap(m=>[m.a,m.b])));
    assert.deepEqual(all,new Set([...s.pools[c],...s.pools[c+'2'].filter(D.eligible)]));
}
const er=s.rounds.filter(r=>r.rise==='eng');
assert.equal(er.length,1);
assert.deepEqual(er[0].fixtures.map(m=>[m.a,m.b]),[[4,7],[5,6]].map(pair=>pair.map(i=>s.tables.eng2[i].name)));
while(s.week<44)W.advance(s);
// Принудительный вылет двух основных команд на границе второго дивизиона.
const relegated=new Set(['Реал Сосьедад','Сельта']);
s.tables.esp.sort((a,b)=>Number(relegated.has(a.name))-Number(relegated.has(b.name)));
W.advance(s);
assert.equal(s.reserveChanges.length,2);
assert.ok(!s.nextPools.esp2.some(n=>!D.eligible(n)));
assert.ok(s.nextPools.esp2.includes('Мирандес')&&s.nextPools.esp2.includes('Уэска'));
const spanish=s.rounds.filter(r=>r.rise==='esp');
assert.ok(spanish.every(r=>r.fixtures.every(m=>D.eligible(m.a)&&D.eligible(m.b))));
assert.ok(spanish.at(-1).fixtures[0].prefer);
while(s.week<52)W.advance(s);
const cupWinner=s.tables.eng2[10].name;
s.win['cup-eng']=cupWinner;
s.win.ucl=s.tables.eng[10].name;
s.win.uel=s.tables.eng[12].name;
s.win.uecl=s.tables.ger2[8].name;
s.uefa.next=WorldEurope.allocate(s);
s.nextEurope=WorldEurope.group(s.uefa.next);
assert.equal(new Set(Object.values(W.qualified(s)).flat()).size,237);
assert.ok(s.nextEurope.uel.includes(cupWinner)&&s.nextEurope.uel.includes(s.win.uecl));
for(const c of D.codes)for(const t of s.tables[c].slice(0,c==='fra'?3:4))assert.ok(s.nextEurope.ucl.includes(t.name));
const next=W.create(WorldStore.parse(JSON.stringify(s),s.year));
assert.deepEqual(next.pools.esp2,s.nextPools.esp2);
assert.ok(next.rosters['Уэска'].length>=22);
assert.equal(W.outlook(s).europeans[1].clubs.find(t=>t.name===cupWinner).league,'eng2');
console.log('PASS 18 divisions, 102 entrants, cups, dates, eligibility, direct promotion, reserve replacement, holder tickets, rollover');
const fixtures=[...s.pools.eng.slice(0,7),...s.pools.esp.slice(0,5),...s.pools.ger.slice(0,4),
    ...s.pools.ita.slice(0,4),...s.pools.fra.slice(0,3),
    ...s.entrants.ucl.filter(n=>!D.codes.includes(WorldEurope.country(n).toLowerCase())).slice(0,13)];
const teams=fixtures.map(name=>({name,rating:ratingOf(name)}));
for(let i=0;i<20;i++){
    const days=drawEuroLeague(teams,'ucl','season');
    assert.equal(days.length,8);
    for(const t of teams){
        const home=days.flat().filter(([a])=>a===t).map(([,b])=>b);
        const away=days.flat().filter(([,b])=>b===t).map(([a])=>a);
        const others=[...home,...away];
        assert.equal(new Set(others).size,8);
        assert.equal(home.length,4);
        const countries=others.map(q=>euroAssociation(q.name,'realistic'));
        assert.ok(!countries.includes(euroAssociation(t.name,'realistic')));
        for(const c of countries)assert.ok(countries.filter(n=>n===c).length<=2);
    }
}
console.log('PASS 20 draws with seven clubs from one association, 4+4 fixtures, no duplicates, at most two opponents per country');
