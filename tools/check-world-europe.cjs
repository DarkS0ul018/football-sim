const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
Object.assign(global,{localStorage:{getItem:()=>null,setItem(){}},document:{getElementById:()=>null},window:{},location:{protocol:'http:'}});
const read=file=>fs.readFileSync(require('node:path').resolve(__dirname,'..',file),'utf8');
for(const [,file] of read('index.html').matchAll(/src="(js\/(?:data|core)\/.*?\.js)"/g))
    vm.runInThisContext(read(file),{filename:file});
applyCustomData();
let seed=764;
Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
const W=FootballWorld,D=WorldPyramid,P=WorldPlayers;
const E=WorldEurope,M=WorldMarket,s=W.create();
const dates=E.rows(s.uefa.previous);
assert.equal(dates.length,55);
assert.equal(dates[0].total,119519);
assert.deepEqual(E.ids.map(i=>s.entrants[i].length),[29,13,0]);
assert.equal(Object.keys(s.uefa.access).length,237);
const fixtures=s.rounds.find(r=>r.qual==='C0').fixtures,[m,t]=fixtures;
Object.assign(m,{x:1,y:0});Object.assign(t,{x:1,y:1,pens:[2,4]});
const score=E.ranking(s);
assert.deepEqual([m.a,m.b,t.a,t.b].map(n=>score.points.get(n)),[1,0,.5,.5]);
for(const game of [m,t]){delete game.x;delete game.y;delete game.pens;}
const club='Барселона',profile=M.plan(s,club);
assert.equal(profile.key,'develop');
const need=profile.needs[0],player={rating:profile.base,age:30,position:need.position};
assert.equal(M.score(player,0,profile,need),-Infinity);
assert.equal(M.score({...player,age:20},profile.budget+1,profile,need),-Infinity);
while(s.week<8)W.advance(s);
assert.deepEqual(E.ids.map(i=>s.entrants[i].length),[36,36,36]);
assert.equal(new Set(E.ids.flatMap(i=>s.entrants[i])).size,108);
const qual=s.rounds.filter(r=>r.qual);
assert.deepEqual(E.ids.map(id=>qual.filter(r=>r.id===id).reduce((a,r)=>a+r.fixtures.length,0)),[90,80,258]);
let byes=0;
function check(name,path){
    if(path?.[1]==='4')return assert.ok(s.entrants[E.cup(path)].includes(name));
    const later=qual.find(r=>!r.ko&&r.qual===path);
    if(path)assert.ok(later.fixtures.some(m=>m.a===name||m.b===name),name+' → '+path);
    else assert.ok(!E.ids.some(id=>s.entrants[id].includes(name)));
}
for(const r of qual.filter(r=>r.ko)){
    const first=qual.find(q=>q.qual===r.qual&&!q.ko);
    for(const [i,m] of r.fixtures.entries()){
        const a=first.fixtures[i];
        assert.notEqual(E.country(m.a),E.country(m.b));
        assert.deepEqual([m.a,m.b,...m.first],[a.b,a.a,a.y,a.x]);
        check(m.winner,m.route[0]);
        check(m.a===m.winner?m.b:m.a,m.route[1]);
        if(m.route[1]==='K2C')byes++;
    }
}
assert.equal(byes,2);
while(s.week<52)W.advance(s);
const final=E.ranking(s),next=W.create(s);
for(const t of final.table)assert.deepEqual(next.uefa.previous[t.code],t.years);
assert.deepEqual(next.uefa.access,s.uefa.next);
assert.ok(next.market.length&&next.market.every(t=>t.fee===0&&t.policy));
for(const n of P.clubs(next))assert.ok(next.rosters[n].every(p=>p.until>next.year),n);
const rookies=Object.values(next.rosters).flat().filter(p=>p.id.startsWith('y'+next.year+'-'));
assert.ok(rookies.length&&rookies.every(p=>p.age>=17&&p.age<=19));
assert.equal(next.uefa.access[s.win.ucl],'C4');
assert.equal(next.uefa.access[s.win.uel],'C4');
const champs=Object.entries(s.uefa.next).filter(([,k])=>['C0','C1','C3'].includes(k)).map(([n])=>E.country(n));
assert.equal(new Set(champs).size,42);
assert.ok(!champs.includes('LIE'));
const bids=s.market.filter(t=>t.policy);
assert.ok(bids.length&&bids.every(t=>M.profiles[t.policy]&&t.reason&&t.to!==t.from&&t.fee>=0));
assert.equal(new Set(bids.map(t=>t.id)).size,bids.length);
console.log('PASS 237 clubs, 428 qualifying games, 108 league places, 5-year rollover,',bids.length,'AI transfers');
const sim=MatchSimulation.prototype,back=vr=>new Map([[{}, {r:70,y:50,vr}],[{}, {r:97,y:50}]]),target={r:65,y:50};
assert.ok(sim.receivingSpace(target,back(5),1,0)>sim.receivingSpace(target,back(-5),1,0));
assert.ok(sim.receivingSpace(target,back(0),1,0)>sim.receivingSpace(target,back(0),1,.25));
assert.equal(sim.secondLast(back(-5),.2),69);
assert.equal(sim.secondLast(back(-5)),70);
console.log('PASS reception under pressure, time to turn, projected offside line');
